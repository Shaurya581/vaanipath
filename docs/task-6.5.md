# VaaniPath Task 6.5

Security, integration and frontend stabilization against the independent review of December 17, 2026. Scope ends at Task 6.5. The repository started without Git history. The local baseline is `7aa5a4c`. The baseline added the root `.gitignore` to keep credentials, dependencies, builds and local skills out of Git.

## Finding status

“Fixed locally” means the reported failure was addressed and checked on this machine. “Partial” identifies open verification or implementation limits. No production service or rules were changed.

| Audit finding | Status and evidence |
| --- | --- |
| P0-01 Demo sessions | Fixed locally. Each login receives 32 random bytes as a bearer and a separate random user ID. One-hour expiry and logout remove the user's profile, questions and quizzes. Only explicit demo calls can access the in-memory records. |
| P0-02 Concurrent scoring | Fixed locally. The demo store has a synchronous check and write. A Firestore transaction checks ownership and prior score before committing. Both concurrency tests produced one success and one conflict. |
| P0-03 Teacher privacy | Fixed locally. Demo teachers see only the initial seed. Real analytics use a matching classroom assignment, projected fields and a fixed vocabulary. Legacy sample and recent-question fields contain topic labels. No student-authored text or arbitrary model strings appear there. |
| P1-01 Firebase authorization | Fixed locally. The backend checks revocation and current account status and compares signed role and classroom claims with the Admin record. Legacy profile fields cannot grant privileges or redirect writes. Rules block direct profile writes and quiz access. Live Auth is unverified. |
| P1-02 Cached routes | Fixed locally. Legacy profile caches are removed. The guard waits for server verification of restored credentials and roles. |
| P1-03 Credential lifecycle | Fixed locally. Firebase supplies a fresh token on demand. Demo credentials use tab storage. Tests cover sign-out, expiry, refresh rejection, switching modes, stale sign-ins and late responses. Firebase logout signs out this client. Administrative revocation is a separate operation. |
| P1-04 Gemini migration | Partial. Updated defaults using Google's [model schedule](https://ai.google.dev/gemini-api/docs/deprecations) and [speech guide](https://ai.google.dev/gemini-api/docs/speech-generation). The real SDK constructed requests for `gemini-3.5-flash-lite` and `gemini-3.8-flash-tts` on v1beta. HTTP responses were simulated. Live acceptance, cost and latency remain unverified. |
| P1-05 Grounding | Partial. Require an exact section, a contiguous passage of at least four words in that section, and a separate transcription check for uploaded photo evidence. Missing evidence produces a localized unavailable answer. Matching words cannot prove factual entailment or OCR accuracy. |
| P1-06 Source accuracy | Partial. Pinned both modes to the versioned chapter. Corrected 1.4 and 1.5 using a [government-hosted textbook reproduction](https://cse.ap.gov.in/downloadBooks/Science%20Books/7_Science_SEM-1_Textbook.pdf/7#page=24). This is a curated summary. Confirmation against the intended NCERT edition remains open. The app constructs section references only. |
| P1-07 Media | Fixed locally. Sharp decodes JPEG and PNG. A constrained FFmpeg subprocess decodes supported audio into bounded mono WAV. Real fixtures, truncation, mismatches, corrupt streams, multipart limits and exact sizes are covered. |
| P1-08 Abuse controls | Fixed locally. Body and upload limits, per-address and per-user quotas, a concurrent request cap, socket limits, media deadlines, 25-second provider deadlines and client cancellation are in place. Limits are process-local. |
| P1-09 STT | Fixed locally. Hinglish preserves Latin content and transliterates Hindi spans one for one. Incomplete or malformed speech responses fail explicitly. Script checks allow scientific terms alongside Tamil or Hindi. Recognition quality needs live recordings. |
| P1-10 TTS | Fixed locally. Separate pronunciation instructions, validated WAV and PCM metadata, WAV wrapping and explicit fallback signaling were checked. Provider voices and pronunciation are unverified. |
| P1-11 Quiz semantics | Fixed locally for structural and evidence defects. The backend checks three distinct questions, four distinct nonblank options, explanations, source quotations, script and common answer markers. It assigns safe IDs and withholds the key until submission. Factual correctness and subtle clues still require evaluation. |
| P1-12 Analytics | Fixed locally. Counts include all assigned records. The emulator test counted 101 items and excluded a different classroom. Mistakes derive from wrong answers. Unknown terms remain unclassified or use a general topic. Seed-only demos have no invented quiz mistakes. |
| P1-13 API contract | Fixed locally. Standard status codes, sanitized errors, response schemas, and a loopback frontend-to-Express test cover authentication, media, doubts, scoring and analytics. |
| P1-14 Localization | Fixed locally. All four dictionaries contain matching nonempty keys. Errors retranslate when language changes. Verified preferences load on login and profile writes are serialized. |
| P2-01 Overflow | Fixed on the tested pages and sizes. Checked English, Hindi, Hinglish and Tamil at 320, 375, 768, 1024 and 1440 pixels in Chrome. |
| P2-02 Touch targets | Fixed on the tested pages. No visible button or link measured below 44 pixels in either dimension. |
| P2-03 Contrast | Fixed for identified colors. The mobile language label went from 1.91 to 14.48 against navy. This is not a full WCAG certification. |
| P2-04 Dependencies and theme | Fixed locally. Matched Express and Multer types to runtime major versions, updated Firebase and validation packages, declared Node requirements, used theme colors and excluded test output from production. |
| P2-05 Regression coverage | Fixed locally. Added credential, concurrency, privacy, malformed media, SDK transport, contract, localization and navigation checks. |

## Verification and deployment notes

- Node 24.14.1 on macOS ARM64. Install both package trees with `npm ci` before testing the cross-project contract. Keep optional native dependencies and package `firebase/seed` beside `backend` in production. Confirm the target OS can load Sharp and run the pinned FFmpeg binary.
- Ran 165 backend tests in 14 files and 39 frontend tests in four files, all passing. Both `npm run typecheck` and both `npm run build` commands succeeded. Vite discarded two unrecognized annotation comments in Zod. Both `npm audit --omit=dev` runs returned zero known vulnerabilities.
- The Firestore Emulator ran with project `demo-vaanipath` and `firebase/firestore.rules`. With the emulator listening on loopback, use `FIRESTORE_EMULATOR_HOST=127.0.0.1:8815 npm test` from backend and `FIRESTORE_EMULATOR_HOST=127.0.0.1:8815 node firebase/check-rules.mjs` from the root. The transaction test skips without a local emulator. All seven additional rules checks passed using simulated identities.
- Chrome used the production assets with the compiled local backend in demo mode. External page requests were blocked. Checked landing and auth layouts, anonymous and student redirects, forged legacy storage, teacher login, verified reload and successful logout. Remote fonts, physical devices and live sign-in were outside this check.
- Provision a trusted Admin `classroomId` claim for each real student and teacher. Teachers also require `role=teacher`. Assignments must match current and signed claims. Unassigned and historical unscoped records are excluded. Deploy the rules and indexes separately. Confirm live token refresh, role changes and revocation with isolated test accounts.
- Demo sessions disappear at restart. Multiple replicas require shared session and quota state or suitable routing. Classroom analytics currently read all assigned projections and scale with classroom history.
- No live Firebase Auth, cloud Firestore or Gemini credentials were used. Verify all four languages, available model versions, returned speech formats, factual grounding and quiz accuracy before a readiness decision. Existing environment overrides must be updated to use the new defaults.

## Changed files (84)

### backend

- [`backend/.env.example`](../backend/.env.example)
- [`backend/integration/contracts.test.ts`](../backend/integration/contracts.test.ts)
- [`backend/package-lock.json`](../backend/package-lock.json)
- [`backend/package.json`](../backend/package.json)
- [`backend/src/__tests__/auth.test.ts`](../backend/src/__tests__/auth.test.ts)
- [`backend/src/__tests__/doubts.test.ts`](../backend/src/__tests__/doubts.test.ts)
- [`backend/src/__tests__/firebaseAuth.test.ts`](../backend/src/__tests__/firebaseAuth.test.ts)
- [`backend/src/__tests__/firestore.integration.test.ts`](../backend/src/__tests__/firestore.integration.test.ts)
- [`backend/src/__tests__/fixtures/page.jpg`](../backend/src/__tests__/fixtures/page.jpg)
- [`backend/src/__tests__/fixtures/page.png`](../backend/src/__tests__/fixtures/page.png)
- [`backend/src/__tests__/fixtures/tone.mp3`](../backend/src/__tests__/fixtures/tone.mp3)
- [`backend/src/__tests__/fixtures/tone.mp4`](../backend/src/__tests__/fixtures/tone.mp4)
- [`backend/src/__tests__/fixtures/tone.ogg`](../backend/src/__tests__/fixtures/tone.ogg)
- [`backend/src/__tests__/fixtures/tone.wav`](../backend/src/__tests__/fixtures/tone.wav)
- [`backend/src/__tests__/fixtures/tone.webm`](../backend/src/__tests__/fixtures/tone.webm)
- [`backend/src/__tests__/geminiSeed.test.ts`](../backend/src/__tests__/geminiSeed.test.ts)
- [`backend/src/__tests__/geminiTransport.test.ts`](../backend/src/__tests__/geminiTransport.test.ts)
- [`backend/src/__tests__/limits.test.ts`](../backend/src/__tests__/limits.test.ts)
- [`backend/src/__tests__/media.test.ts`](../backend/src/__tests__/media.test.ts)
- [`backend/src/__tests__/quizzesAndTeacher.test.ts`](../backend/src/__tests__/quizzesAndTeacher.test.ts)
- [`backend/src/__tests__/security.test.ts`](../backend/src/__tests__/security.test.ts)
- [`backend/src/__tests__/sessionHelper.ts`](../backend/src/__tests__/sessionHelper.ts)
- [`backend/src/__tests__/sessions.test.ts`](../backend/src/__tests__/sessions.test.ts)
- [`backend/src/__tests__/speechAndTts.test.ts`](../backend/src/__tests__/speechAndTts.test.ts)
- [`backend/src/config/env.ts`](../backend/src/config/env.ts)
- [`backend/src/config/gemini.ts`](../backend/src/config/gemini.ts)
- [`backend/src/index.ts`](../backend/src/index.ts)
- [`backend/src/middleware/auth.ts`](../backend/src/middleware/auth.ts)
- [`backend/src/middleware/errorHandler.ts`](../backend/src/middleware/errorHandler.ts)
- [`backend/src/middleware/limits.ts`](../backend/src/middleware/limits.ts)
- [`backend/src/middleware/upload.ts`](../backend/src/middleware/upload.ts)
- [`backend/src/prompts/doubtSolver.ts`](../backend/src/prompts/doubtSolver.ts)
- [`backend/src/prompts/quizGenerator.ts`](../backend/src/prompts/quizGenerator.ts)
- [`backend/src/prompts/speechToText.ts`](../backend/src/prompts/speechToText.ts)
- [`backend/src/prompts/textToSpeech.ts`](../backend/src/prompts/textToSpeech.ts)
- [`backend/src/routes/auth.ts`](../backend/src/routes/auth.ts)
- [`backend/src/routes/doubts.ts`](../backend/src/routes/doubts.ts)
- [`backend/src/routes/quizzes.ts`](../backend/src/routes/quizzes.ts)
- [`backend/src/routes/speech.ts`](../backend/src/routes/speech.ts)
- [`backend/src/routes/teacher.ts`](../backend/src/routes/teacher.ts)
- [`backend/src/routes/tts.ts`](../backend/src/routes/tts.ts)
- [`backend/src/services/analytics.ts`](../backend/src/services/analytics.ts)
- [`backend/src/services/decodeRecording.ts`](../backend/src/services/decodeRecording.ts)
- [`backend/src/services/demoSessions.ts`](../backend/src/services/demoSessions.ts)
- [`backend/src/services/firestoreService.ts`](../backend/src/services/firestoreService.ts)
- [`backend/src/services/geminiService.ts`](../backend/src/services/geminiService.ts)
- [`backend/src/services/pcmToWav.ts`](../backend/src/services/pcmToWav.ts)
- [`backend/src/services/quizScoring.ts`](../backend/src/services/quizScoring.ts)
- [`backend/src/services/referenceValidator.ts`](../backend/src/services/referenceValidator.ts)
- [`backend/src/types/api.ts`](../backend/src/types/api.ts)
- [`backend/tsconfig.build.json`](../backend/tsconfig.build.json)
- [`backend/tsconfig.integration.json`](../backend/tsconfig.integration.json)

### docs

- [`docs/task-6.5.md`](../docs/task-6.5.md)

### firebase

- [`firebase/check-rules.mjs`](../firebase/check-rules.mjs)
- [`firebase/firestore.rules`](../firebase/firestore.rules)
- [`firebase/seed/chapters.json`](../firebase/seed/chapters.json)
- [`firebase/seed/demoAnalytics.json`](../firebase/seed/demoAnalytics.json)

### frontend

- [`frontend/index.html`](../frontend/index.html)
- [`frontend/package-lock.json`](../frontend/package-lock.json)
- [`frontend/package.json`](../frontend/package.json)
- [`frontend/src/App.tsx`](../frontend/src/App.tsx)
- [`frontend/src/__tests__/apiClient.test.ts`](../frontend/src/__tests__/apiClient.test.ts)
- [`frontend/src/__tests__/authPage.test.tsx`](../frontend/src/__tests__/authPage.test.tsx)
- [`frontend/src/__tests__/i18n.test.tsx`](../frontend/src/__tests__/i18n.test.tsx)
- [`frontend/src/__tests__/session.test.tsx`](../frontend/src/__tests__/session.test.tsx)
- [`frontend/src/components/auth/ProtectedRoute.tsx`](../frontend/src/components/auth/ProtectedRoute.tsx)
- [`frontend/src/components/common/LanguageSelector.tsx`](../frontend/src/components/common/LanguageSelector.tsx)
- [`frontend/src/components/common/LoadingSpinner.tsx`](../frontend/src/components/common/LoadingSpinner.tsx)
- [`frontend/src/components/layout/Navbar.tsx`](../frontend/src/components/layout/Navbar.tsx)
- [`frontend/src/components/layout/PageShell.tsx`](../frontend/src/components/layout/PageShell.tsx)
- [`frontend/src/context/AuthContext.tsx`](../frontend/src/context/AuthContext.tsx)
- [`frontend/src/context/LanguageContext.tsx`](../frontend/src/context/LanguageContext.tsx)
- [`frontend/src/i18n/en.json`](../frontend/src/i18n/en.json)
- [`frontend/src/i18n/hi.json`](../frontend/src/i18n/hi.json)
- [`frontend/src/i18n/hinglish.json`](../frontend/src/i18n/hinglish.json)
- [`frontend/src/i18n/ta.json`](../frontend/src/i18n/ta.json)
- [`frontend/src/index.css`](../frontend/src/index.css)
- [`frontend/src/pages/AuthPage.tsx`](../frontend/src/pages/AuthPage.tsx)
- [`frontend/src/pages/LandingPage.tsx`](../frontend/src/pages/LandingPage.tsx)
- [`frontend/src/services/apiClient.ts`](../frontend/src/services/apiClient.ts)
- [`frontend/src/services/request.ts`](../frontend/src/services/request.ts)
- [`frontend/src/services/session.ts`](../frontend/src/services/session.ts)
- [`frontend/src/test/authFixtures.ts`](../frontend/src/test/authFixtures.ts)
- [`frontend/src/types/index.ts`](../frontend/src/types/index.ts)
