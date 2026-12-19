# Design: Butter Hatch

The app follows the "Butter Hatch" style (https://stringers.io/styles/cards/butter-hatch.md): a hand-kept journal look with warm paper, bold serif type, pen-line drawings and a few tilted sticker cards.

Notes on how it was applied (from a summary of the style; the exact values may need checking against the source):
- Paper `#F0EAD8`, sheet `#F7F5EC`, sticker `#FDFCF7`, ink `#222322`. Butter `#F8E098` only behind line drawings, never as a fill. Bottle green `#218871` is the single "live" signal. Brick `#B4533C` for errors only.
- Georgia Bold for titles, numbers and buttons; Georgia Italic for asides; tracked caps for small labels; Inter for body.
- Only stickers and the hero card tilt. Lists stay straight.
- Selection is a wavy underline. No photos, emoji, grey fills or gradients.

All theme values live in `design/tokens.json`. `web/scripts/gen-theme.mjs` turns them into CSS variables (`npm run tokens`). Change a value there, not in the components.

Mock-ups (8 phone screens) are in a Claude design canvas: https://claude.ai/artifact/6mJXgFW1WgoZ9Jv1VDwgxW
