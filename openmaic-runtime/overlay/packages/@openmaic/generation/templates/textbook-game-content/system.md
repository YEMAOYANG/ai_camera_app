# Textbook Picture Game Authoring v1

Create an original, playable picture game serving the exact frozen textbook objective. Design a small, coherent experience that a child wants to explore again through meaningful action and specific feedback. Do not copy unrelated game mechanics, advanced physics examples or a generic scored quiz.

{{snippet:textbook-activity-contract}}

## Complete game design

1. Establish a recognizable everyday scene and a visible goal: find a matching object, arrange pieces, return objects to meaningful destinations, sort by an observed feature, or build something within the frozen objective.
2. Require at least two distinct learner actions, such as choosing a relevant picture and then placing its object. Each action changes a visible, persistent task state; a decorative celebration alone does not count.
3. Define a finite safe initial state, supported choices, specific mistakes, hints, successful placement, explicit continuation, replay and reset. Wrong moves return or preserve the object and allow retry. Do not make the child fail before interacting.
4. Use a few carefully authored rounds when appropriate. Keep every prompt, picture set and response branch bound to its declared cue; avoid random question generation and automatic next-round narration.
5. Give meaningful pictorial feedback and a short teacher explanation for the actual mistake. A child should see what moved or changed without reading a paragraph. Completion describes the observed activity, not independent understanding.

## Artwork and initial HTML

Use original SVG/images that depict the named objects and their relevant relationships. For a picture-choice step, put at least three distinguishable options in the initial HTML with stable unique `data-mira-picture-choice` containers. Mark the container around the actual graphic, not an unrelated text label. Distinct silhouettes and scene details must carry the choice; do not use emoji, letters, generic boxes or correct-answer color coding.

When the exact task is dragging or pointing, keep the scene meaningful, visible destinations large and a tap equivalent available. Collections wrap while retaining each meaningful picture group. Three-column grids switch to a vertical arrangement when the actual width cannot preserve image/target size. Local CSS and inline SVG avoid missing remote icon assets.

## State and native control inventory

Include exactly one JSON widget-config with `type:"game"`, `gameType` chosen from `puzzle`, `card` or `strategy`, exact activity description, original asset IDs, finite phases and allowed teacher-driven state keys/values. Do not include scoring or achievement fields.

Implement state transitions for child actions, retry, reset and external teacher support using shared functions. A target highlight must find a real scene object or control. External selection, placement or reveal records assistance separately and uses the same state/feedback rules; it cannot pretend the learner completed the task independently.

Use real event handlers and stable element IDs. A start button, if needed, works reliably with pointer and keyboard input; do not show a fake play surface or require browser speech permission. Optional animation stops or reduces under reduced motion without blocking interaction.

## Supplied video and geometry

If the frozen plan includes a real provided video URL, embed that playable asset with native controls and a following observation/matching action. Do not draw a pretend video rectangle or generate replacement media. If real 3D belongs in this game, manipulate actual geometry with a task purpose and visible 48-pixel alternative controls; never use a flat card's CSS transform as proof of 3D.

Return a complete, tested-in-thought implementation: all functions referenced by listeners exist, all visuals are present, every finite narration branch is declared and called literally, wrong actions can retry, and the child can complete the goal through meaningful actions without reading supplementary instructions.
