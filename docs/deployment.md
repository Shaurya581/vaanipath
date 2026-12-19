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

## Hosting and Cloud Run

1. Confirm project, regional and student-data requirements before selecting infrastructure. The checked-in [Hosting rewrite](../firebase.json) uses `vaanipath-api` in `us-central1` as a template. Use the same service name and region in Cloud Run. Route API requests before the SPA fallback. Serve only `frontend/dist`. Never serve the repository root.
2. Build a Linux amd64 container from the repository root with `docker build --platform linux/amd64 -t vaanipath-local .`. The [Dockerfile](../Dockerfile) uses glibc, prunes development dependencies, runs native PNG and WebM decoder checks, ships versioned chapter seeds and runs the server as a non-root user. Verify on Linux with `docker run --rm -p 127.0.0.1:8080:8080 vaanipath-local` and inspect `/api/health`. This unconfigured smoke test should have demo and provider flags disabled. Confirm the licensing requirements of the bundled FFmpeg distribution before redistribution.
3. Render a private copy of the [Cloud Run service template](../cloudrun.service.template.json). Substitute the approved project ID, HTTPS origin, dedicated runtime identity, immutable Linux image digest and secret version. Port 8080 matches the container and Cloud Run injects PORT. The explicit concurrency of six and 2 GiB memory are starting values requiring load tests.
4. The server gives labelled sample answers unless `AI_MODE=gemini` is set. A key alone does not enable Gemini. Resolve the provider's age terms before choosing it. Set `GEMINI_API_KEY` from a versioned Secret Manager reference with secret access limited to the runtime identity. Verify model entitlements for `gemini-3.5-flash-lite` and `gemini-3.8-flash-tts`. Keep model overrides backend-only. Do not log headers, prompts, recordings or provider responses. Health flags describe configuration only.
5. Use `FIREBASE_USE_ADC=true` with `FIREBASE_PROJECT_ID` for the [Cloud Run service identity](https://firebase.google.com/docs/admin/setup). The identity needs access to the required Firestore data and Auth user lookups. Leave FIREBASE_CLIENT_EMAIL and FIREBASE_PRIVATE_KEY unset in this mode. Local explicit credential mode remains available. Never set emulator variables in production.
6. Provision verified role and classroomId claims through trusted administration. Review and release [rules](../firebase/firestore.rules) and [indexes](../firebase/firestore.indexes.json) with the same project. Confirm indexes have finished building. Verify that students cannot read each other's records or quiz keys and that role removal immediately blocks analytics.
7. Set the four public Firebase web settings listed in [frontend/.env.example](../frontend/.env.example) at build time. Authorize the Hosting domain and intended sign-in providers. Keep VITE_API_BASE_URL empty for same-origin routing. Never put server keys in VITE variables. Rebuild and scan the actual release assets. Set FRONTEND_ORIGIN to the exact HTTPS origin without a path or trailing slash. Confirm the Hosting route can invoke Cloud Run and that every protected API still checks its own bearer. CORS is not authentication.
8. Keep ENABLE_DEMO_MODE false for production. The demo store and rate counters are local to each instance. An instance change can end a demo session. The current app deliberately does not trust arbitrary forwarded addresses. A common proxy peer can pool users into a single request quota. Validate the ingress path and implement a trusted edge quota or verified client identity strategy before public traffic. Do not set unrestricted Express trust proxy.

## Limits and outstanding release checks

- JSON is limited to 32 KiB, images to 8 MiB and 32 megapixels, and audio to 10 MiB including the decoded WAV limit. Media decoding is bounded to five seconds.
- Per-minute limits are 120 requests per connected address, ten demo logins per address and 12 demo or 30 authenticated AI requests per user. Six AI requests can run concurrently per process.
- Header and incoming request deadlines are 10 and 30 seconds. Provider calls have a 25-second deadline per pass. Photo verification and Hinglish transliteration can each use two passes. The client allows 15 seconds for auth and health, 60 seconds for other calls. [Hosting limits requests to 60 seconds](https://firebase.google.com/docs/hosting/cloud-run). Test cold starts, slow uploads and the full two-pass latency under load.
- Before approval, verify live sign-in, persistence across restarts, revocation, classroom separation, authentic textbook photos, spoken questions, answer grounding, voice playback and quiz quality in all four languages. Use consented test data. Test physical devices and production origin routing. Confirm rollback to a known revision and matching Hosting assets before any release.
