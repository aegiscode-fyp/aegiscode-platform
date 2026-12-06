# Third-party notices

The dashboard UI is built from open-source components that were **copied into this repository**
(they live in `src/components/ui/` and are owned and restyled locally) plus regular npm
dependencies. Licenses were checked when each component was added; only permissive licenses
(MIT, Apache-2.0, ISC; OFL-1.1 for the typeface) are used. Copyleft code (GPL/AGPL) is never
copied into the dashboard.

## Copied component sources

| Source | License | Used for | Files |
|---|---|---|---|
| [shadcn/ui](https://github.com/shadcn-ui/ui) (style `radix-nova`) | MIT | Base primitives: buttons, inputs, fields, dialogs, sheets, dropdowns, tables, tabs, sidebar, breadcrumbs, toasts | `src/components/ui/*`, `src/hooks/use-mobile.ts` |
| [Origin UI](https://originui.com) (coss.com) | MIT | Design reference for the password strength meter and filter chips (re-implemented, not copied) | `src/features/auth/components/password-strength.tsx`, `src/features/findings/components/filter-menu.tsx` |
| [Tremor](https://github.com/tremorlabs/tremor) | Apache-2.0 | Design reference for the metric panel and the stacked severity bar (re-implemented, not copied) | `src/features/projects/components/kpi-card.tsx`, `overview-view.tsx` |
| [Untitled UI](https://github.com/untitleduico/react) | MIT | Design reference for the neutral grey scale, xs shadows, table headers, metric groups and badge-with-dot style (re-implemented, not copied) | `src/app/globals.css`, `src/components/ui/{card,button,badge,table,input,select}.tsx` |
| [Linear](https://linear.app), [Vercel](https://vercel.com/geist), [GitHub Primer](https://primer.style) | design references only | Dense sidebar, ⌘K command menu, list-style project and organization pages, calm single-accent palette. No code or assets copied | `src/components/layout/*`, `projects-view.tsx`, `organizations-view.tsx` |
| [IBM Plex](https://github.com/IBM/plex) (Sans, Mono) | OFL-1.1 | Typeface, loaded through `next/font` (self-hosted at build time) | `src/app/layout.tsx` |
| [Magic UI](https://github.com/magicuidesign/magicui) | MIT | Landing page animations: animated beams, border beam, marquee, typing terminal, grid pattern | `src/components/ui/{animated-beam,border-beam,marquee,terminal,grid-pattern}.tsx` |
| [Instrument Serif](https://github.com/Instrument/instrument-serif), [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk), [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono) | OFL-1.1 | Landing page typefaces, loaded through `next/font` (self-hosted at build time) | `src/features/marketing/fonts.ts` |

Local modifications to copied files:

- `card.tsx`, `button.tsx`, `badge.tsx`, `table.tsx`, `input.tsx`, `select.tsx`, `sidebar.tsx`:
  restyled for the AegisCode design (smaller radius, borders and xs shadows, muted table headers).
- `sidebar.tsx`: the UI-preference cookie is written with `SameSite=Lax` (and `Secure` on HTTPS).
- `use-mobile.ts`: rewritten with `useSyncExternalStore` (no state updates inside effects).
- `terminal.tsx` (Magic UI): window dots replaced by a title bar; the start of each typed line is
  derived from the sequence instead of set inside effects.

## Main npm dependencies

| Package | License |
|---|---|
| next, react, react-dom | MIT |
| tailwindcss, tw-animate-css | MIT |
| motion (landing page animations) | MIT |
| radix-ui | MIT |
| lucide-react | ISC |
| next-themes | MIT |
| sonner | MIT |
| @tanstack/react-query | MIT |
| react-hook-form, @hookform/resolvers | MIT |
| zod | MIT |
| openapi-fetch, openapi-typescript | MIT |
| class-variance-authority | Apache-2.0 |
| cn (class merging, by shadcn) | MIT |
| cmdk | MIT |
| shadcn (dev: CLI and base CSS) | MIT |

The full license texts are included in each package under `node_modules/<package>/LICENSE`.
Run `npx license-checker --production --summary` to list every transitive license.
