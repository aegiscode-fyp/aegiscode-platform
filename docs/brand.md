# AegisCode brand: "Aegis Midnight"

AegisCode is a developer security tool: scanners run on the developer's machine and only
findings reach the dashboard. The theme is built for that:

- **Navy** says trust and security, and suits a console people keep open all day.
- **Electric blue** is the one brand colour: buttons, links, focus, the logo.
- **Cyan** is the "scan" accent: the code brackets in the logo, the scan line, highlights in
  illustrations. It is never used for status.
- **Status colours have one meaning each** and are never decoration: red, orange, amber and
  blue for severity (critical, high, medium, low), green for fixed or success.

## Palette

Tokens live in `frontend/src/app/globals.css` and are used as Tailwind classes
(`bg-primary`, `fill-brand-accent`, `text-sev-high` ...). Hex values are for places CSS cannot
reach (favicon, emails); they are kept in `frontend/src/components/brand/mark.ts`.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--primary` / `--brand` | `oklch(0.53 0.19 263)` #2c62d7 | `oklch(0.67 0.15 263)` #6392f1 | Buttons, links, focus, logo |
| `--brand-accent` | `oklch(0.68 0.13 210)` | `oklch(0.80 0.12 210)` | Scan accent, illustration highlights |
| `--brand-deep` | `oklch(0.22 0.08 268)` | `oklch(0.20 0.06 268)` | Sign-in hero panel, logo tile |
| `--brand-soft` | `oklch(0.95 0.025 263)` | `oklch(0.26 0.05 265)` | Illustration backdrops |
| `--background` | near-white, blue-grey | midnight navy `oklch(0.195 0.028 265)` #0f1522 | Page |
| `--sev-critical/high/medium/low/info` | | | Severity only |
| `--success` | | | Fixed, success only |

### Dark mode ("Midnight")

Benchmarked against GitHub Dark, Linear and Vercel:

- **Elevation ladder**: sidebar #0b101c < page #0f1522 < card #151c2c < popover #1b2333 <
  hover #232c40. Each step is a little lighter, so layers read without heavy borders.
- **Borders you can see**: solid #2b3447 instead of 8% white.
- **Contrast**: body text 15:1, secondary text 7.6:1 on cards, primary blue 5.8:1. All above
  WCAG AA.
- **Depth**: `--elevation-1` (cards: a hairline of light on the top edge and a soft shadow) and
  `--elevation-2` (panels, dialogs, card hover); a faint brand-blue light from the top of the
  page and of the main panel.
- Primary buttons use dark text on the light blue (6.5:1).

Logo tile gradient: #2448b8 to #0b163f. Shield: #f4f7ff. Brackets: #45d3ea.

## The mark

A shield (protection) holding code brackets (code), on a midnight-blue tile. It is defined once
in `frontend/src/components/brand/mark.ts` and drawn by:

| Where | File |
|---|---|
| App, sidebar, landing, auth pages | `components/brand/logo.tsx` (`Logo`, `LogoMark`, `MarkSvg`) |
| Animated sign-in panel | `features/marketing/logo-hero.tsx` (same shapes, 10x) |
| Browser tab | `src/app/icon.svg`, `src/app/favicon.ico` |
| iPhone home screen | `src/app/apple-icon.png` |
| Android / installed app | `public/icons/*.png`, `src/app/manifest.ts` |
| Link previews | `src/app/opengraph-image.tsx` |
| Emails | `public/brand/email-logo.png` (mail clients strip SVG) |

After changing the mark, update `icon.svg` and `mark.ts`, then run
`node scripts/brand-assets.mjs` in `frontend/` to re-render every PNG and the ICO.

## Illustrations

`frontend/src/components/brand/illustrations.tsx`: one style for every spot illustration, a
soft `brand-soft` circle, card-coloured shapes with quiet outlines, blue and cyan accents,
sparkles, and the mark as a badge. They use theme tokens, so they follow light and dark mode.

| Illustration | Used for |
|---|---|
| Team | No organizations yet, invitation accepted |
| Repo | No projects yet |
| Radar | No scans / no findings received yet |
| AllClear | No open findings, email verified |
| Search | Filters match nothing, project not found, 404 (`code="404"`) |
| Compare | Not enough scans to compare |
| Report | No exports yet |
| Timeline | No activity yet |
| Locked | Activity log is admins only |
| Mail | Check your email, sign-up code |
| Error | Error page, expired or invalid links |
| Approve | Landing: "Preview, then approve" step |
| Checklist | Landing: OWASP 2021 and 2025 card |
| ShieldScan | Landing: closing call to action |

On the landing page: every feature card (keys, admins and viewers, reports, history, OWASP),
the three "How it works" steps, the FAQ and the closing section.

Use one with `EmptyState illustration={...}` or `AuthStatus illustration={...}`. Icons inside
the app stay `lucide-react`, one stroke style, no other icon set.
