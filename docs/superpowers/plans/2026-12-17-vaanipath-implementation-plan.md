# VaaniPath Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the VaaniPath MVP (NCERT Class 7 Science – Chapter 1: Nutrition in Plants) with full 4-language support (`en`, `hi`, `hinglish`, `ta`), backend Gemini multimodal doubt solving / STT / TTS / structured quizzes, Firebase Auth + Firestore, and one-click Demo Student & Demo Teacher modes.

**Architecture:** TypeScript monorepo with `backend/` (Node.js + Express + Google GenAI SDK + Firebase Admin) and `frontend/` (React + Vite + Tailwind CSS + Lucide React + Firebase Client SDK). All secret keys and Gemini calls remain strictly on the backend, with a demo in-memory store fallback and browser `speechSynthesis` fallback when external services or voices are unavailable.

**Tech Stack:** React 18, Vite, TypeScript, Tailwind CSS, Lucide React, Node.js, Express.js, `@google/genai`, `firebase-admin`, `firebase`, `multer`, `vitest`, `@testing-library/react`, `supertest`.

**Spec:** [2026-12-17-vaanipath-design.md](../specs/2026-12-17-vaanipath-design.md)

## Global Constraints

- `PRD.md` is the source of truth; MVP scope is **NCERT Class 7 Science – Chapter 1: Nutrition in Plants**.
- **English (`en`), Hindi (`hi`), Hinglish (`hinglish`), and Tamil (`ta`)** must work across UI, voice input, text questions, AI explanations, spoken answers, and 3-question quizzes.
- All Gemini API keys and Firebase Admin secrets must stay strictly on the backend (`backend/.env`).
- Never invent textbook references; clearly communicate when information is unavailable in the uploaded page/chapter.
- Frontend theme: Navy Blue (`#0F2A4A`), Teal (`#0D9488`), Warm White (`#FAF8F5`), Soft Yellow (`#FACC15`); mobile-first, accessible (`>= 44px` tap targets, `4.5:1` contrast).
- Do not overwrite `PRD.md` or `AGENTS.md`.

## Review Focus

1. **Invalid or oversized textbook image upload** (e.g., PDF or >8 MB image): `upload.ts` must reject with HTTP `400` and a clear JSON error before calling Gemini.
2. **Hinglish & Tamil voice transcription**: `POST /api/speech/transcribe` must preserve Roman script for `hinglish` and Tamil script for `ta`, and allow editing in the UI before submission.
3. **Unavailability of textbook information**: When a question is unrelated to the uploaded page/chapter, `POST /api/doubts/solve` must return `isAvailableInText: false` and `textbookReference: null` without fabricating a reference.
4. **TTS voice unavailability**: When Gemini TTS fails or returns `fallbackRecommended: true`, `AudioPlayer` must fall back to browser `speechSynthesis` or show a clear non-blocking message without crashing.
5. **Teacher role enforcement & Demo mode**: `GET /api/teacher/analytics` must return HTTP `403` for student tokens and `200` for teacher or Demo Teacher tokens.

---

### Task 1: Backend Project Scaffold, Config & Types

**Files:**
- Create: `backend/package.json`
- Create: `backend/tsconfig.json`
- Create: `backend/.env.example`
- Create: `backend/src/types/api.ts`
- Create: `backend/src/config/env.ts`
- Create: `backend/src/routes/health.ts`
- Create: `backend/src/index.ts`
- Test: `backend/src/__tests__/health.test.ts`

**Interfaces:**
- Produces: `LanguageCode`, `UserRole`, `UserProfile`, `DoubtAnswer`, `QuestionRecord`, `QuizQuestionPublic`, `QuizQuestionFull`, `TeacherAnalytics`, `app` (Express app), `env` config object.

- [ ] **Step 1:** Initialize `backend/package.json` (Express, `@google/genai`, `firebase-admin`, `multer`, `cors`, `dotenv`, `zod`, `vitest`, `supertest`, `typescript`, `tsx`) and `tsconfig.json`.
- [ ] **Step 2:** Write failing test `backend/src/__tests__/health.test.ts` asserting `GET /api/health` returns `200` with `{ ok: true, geminiConfigured: boolean, firebaseConfigured: boolean }`.
- [ ] **Step 3:** Run `npm test` in `backend/` and verify it fails.
- [ ] **Step 4:** Implement `backend/src/types/api.ts`, `backend/src/config/env.ts`, `backend/src/routes/health.ts`, and `backend/src/index.ts`.
- [ ] **Step 5:** Run `npm test` and verify `health.test.ts` passes.

---

### Task 2: Auth Middleware, Demo Store & Firestore Service

**Files:**
- Create: `firebase/firestore.rules`
- Create: `firebase/firestore.indexes.json`
- Create: `firebase/seed/chapters.json`
- Create: `firebase/seed/demoAnalytics.json`
- Create: `backend/src/config/firebase.ts`
- Create: `backend/src/services/demoStore.ts`
- Create: `backend/src/services/firestoreService.ts`
- Create: `backend/src/middleware/auth.ts`
- Create: `backend/src/routes/auth.ts`
- Test: `backend/src/__tests__/auth.test.ts`

**Interfaces:**
- Consumes: `UserProfile`, `LanguageCode` from `types/api.ts`
- Produces: `requireAuth`, `requireTeacher`, `POST /api/auth/demo`, `GET /api/auth/me`, `PATCH /api/auth/me`, `firestoreService` methods (`getChapter`, `saveQuestion`, `getUserQuestions`, `saveQuiz`, `getQuiz`, `updateQuizScore`, `getTeacherAnalytics`).

- [ ] **Step 1:** Write failing tests in `backend/src/__tests__/auth.test.ts`:
  - `POST /api/auth/demo` with `{ role: 'student' }` returns `200` and a demo token.
  - `GET /api/auth/me` without token returns `401`.
  - `PATCH /api/auth/me` updates `preferredLanguage` to `'ta'` and persists it.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `firebase/seed/*`, `firebase/firestore.rules`, `demoStore.ts`, `firestoreService.ts`, `middleware/auth.ts`, and `routes/auth.ts`.
- [ ] **Step 4:** Run `npm test` and verify `auth.test.ts` passes.

---

### Task 3: Gemini Service, Multilingual Prompts & Doubt Solver API

**Files:**
- Create: `backend/src/config/gemini.ts`
- Create: `backend/src/middleware/upload.ts`
- Create: `backend/src/middleware/errorHandler.ts`
- Create: `backend/src/prompts/doubtSolver.ts`
- Create: `backend/src/prompts/speechToText.ts`
- Create: `backend/src/prompts/quizGenerator.ts`
- Create: `backend/src/services/geminiService.ts`
- Create: `backend/src/routes/doubts.ts`
- Create: `backend/src/routes/speech.ts`
- Create: `backend/src/routes/tts.ts`
- Test: `backend/src/__tests__/doubts.test.ts`
- Test: `backend/src/__tests__/speechAndTts.test.ts`

**Interfaces:**
- Consumes: `requireAuth`, `firestoreService`, `LanguageCode`
- Produces: `POST /api/doubts/solve`, `GET /api/doubts/history`, `POST /api/speech/transcribe`, `POST /api/tts`.

- [ ] **Step 1:** Write failing tests in `doubts.test.ts` and `speechAndTts.test.ts` (mocking Gemini client):
  - Rejects non-image MIME types (`application/pdf`) on `/api/doubts/solve` with `400`.
  - Returns grounded `DoubtAnswer` in `en`, `hi`, `hinglish`, and `ta` and saves to `firestoreService`.
  - Returns `isAvailableInText: false` and `textbookReference: null` when off-topic.
  - `/api/speech/transcribe` returns `{ transcript, language }`.
  - `/api/tts` returns `{ audioBase64, mimeType, fallbackRecommended }`, gracefully setting `fallbackRecommended: true` on TTS error.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `upload.ts`, `errorHandler.ts`, `prompts/*`, `geminiService.ts`, and `routes/{doubts,speech,tts}.ts`.
- [ ] **Step 4:** Run `npm test` and verify all backend doubt, speech, and TTS tests pass.

---

### Task 4: Quick Quiz & Teacher Analytics APIs

**Files:**
- Create: `backend/src/routes/quizzes.ts`
- Create: `backend/src/routes/teacher.ts`
- Test: `backend/src/__tests__/quizzesAndTeacher.test.ts`

**Interfaces:**
- Consumes: `geminiService.generateQuiz`, `firestoreService`, `requireAuth`, `requireTeacher`
- Produces: `POST /api/quizzes/generate`, `POST /api/quizzes/:quizId/submit`, `GET /api/teacher/analytics`.

- [ ] **Step 1:** Write failing tests in `quizzesAndTeacher.test.ts`:
  - `POST /api/quizzes/generate` returns 3 MCQs with 4 options each in the requested language.
  - `POST /api/quizzes/:quizId/submit` evaluates answers, computes score `0..3`, and returns per-question explanations.
  - `GET /api/teacher/analytics` returns `403` for student token and `200` with aggregated analytics for teacher token.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `routes/quizzes.ts` and `routes/teacher.ts` and mount all routes in `backend/src/index.ts`.
- [ ] **Step 4:** Run full backend test suite (`npm test` + `npm run typecheck`) and verify all pass.

---

### Task 5: Frontend Scaffold, Theme, Fonts & 4-Language i18n

**Files:**
- Create: `frontend/package.json`
- Create: `frontend/tsconfig.json`
- Create: `frontend/vite.config.ts`
- Create: `frontend/index.html`
- Create: `frontend/.env.example`
- Create: `frontend/src/index.css`
- Create: `frontend/src/types/index.ts`
- Create: `frontend/src/i18n/index.ts`
- Create: `frontend/src/i18n/en.json`
- Create: `frontend/src/i18n/hi.json`
- Create: `frontend/src/i18n/hinglish.json`
- Create: `frontend/src/i18n/ta.json`
- Create: `frontend/src/context/LanguageContext.tsx`
- Create: `frontend/src/components/common/LanguageSelector.tsx`
- Test: `frontend/src/__tests__/i18n.test.tsx`

**Interfaces:**
- Produces: `LanguageCode`, `useLanguage()`, `LanguageSelector`, Tailwind theme tokens (`--color-navy`, `--color-teal`, `--color-warm-white`, `--color-soft-yellow`).

- [ ] **Step 1:** Initialize Vite + React + TypeScript + Tailwind CSS + Lucide React + React Router + Vitest + Testing Library in `frontend/`.
- [ ] **Step 2:** Configure `index.html` with `Plus Jakarta Sans`, `Noto Sans Devanagari`, and `Noto Sans Tamil` fonts, and `index.css` with PRD design tokens.
- [ ] **Step 3:** Write failing test `frontend/src/__tests__/i18n.test.tsx` verifying all 4 translation files (`en`, `hi`, `hinglish`, `ta`) have identical key sets and `LanguageSelector` switches active UI text immediately.
- [ ] **Step 4:** Implement `i18n/*`, `LanguageContext.tsx`, and `LanguageSelector.tsx`.
- [ ] **Step 5:** Run `npm test` in `frontend/` and verify `i18n.test.tsx` passes.

---

### Task 6: Auth Context, API Client, Layout & Landing/Auth Pages

**Files:**
- Create: `frontend/src/config/firebase.ts`
- Create: `frontend/src/services/apiClient.ts`
- Create: `frontend/src/context/AuthContext.tsx`
- Create: `frontend/src/components/layout/Navbar.tsx`
- Create: `frontend/src/components/layout/PageShell.tsx`
- Create: `frontend/src/components/common/LoadingSpinner.tsx`
- Create: `frontend/src/pages/LandingPage.tsx`
- Create: `frontend/src/pages/AuthPage.tsx`
- Test: `frontend/src/__tests__/authPage.test.tsx`

**Interfaces:**
- Consumes: `useLanguage()`, `LanguageSelector`
- Produces: `useAuth()`, `apiClient`, `Navbar`, `PageShell`, `LandingPage`, `AuthPage`.

- [ ] **Step 1:** Write failing test `authPage.test.tsx` verifying Demo Student and Demo Teacher buttons trigger `POST /api/auth/demo` and navigate appropriately, and all labels render in `en`, `hi`, `hinglish`, `ta`.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `config/firebase.ts`, `apiClient.ts`, `AuthContext.tsx`, `Navbar.tsx`, `PageShell.tsx`, `LandingPage.tsx`, and `AuthPage.tsx`.
- [ ] **Step 4:** Run `npm test` and verify `authPage.test.tsx` passes.

---

### Task 7: Doubt Solver (Image Upload + Voice Recorder), AI Answer & Audio Player

**Files:**
- Create: `frontend/src/services/speechFallback.ts`
- Create: `frontend/src/components/common/AudioPlayer.tsx`
- Create: `frontend/src/components/doubt/ImageUploader.tsx`
- Create: `frontend/src/components/doubt/VoiceRecorder.tsx`
- Create: `frontend/src/pages/StudentDashboard.tsx`
- Create: `frontend/src/pages/DoubtSolverPage.tsx`
- Create: `frontend/src/pages/AnswerPage.tsx`
- Test: `frontend/src/__tests__/doubtFlow.test.tsx`

**Interfaces:**
- Consumes: `apiClient`, `useAuth()`, `useLanguage()`
- Produces: `ImageUploader`, `VoiceRecorder`, `AudioPlayer`, `StudentDashboard`, `DoubtSolverPage`, `AnswerPage`.

- [ ] **Step 1:** Write failing test `doubtFlow.test.tsx` verifying:
  - File type validation rejects invalid files in `ImageUploader`.
  - Voice transcript populates an editable textarea before submission.
  - `AnswerPage` displays direct answer, step-by-step explanation, concepts, textbook reference, and falls back to `speechFallback` when `fallbackRecommended: true`.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `speechFallback.ts`, `AudioPlayer.tsx`, `ImageUploader.tsx`, `VoiceRecorder.tsx`, `StudentDashboard.tsx`, `DoubtSolverPage.tsx`, and `AnswerPage.tsx`.
- [ ] **Step 4:** Run `npm test` and verify `doubtFlow.test.tsx` passes.

---

### Task 8: Quiz Page, Teacher Dashboard & App Routing

**Files:**
- Create: `frontend/src/pages/QuizPage.tsx`
- Create: `frontend/src/pages/TeacherDashboard.tsx`
- Create: `frontend/src/App.tsx`
- Create: `frontend/src/main.tsx`
- Test: `frontend/src/__tests__/quizAndTeacher.test.tsx`

**Interfaces:**
- Consumes: `apiClient`, `useAuth()`, `useLanguage()`, all page components
- Produces: Complete routed `App.tsx` with role-guarded `/teacher` route.

- [ ] **Step 1:** Write failing test `quizAndTeacher.test.tsx` verifying:
  - `QuizPage` renders 3 MCQs with 4 options each, submits answers, and displays score + explanations.
  - `TeacherDashboard` renders total questions, top doubts, chapter distribution, misunderstood concepts, and recent questions.
- [ ] **Step 2:** Run `npm test` and verify failure.
- [ ] **Step 3:** Implement `QuizPage.tsx`, `TeacherDashboard.tsx`, `App.tsx`, and `main.tsx`.
- [ ] **Step 4:** Run `npm test` and verify `quizAndTeacher.test.tsx` passes.

---

### Task 9: End-to-End Verification & Pre-Delivery Checks

- [ ] **Step 1:** Run backend typecheck & tests: `cd backend && npm run typecheck && npm test`
- [ ] **Step 2:** Run frontend typecheck, tests & production build: `cd frontend && npm run typecheck && npm test && npm run build`
- [ ] **Step 3:** Verify no Gemini API keys or Firebase Admin secrets appear in `frontend/` (`rg` check).
- [ ] **Step 4:** Start backend and frontend locally, verify `/api/health`, Demo Student flow across `en`, `hi`, `hinglish`, `ta` (image upload, voice/text doubt, answer + audio player, 3-question quiz), and Demo Teacher dashboard at mobile (`375px`) and desktop (`1440px`) viewports.
