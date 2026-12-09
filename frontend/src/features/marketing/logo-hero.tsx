import { BRAND_HEX } from "@/components/brand/mark";

/**
 * The AegisCode mark, large and animated, for the sign-in side panel: the shield draws itself,
 * the code brackets pop in, a scan line sweeps the shield and soft rings pulse outward.
 * Pure SVG + CSS (keyframes in globals.css), no images or scripts; still when the user prefers
 * reduced motion. Same shapes as MARK in components/brand/mark.ts, scaled 10x.
 */
export function LogoHero() {
  const shield = "M160 50 80 81v64c0 53 34 93 80 110 46-17 80-57 80-110V81l-80-31Z";
  const brackets = "m136 126-26 28 26 28M184 126l26 28-26 28";

  return (
    <div className="aegis-hero relative flex aspect-square w-full max-w-[26rem] items-center justify-center" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <span key={i} className={`aegis-ring aegis-ring-${i} absolute inset-[12%] rounded-full border border-brand-accent/15`} />
      ))}

      <svg viewBox="0 0 320 320" className="aegis-float relative w-[62%] drop-shadow-[0_30px_60px_rgb(2_6_23/0.6)]" fill="none">
        <defs>
          <linearGradient id="aegis-tile" x1="0" y1="0" x2="320" y2="320" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={BRAND_HEX.tileFrom} />
            <stop offset="1" stopColor={BRAND_HEX.tileTo} />
          </linearGradient>
          <linearGradient id="aegis-edge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.3" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.07" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="aegis-shield-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={BRAND_HEX.shield} stopOpacity="0.16" />
            <stop offset="1" stopColor={BRAND_HEX.shield} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="aegis-scan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={BRAND_HEX.accent} stopOpacity="0" />
            <stop offset="0.85" stopColor={BRAND_HEX.accent} stopOpacity="0.3" />
            <stop offset="1" stopColor="#c9f6ff" stopOpacity="0.9" />
          </linearGradient>
          <radialGradient id="aegis-glow" cx="0.5" cy="0.45" r="0.5">
            <stop offset="0" stopColor={BRAND_HEX.accent} stopOpacity="0.28" />
            <stop offset="1" stopColor={BRAND_HEX.accent} stopOpacity="0" />
          </radialGradient>
          <clipPath id="aegis-shield-clip">
            <path d={shield} />
          </clipPath>
          <filter id="aegis-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="7" />
          </filter>
        </defs>

        <rect x="0" y="0" width="320" height="320" rx="80" fill="url(#aegis-tile)" />
        <rect x="1" y="1" width="318" height="318" rx="79" stroke="url(#aegis-edge)" strokeWidth="2" />
        <circle cx="160" cy="150" r="130" fill="url(#aegis-glow)" className="aegis-fade aegis-delay-2" />

        <path d={shield} fill="url(#aegis-shield-fill)" className="aegis-fade aegis-delay-1" />
        <g clipPath="url(#aegis-shield-clip)">
          <rect x="70" y="-70" width="180" height="70" fill="url(#aegis-scan)" className="aegis-scan" />
        </g>
        <path d={shield} pathLength={1} stroke={BRAND_HEX.shield} strokeWidth="14" strokeLinejoin="round" className="aegis-draw" />

        <path
          d={brackets}
          stroke={BRAND_HEX.accent}
          strokeWidth="20"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#aegis-blur)"
          className="aegis-fade aegis-delay-3"
        />
        <path d={brackets} stroke={BRAND_HEX.accent} strokeWidth="16" strokeLinecap="round" strokeLinejoin="round" className="aegis-pop" />
      </svg>
    </div>
  );
}
