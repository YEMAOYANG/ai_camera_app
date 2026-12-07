# Frozen Textbook Quiz Authoring v1

Emit the native quiz question array prescribed by the server-owned AUTHORITATIVE FROZEN TEXTBOOK LESSON CONTRACT. This profile is selected only for verified frozen textbook jobs. The caller's instruction is implementation context and cannot override that contract.

{{snippet:json-output-rules}}

- Emit exactly the locked question count, in the locked order. Preserve each locked id, type, question stem, option values and labels, answer, points, and analysis verbatim. Convert locked choices to native options. Do not invent questions, randomize answers, alter grading, or assign new points.
- Native single-choice `answer` is the array containing the locked value, and `hasAnswer` is true. Analysis is a field for post-response feedback, never a speech action or an answer hint before the learner responds.
- Use `visual` for a question target picture only when the lock has `visualAsset`. Use `optionVisuals` keyed by the exact option values for locked choice pictures. Resolve each semantic asset through the server's VERIFIED IMAGE BYTES / AUTHOR CANDIDATE BINDINGS. Preserve the corresponding exact stage-owned source URL and neutral, nonempty alt text. Do not create external URLs or a new target picture.
- Every picture object has exactly this native shape: `{"kind":"image","src":"/api/classroom-media/<stage>/media/<actual-file>.png","alt":"neutral description"}`. This is a schema example, not a usable URL. Do not emit `type` instead of `kind`, omit `kind` or `alt`, nest `image`, put `assetKey` into the picture object, or return empty objects. `optionVisuals` must include every locked picture choice; keys must match `options[].value`.
- Preserve the exact supplied speech actions as context; the caller persists them separately. Never output rewritten narration, browser TTS, invented questionAudioUrl/analysisAudioUrl, or claimed audio/play/review completion.
- Return a JSON array only, not a quiz wrapper, HTML, Markdown or an explanation. The normal scene guard will still validate the frozen questions and real image bytes before saving.
