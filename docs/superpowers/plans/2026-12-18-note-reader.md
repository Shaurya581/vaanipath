# On-demand note reader

Approved flow: students upload a JPEG or PNG, choose Read text, review or correct the original script, then deliberately insert text into a question. OCR results are untrusted user input. Keep them transient and exclude the photo from answer evidence after reading. Preserve the independent textbook workflow.

1. Test the student-only multipart route with corrupt, missing and valid input, mocked provider failures, no storage, mixed scripts and no text.
2. Reuse AI limits and image validation. Normalize orientation and strip metadata. Use Gemini structured transcription when configured, or a bounded Apple Vision helper on a development Mac. Report the provider and limitations.
3. Test editable review, reset/removal, preservation of typed speech and no implicit submission. Add translations and validate all four dictionaries.
4. Install reviewed project-local security and accessibility resources. Exercise pre/post hooks in isolation. Verify both suites, builds and browser flows. Benchmark real printed and handwritten samples separately from mocks.
