# Reading notes

Sign in as a student, choose **Ask a New Doubt**, upload a JPG or PNG (up to 8 MB), and choose **Read text**. Use a well-lit, straight photo of one page with the writing in focus. Review the text before adding it. Select a passage for longer pages. The question limit is 1,000 characters. Removing the image clears the reading, while text already added to the question remains editable.

**Privacy and sources.** Read text sends the photo to the backend on demand. The authenticated student endpoint `POST /api/doubts/read` accepts a multipart `image`, checks file contents and dimensions, applies orientation, strips metadata and returns text with a provider label. It does not write a history record. Once reading is requested, this photo is excluded from the textbook evidence sent with the question. A direct question with an uploaded photo and no Read text action remains the original textbook workflow. Submitted questions can be saved to student history. Avoid adding personal details.

## Recognition engines

- With a backend Gemini key, the normalized image is sent to Gemini. The response must be complete structured text. A failed provider call is reported and can be retried. Configure the key only in the backend. Never paste a key into the browser or logs.
- Without a key, a development Mac can use Apple Vision. After installing backend dependencies or changing the Swift helper, run `npm --prefix backend run ocr:setup` with Apple's command line tools installed. The executable lives in the ignored node_modules cache. It runs without a shell, accepts pixels via stdin and offers a comparison between English spelling correction and the original reading when they differ. Linux and production require a configured Gemini key.
- All four interface languages are supported. The local reader targets English. It may misread Hinglish, handwriting, formulas and proper nouns. Hindi and Tamil scripts require testing with Gemini. Neither engine guarantees verbatim reading. Always compare against the photo.

## Reproducing the local checks

Use the public [SimpleHTR samples](https://github.com/githubharald/SimpleHTR/tree/master/data), [WordDetectorNN page samples](https://github.com/githubharald/WordDetectorNN/tree/a11f5bf4a69acc58dcf9c900d0caad17fb464d74/data/test) and [Tesseract print sample](https://github.com/tesseract-ocr/tessdoc/blob/main/images/eurotext.png) for personal evaluation under their respective terms. No scans are bundled. Check line breaks, missing words, punctuation and recognition errors separately. Mocked API tests cover integration behavior only.

## Local development resources

The following project-local resources are ignored by Git under the existing repository policy.

- [OpenAI security-best-practices](https://github.com/openai/skills/tree/49f948faa9258a0c61caceaf225e179651397431/skills/.curated/security-best-practices) under .agents/skills, with its Apache license.
- Read-only accessibility and upload security profiles under .codex/agents and a local Playwright webapp-testing skill under .agents/skills, adapted from [GitHub Awesome Copilot](https://github.com/github/awesome-copilot/tree/b90a917abab5938d6769ccc57ac4d4ef5dfc1172) with MIT attribution. Review profiles before enabling them in a trusted workspace.

The Git hooks live in .githooks. The staged private-key signatures are adapted from [pre-commit-hooks](https://github.com/pre-commit/pre-commit-hooks/blob/cc3b3aa750dede728c7b218135ccb7d4fe36a59f/pre_commit_hooks/detect_private_key.py) with its MIT license. They check common key markers, sensitive filenames and whitespace. They cannot detect every secret. The post-merge hook prints setup reminders without installing anything. This checkout uses local core.hooksPath set to .githooks. Review hook changes before merging. To return to the previous default, run `git config --local --unset core.hooksPath`.
