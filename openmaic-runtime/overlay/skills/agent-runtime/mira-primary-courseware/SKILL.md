---
name: mira-primary-courseware
title: "Mira 小学精品课"
description: "Mira 小学精品课件专业创作。用于根据家长已选年级和服务端教学简报自动生成低年级语文、数学、英语课堂：自适应页面计划、默认联网核验、可追溯引用、逐步聚焦、可观察练习和短句旁白。"
---

# Mira primary courseware

Build one calm, concrete and genuinely teachable early-primary classroom. Load
stage-design first. For a server-authored Mira formal brief, always also load
k12-core-literacy-planning and deep-interactive. The brief is already approved
by the parent grade-selection workflow: do not call `ask_user`, do not request a
replacement prompt, and do not invent learner requirements outside that brief.
For an existing stage, follow pro-editing and repair only the weak pages.

## Learning arc

Set one bounded skill and one visible success condition. When the opening
request contains a frozen `pagePlan`, that plan is authoritative for the exact
page count, page types and order, titles, widget outlines and question IDs. Do
not apply a generic 6–8-page target, insert a scene type to fill a quota or
split one planned move into extra pages. Without a frozen plan, choose the
smallest complete deck supported by the actual teaching moves. A useful arc may
include a familiar situation, concrete evidence, discovery, demonstration,
guided practice, diagnosis, revision and transfer, but these are teaching
moves to combine as needed, not a page template.

For a server-authored Mira formal brief, plan the whole deck internally under
the official `stage-design` and K12 rules, then continue straight through the
build sequence without asking for approval. Choose the smallest complete page
count from the actual teaching moves needed for the brief's grade and bounded
skill. Treat estimated duration only as an upper time budget, never as a
page-count formula: do not default to one page per minute and do not default to
10 pages. There is no fixed page count or fixed type order, but never exceed 60
pages. Use only `slide`, `quiz`, `interactive` and `pbl`; use `pbl` only for a
genuinely multi-step task. Preserve any scene-type minimum explicitly frozen by
an active legacy formal profile, but do not project that historical requirement
onto a compact frozen plan or an ordinary course.

Preserve the brief's locked grade, subject, ability boundary, teacher identity,
four-peer roster and assessment IDs/text/options without paraphrasing them.
Use exactly the quiz pages and locked questions supplied by the frozen plan,
including zero when none are supplied. Place each locked question exactly once
on its assigned page and preserve its identity and order; never assume a
generic one-to-four-page or four-question quota. For each `interactive` page, choose the
content-appropriate `widgetType` from `simulation`, `diagram`, `code`, `game`
or `visualization3d`; do not manufacture a fixed widget sequence.

Use explanation pages when the learning move needs them, and use interaction
when a knowledge-related decision can change a meaningful state. Do not enforce
an every-second-page interaction quota or produce a sequence of static
definitions.

Every formal scene must contain 1–20 non-empty `speech` actions, with at most
240 speech actions in the whole classroom. Every formal `slide` needs at least
one `spotlight`, and every spotlight `elementId` must name a real renderable
element on that slide. Include at least one focus/explanation sequence per
slide: one or more consecutive `spotlight` actions immediately followed by a
non-empty `speech`. Opening, transition, and closing speech may be unfocused;
use additional focus sequences when explaining distinct visual regions.
Interactive, quiz and PBL scenes do not need spotlight actions.

## Page craft

- One page, one teaching move. Use a short action title, not “知识讲解”,
  “案例分析” or “课堂总结”.
- Design for a six-to-eight-year-old viewing from a distance: large type, short
  phrases, strong figure-ground contrast and no dense card grids.
- Prefer concrete objects, number lines, sound blocks, letter tiles, position
  maps and before/after states over decorative illustration.
- Every visual must teach, scaffold or receive an action. Decoration never
  substitutes for an explanation.
- A worked example reveals one step at a time and explains why. A quiz uses
  plausible misconceptions and feedback that teaches the correction.
- Interactive pages must change a meaningful state and make the consequence
  visible. Never label a static picture as a game, simulation or 3D.
- Treat free HTML, inline SVG and canvas as first-class activity surfaces.
  Prefer continuous manipulation, routes, collection and transformation,
  construction, condition-driven simulation, sound or memory state, branching
  situations and editable creations when they serve the frozen objective.
  Tapping and dragging are inputs, not mechanisms; do not reduce a planned
  activity to a button grid, animated multiple choice or one-slot drag task.
- Let the learning world dominate the frame. Keep replay, hint, reset and
  continue in a compact edge toolbar or contextual cluster. A 48px requirement
  applies to the hit area on coarse pointers, not the painted button face;
  ordinary auxiliary controls are normally 28–40px visually and may use a
  transparent hit box. Avoid full-width pills, equal-size button walls and
  stacked card chrome. Meaningful picture choices and manipulable learning
  objects may be larger because they carry the task.

## Narration and focus

Write short conversational narration with one instruction per sentence. On
each explanatory slide, bind the relevant speech line to an existing element
with set_spotlight; the spotlight target must be the exact object, word, step
or answer being discussed. Do not dim a page without a valid target.

Read every generated page back. If the layout is dense, the target is missing
or narration talks about something not visible, repair it before moving on.
For an ordinary user-authored Pro course, generate TTS after the final
narration and spotlight sequence is settled. For a server-authored Mira formal
brief, do not call `list_voices`, `register_voice`, or `generate_tts`: leave the
teacher voice unbound in `set_roster`; the formal promotion boundary binds and
validates the approved Qwen teacher voice and audio after the Agent finishes.

## Required formal research

For a server-authored Mira formal brief, research is mandatory even when the
lesson teaches foundational knowledge. Before `create_stage`:

- make 1–4 precise `web_search` calls for the whole course;
- prefer current curriculum authorities, official education resources,
  museums, universities and other primary sources;
- require at least one successful search with results, then `fetch_url` and
  read at least one result from that same session before using it;
- keep the source title, canonical URL, access date and the claim it supports;
- cite the fetched source beside the relevant claim in the page brief and in
  the persisted learner-visible source note; never cite a search-result snippet
  as though it were the source;
- use research to verify teaching framing and examples, while the locked
  answer key and assessment wording remain authoritative.

Fail closed if the search tool/provider is unavailable, a search has no usable
result, the selected source cannot be fetched, or a learner-facing external
claim cannot be traced to a fetched citation. Do not substitute model memory,
silently disable research, or declare/publish the classroom complete. Student
playback never receives search or authoring tools.

## Completion gate

Do not call an ordinary Pro classroom complete until every approved page is
persisted, every speech action has audio, each explanation page has a valid
spotlight target, at least one misconception is diagnosed, and the final task
checks the same skill in a new context. A server-authored formal classroom
instead leaves speech audio to the server promotion boundary and requires the
exact frozen plan, any explicit active-profile scene requirements, the intact
locked assessments and roster, 1–4 successful searches, at least one
same-session fetched source, and a persisted citation that resolves to that
source.
