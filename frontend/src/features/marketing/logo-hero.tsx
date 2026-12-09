"use client";

import { useEffect, useRef } from "react";

import { BRAND_HEX, MARK } from "@/components/brand/mark";

/**
 * The AegisCode mark as a small 3D model for the sign-in side panel, built with CSS 3D (no
 * WebGL, nothing to download). A thick glass tile, the shield floating in front of it with its
 * own depth, the code brackets glowing in front of that, and three scan rings orbiting it.
 *
 * - The cursor anywhere over the panel tilts the model towards it, and the light on the tile
 *   follows.
 * - Drag to spin it (it keeps a little momentum, then settles facing you); click to flip it once.
 * - One requestAnimationFrame loop drives a spring and stops as soon as the model is at rest.
 * - Reduced motion: no entrance, no orbiting, no tilt; dragging still works.
 *
 * Shapes are MARK (components/brand/mark.ts) on its 32-unit grid, so it is the same logo as
 * everywhere else.
 */

const TILE_LAYERS = 18; // slices that give the tile its thickness
const TILE_STEP = 1.6; // px between slices
const SHIELD_Z = 30;
const SHIELD_LAYERS = 7;
const BRACKETS_Z = 56;
const TILT = { x: 16, y: 22 }; // most the cursor tilts it, in degrees

// Spring towards the target: stiffness and damping per 60 Hz step.
const SPRING = { k: 0.06, d: 0.82 };

function mix(a: string, b: string, t: number) {
  const pa = [1, 3, 5].map((i) => parseInt(a.slice(i, i + 2), 16));
  const pb = [1, 3, 5].map((i) => parseInt(b.slice(i, i + 2), 16));
  return `rgb(${pa.map((v, i) => Math.round(v + (pb[i]! - v) * t)).join(" ")})`;
}

function ShieldSvg({ stroke, fill, className, children }: { stroke: string; fill?: string; className?: string; children?: React.ReactNode }) {
  return (
    <svg viewBox={MARK.viewBox} className={className} fill="none" aria-hidden="true">
      {children}
      <path d={MARK.shield} fill={fill ?? "none"} stroke={stroke} strokeWidth={MARK.shieldWidth} strokeLinejoin="round" />
    </svg>
  );
}

export function LogoHero() {
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const stage = stageRef.current;
    const panel = stage?.parentElement;
    if (!stage || !panel) return;

    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // x: tilt (up/down), y: spin (left/right). Spin is unbounded so it can go all the way round.
    const pos = { x: 0, y: 0 };
    const vel = { x: 0, y: 0 };
    const target = { x: 0, y: 0 };
    let hover = { x: 0, y: 0 };
    let drag: { id: number; sx: number; sy: number; x: number; y: number; lastX: number; lastT: number; moved: boolean; v: number } | null = null;
    let raf = 0;
    let last = 0;

    const write = () => {
      stage.style.setProperty("--rx", `${pos.x.toFixed(2)}deg`);
      stage.style.setProperty("--ry", `${pos.y.toFixed(2)}deg`);
      // The light on the tile slides the other way to the turn, like a real reflection.
      const face = ((((pos.y + 180) % 360) + 360) % 360) - 180;
      stage.style.setProperty("--gx", `${(50 - face * 1.6).toFixed(1)}%`);
      stage.style.setProperty("--gy", `${(35 + pos.x * 2).toFixed(1)}%`);
    };

    const step = (t: number) => {
      raf = 0;
      const steps = Math.min(4, Math.max(1, Math.round((t - (last || t - 16.7)) / 16.7)));
      last = t;
      for (let i = 0; i < steps; i++) {
        if (drag) break;
        for (const axis of ["x", "y"] as const) {
          const goal = target[axis] + (axis === "x" ? hover.x : hover.y);
          vel[axis] = (vel[axis] + (goal - pos[axis]) * SPRING.k) * SPRING.d;
          pos[axis] += vel[axis];
        }
      }
      write();
      const moving = drag || Math.abs(vel.x) + Math.abs(vel.y) > 0.005 || Math.abs(target.x + hover.x - pos.x) + Math.abs(target.y + hover.y - pos.y) > 0.01;
      if (moving) raf = requestAnimationFrame(step);
      else last = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(step);
    };

    const onPanelMove = (e: PointerEvent) => {
      if (reduced || drag || e.pointerType === "touch") return;
      const r = panel.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      const ny = ((e.clientY - r.top) / r.height - 0.5) * 2;
      hover = { x: -ny * TILT.x, y: nx * TILT.y };
      kick();
    };
    const onPanelLeave = () => {
      hover = { x: 0, y: 0 };
      kick();
    };

    const onDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      drag = { id: e.pointerId, sx: e.clientX, sy: e.clientY, x: pos.x, y: pos.y, lastX: e.clientX, lastT: performance.now(), moved: false, v: 0 };
      stage.setPointerCapture?.(e.pointerId);
      hover = { x: 0, y: 0 };
    };
    const onMove = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const dx = e.clientX - drag.sx;
      const dy = e.clientY - drag.sy;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      drag.moved = true;
      const now = performance.now();
      drag.v = ((e.clientX - drag.lastX) * 0.5) / Math.max(1, (now - drag.lastT) / 16.7);
      drag.lastX = e.clientX;
      drag.lastT = now;
      pos.y = drag.y + dx * 0.5;
      pos.x = Math.max(-35, Math.min(35, drag.x - dy * 0.35));
      write();
    };
    const onUp = (e: PointerEvent) => {
      if (!drag || drag.id !== e.pointerId) return;
      const { moved, v } = drag;
      drag = null;
      if (moved) {
        // Keep the flick's momentum, then settle on whichever full turn faces the viewer.
        const coast = reduced ? 0 : v * 14;
        target.y = Math.round((pos.y + coast) / 360) * 360;
        target.x = 0;
        vel.y = reduced ? 0 : v;
      } else {
        // A click flips it once.
        target.y = Math.round(pos.y / 360) * 360 + 360;
      }
      if (reduced) {
        pos.y = target.y;
        pos.x = target.x;
      }
      kick();
    };

    panel.addEventListener("pointermove", onPanelMove);
    panel.addEventListener("pointerleave", onPanelLeave);
    stage.addEventListener("pointerdown", onDown);
    stage.addEventListener("pointermove", onMove);
    stage.addEventListener("pointerup", onUp);
    stage.addEventListener("pointercancel", onUp);
    write();
    return () => {
      panel.removeEventListener("pointermove", onPanelMove);
      panel.removeEventListener("pointerleave", onPanelLeave);
      stage.removeEventListener("pointerdown", onDown);
      stage.removeEventListener("pointermove", onMove);
      stage.removeEventListener("pointerup", onUp);
      stage.removeEventListener("pointercancel", onUp);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Shield and brackets are only seen from the front: from behind, the tile hides them.
  const layer = "absolute inset-0 [backface-visibility:hidden] [transform-style:preserve-3d]";

  return (
    <div
      ref={stageRef}
      className="logo3d relative aspect-square w-full max-w-[30rem] cursor-grab touch-none select-none active:cursor-grabbing"
      style={{ perspective: 1100 }}
      aria-hidden="true"
    >
      {/* Shadow on the "floor", outside the 3D scene so it stays soft */}
      <div className="logo3d-shadow pointer-events-none absolute bottom-[9%] left-1/2 h-[9%] w-[46%] -translate-x-1/2 rounded-[50%] bg-black/45 blur-xl" />

      <div className="absolute inset-[17%] [transform-style:preserve-3d]" style={{ transform: "rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))" }}>
        {/* Scan rings orbiting the mark */}
        {[
          { tilt: "rotateX(74deg) rotateY(-14deg)", size: "-inset-[34%]", dur: "18s", dot: BRAND_HEX.accent },
          { tilt: "rotateX(64deg) rotateY(38deg)", size: "-inset-[26%]", dur: "13s", dot: "#8fb0ff" },
          { tilt: "rotateY(78deg) rotateX(12deg)", size: "-inset-[40%]", dur: "24s", dot: BRAND_HEX.accent },
        ].map((ring, i) => (
          <div key={i} className={`absolute ${ring.size} [transform-style:preserve-3d]`} style={{ transform: ring.tilt }}>
            <div className="logo3d-orbit absolute inset-0 rounded-full border border-[#45d3ea]/20" style={{ animationDuration: ring.dur, animationDirection: i === 1 ? "reverse" : "normal" }}>
              <span
                className="absolute top-0 left-1/2 size-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: ring.dot, boxShadow: `0 0 12px 3px ${ring.dot}` }}
              />
            </div>
          </div>
        ))}

        {/* The tile: slices stacked in depth, the back one carries the mark too */}
        <div className="logo3d-enter-tile absolute inset-0 [transform-style:preserve-3d]">
          {Array.from({ length: TILE_LAYERS }, (_, i) => {
            const front = i === 0;
            const back = i === TILE_LAYERS - 1;
            const t = i / (TILE_LAYERS - 1);
            return (
              <div
                key={i}
                className="absolute inset-0 rounded-[25%] [backface-visibility:visible]"
                style={{
                  transform: `translateZ(${-i * TILE_STEP}px)${back ? " rotateY(180deg)" : ""}`,
                  background: front
                    ? `linear-gradient(135deg, ${BRAND_HEX.tileFrom}, ${BRAND_HEX.tileTo})`
                    : back
                      ? `linear-gradient(135deg, ${BRAND_HEX.tileTo}, #16307f)`
                      : mix("#1d3a9c", "#081131", t),
                  boxShadow: front ? "inset 0 1px 0 rgb(255 255 255 / 0.25), inset 0 0 0 1px rgb(255 255 255 / 0.08)" : "inset 0 0 0 1px rgb(255 255 255 / 0.05)",
                }}
              >
                {front ? (
                  <>
                    {/* Light that moves with the turn */}
                    <div className="logo3d-sheen absolute inset-0 rounded-[25%]" />
                    <div className="absolute inset-0 rounded-[25%] bg-[radial-gradient(circle_at_50%_45%,rgb(69_211_234/0.22),transparent_60%)]" />
                  </>
                ) : null}
                {back ? (
                  <ShieldSvg stroke="rgb(244 247 255 / 0.35)" className="absolute inset-[18%] size-[64%] opacity-80">
                    <path d={MARK.brackets} stroke="rgb(69 211 234 / 0.45)" strokeWidth={MARK.bracketWidth} strokeLinecap="round" strokeLinejoin="round" />
                  </ShieldSvg>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* The shield, with depth of its own, floating in front of the tile */}
        <div className="logo3d-enter-shield absolute inset-0 [transform-style:preserve-3d]">
          {Array.from({ length: SHIELD_LAYERS }, (_, i) => {
            const front = i === 0;
            return (
              <div key={i} className={layer} style={{ transform: `translateZ(${SHIELD_Z - i * 1.4}px)` }}>
                <ShieldSvg
                  stroke={front ? BRAND_HEX.shield : mix("#9db3ff", "#2a3f8f", i / SHIELD_LAYERS)}
                  fill={front ? "rgb(244 247 255 / 0.10)" : undefined}
                  className="absolute inset-0 size-full [backface-visibility:hidden]"
                >
                  {front ? (
                    <>
                      <defs>
                        <clipPath id="logo3d-shield-clip">
                          <path d={MARK.shield} />
                        </clipPath>
                        <linearGradient id="logo3d-scan" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0" stopColor={BRAND_HEX.accent} stopOpacity="0" />
                          <stop offset="0.85" stopColor={BRAND_HEX.accent} stopOpacity="0.35" />
                          <stop offset="1" stopColor="#c9f6ff" stopOpacity="0.95" />
                        </linearGradient>
                      </defs>
                      <g clipPath="url(#logo3d-shield-clip)">
                        <rect x="7" y="-7" width="18" height="7" fill="url(#logo3d-scan)" className="logo3d-scan" />
                      </g>
                    </>
                  ) : null}
                </ShieldSvg>
              </div>
            );
          })}
        </div>

        {/* The code brackets, glowing, closest to the viewer */}
        <div className="logo3d-enter-brackets absolute inset-0 [transform-style:preserve-3d]">
          {[0, 1, 2].map((i) => (
            <div key={i} className={layer} style={{ transform: `translateZ(${BRACKETS_Z - i * 1.6}px)` }}>
              <svg viewBox={MARK.viewBox} className="absolute inset-0 size-full [backface-visibility:hidden]" fill="none" aria-hidden="true">
                <path
                  d={MARK.brackets}
                  stroke={i === 0 ? BRAND_HEX.accent : mix("#45d3ea", "#145a7a", i / 2)}
                  strokeWidth={MARK.bracketWidth}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={i === 0 ? { filter: "drop-shadow(0 0 3px rgb(69 211 234 / 0.9))" } : undefined}
                />
              </svg>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
