# VaaniPath deployment and verification report

19 December 2026

**Live address:** https://vaanipath.ai.studio

It was published on 19 December 2026 from Google AI Studio to Google Cloud Run, on the free Starter Tier. No billing account or card is used.

VaaniPath is a study companion for English, Hindi, Hinglish and Tamil. A student adds notes, a photo or a PDF and asks by voice or text. The app explains the answer from that material, reads it aloud and sets a short quiz.

## How it runs

| Part | Choice |
|---|---|
| Hosting | One Google Cloud Run service for the browser app and the API, published from Google AI Studio |
| Summaries, speech recognition, answers and quizzes | `gemini-3.5-flash-lite` |
| Backup for these when the day's free limit is reached | `gemini-3.1-flash-lite` |
| Spoken answers | `gemini-3.8-flash-tts` |
| Gemini key | Kept on the server in AI Studio Secrets. It is not in the browser code or the repository. The free tier has no Secret Manager |
| Access | Guest entry, no account needed |

Every answer comes from a live Gemini call. The server then checks that the quoted source text really is in the student's material. If it is not, the app says the answer was not found.

## Live checks

These ran in Chrome on the live address after publishing, with real Gemini calls. The address also reports that Gemini is set up and that sample answers are off.

| | English | Hindi | Hinglish | Tamil |
|---|---|---|---|---|
| Study material | PDF | Photo | Typed notes | Typed notes |
| Spoken question understood | Yes | Yes | Yes | Yes |
| Correct answer with its source | Yes | Yes | Yes | Yes |
| Answer read aloud | Gemini voice, after 7.5 s | Gemini voice, after 7.3 s | Gemini voice, after 11.7 s | Device voice |
| Quiz made and marked correctly | Yes | Yes | Yes | Yes |
| Question outside the material marked "not found" | Yes | Yes | Yes | Yes |

The spoken questions were recordings played into Chrome as its microphone. Hindi and Tamil ran at phone width.

The Tamil answer used the device's own voice because the free Gemini voice was not available, most likely because the day's free limit was used up. Earlier the same day, the Gemini voice read a Tamil answer to the end on a local copy of the release.

The main model's daily limit ran out later that day during testing, so the app was published again with a backup model. With the main model's limit reached, the four-language checks were repeated on the live address without the voice. All passed. Two Hindi checks were refused at first, because the test itself went over 15 requests a minute, and passed when repeated. One of the 12 quiz questions, in Hindi, was poorly worded.

Automated tests use simulated Gemini replies: 311 backend tests passed with 1 skipped, and 101 frontend tests passed.

## Known limits

- Guest sessions last up to one hour and are not saved afterwards.
- The source check is strict. One Tamil question that the notes did cover was first shown as not confirmed. The same question was answered correctly in three repeat tries.
- Gemini is sometimes busy. The app retries for up to 25 seconds, so some answers and quizzes take longer.
- The free Gemini plan allows only about 10 spoken answers a day for all visitors together. After that the visitor's device reads the answer.
- The free plan allows 500 requests a day and 15 a minute for each of the two text models, for all visitors together. When both limits are reached, the app asks the visitor to wait and try again. The daily limits reset at midnight Pacific time.
- The teacher page counts real, anonymous guest questions. It recognises only plant-nutrition topics by name and shows the rest as "General question".

## Not tested

- A person speaking into a real microphone
- A physical phone
