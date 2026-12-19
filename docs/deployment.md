# VaaniPath release checklist

These instructions describe a proposed release. No deployment is authorized by this document. Keep credentials, generated manifests containing project details and build artifacts outside version control.

## Local verification

Use Node 24, npm, Chrome and both package trees. Install with `npm ci` in each directory. Do not omit optional dependencies. The backend integration tests use the frontend API client. For full coverage, start a disposable Firestore Emulator on 127.0.0.1 port 8815 using project `demo-vaanipath` and `firebase/firestore.rules`. From the repository root run the following.

```sh
export FIRESTORE_EMULATOR_HOST=127.0.0.1:8815
(cd backend && npm test && npm run typecheck && npm run build && npm audit)
node firebase/check-rules.mjs
unset FIRESTORE_EMULATOR_HOST
(cd frontend && npm test && npm run typecheck && npm run build && npm audit)
(cd frontend && npm run test:e2e)
```

The browser suite expects a local build with empty VITE_API_BASE_URL and empty Firebase client settings. It starts a loopback server with demo sessions explicitly enabled, uses real HTTP between Chrome and Express and replaces Gemini HTTP responses inside the test process. The microphone uses an oscillator. The PNG is a rendered sentence and the WAV is a tone. These exercises establish transport and playback, not speech quality, visual understanding or model availability.

## Free release without billing (Starter Tier)

Google's [Starter Tier](https://docs.cloud.google.com/docs/starter-tier) runs an app on Cloud Run without a payment method. Only Google AI Studio can publish to it for free. `gcloud` and the script in the next section cannot, because they need a project with billing.

The account must be a personal Google Account that has never had paid Cloud Billing and has enough activity. AI Studio shows the result under **Publish**. If it offers only **Set up billing**, the account is not eligible.

1. Push the code to a private GitHub repository.
2. In [AI Studio Build](https://ai.studio/build), select **+**, then **Import from GitHub**.
3. In **Settings > Secrets**, choose a `GEMINI_API_KEY` from a project without billing, then select **Apply changes**. The choice is not saved until you do.
4. Test the preview, then select **Publish** and **Continue with free URL**. Stop if it asks for billing.

The root [package.json](../package.json) installs, builds and starts the app and its API as one server with live Gemini answers. [metadata.json](../metadata.json) lets the preview use the microphone. Its `majorCapabilities` line tells AI Studio that the server calls Gemini. Without that line the server receives the text `MY_GEMINI_API_KEY` instead of the key, and Gemini answers "API key not valid".

After an import, AI Studio's GitHub panel may offer only a force push, which replaces the code on GitHub. Do not use it to bring changes in. Make the same change in AI Studio, or import the repository again, then select **Republish**.

The Starter Tier has no Secret Manager. AI Studio keeps the key as a server-side secret instead. It runs at most one instance, which suits the guest sessions held in memory. AI Studio may change the imported code to make it build, so review its changes and repeat the live checks on the published address.

## One-link release on Cloud Run with billing

One container serves the browser app and the API, so a single Cloud Run address opens everything. Visitors enter as guests and receive live Gemini answers. Firebase is not needed. Signing in with an account, and data kept after a visit, need the Firebase setup in the next section.

You need the Google Cloud CLI, a signed-in account and a project with billing. The Gemini key is read from `backend/.env`.

```sh
gcloud auth login
deploy/cloud-run.sh PROJECT_ID            # us-central1 unless you add another region
```

The [script](../deploy/cloud-run.sh) can be run again for each new version. It does the following.

- Puts the key in Secret Manager. Only the app's own service account can read it, and that account has no other access.
- Uploads the files allowed by [.gcloudignore](../.gcloudignore). These exclude environment files, Git history and local tools. Google Cloud Build makes the container, so Docker is not needed.
- Runs at most one instance, because guest sessions are held in memory. A restart, a new release or a quiet period ends open guest sessions. Visitors then start again.
- Sets `TRUST_PROXY_HOPS=1`, so limits count each visitor separately. This is correct only when the Cloud Run address is opened directly, without Firebase Hosting or a load balancer in front.

Undo a bad release with `gcloud run services update-traffic vaanipath --to-revisions REVISION=100`. Take the app offline with `gcloud run services delete vaanipath`.

Use a separate project for Cloud Run. Linking billing to the project that owns the Gemini key can move the key to a prepaid plan and stop it until credit is added. Set a budget alert before sharing the link.

## Hosting with Firebase accounts

1. Confirm project, regional and student-data requirements before selecting infrastructure. The checked-in [Hosting rewrite](../firebase.json) uses `vaanipath-api` in `us-central1` as a template. Use the same service name and region in Cloud Run. Route API requests before the SPA fallback. Serve only `frontend/dist`. Never serve the repository root.
2. Build a Linux amd64 container from the repository root with `docker build --platform linux/amd64 -t vaanipath-local .`. The [Dockerfile](../Dockerfile) uses glibc, prunes development dependencies, runs native PNG and WebM decoder checks, ships versioned chapter seeds and runs the server as a non-root user. Verify on Linux with `docker run --rm -p 127.0.0.1:8080:8080 vaanipath-local` and inspect `/api/health`. This unconfigured smoke test should have demo and provider flags disabled. Confirm the licensing requirements of the bundled FFmpeg distribution before redistribution.
3. Render a private copy of the [Cloud Run service template](../cloudrun.service.template.json). Substitute the approved project ID, HTTPS origin, dedicated runtime identity, immutable Linux image digest and secret version. Port 8080 matches the container and Cloud Run injects PORT. The explicit concurrency of six and 2 GiB memory are starting values requiring load tests.
4. The server gives labelled sample answers unless `AI_MODE=gemini` is set. A key alone does not enable Gemini. Replace the `SAMPLE_OR_GEMINI` placeholder in the Cloud Run template with `sample` or `gemini`; the server refuses to start until you do. Resolve the provider's age terms before choosing it. Set `GEMINI_API_KEY` from a versioned Secret Manager reference with secret access limited to the runtime identity. Verify model entitlements for `gemini-3.5-flash-lite` and `gemini-3.8-flash-tts`. Keep model overrides backend-only. Do not log headers, prompts, recordings or provider responses. Health flags describe configuration only.
5. Use `FIREBASE_USE_ADC=true` with `FIREBASE_PROJECT_ID` for the [Cloud Run service identity](https://firebase.google.com/docs/admin/setup). The identity needs access to the required Firestore data and Auth user lookups. Leave FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY unset in this mode. Local explicit credential mode remains available. Never set emulator variables in production.
6. Provision verified role and classroomId claims through trusted administration. Review and release [rules](../firebase/firestore.rules) and [indexes](../firebase/firestore.indexes.json) with the same project. Confirm indexes have finished building. Verify that students cannot read each other's records or quiz keys and that role removal immediately blocks analytics.
7. Set the four public Firebase web settings listed in [frontend/.env.example](../frontend/.env.example) at build time. Authorize the Hosting domain and intended sign-in providers. Keep VITE_API_BASE_URL empty for same-origin routing. Never put server keys in VITE variables. Rebuild and scan the actual release assets. Set FRONTEND_ORIGIN to the exact HTTPS origin without a path or trailing slash. Confirm the Hosting route can invoke Cloud Run and that every protected API still checks its own bearer. CORS is not authentication.
8. Keep ENABLE_DEMO_MODE false for production. The demo store and rate counters are local to each instance. An instance change can end a demo session. The current app deliberately does not trust arbitrary forwarded addresses. A common proxy peer can pool users into a single request quota. Validate the ingress path and implement a trusted edge quota or verified client identity strategy before public traffic. Do not set unrestricted Express trust proxy.

## Limits and outstanding release checks

- JSON is limited to 32 KiB, images to 8 MiB and 32 megapixels, and audio to 10 MiB including the decoded WAV limit. Media decoding is bounded to five seconds.
- Per-minute limits are 120 requests per connected address, ten demo logins per address and 12 demo or 30 authenticated AI requests per user. Six AI requests can run concurrently per process.
- Header and incoming request deadlines are 10 and 30 seconds. Provider calls have a 25-second deadline per pass. Photo verification and Hinglish transliteration can each use two passes. The client allows 15 seconds for auth and health, 60 seconds for other calls. [Hosting limits requests to 60 seconds](https://firebase.google.com/docs/hosting/cloud-run). Test cold starts, slow uploads and the full two-pass latency under load.
- Before approval, verify live sign-in, persistence across restarts, revocation, classroom separation, authentic textbook photos, spoken questions, answer grounding, voice playback and quiz quality in all four languages. Use consented test data. Test physical devices and production origin routing. Confirm rollback to a known revision and matching Hosting assets before any release.
