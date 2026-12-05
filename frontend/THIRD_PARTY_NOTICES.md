# Third-party notices

The dashboard UI is built from open-source components that were **copied into this repository**
(they live in `src/components/ui/` and are owned and restyled locally) plus regular npm
dependencies. Licenses were checked when each component was added; only permissive licenses
(MIT, Apache-2.0, ISC) are used.

## Copied component sources

| Source | License | Used for | Files |
|---|---|---|---|
| [shadcn/ui](https://github.com/shadcn-ui/ui) (style `radix-nova`) | MIT | Base primitives: buttons, inputs, fields, dialogs, sheets, dropdowns, tables, tabs, sidebar, breadcrumbs, toasts | `src/components/ui/*` (except the Magic UI files below), `src/hooks/use-mobile.ts` |
| [Magic UI](https://github.com/magicuidesign/magicui) | MIT | Landing and auth visuals: retro grid, dot pattern, animated beams (zero-upload diagram), border beam, shimmer button, shiny text, magic card, number ticker (KPI cards) | `retro-grid.tsx`, `dot-pattern.tsx`, `animated-beam.tsx`, `border-beam.tsx`, `shimmer-button.tsx`, `animated-shiny-text.tsx`, `magic-card.tsx`, `number-ticker.tsx` |
| [Origin UI](https://originui.com) (coss.com) | MIT | Design reference for the password strength meter and filter chips (re-implemented, not copied) | `src/features/auth/components/password-strength.tsx`, `src/features/findings/components/filter-menu.tsx` |
| [Tremor](https://github.com/tremorlabs/tremor) | Apache-2.0 | Design reference for the KPI cards and severity distribution bars (re-implemented, not copied); charts are planned | `src/features/projects/components/kpi-card.tsx`, `overview-view.tsx` |

Local modifications to copied files:

- `shimmer-button.tsx`: layers extracted so the effect can also render as a Next.js `<Link>`
  (`ShimmerLink`); a `<button>` inside a link is invalid HTML.
- `sidebar.tsx`: the UI-preference cookie is written with `SameSite=Lax` (and `Secure` on HTTPS).
- `use-mobile.ts`: rewritten with `useSyncExternalStore` (no state updates inside effects).

## Main npm dependencies

| Package | License |
|---|---|
| next, react, react-dom | MIT |
| tailwindcss, tw-animate-css | MIT |
| radix-ui | MIT |
| lucide-react | ISC |
| motion | MIT |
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
