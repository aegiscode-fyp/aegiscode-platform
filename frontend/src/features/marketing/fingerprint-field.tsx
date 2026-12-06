"use client";

import { useEffect, useRef } from "react";

// Hero background: a field of SHA-256 fingerprints, the only identity of a finding that ever
// reaches the dashboard. A soft "scanner light" follows the pointer and reveals them; without a
// pointer it drifts slowly on its own. Pointer moves only update two CSS variables, so React
// never re-renders.

const ROWS = 34;
const GROUPS_PER_ROW = 18;

/** Small seeded pseudo-random generator (mulberry32), so server and client render the same text. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildField(): string {
  const next = random(20261206);
  const hex = "0123456789abcdef";
  const rows: string[] = [];
  for (let r = 0; r < ROWS; r++) {
    const groups: string[] = [];
    for (let g = 0; g < GROUPS_PER_ROW; g++) {
      let group = "";
      for (let c = 0; c < 8; c++) group += hex[Math.floor(next() * 16)];
      groups.push(group);
    }
    rows.push(groups.join("  "));
  }
  return rows.join("\n");
}

const FIELD = buildField();

export function FingerprintField() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const area = root?.parentElement;
    if (!root || !area) return;
    // Touch screens and pens get the drifting light only.
    if (!window.matchMedia("(hover: hover) and (pointer: fine)").matches) return;

    let frame = 0;
    const onMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = root.getBoundingClientRect();
        root.style.setProperty("--fx", `${event.clientX - box.left}px`);
        root.style.setProperty("--fy", `${event.clientY - box.top}px`);
        root.dataset.pointer = "on";
      });
    };
    const onLeave = () => {
      cancelAnimationFrame(frame);
      delete root.dataset.pointer;
    };
    area.addEventListener("pointermove", onMove);
    area.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      area.removeEventListener("pointermove", onMove);
      area.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  return (
    <div ref={rootRef} aria-hidden="true" className="fingerprint-field pointer-events-none absolute inset-0 overflow-hidden">
      {/* Always there, barely visible */}
      <pre className="fingerprint-text text-foreground/[0.05]">{FIELD}</pre>
      {/* Lit by the scanner light */}
      <pre className="fingerprint-text fingerprint-lit text-primary/55">{FIELD}</pre>
    </div>
  );
}
