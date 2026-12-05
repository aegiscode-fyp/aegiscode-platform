/**
 * The AegisCode mark, large and animated, for the sign-in side panel: the shield draws itself,
 * the code brackets pop in, a scan line sweeps the shield and soft rings pulse outward.
 * Pure SVG + CSS (keyframes in globals.css), no images or scripts; still when the user prefers
 * reduced motion.
 */
export function LogoHero() {
  // Same geometry as LogoMark (32-unit grid), scaled up 10x.
  const shield = "M160 65 90 92v56c0 47 30 82 70 97 40-15 70-50 70-97V92l-70-27Z";
  const brackets = "m142 130-22 23 22 23M178 130l22 23-22 23";

  return (
    <div className="aegis-hero relative flex aspect-square w-full max-w-[26rem] items-center justify-center" aria-hidden="true">
      {/* Pulsing rings behind the tile */}
      {[0, 1, 2].map((i) => (
        <span key={i} className={`aegis-ring aegis-ring-${i} absolute inset-[12%] rounded-full border border-white/10`} />
      ))}

      <svg viewBox="0 0 320 320" className="aegis-float relative w-[62%] drop-shadow-[0_30px_60px_rgb(0_0_0/0.55)]" fill="none">
        <defs>
          <linearGradient id="aegis-tile" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2a2d34" />
            <stop offset="1" stopColor="#0d0e11" />
          </linearGradient>
          <linearGradient id="aegis-edge" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.28" />
            <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.06" />
            <stop offset="1" stopColor="#ffffff" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="aegis-shield-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#5b8cff" stopOpacity="0.22" />
            <stop offset="1" stopColor="#5b8cff" stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id="aegis-scan" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#8fb0ff" stopOpacity="0" />
            <stop offset="0.85" stopColor="#8fb0ff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#c7d6ff" stopOpacity="0.9" />
          </linearGradient>
          <radialGradient id="aegis-glow" cx="0.5" cy="0.45" r="0.5">
            <stop offset="0" stopColor="#5b8cff" stopOpacity="0.35" />
            <stop offset="1" stopColor="#5b8cff" stopOpacity="0" />
          </radialGradient>
          <clipPath id="aegis-shield-clip">
            <path d={shield} />
          </clipPath>
          <filter id="aegis-blur" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="6" />
          </filter>
        </defs>

        {/* Tile with a light top edge */}
        <rect x="0" y="0" width="320" height="320" rx="80" fill="url(#aegis-tile)" />
        <rect x="1" y="1" width="318" height="318" rx="79" stroke="url(#aegis-edge)" strokeWidth="2" />
        <circle cx="160" cy="150" r="130" fill="url(#aegis-glow)" className="aegis-fade aegis-delay-2" />

        {/* Shield: fill, scan sweep inside it, then the drawn outline */}
        <path d={shield} fill="url(#aegis-shield-fill)" className="aegis-fade aegis-delay-1" />
        <g clipPath="url(#aegis-shield-clip)">
          <rect x="80" y="-70" width="160" height="70" fill="url(#aegis-scan)" className="aegis-scan" />
        </g>
        <path
          d={shield}
          pathLength={1}
          stroke="#f4f6fb"
          strokeWidth="9"
          strokeLinejoin="round"
          className="aegis-draw"
        />

        {/* Code brackets with a soft glow */}
        <path
          d={brackets}
          stroke="#5b8cff"
          strokeWidth="14"
          strokeLinecap="round"
          strokeLinejoin="round"
          filter="url(#aegis-blur)"
          className="aegis-fade aegis-delay-3"
        />
        <path
          d={brackets}
          stroke="#dbe5ff"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="aegis-pop"
        />
      </svg>
    </div>
  );
}
