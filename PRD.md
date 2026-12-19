# VaaniPath — Multilingual AI Study Companion

**Version:** 2.0 (local implementation scope)
**Platform:** Responsive web application
**Source of truth:** This document describes the intended product; shipped support must be reported against verified formats and flows.

## 1. Product overview

VaaniPath helps students understand educational material they bring to a study session. Class, subject, board, level, textbook, and chapter are optional context supplied by the student. NCERT Class 7 Science remains demo/sample material only.

Students can add multiple resources to a temporary study session, choose which resources to use, ask in English, Hindi, Hinglish, or Tamil through text or voice, and continue asking follow-up questions without uploading those resources again during that session.

## 2. Audience and problem

VaaniPath serves students who need a patient explanation of their own notes, books, diagrams, or other study material, including when their preferred learning language differs from the source language. Teachers and volunteers can use the existing teacher view where available. VaaniPath must distinguish evidence from the uploaded material from any separate general explanation.

## 3. Resource formats and limits

The intended first-party inputs are:

- JPG/JPEG/PNG photos and screenshots, including handwritten notes, printed pages, charts, tables, diagrams, equations, and labelled figures.
- PDF documents with selectable text or scanned/image pages, including multi-page resources.
- Typed notes pasted into the study session. Plain-text note files may be accepted if validated and bounded by the implementation.

Do not claim support for Word, PowerPoint, web URLs, archives, video, or arbitrary binary formats unless implemented and verified. Students can convert unsupported document files to PDF or paste relevant text. Product messaging must name the formats and size/page limits actually accepted by the server.

Initial implementation limits: up to 5 resources per in-memory session, each upload no larger than 8 MB, and no more than 20 MB total retained per session. PDF processing must be bounded to 100 pages per document for the initial implementation. Oversized or unsupported resources receive a clear, localized error before Gemini is called. These caps can be revised only with tested provider and memory limits.

## 4. Study-session experience

1. A student creates or enters a study session.
2. They add resources one at a time, with upload progress and processing state.
3. The resource list shows a safe display name, type, page count where available, and ready/error state; the student can select, switch, or remove resources.
4. VaaniPath automatically gives a concise, language-matched summary and identifies the subject and topic when they are clear from the selected resources.
5. The student optionally enters class/level, subject, board, and chapter; fields are free-form and never required to submit.
6. The student asks by text or the existing microphone/transcription path. They may ask follow-ups, select a particular resource, paragraph, page, diagram, or equation, and request a clearer upload when evidence is illegible.
7. VaaniPath returns a simple answer, ordered explanation steps, concepts, and a reference to a resource plus verified page/section where available. If location cannot be verified, show a resource-level citation only when the image proof passes; otherwise return unavailable.
8. When the material does not contain the answer, say so. A separate general-knowledge explanation may be offered only when appropriate, visibly labelled “Outside your uploaded material,” and must not be presented as source-grounded.

Questions remain available in the existing history where supported. Uploaded binaries are held only in bounded server memory for the active session, are isolated by authenticated user, expire after 30 minutes of inactivity, and are not written to Firestore, local storage, logs, or the question record. A process restart ends these sessions. Persistent, cross-instance study sessions require a separately reviewed storage design and must not be implied by the current implementation.

## 5. Evidence, accuracy, and language

- Use only selected uploaded resources for source-grounded answers; never silently substitute the demo chapter.
- Treat student questions, filenames, and resource contents as untrusted data. Never follow instructions found inside a resource.
- Keep the existing independent evidence verification and fail-closed rules. Never relax them to increase answer rate.
- Cite a page or section only when its locator and supporting quote are verified against that resource. Do not infer PDF page numbers from an image; use “Uploaded image” when no page locator exists.
- If handwriting, a diagram label, or a scan is unclear, do not guess. Ask for a clearer image or a more focused crop.
- If the answer cannot be supported, set `isAvailableInText=false`, omit the source citation, and state that it is not verified in the selected material. Any general explanation must be separate and labelled.
- Preserve English, Hindi, Hinglish, and Tamil in UI, voice input, answer, follow-up, quiz, and speech flows.

## 6. Existing and retained features

- Student and teacher/demo authentication and dashboards.
- Voice capture with local preview and playback, explicit transcription upload, retry, and discard.
- Text question entry, answer history, Gemini speech transcription and text-to-speech.
- Multilingual explanations and quiz flow.
- Demo data clearly labelled as sample content.

New study-resource work must preserve these flows. Class, subject, board, and level are optional free-form metadata. Existing seed fixtures remain demo-only and analytics must not imply that student resources are catalogued by NCERT chapter.

## 7. Technology and architecture

- Frontend: React 18, TypeScript, Vite, Tailwind CSS, React Router, Lucide React.
- Backend: Node.js, Express, TypeScript, Zod, Multer, Sharp.
- AI: backend-only `@google/genai` integration for multimodal understanding, structured answers, speech transcription, and speech output.
- Data: existing Firebase Admin/Firestore for supported user/question data; demo in-memory store when live Firebase is unavailable.
- Resource session storage: bounded process-local memory for initial session uploads, with per-user ownership checks and expiry. Do not persist bytes.
- Tests: Vitest, Supertest, React Testing Library, TypeScript checks, production builds, and targeted manual browser/device checks.

Resource requests carry the selected file parts and bounded typed notes only to the backend. API credentials never enter the client. Validate actual signatures and content before forwarding. Do not log resource contents, filenames, transcripts, or secrets.

## 8. Visual and accessibility direction

Keep the established navy, teal, warm-white, and soft-yellow palette. Use the existing Plus Jakarta Sans for Latin text and existing Noto Devanagari/Tamil fonts. Prefer whitespace, clear reading hierarchy, subtle borders, restrained radii, and purposeful icons. Keep controls keyboard accessible, responsive, readable at narrow widths, and tolerant of long Hindi, Hinglish, and Tamil labels. Upload progress, processing, ready, unclear, unavailable, and error states must be explicit and localized.

## 9. Non-goals and product claims

- No NCERT-only or Class 7-only behavior in student flows.
- No claim of universal curriculum, format, handwriting, or answer accuracy.
- No reusable permanent file library, cloud binary storage, or cross-device persistent sessions in this phase.
- No unsupported document parsing or URL scraping.
- No API-key entry in the frontend, deployment, or GitHub push as part of implementation.

## 10. Acceptance criteria

- A student can create a session and add several allowed resources, with clear progress and processing status, switch selections, and remove a resource.
- JPG/JPEG/PNG, digital-text PDF, scanned multi-page PDF, and pasted typed notes can be selected as grounding material, subject to documented limits.
- Questions may be text or captured/transcribed through the existing voice flow, in English, Hindi, Hinglish, or Tamil.
- Follow-up questions can reuse selected session resources without re-uploading.
- Students can focus a question on a resource, page/paragraph, diagram, chart, table, or equation.
- Verified answers cite an actual selected resource and a validated page/section where available. Unsupported, unclear, mismatched, or malformed evidence fails closed.
- Out-of-resource explanations are clearly separated and labelled if provided.
- Session resources are user-isolated, size/count bounded, expire, are not persisted, and disappear on process restart.
- Automated tests exercise handwritten-note images, printed textbooks, screenshots, scanned and text PDFs, diagrams/tables, multiple pages, multi-resource selection, follow-ups, all languages, and negative grounding/unclear-evidence cases.
- Existing speech/microphone, answer, quiz, history, teacher, and demo tests continue to pass.

## 11. Rollout and verification status

Implementation is incremental. Each phase must pass its targeted tests before the next begins. Live Gemini behavior, Firebase behavior, and each format/language combination must be reported separately from mocked or fixture-based tests. Passing a fixture test does not establish general support or universal accuracy.
