/**
 * The AegisCode mark, defined once. Every place the logo appears (favicon, app icons, sidebar,
 * auth panel, emails, social card, illustrations) draws these shapes in these colours, so the
 * brand looks the same everywhere. Shapes are on a 32-unit grid; colours are the "Aegis
 * Midnight" brand colours from docs/brand.md as hex, for places CSS variables cannot reach.
 */
export const MARK = {
  viewBox: "0 0 32 32",
  tileRadius: 8,
  /** Shield outline. */
  shield: "M16 5 8 8.1v6.4c0 5.3 3.4 9.3 8 11 4.6-1.7 8-5.7 8-11V8.1L16 5Z",
  /** The code brackets < > inside the shield. */
  brackets: "m13.6 12.6-2.6 2.8 2.6 2.8M18.4 12.6l2.6 2.8-2.6 2.8",
  shieldWidth: 1.9,
  bracketWidth: 2,
} as const;

export const BRAND_HEX = {
  /** Tile gradient, top-left to bottom-right. */
  tileFrom: "#2448b8",
  tileTo: "#0b163f",
  shield: "#f4f7ff",
  /** The cyan scan accent. */
  accent: "#45d3ea",
  /** Electric blue (light theme primary). */
  blue: "#2c62d7",
  navy: "#0b163f",
  ink: "#0f172a",
} as const;
