"use client";

import { ActivityIcon, BotIcon, FileCode2Icon, GlobeIcon, LayoutDashboardIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { LogoMark } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

// Hero diagram, drawn as a small 3D model with CSS transforms (no WebGL, nothing to download):
// SAST, DAST, IAST and the AI agent sit on "your machine" and feed AegisCode; only metadata
// crosses the wall to the dashboard. Drag to turn it, pick a block to read what it does.
//
// The camera angle lives in two CSS variables on the stage (--rx tilt, --rz turn). One
// requestAnimationFrame loop eases them towards a target and stops as soon as it settles, so
// the page does no work while nobody touches the model and it is out of view.

type NodeId = "sast" | "dast" | "iast" | "agent" | "core" | "dash";

type DiagramNode = {
  id: NodeId;
  label: string;
  short?: string; // label on the model when the full one is too wide
  note: string;
  detail: string;
  icon: React.ComponentType<{ className?: string }>;
  x: number; // centre on the floor, world px
  y: number;
  size: number;
  height: number;
};

const NODES: DiagramNode[] = [
  {
    id: "sast",
    label: "SAST",
    note: "reads the code",
    detail: "Taint rules for JavaScript and TypeScript run in a container with no network. Your source is read on your machine and never leaves it.",
    icon: FileCode2Icon,
    x: 100, y: 52, size: 54, height: 26,
  },
  {
    id: "dast",
    label: "DAST",
    note: "attacks the app",
    detail: "OWASP ZAP attacks your running app on localhost, aimed at the routes found in the code, and confirms which findings are real.",
    icon: GlobeIcon,
    x: 100, y: 142, size: 54, height: 26,
  },
  {
    id: "iast",
    label: "IAST",
    note: "watches it run · soon",
    detail: "Coming soon: watches the app from the inside while it runs, to tie a request to the exact line that handled it.",
    icon: ActivityIcon,
    x: 100, y: 232, size: 54, height: 26,
  },
  {
    id: "agent",
    label: "Your AI agent",
    short: "AI agent",
    note: "asks and fixes",
    detail: "Your coding agent calls AegisCode over MCP, reads the findings and writes the fixes, all inside your editor.",
    icon: BotIcon,
    x: 100, y: 322, size: 54, height: 26,
  },
  {
    id: "core",
    label: "AegisCode",
    note: "correlates, anonymizes",
    detail: "Merges SAST and DAST results, strips code, strings and secrets, and shows you exactly what would be sent before anything goes.",
    icon: LogoMark,
    x: 285, y: 187, size: 92, height: 46,
  },
  {
    id: "dash",
    label: "Dashboard",
    note: "metadata only",
    detail: "After you approve, receives only each finding's type, severity, file and line. Your team triages there; it never sees a line of source.",
    icon: LayoutDashboardIcon,
    x: 540, y: 187, size: 58, height: 28,
  },
];

const WORLD = { w: 600, d: 374 };
const MACHINE = { x: 30, y: 0, w: 380, d: 374 };
const CLOUD = { x: 490, y: 127, w: 100, d: 120 };
const WALL = { x: 450, y: 52, d: 270, h: 64 };

const HOME = { rx: 34, rz: -6 };
const LIMITS = { rx: [18, 76], rz: [-80, 30] } as const;
const PERSPECTIVE = 1500;
const STAGE_MAX_H = 520;
const FIT_PAD = 4; // px kept free on every side of the stage

const byId = Object.fromEntries(NODES.map((n) => [n.id, n])) as Record<NodeId, DiagramNode>;
const SOURCES: NodeId[] = ["sast", "dast", "iast", "agent"];

function linkPath(from: DiagramNode, to: DiagramNode, bend: number) {
  const mx = (from.x + to.x) / 2;
  return `M ${from.x} ${from.y} C ${mx} ${from.y + bend}, ${mx} ${to.y - bend * 0.4}, ${to.x} ${to.y}`;
}

const LINKS = [
  ...SOURCES.map((id) => ({ from: id, to: "core" as NodeId, d: linkPath(byId[id], byId.core, 0), reverse: id === "agent" })),
  { from: "core" as NodeId, to: "dash" as NodeId, d: `M ${byId.core.x} ${byId.core.y} L ${byId.dash.x} ${byId.dash.y}`, reverse: false },
];

const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));

// ---- Keeping the model inside its own area -------------------------------------------------
// The model's footprint on screen changes as it turns. Every frame we project its outline (the
// corners of the slabs, the wall and the blocks, plus the labels) exactly as the browser does,
// then scale and centre it so it always fits the stage: whatever the angle, it never spills
// onto the text around it.

type Pt = [number, number, number];
const corners = (x: number, y: number, w: number, d: number, z: number): Pt[] => [
  [x, y, z], [x + w, y, z], [x, y + d, z], [x + w, y + d, z],
];
const OUTLINE: Pt[] = [
  ...corners(MACHINE.x, MACHINE.y, MACHINE.w, MACHINE.d, 0),
  ...corners(MACHINE.x, MACHINE.y, MACHINE.w, MACHINE.d, -14),
  ...corners(CLOUD.x, CLOUD.y, CLOUD.w, CLOUD.d, 0),
  ...corners(CLOUD.x, CLOUD.y, CLOUD.w, CLOUD.d, -14),
  [WALL.x, WALL.y, WALL.h], [WALL.x, WALL.y + WALL.d, WALL.h],
  ...NODES.flatMap((n) => corners(n.x - n.size / 2, n.y - n.size / 2, n.size, n.size, n.height)),
];

// Where a world point lands on screen at scale 1, relative to the stage centre: the same
// rotateZ, then rotateX, then perspective that CSS applies. k is the perspective enlargement.
function project([x, y, z]: Pt, rx: number, rz: number) {
  const a = (rz * Math.PI) / 180;
  const b = (rx * Math.PI) / 180;
  const px = x - WORLD.w / 2;
  const py = y - WORLD.d / 2;
  const x1 = px * Math.cos(a) - py * Math.sin(a);
  const y1 = px * Math.sin(a) + py * Math.cos(a);
  const y2 = y1 * Math.cos(b) - z * Math.sin(b);
  const z2 = y1 * Math.sin(b) + z * Math.cos(b);
  const k = PERSPECTIVE / (PERSPECTIVE - z2);
  return { x: x1 * k, y: y2 * k, k };
}

type LabelSizes = Partial<Record<NodeId, { w: number; h: number }>>;

function footprint(rx: number, rz: number, labels: LabelSizes) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  const add = (x: number, y: number) => {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  };
  for (const pt of OUTLINE) {
    const p = project(pt, rx, rz);
    add(p.x, p.y);
  }
  // Labels face the camera, so their box is flat on screen around their anchor (see billboard).
  for (const n of NODES) {
    const { w, h } = labels[n.id] ?? { w: 70, h: 22 };
    if (SOURCES.includes(n.id)) {
      const p = project([n.x, n.y, n.height / 2], rx, rz);
      const gap = Math.round(n.size * 0.62);
      add(p.x - (gap + w) * p.k, p.y - (h / 2) * p.k);
      add(p.x - gap * p.k, p.y + (h / 2) * p.k);
    } else {
      const p = project([n.x, n.y, n.height], rx, rz);
      const gap = Math.round(n.size * 0.42);
      add(p.x - (w / 2) * p.k, p.y - (gap + h) * p.k);
      add(p.x + (w / 2) * p.k, p.y);
    }
  }
  return { minX, maxX, minY, maxY };
}

// A box made of five faces (the bottom is never seen). Each face is placed with matrix3d so its
// outward side faces away from the box; backface-visibility then hides the faces turned away.
function Box({
  x0, y0, w, d, zTop, h, className, topClassName, sideClassName, children, onSelect,
}: {
  x0: number; y0: number; w: number; d: number; zTop: number; h: number;
  className?: string; topClassName?: string; sideClassName?: string;
  children?: React.ReactNode; onSelect?: () => void;
}) {
  const face = "absolute top-0 left-0 origin-top-left [backface-visibility:hidden]";
  const side = cn(face, "flow3d-side", sideClassName);
  return (
    <div className={cn("absolute top-0 left-0 [transform-style:preserve-3d]", className)} onClick={onSelect}>
      <div className={side} style={{ width: w, height: h, transform: `matrix3d(1,0,0,0, 0,0,-1,0, 0,1,0,0, ${x0},${y0 + d},${zTop},1)` }} />
      <div className={side} style={{ width: w, height: h, transform: `matrix3d(-1,0,0,0, 0,0,-1,0, 0,-1,0,0, ${x0 + w},${y0},${zTop},1)` }} />
      <div className={cn(side, "flow3d-side-dark")} style={{ width: d, height: h, transform: `matrix3d(0,-1,0,0, 0,0,-1,0, 1,0,0,0, ${x0 + w},${y0 + d},${zTop},1)` }} />
      <div className={cn(side, "flow3d-side-dark")} style={{ width: d, height: h, transform: `matrix3d(0,1,0,0, 0,0,-1,0, -1,0,0,0, ${x0},${y0},${zTop},1)` }} />
      <div className={cn(face, "flex items-center justify-center", topClassName)} style={{ width: w, height: d, transform: `translate3d(${x0}px,${y0}px,${zTop}px)` }}>
        {children}
      </div>
    </div>
  );
}

// Something that always faces the camera: undo the stage's turn and tilt at its own position.
// Sources put their label to the screen-left of the block, AegisCode and the dashboard above it.
function billboard(n: DiagramNode) {
  const face = "rotateZ(calc(var(--rz) * -1)) rotateX(calc(var(--rx) * -1))";
  if (SOURCES.includes(n.id)) {
    return `translate3d(${n.x}px,${n.y}px,${n.height / 2}px) ${face} translate(calc(-100% - ${Math.round(n.size * 0.62)}px), -50%)`;
  }
  return `translate3d(${n.x}px,${n.y}px,${n.height}px) ${face} translate(-50%, calc(-100% - ${Math.round(n.size * 0.42)}px))`;
}

export function FlowDiagram() {
  const frameRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<NodeId>("core");
  const [hovered, setHovered] = useState<NodeId | null>(null);
  const [stageH, setStageH] = useState(360);
  const modelRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const stage = useRef({ w: 0, h: 0, homeScale: 1 });
  const labelSizes = useRef<LabelSizes>({});
  const [reducedMotion, setReducedMotion] = useState(false);

  const view = useRef({ rx: HOME.rx, rz: HOME.rz, trx: HOME.rx, trz: HOME.rz });
  // Where the viewer left the model (after a drag, the arrow keys or reset); hovering leans
  // away from this pose a little and leaving puts it back.
  const rest = useRef({ rx: HOME.rx, rz: HOME.rz });
  const drag = useRef<{ id: number; x: number; y: number; rx: number; rz: number; moved: boolean } | null>(null);
  const raf = useRef(0);
  const reduced = useRef(false);

  // Write the camera angle, then scale and centre the model so this pose fits the stage. It
  // never grows past its size at the home pose, so turning only ever shrinks it to fit.
  const write = useCallback(() => {
    const el = stageRef.current;
    const model = modelRef.current;
    const port = viewportRef.current;
    const { w, h, homeScale } = stage.current;
    if (!el || !model || !port || !w) return;
    const { rx, rz } = view.current;
    el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
    el.style.setProperty("--rz", `${rz.toFixed(2)}deg`);
    const b = footprint(rx, rz, labelSizes.current);
    const fit = Math.min((w - FIT_PAD * 2) / (b.maxX - b.minX), (h - FIT_PAD * 2) / (b.maxY - b.minY));
    const s = Math.min(fit, homeScale);
    const ox = (-s * (b.minX + b.maxX)) / 2;
    const oy = (-s * (b.minY + b.maxY)) / 2;
    // Scale inside the perspective (exact), centre outside it (moves the finished picture as is).
    model.style.transform = `scale(${s.toFixed(4)})`;
    port.style.transform = `translate(${ox.toFixed(1)}px,${oy.toFixed(1)}px)`;
    model.style.opacity = "1";
  }, []);

  // One loop that eases the camera towards its target and stops as soon as it gets there. The
  // model never moves on its own: only the cursor, a drag or the keyboard set a new target.
  const loop = useRef<(t: number) => void>(() => {});
  const kick = useCallback(() => {
    if (!raf.current) raf.current = requestAnimationFrame((t) => loop.current(t));
  }, []);

  useEffect(() => {
    loop.current = () => {
      raf.current = 0;
      const v = view.current;
      const k = reduced.current ? 1 : 0.12;
      v.rx += (v.trx - v.rx) * k;
      v.rz += (v.trz - v.rz) * k;
      const settled = Math.abs(v.trx - v.rx) < 0.01 && Math.abs(v.trz - v.rz) < 0.01;
      if (settled) {
        v.rx = v.trx;
        v.rz = v.trz;
      }
      write();
      if (!settled) kick();
    };
  }, [kick, write]);

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;
    const mq = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
    const onMotion = () => {
      reduced.current = Boolean(mq?.matches);
      setReducedMotion(reduced.current);
    };
    onMotion();
    mq?.addEventListener?.("change", onMotion);

    const measureLabels = () => {
      frame.querySelectorAll<HTMLElement>("[data-node]").forEach((el) => {
        labelSizes.current[el.dataset.node as NodeId] = { w: el.offsetWidth, h: el.offsetHeight };
      });
    };
    const fit = () => {
      measureLabels();
      // The stage is as tall as the model at its starting pose needs when it fills the width.
      const w = frame.clientWidth;
      const b = footprint(HOME.rx, HOME.rz, labelSizes.current);
      const byWidth = Math.min(1.4, (w - FIT_PAD * 2) / (b.maxX - b.minX));
      const h = Math.round(Math.min(STAGE_MAX_H, (b.maxY - b.minY) * byWidth + FIT_PAD * 2));
      const homeScale = Math.min(byWidth, (h - FIT_PAD * 2) / (b.maxY - b.minY));
      stage.current = { w, h, homeScale };
      setStageH(h);
      write();
    };
    fit();
    // Web fonts change the label widths once they arrive.
    void document.fonts?.ready.then(fit);
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(fit) : null;
    ro?.observe(frame);

    write();
    return () => {
      mq?.removeEventListener?.("change", onMotion);
      ro?.disconnect();
      if (raf.current) cancelAnimationFrame(raf.current);
      raf.current = 0;
    };
  }, [write]);

  const aim = (rx: number, rz: number) => {
    const v = view.current;
    v.trx = clamp(rx, LIMITS.rx);
    v.trz = clamp(rz, LIMITS.rz);
    kick();
  };
  const settleAt = (rx: number, rz: number) => {
    rest.current = { rx: clamp(rx, LIMITS.rx), rz: clamp(rz, LIMITS.rz) };
    aim(rx, rz);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const v = view.current;
    drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, rx: v.trx, rz: v.trz, moved: false };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) {
      // Hover: lean a few degrees towards the cursor (mouse and pen only).
      if (e.pointerType === "touch" || reduced.current) return;
      const box = e.currentTarget.getBoundingClientRect();
      const px = (e.clientX - box.left) / box.width - 0.5;
      const py = (e.clientY - box.top) / box.height - 0.5;
      aim(rest.current.rx + py * 8, rest.current.rz - px * 14);
      return;
    }
    const dx = e.clientX - g.x;
    const dy = e.clientY - g.y;
    if (!g.moved && Math.hypot(dx, dy) < 4) return;
    if (!g.moved) {
      g.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
    }
    // Touch keeps vertical swipes for scrolling the page (touch-action: pan-y), so only mice tilt.
    settleAt(e.pointerType === "touch" ? g.rx : g.rx - dy * 0.25, g.rz - dx * 0.32);
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g || g.id !== e.pointerId) return;
    drag.current = null;
    if (g.moved) {
      // A drag is not a click on whatever block it ended over.
      const swallow = (ev: Event) => {
        ev.stopPropagation();
        ev.preventDefault();
      };
      window.addEventListener("click", swallow, { capture: true, once: true });
      setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
    }
  };
  const onPointerLeave = () => {
    if (!drag.current) aim(rest.current.rx, rest.current.rz);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 12 : 5;
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [0, step],
      ArrowRight: [0, -step],
      ArrowUp: [-step, 0],
      ArrowDown: [step, 0],
    };
    const move = moves[e.key];
    if (!move || (e.target as HTMLElement).tagName === "BUTTON") return;
    e.preventDefault();
    settleAt(rest.current.rx + move[0], rest.current.rz + move[1]);
  };


  const focus = hovered ?? active;
  const lit = (link: (typeof LINKS)[number]) => link.from === focus || link.to === focus;

  return (
    <figure aria-label="Data flow: SAST, DAST, IAST and your AI agent run on your machine; only metadata reaches the dashboard.">
      <div ref={frameRef} className="relative lg:-mr-10 xl:-mr-14">
        {/* A soft glow under the model instead of a card: no edges, no box. */}
        <div className="pointer-events-none absolute -inset-x-10 -top-6 bottom-0 bg-[radial-gradient(ellipse_at_50%_50%,color-mix(in_oklch,var(--primary)_16%,transparent),transparent_62%)]" />

        <div
          ref={stageRef}
          role="group"
          aria-roledescription="3D model"
          aria-label="AegisCode data flow model. Drag or use the arrow keys to turn it."
          tabIndex={0}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          onPointerLeave={onPointerLeave}
          onKeyDown={onKeyDown}
          className="relative cursor-grab touch-pan-y outline-none select-none rounded-2xl focus-visible:ring-2 focus-visible:ring-ring/60 active:cursor-grabbing"
          style={{ height: stageH, ["--rx" as string]: `${HOME.rx}deg`, ["--rz" as string]: `${HOME.rz}deg` }}
        >
          <div ref={viewportRef} className="absolute inset-0" style={{ perspective: PERSPECTIVE }}>
            <div
              ref={modelRef}
              className="absolute top-1/2 left-1/2 opacity-0 transition-opacity duration-500 [transform-style:preserve-3d]"
            >
              <div
                className="absolute [transform-style:preserve-3d] will-change-transform"
                style={{
                  width: WORLD.w,
                  height: WORLD.d,
                  left: -WORLD.w / 2,
                  top: -WORLD.d / 2,
                  transform: "rotateX(var(--rx)) rotateZ(var(--rz))",
                }}
              >
                {/* Your machine */}
                <Box x0={MACHINE.x} y0={MACHINE.y} w={MACHINE.w} d={MACHINE.d} zTop={0} h={14} topClassName="flow3d-slab" />
                <div
                  className="absolute top-0 left-0 rounded-2xl border border-dashed border-primary/40"
                  style={{ width: MACHINE.w - 20, height: MACHINE.d - 20, transform: `translate3d(${MACHINE.x + 10}px,${MACHINE.y + 10}px,0.5px)` }}
                >
                  <span className="absolute top-2 right-3 text-[0.6875rem] font-semibold tracking-wider text-primary/80 uppercase">Your machine</span>
                </div>

                {/* The platform */}
                <Box x0={CLOUD.x} y0={CLOUD.y} w={CLOUD.w} d={CLOUD.d} zTop={0} h={14} topClassName="flow3d-slab" />

                {/* The wall only metadata crosses */}
                <div
                  className="flow3d-wall absolute top-0 left-0 origin-top-left rounded-t-md border border-b-0 border-primary/30"
                  style={{ width: WALL.d, height: WALL.h, transform: `matrix3d(0,1,0,0, 0,0,-1,0, -1,0,0,0, ${WALL.x},${WALL.y},${WALL.h},1)` }}
                />

                {/* Links and the data moving along them */}
                <svg
                  aria-hidden="true"
                  className="absolute top-0 left-0 overflow-visible"
                  width={WORLD.w}
                  height={WORLD.d}
                  style={{ transform: "translateZ(1px)" }}
                >
                  {LINKS.map((link) => {
                    const toDash = link.to === "dash";
                    const on = lit(link);
                    return (
                      <g key={`${link.from}-${link.to}`}>
                        <path
                          d={link.d}
                          fill="none"
                          strokeLinecap="round"
                          strokeWidth={on ? 3 : 2}
                          className="transition-[stroke,opacity] duration-300"
                          stroke={toDash ? "var(--success)" : on ? "var(--primary)" : "var(--muted-foreground)"}
                          opacity={on ? 0.9 : 0.35}
                          strokeDasharray={toDash ? "6 6" : undefined}
                        />
                        {reducedMotion
                          ? null
                          : [0, 1].map((i) => (
                              <g key={i} opacity={on || toDash ? 1 : 0.55}>
                                <circle r={7} fill={toDash ? "var(--success)" : "var(--brand-accent)"} opacity={0.22} />
                                <circle r={3.2} fill={toDash ? "var(--success)" : "var(--brand-accent)"} />
                                <animateMotion
                                  dur={toDash ? "2.6s" : "3.2s"}
                                  // A negative start puts each dot mid-path from the first frame (no dot parked at 0,0).
                                  begin={`-${i * (toDash ? 1.3 : 1.6) + Math.max(0, SOURCES.indexOf(link.from)) * 0.4}s`}
                                  repeatCount="indefinite"
                                  path={link.d}
                                  keyPoints={link.reverse ? "1;0" : "0;1"}
                                  keyTimes="0;1"
                                  calcMode="linear"
                                />
                              </g>
                            ))}
                      </g>
                    );
                  })}
                </svg>

                {/* Blocks */}
                {NODES.map((n) => {
                  const core = n.id === "core";
                  const on = focus === n.id;
                  const Icon = n.icon;
                  return (
                    <Box
                      key={n.id}
                      x0={n.x - n.size / 2}
                      y0={n.y - n.size / 2}
                      w={n.size}
                      d={n.size}
                      zTop={n.height}
                      h={n.height}
                      onSelect={() => setActive(n.id)}
                      className="cursor-pointer"
                      sideClassName={cn(core ? "flow3d-core-side" : n.id === "dash" ? "flow3d-dash-side" : undefined, on && "flow3d-side-on")}
                      topClassName={cn(
                        "rounded-[3px] border transition-colors duration-300",
                        core ? "flow3d-core-top border-primary/60" : "flow3d-top",
                        on && !core && "border-primary/60",
                      )}
                    >
                      <Icon className={cn(core ? "size-12 text-white drop-shadow" : "size-6", !core && (on ? "text-primary" : "text-foreground/75"))} />
                    </Box>
                  );
                })}

                {/* Labels, always facing the camera */}
                {NODES.map((n) => {
                  const on = active === n.id;
                  return (
                    <button
                      key={n.id}
                      type="button"
                      aria-pressed={on}
                      aria-label={n.label}
                      data-node={n.id}
                    title={n.detail}
                      onClick={() => setActive(n.id)}
                      onPointerEnter={() => setHovered(n.id)}
                      onPointerLeave={() => setHovered((h) => (h === n.id ? null : h))}
                      onFocus={() => setHovered(n.id)}
                      onBlur={() => setHovered((h) => (h === n.id ? null : h))}
                      className={cn(
                        "absolute top-0 left-0 rounded-lg border px-2 py-1 text-center whitespace-nowrap shadow-sm transition-colors duration-200 outline-none",
                        "focus-visible:ring-2 focus-visible:ring-ring/70",
                        on ? "border-primary/50 bg-card/95" : "border-border/60 bg-card/75 hover:bg-card/95",
                      )}
                      style={{ transform: billboard(n) }}
                    >
                      <span className={cn("block text-xs leading-tight font-medium", on && "text-primary")}>{n.short ?? n.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      <figcaption className="mt-3 flex flex-wrap justify-center gap-x-6 gap-y-1 text-xs text-muted-foreground">
        <span>
          <span className="text-foreground">Stays local:</span> code, strings, secrets
        </span>
        <span>
          <span className="text-success">Sent, after you approve:</span> type, severity, file and line
        </span>
      </figcaption>
    </figure>
  );
}
