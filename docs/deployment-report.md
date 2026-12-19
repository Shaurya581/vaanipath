# VaaniPath deployment and verification report

19 December 2026

**Live address:** not deployed yet. The free route is Google AI Studio with the Cloud Run Starter Tier. It needs the owner's Google sign-in, an eligible account and the code on GitHub.

VaaniPath is a study companion for English, Hindi, Hinglish and Tamil. A student adds notes, a photo or a PDF and asks by voice or text. The app explains the answer from that material, reads it aloud and sets a short quiz.

## How it runs

| Part | Choice |
|---|---|
| Hosting | One Google Cloud Run service for the browser app and the API |
| Summaries, speech recognition, answers and quizzes | `gemini-3.5-flash-lite` |
| Spoken answers | `gemini-3.8-flash-tts` |
| Gemini key | Kept on the server: AI Studio Secrets on the free Starter Tier, or Google Cloud Secret Manager on a project with billing |
| Access | Guest entry, no account needed |

Every answer comes from a live Gemini call. The server then checks that the quoted source text really is in the student's material. If it is not, the app says the answer was not found.

## Live checks

These ran on a local copy of the release, built from the files that will be uploaded and started with the release settings. They used real Gemini calls in Chrome.

| | English | Hindi | Hinglish | Tamil |
|---|---|---|---|---|
| Study material | PDF | Photo | Typed notes | Typed notes |
| Spoken question understood | Yes | Yes | Yes | Yes |
| Correct answer with its source | Yes | Yes | Yes | Yes |
| Gemini voice starts after Play | 7.0 s | 6.9 s | 10.4 s | 9.1 s |
| Quiz made and marked correctly | Yes | Yes | Yes | Yes |
| Question outside the material marked "not found" | Yes | Yes | Yes | Yes |

The spoken questions were recordings played into Chrome as its microphone.

Automated tests use simulated Gemini replies: 303 backend tests passed with 1 skipped, and 101 frontend tests passed.

## Known limits

- Guest sessions last up to one hour and are not saved afterwards.
- Gemini is sometimes busy. The app retries for up to 25 seconds, so some answers and quizzes take longer.
- The free Gemini plan allows only about 10 spoken answers a day. After that the visitor's device reads the answer.
- The teacher page counts real, anonymous guest questions. It recognises only plant-nutrition topics by name and shows the rest as "General question".

## Not tested

- The live Cloud Run address
- A person speaking into a real microphone
- A physical phone
