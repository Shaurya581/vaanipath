# VaaniPath — Technical Design Document

**Date:** 2026-12-17  
**Status:** Proposed (Awaiting Approval)  
**Source of Truth:** [PRD.md](../../../PRD.md)  
**Agent Rules:** [AGENTS.md](../../../AGENTS.md)

---

## 1. Intent & Why

VaaniPath is a voice-first, multilingual AI study assistant for Classes 6–10 students (MVP: *NCERT Class 7 Science – Chapter 1: Nutrition in Plants*). Students studying in English-medium schools often understand concepts better in Hindi, Hinglish, or Tamil, lack a tutor at home, or struggle to type English queries. VaaniPath lets them photograph a textbook page, ask doubts via voice or text, receive textbook-grounded explanations in their preferred language, listen to spoken answers, practice with a 3-question quiz, and surface common class doubts to teachers.

## 2. Goals, Non-Goals & Anti-Goals

**Goals:**
- End-to-end support for **English (`en`)**, **Hindi (`hi`)**, **Hinglish (`hinglish`)**, and **Tamil (`ta`)** across UI, voice input (STT), text questions, AI explanations, spoken answers (TTS), and 3-question quizzes.
- Strict textbook grounding: prioritize the uploaded textbook image and chapter context; never invent page/paragraph references; clearly state when information is unavailable.
- Real Google Gemini API (multimodal image + audio + structured JSON + TTS) and Firebase (Auth + Cloud Firestore) on the backend, with graceful fallbacks (browser `speechSynthesis` if TTS audio is unavailable; one-click Demo Student / Demo Teacher modes for instant evaluation).
- Mobile-first, accessible UI matching `PRD.md` colors (Navy Blue, Teal, Warm White, Soft Yellow) and `ui-ux-pro-max` flat, high-contrast design principles.

**Non-Goals (MVP):**
- Real-time bidirectional Gemini Live WebSocket streaming (listed under PRD Section 14 Future Enhancements).
- Multi-chapter upload/management by teachers or offline PWA sync.
- Parent progress reports.

**Anti-Goals:**
- Exposing Gemini API keys or Firebase Admin credentials in frontend code.
- Allowing generic, ungrounded AI answers that invent textbook references.
- Breaking or omitting any of the 4 required languages in any user-facing module.

## 3. Selected Approach (Option 1)

We evaluated two approaches:
1. **Option 1 (Selected): Real Gemini + Firebase with graceful fallbacks** — Browser `MediaRecorder` sends audio to backend Gemini multimodal STT (accurate for code-switched Hinglish and Tamil across all browsers); backend Gemini multimodal solves textbook image doubts with structured JSON; backend Gemini TTS generates spoken audio with browser `speechSynthesis` fallback; Firebase Auth + Firestore persist data, paired with one-click Demo Student and Demo Teacher modes.
2. **Option 2 (Rejected): Browser-only Web Speech API + LocalStorage** — Zero backend keys needed, but browser Web Speech API fails on code-switched Hinglish and has inconsistent Tamil support on iOS/Firefox, and data wouldn't persist in Firestore.

## 4. Folder Structure

```text
VaaniPath/
├── PRD.md
├── AGENTS.md
├── docs/
│   └── superpowers/
│       ├── specs/
│       │   └── 2026-12-17-vaanipath-design.md
│       └── plans/
│           └── 2026-12-17-vaanipath-implementation-plan.md
├── firebase/
│   ├── firestore.rules
│   ├── firestore.indexes.json
│   └── seed/
│       ├── chapters.json              # NCERT Class 7 Science Ch. 1 grounding data
│       └── demoAnalytics.json         # Anonymised demo doubts for Teacher Dashboard
├── backend/
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── src/
│       ├── index.ts                   # Express app entry & server startup
│       ├── config/
│       │   ├── env.ts                 # Validated environment variables
│       │   ├── firebase.ts            # Firebase Admin SDK initialization (with demo-safe guard)
│       │   └── gemini.ts              # Google GenAI SDK client
│       ├── types/
│       │   └── api.ts                 # Shared request/response & domain types
│       ├── middleware/
│       │   ├── auth.ts                # Firebase ID token + Demo token verification
│       │   ├── upload.ts              # Multer validation (JPG/JPEG/PNG, audio, size limits)
│       │   └── errorHandler.ts        # Uniform JSON error responses
│       ├── prompts/
│       │   ├── doubtSolver.ts         # Grounded 4-language doubt-solving prompt & schema
│       │   ├── speechToText.ts        # Multilingual & Hinglish-aware transcription prompt
│       │   └── quizGenerator.ts       # 3-MCQ structured JSON prompt in 4 languages
│       ├── services/
│       │   ├── geminiService.ts       # Multimodal doubt solving, STT, TTS, quiz generation
│       │   ├── firestoreService.ts    # Users, chapters, questions, quizzes, analytics CRUD
│       │   └── demoStore.ts           # In-memory fallback store when Firebase is unconfigured
│       ├── routes/
│       │   ├── health.ts              # GET /api/health
│       │   ├── auth.ts                # POST /api/auth/demo, GET/PATCH /api/auth/me
│       │   ├── speech.ts              # POST /api/speech/transcribe
│       │   ├── doubts.ts              # POST /api/doubts/solve, GET /api/doubts/history
│       │   ├── tts.ts                 # POST /api/tts
│       │   ├── quizzes.ts             # POST /api/quizzes/generate, POST /api/quizzes/:id/submit
│       │   └── teacher.ts             # GET /api/teacher/analytics
│       └── __tests__/                 # Vitest unit & integration tests
└── frontend/
    ├── package.json
    ├── tsconfig.json
    ├── vite.config.ts
    ├── index.html                     # Google Fonts: Plus Jakarta Sans, Noto Sans Devanagari, Noto Sans Tamil
    ├── .env.example
    └── src/
        ├── main.tsx
        ├── App.tsx                    # Router + AuthProvider + LanguageProvider
        ├── types/
        │   └── index.ts               # Frontend domain & API types
        ├── config/
        │   └── firebase.ts            # Firebase Client SDK (public web config only)
        ├── i18n/
        │   ├── index.ts               # LanguageCode ('en'|'hi'|'hinglish'|'ta'), translator hook
        │   ├── en.json
        │   ├── hi.json
        │   ├── hinglish.json
        │   └── ta.json
        ├── context/
        │   ├── LanguageContext.tsx     # Global language state + localStorage + backend sync
        │   └── AuthContext.tsx        # Firebase Auth + Demo Student / Demo Teacher session
        ├── services/
        │   ├── apiClient.ts           # Typed fetch wrapper attaching auth token
        │   └── speechFallback.ts      # Browser Web SpeechSynthesis fallback for TTS
        ├── components/
        │   ├── layout/
        │   │   ├── Navbar.tsx         # Navy Blue header, nav links, LanguageSelector, user badge
        │   │   └── PageShell.tsx      # Warm White canvas, responsive container
        │   ├── common/
        │   │   ├── LanguageSelector.tsx
        │   │   ├── AudioPlayer.tsx    # Play/Pause/Replay + browser TTS fallback indicator
        │   │   └── LoadingSpinner.tsx
        │   └── doubt/
        │       ├── ImageUploader.tsx  # Upload/camera capture, JPG/PNG check, preview/remove
        │       └── VoiceRecorder.tsx  # MediaRecorder mic button, timer, editable transcript
        ├── pages/
        │   ├── LandingPage.tsx
        │   ├── AuthPage.tsx           # Email/Google + Demo Student & Demo Teacher buttons
        │   ├── StudentDashboard.tsx
        │   ├── DoubtSolverPage.tsx
        │   ├── AnswerPage.tsx
        │   ├── QuizPage.tsx
        │   └── TeacherDashboard.tsx
        └── __tests__/                 # Vitest + React Testing Library tests
```

## 5. Multilingual Strategy (`en` | `hi` | `hinglish` | `ta`)

| Surface | Behavior |
|---|---|
| **Type** | `type LanguageCode = 'en' \| 'hi' \| 'hinglish' \| 'ta'` |
| **UI Copy** | 100% of navigation, buttons, labels, placeholders, error messages, and quiz UI come from `src/i18n/{en,hi,hinglish,ta}.json`. |
| **Typography** | `Plus Jakarta Sans` (Latin/Hinglish), `Noto Sans Devanagari` (Hindi), `Noto Sans Tamil` (Tamil). |
| **Voice Input (STT)** | `MediaRecorder` captures audio (`audio/webm` or `audio/mp4`) and posts to `POST /api/speech/transcribe` with `language`. Gemini transcribes in the target script (Roman script for `en` & `hinglish`, Devanagari for `hi`, Tamil script for `ta`). Student can edit the recognized text before submitting. |
| **Doubt Solver** | System prompt instructs Gemini to explain in simple Class 6–10 language matching `language`, preserve scientific terms (e.g., *chlorophyll*, *stomata*), and never alter the underlying textbook facts. |
| **Spoken Answers (TTS)** | `POST /api/tts` calls Gemini TTS (`audio/mp3` or `audio/wav` base64). For `hinglish`, text is normalized for natural `en-IN`/`hi-IN` pronunciation. If Gemini TTS is unavailable or fails, frontend automatically falls back to `window.speechSynthesis` and displays a subtle notice if a specific regional voice isn't installed on the device. |
| **Quick Quiz** | `POST /api/quizzes/generate` returns 3 MCQs × 4 options + explanation in the selected `language` via Gemini Structured Output. |

## 6. Backend API Contracts

All protected endpoints accept `Authorization: Bearer <firebase-id-token>` or `Authorization: Bearer demo:<role>:<uid>` (for Demo Student / Demo Teacher modes).

1. **`GET /api/health`**
   - Response `200`: `{ ok: true, geminiConfigured: boolean, firebaseConfigured: boolean }`

2. **`POST /api/auth/demo`**
   - Body: `{ role: 'student' | 'teacher', preferredLanguage?: LanguageCode }`
   - Response `200`: `{ token: string, user: UserProfile }`

3. **`GET /api/auth/me`** & **`PATCH /api/auth/me`**
   - `PATCH` Body: `{ preferredLanguage?: LanguageCode, name?: string, classLevel?: number }`
   - Response `200`: `{ user: UserProfile }`

4. **`POST /api/speech/transcribe`** (`multipart/form-data`)
   - Fields: `audio` (file, max 10 MB), `language` (`LanguageCode`)
   - Response `200`: `{ transcript: string, language: LanguageCode }`

5. **`POST /api/doubts/solve`** (`multipart/form-data`)
   - Fields: `image` (JPG/JPEG/PNG, max 8 MB, optional if follow-up with existing `chapterId`), `questionText` (string, required), `language` (`LanguageCode`), `chapterId` (string, default `'class7-science-ch1'`)
   - Response `200`:
     ```json
     {
       "questionId": "q_123",
       "chapterId": "class7-science-ch1",
       "questionText": "...",
       "language": "hinglish",
       "aiResponse": {
         "directAnswer": "...",
         "stepByStepExplanation": ["...", "..."],
         "importantConcepts": ["Photosynthesis", "Chlorophyll"],
         "textbookReference": "Section 1.2: Photosynthesis — Food Making Process in Plants",
         "isAvailableInText": true
       },
       "createdAt": "2026-12-17T15:45:00.000Z"
     }
     ```

6. **`GET /api/doubts/history`**
   - Query: `?limit=10`
   - Response `200`: `{ questions: QuestionRecord[] }`

7. **`POST /api/tts`**
   - Body: `{ text: string, language: LanguageCode }`
   - Response `200`: `{ audioBase64: string | null, mimeType: string | null, fallbackRecommended: boolean, reason?: string }`

8. **`POST /api/quizzes/generate`**
   - Body: `{ chapterId: string, questionId?: string, language: LanguageCode }`
   - Response `200`: `{ quizId: string, chapterId: string, language: LanguageCode, questions: QuizQuestionPublic[] }` (3 MCQs, 4 options each; `correctIndex` & `explanation` stored server-side or returned on submit)

9. **`POST /api/quizzes/:quizId/submit`**
   - Body: `{ answers: number[] }` (length 3, values `0..3`)
   - Response `200`: `{ quizId: string, score: number, total: 3, results: QuizEvaluationItem[] }`

10. **`GET /api/teacher/analytics`** (requires `role === 'teacher'`)
    - Response `200`: `{ totalQuestions: number, topDoubts: DoubtCluster[], chapterDistribution: ChapterStat[], misunderstoodConcepts: ConceptStat[], recentQuestions: AnonymisedQuestion[] }`

## 7. Firestore Database Schema

Aligned with `PRD.md` Section 9:
- **`users/{userId}`**: `{ userId, name, role: 'student' | 'teacher', preferredLanguage: LanguageCode, class: number, createdAt }`
- **`chapters/{chapterId}`**: `{ chapterId, class: number, subject: string, chapterName: string, textbookInformation: string }`
- **`questions/{questionId}`**: `{ questionId, userId, chapterId, questionText, language: LanguageCode, textbookReference: string | null, aiResponse: DoubtAnswer, createdAt }`
- **`quizzes/{quizId}`**: `{ quizId, chapterId, questions: QuizQuestionFull[], userId, score: number | null, language: LanguageCode, createdAt }`

## 8. UI/UX Design Tokens (`PRD.md` + `ui-ux-pro-max`)

- **Palette:**
  - Primary (Navy Blue): `#0F2A4A` (`on-primary: #FFFFFF`)
  - Secondary (Teal): `#0D9488` (`on-secondary: #FFFFFF`)
  - Background (Warm White): `#FAF8F5` (`foreground: #0F172A`)
  - Accent (Soft Yellow): `#FACC15` (`on-accent: #0F172A`, soft surface `#FEF9C3`)
  - Card: `#FFFFFF`, Border: `#E2E8F0`, Destructive: `#DC2626`
- **Style:** Flat, high-contrast (`>= 4.5:1`), 2D clean cards, large tap targets (`>= 44px`), Lucide React SVG icons (no emojis as UI icons), `prefers-reduced-motion` respected, responsive across `375px`, `768px`, `1024px`, `1440px`.
