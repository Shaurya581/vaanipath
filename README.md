# VaaniPath

VaaniPath is a voice-first AI study companion for English, Hindi, Hinglish and Tamil. Students add their own study material, ask questions by voice or text, and hear the answer in their language.

**Live app:** https://vaanipath.ai.studio

No account is needed. Open the link and select **Try student demo**.

## What it does

- **Uses your own material:** type or paste notes, or add a photo or a PDF.
- **Takes questions by voice or text** in all four languages.
- **Answers from that material** and shows the source text. If the material does not cover the question, the app says so.
- **Reads the answer aloud.**
- **Sets a 3-question quiz** on the same material and marks it.
- **Shows teachers** which topics students ask about, without names.

## How it works

1. The browser sends the material and the question to the server.
2. Google Gemini writes an answer and quotes the text it used.
3. The server checks that the quote really is in the student's material before showing the answer.
4. Gemini reads the answer aloud. If its voice is not available, the device's own voice is used.

| Part | Technology |
|---|---|
| Browser app | React, TypeScript, Vite, Tailwind CSS |
| Server | Node.js, Express, TypeScript |
| Answers, speech recognition and quizzes | `gemini-3.5-flash-lite`, with `gemini-3.1-flash-lite` as backup |
| Spoken answers | `gemini-3.8-flash-tts` |
| Hosting | Google Cloud Run, published from Google AI Studio |

The Gemini key stays on the server. It is not in the browser code or in this repository.

## Run it on your computer

You need Node.js 22.13 or newer and a [Gemini API key](https://aistudio.google.com/apikey).

1. Install the packages from the repository root:

   ```sh
   npm ci
   ```

2. Create a file named `.env` in the same folder. Git ignores this file.

   ```
   GEMINI_API_KEY=your-key
   ```

3. Build and start the app:

   ```sh
   npm run dev
   ```

4. Open http://localhost:3000.

To run the tests, which use simulated Gemini replies:

```sh
(cd backend && npm ci && npm test)
(cd frontend && npm ci && npm test)
```

## Good to know

- The live app uses Gemini's free plan. If you see "Too many attempts", wait a minute and try again.
- Guest sessions last up to one hour and are not saved afterwards.

## More information

- [User guide (PDF)](output/pdf/vaanipath-user-guide.pdf)
- [Deployment and verification report](docs/deployment-report.md)
- [Deployment steps](docs/deployment.md)
- [Product requirements](PRD.md)
