# Verification Journal

## Microphone and Gemini integration check — 2026-12-18

- Chrome against the existing local VaaniPath app captured a live microphone recording. The input meter reported nonzero levels; Stop produced a local WebM preview. Starting playback changed the browser audio control to Pause and advanced its playback position.
- Stopping left the preview available with separate Transcribe and Discard controls. The frontend component test asserts the transcription API is not called on Stop, and the browser upload was initiated only by clicking Transcribe.
- Clicking Transcribe reached the local backend and displayed its `AI_NOT_CONFIGURED` response. Retry repeated that response while retaining the clip; Discard returned the recorder to idle. A second recording using an explicitly selected input also showed a nonzero meter and produced a preview.
- Backend silence validation is covered by `speechAndTts.test.ts`: a silent WAV returns 422 / `NO_AUDIO` without calling the transcription service. Frontend tests cover permission denial, missing/unreadable devices, microphone selection, preview, explicit submission, retry, and local discard.
- Frontend tests: 78 passed. Backend tests: 189 passed, 1 skipped. Frontend typecheck and production build passed; backend typecheck and build passed. Frontend build emitted existing dependency annotation and chunk-size warnings.
- Live health response reported Gemini and Firebase unconfigured with demo mode enabled. Gemini transport tests use a stubbed provider fetch and passed in the backend suite; a real Gemini request could not be made because `backend/.env` has no Gemini API key. `.env` was left unchanged.
- No recording content, transcript, or device identifiers were recorded in this journal.
