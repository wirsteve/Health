# Design system

The coach is a phone app first. It should feel calm, sturdy and quick to read at 6 a.m.: a training log more than a dashboard. Tokens live in `src/app/globals.css` (Tailwind v4 `@theme`). Components use tokens only, never raw colours.

## Type

- **Barlow** for body text (17 px, line height 1.45).
- **Barlow Condensed** (600) for headings and big numbers.
- Sentence case everywhere. No all-caps labels.
- Numbers that line up (tables, stats) use tabular figures.

## Colour

| Token | Light | Dark | Use |
|---|---|---|---|
| `chalk` | #f2f5f3 | #0f1a1e | Page background |
| `paper` | #ffffff | #18262b | Cards |
| `ink` | #18303a | #e4ecea | Primary text |
| `slate` | #5a6b72 | #a3b3b8 | Secondary text |
| `mist` | #9aa8ad | #6f8086 | Disabled and hints |
| `line` | #d6dfdc | #2e4047 | Borders |
| `wash` | #e6ecea | #22333a | Quiet fills |
| `spruce` | #1d6b58 | #5bbf9f | Accent and primary buttons |
| `spruce-deep` | #14503f | #7fd2b7 | Pressed accent |
| `on-accent` | #ffffff | #0c1b17 | Text on accent |
| `alert` | #b3261e | #ff8a80 | Errors and safety |
| `caution-wash`, `alert-wash` | | | Banners, always with an icon and words |
| `series-1`, `series-2` | #257de0, #f47230 | #338ced, #e76624 | Chart series (validated for colour-vision deficiency on both surfaces) |
| `zone-recovery … zone-rest` | | | Session intensity, always with a text label |

Dark mode follows the device and uses chosen steps, not an inversion.

## Layout

- One column, max 560 px, centred; safe-area insets respected (`--safe-top`, `--safe-bottom`).
- Bottom tab bar on the phone; tap targets at least 44 px.
- Radii: 6 (chips, inputs), 12 (cards), 20 (sheets and hero cards).
- Today answers "what do I do today?" above the fold: the session, why, and one tap to start.

## Components

- **Cards** group one idea each. A card's heading says what it is, not a label above it.
- **Stats** show the value, the unit and what kind of number it is (measured, estimated, predicted, self-reported).
- **Charts** (`src/components/charts.tsx`): thin 2 px lines, a recessive grid, one axis, a table view or caption, direct labels for up to four series. Never a dual axis. Follow the dataviz rules.
- **Banners** for caution and safety: icon, plain words, the action to take.
- **Empty states** say what to do next ("Weigh in tomorrow morning to start your trend").

## Motion

Only in answer to an action (opening, confirming). Move demonstrations animate, and show start and finish side by side when reduced motion is on.

## Accessibility

- Every control reachable by role and label (Playwright tests use these).
- Visible focus ring (3 px).
- Colour never carries meaning alone.
- Contrast meets WCAG AA in light and dark.

## Checking

Render every changed screen at phone size in light and dark (Playwright screenshots) and look at it before shipping.
