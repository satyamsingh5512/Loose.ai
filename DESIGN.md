# loose.ai design direction

Owner brief (2026-12-27): make the UI read like the product of a very large, serious B2B
software company, with no AI-generated look. This file turns that brief into decisions. Each
decision has a one-line reason; change the reason before you change the decision.

## Design read

Reading this as: a work tool for organizations that let non-engineers and engineers change
production code, bought by engineering and security leads, in a quiet editorial-industrial
style. The product's own content (plain-English requests, diffs, branches, approvals) is the
decoration.

Dials:

| Surface              | ENERGY | RHYTHM | MOTION |
| -------------------- | ------ | ------ | ------ |
| Marketing page (`/`) | 2      | 2      | 1      |
| Signed-in app        | 1      | 1      | 1      |

- ENERGY 2 on the marketing page: it has to make a case to a buyer, but a loud page undercuts trust with security reviewers.
- ENERGY 1 in the app: people spend hours in it reading diffs and logs; the work is the focal point.
- RHYTHM 1 in the app: settings, tables and lists stay predictable so people find things in the same place.
- MOTION 1 everywhere: hover, focus and state changes only. Movement is reserved for real progress (a running agent), which the product already shows.

## Identity motif

Two voices, one per author. Text a person writes or reads as prose is set in IBM Plex Sans.
Anything the machine produced or acts on (file paths, branch names, commands, model ids, key
suffixes, event names) is set in IBM Plex Mono. The split tells a non-engineer which words are
"the system" and gives the brand a recognisable typographic texture without decoration.

## Decisions

| Decision          | Value                                                                         | Reason                                                                                                                                      |
| ----------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Typeface          | IBM Plex Sans 400/500/600/700, self-hosted                                    | A typeface built for an engineering company's own enterprise software: neutral enough for long reading, distinct from the default AI picks. |
| Mono typeface     | IBM Plex Mono 400/500                                                         | Same family as the sans, so prose and code sit on one baseline and feel like one voice with two registers.                                  |
| Background        | Warm paper `#f7f6f2` (light), warm ink `#141417` (dark)                       | A warm neutral is easier on the eyes over a long session and avoids the sterile pure-white default.                                         |
| Surfaces          | White cards on paper, 1px border, no shadow                                   | Borders separate content; shadows are kept for things that float above the page.                                                            |
| Shadow            | Only popovers, menus, dialogs, toasts                                         | Elevation means "this is on top of the page", nothing else.                                                                                 |
| Primary color     | Indigo `oklch(0.46 0.21 277)` (light)                                         | The existing brand color, kept for continuity; used for primary actions, links, focus rings and the current nav item only.                  |
| Accent            | Signal lime `#d9f24a` with ink text                                           | One accent with one meaning: something is live right now (agent running, preview live). Never decorative.                                   |
| Status colors     | Green, amber, red, from the token set                                         | Functional states (success, warning, error); always paired with a word or icon, never color alone.                                          |
| Palette size      | Ink, paper, indigo + lime accent                                              | Two core colors and one accent keep the identity recognisable; status colors are semantic, not palette.                                     |
| Radius            | 8px cards and dialogs, 6px controls, 4px badges                               | Smaller radius on smaller things keeps the hierarchy readable; nothing is a pill except avatars.                                            |
| Spacing           | 4px base; page sections 64 to 112px apart on marketing, 24 to 32px in the app | Marketing needs room to separate arguments; the app needs density so tables and diffs fit.                                                  |
| Icons             | Lucide, 16px, only where they label a destination or state                    | The icon set is already in the codebase; icons are allowed where they help scanning (nav, status), never as feature decoration.             |
| Headings          | Sentence case, 600 weight, tight but not extreme tracking                     | Sentence case reads as a calm product voice; no uppercase wide-tracked eyebrow labels.                                                      |
| Copy              | Plain sentences, specific nouns, no em dashes, no buzzwords                   | The product's promise is plain English; the interface has to speak it.                                                                      |
| Logo              | The text wordmark "loose.ai" in Plex Sans 600                                 | No logo mark was supplied, so the name stands in; a drawn mark needs the owner's brief.                                                     |
| Dark mode         | Light by default, working dark theme via the existing toggle                  | Office use favours light; engineers who live in dark editors get a full dark theme, not a broken one.                                       |
| Marketing content | Only facts the product does today                                             | No customer logos, testimonials or statistics exist yet, so none are shown.                                                                 |

## Placeholders waiting for the owner

- Logo mark: not designed. The wordmark is text.
- Customer proof (logos, quotes, numbers): none shown until real ones exist.
- Pricing: not shown; the product is bring-your-own-key and no plan structure is defined.
