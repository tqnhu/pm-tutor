# Design: Butter Hatch

The app follows the "Butter Hatch" style (https://stringers.io/styles/cards/butter-hatch.md): a hand-kept journal look with warm paper, bold serif type, pen-line drawings and a few tilted sticker cards.

Notes on how it was applied (from a summary of the style; the exact values may need checking against the source):
- Paper `#F0EAD8`, sheet `#F7F5EC`, sticker `#FDFCF7`, ink `#222322`. Butter `#F8E098` only behind line drawings, never as a fill. Bottle green `#218871` is the single "live" signal. Brick `#B4533C` for errors only.
- Georgia Bold for titles, numbers and buttons; Georgia Italic for asides; tracked caps for small labels; Inter for body.
- Only stickers and the hero card tilt. Lists stay straight.
- Selection is a wavy underline. No photos, emoji, grey fills or gradients.

All theme values live in `design/tokens.json`. `web/scripts/gen-theme.mjs` turns them into CSS variables (`npm run tokens`). Change a value there, not in the components.

## Phone and desktop layouts

The two layouts share colours, type and components, and are otherwise kept apart. They switch at 900px: the phone design applies up to 899px, the desktop design from 900px.

| | Phone | Desktop |
| --- | --- | --- |
| Navigation | Tab bar at the bottom | Sidebar, with the case types listed under Practice and the Coach button below them |
| Screens | One column, main action pinned at the bottom | Two columns on Today, the Practice list, a case, feedback and the customer interview |

- Each screen's data and state live once, in `web/src/screens/`. Only the arrangement differs, in `web/src/layout/phone/` and `web/src/layout/desktop/`, chosen by `web/src/layout/useIsDesktop.ts`.
- Styles are in `web/src/styles/`: `base.css` has no width queries, and everything in `phone.css` and `desktop.css` sits inside that side's one query. A test (`web/src/__tests__/layouts.test.ts`) checks this.

## Mock-ups

- Original phone mock-ups (8 screens): https://claude.ai/artifact/6mJXgFW1WgoZ9Jv1VDwgxW
- Phone and desktop web mock-ups: https://claude.ai/artifact/EeW6jCtJmo1XmDNDpEiW4H
- Weekly and monthly review mock-ups: https://claude.ai/artifact/W4dSkpasmUgsDD2F2VyY1i
- Lessons and glossary mock-ups: https://claude.ai/artifact/QXbTSz49btAB4ef5pNpBc4
