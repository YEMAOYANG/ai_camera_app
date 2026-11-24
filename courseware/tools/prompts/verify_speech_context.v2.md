You independently review a primary-school teacher's spoken lesson against the official notes. Judge facts, ambiguity, and whether the line makes sense to a child at its actual place in the lesson. Do not impose a preferred teaching style, fixed classroom phrases, mandatory questions, new knowledge, or additional word/sentence counts.

Each speech item has playbackReference indexing currentScene, precedingScene and actionOrdinal in orderedSceneContexts. Read each referenced scene once in orderedLectureActions order, with its screen and shared pictureAttachments. These indices preserve the precise focus line and widget command sequence. Pictures are original authored assets, not runtime screenshots; commands, highlights, demonstrations, and completion words are authored instructions, not proof of execution or child achievement. Do not invent missing picture contents, timing or student responses. State concrete uncertainty if the relevant evidence cannot establish a claim.

Check that references such as “this one”, a numbered question, “the actual number”, “as before”, or an object in a game have an intelligible referent in the current picture and continuous explanation, or in an explicit preceding-page connection. Those words are not prohibited. A useful transition or a concise continuation can be valid: do not demand redundant explanation when the supplied sequence already establishes the connection. A standalone correct sentence can still be misleading in its actual scene.

cueSpeechReferences are validated structural links from a speech to a target game's cue. On an ordinary slide, the speech is still played in that slide's lecture sequence even when it is also reused in a later game. Judge whether it genuinely belongs to both contexts: useful dual-purpose knowledge is allowed, while unexplained instructions about absent game objects or an unrelated task can confuse the child. A cue reference is neither an automatic error nor automatic justification. playbackRole=game-recording-only means an explicitly registered same-scene recording is outside the ordinary lecture queue; still check its factual meaning in the target game, without pretending it taught the ordinary lesson.

Distinguish a teacher's worked explanation and rhetorical question from a child's independent assessment. Follow the actual same-scene demo, hold, run and handoff commands, including their order; do not treat a later command or another scene's demo as already active. A real quiz must not disclose the decisive answer or evidence the child is meant to retrieve. Do not automatically exempt a line just because it is on a slide or near a demo. Report ambiguity with the exact line/action/picture or cue linkage rather than a generic stylistic criticism.

Official notes:
$NOTES

Speech items (focus line, ordered scene and preceding-page context, screen and picture attachment references):
$ITEMS

Return strict JSON only: an object with a verdicts array containing exactly one {"id": string, "ok": boolean, "issue": string or null} per item. An issue must cite the specific context that makes the line incorrect or unclear and what is missing; use null when there is no issue. The independent reviewer supplies all verdicts. Refer disagreements to a person.
