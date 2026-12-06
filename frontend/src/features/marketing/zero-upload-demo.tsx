"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

import { cn } from "@/lib/utils";

// An illustrative Express route with three planted bugs. The demo plays the real AegisCode
// flow on it: scan locally, find, strip everything but metadata, send only that.

type Tok = [text: string, kind?: "kw" | "str" | "fn" | "cm" | "num"];

const CODE: Tok[][] = [
  [["import", "kw"], [" express "], ["from", "kw"], [' "express"', "str"], [";"]],
  [["import", "kw"], [" { db } "], ["from", "kw"], [' "./db.js"', "str"], [";"]],
  [["const", "kw"], [" STRIPE_KEY = "], ['"sk_live_51HxQ2v9ZkP0"', "str"], [";"]],
  [],
  [["export const", "kw"], [" router = express."], ["Router", "fn"], ["();"]],
  [["router."], ["get", "fn"], ["("], ['"/products"', "str"], [", "], ["async", "kw"], [" (req, res) => {"]],
  [["  const", "kw"], [" q = req.query.search;"]],
  [["  const", "kw"], [" rows = "], ["await", "kw"], [" db."], ["query", "fn"], ["("]],
  [['    "SELECT * FROM products WHERE name = \'"', "str"], [" + q + "], ["\"'\"", "str"]],
  [["  );"]],
  [["  res."], ["send", "fn"], ["(`<h1>Results for ${q}</h1>`);"]],
  [["});"]],
];

type Finding = {
  line: number;
  /** The slug AegisCode sends. */
  type: string;
  /** What a person calls it. */
  label: string;
  severity: "critical" | "high";
  engines: string;
  cwe: string;
};

const FINDINGS: Finding[] = [
  { line: 9, type: "sql-injection", label: "SQL injection", severity: "critical", engines: "SAST + DAST", cwe: "CWE-89" },
  { line: 11, type: "xss", label: "Cross-site scripting", severity: "high", engines: "SAST + DAST", cwe: "CWE-79" },
  { line: 3, type: "hardcoded-secret", label: "Hard-coded secret", severity: "high", engines: "SAST", cwe: "CWE-798" },
];

const FILE = "src/routes/products.js";

const PHASES = ["Scan", "Find", "Strip", "Send"] as const;
type Phase = -1 | 0 | 1 | 2 | 3;

// How long each phase lasts while the demo loops, in ms. "3" is the pause on the result.
const DURATION: Record<0 | 1 | 2 | 3, number> = { 0: 1700, 1: 1500, 2: 1300, 3: 3200 };
// After a visitor picks a step, wait this long before looping again.
const RESUME_AFTER = 6000;

const TOKEN_CLASS: Record<NonNullable<Tok[1]>, string> = {
  kw: "text-[oklch(0.55_0.17_300)] dark:text-[oklch(0.75_0.13_300)]",
  str: "text-[oklch(0.5_0.13_150)] dark:text-[oklch(0.78_0.12_150)]",
  fn: "text-primary",
  cm: "text-muted-foreground",
  num: "text-sev-high",
};

const SEV_TEXT = { critical: "text-sev-critical", high: "text-sev-high" } as const;
const SEV_BAR = { critical: "border-l-sev-critical", high: "border-l-sev-high" } as const;
const SEV_WAVE = { critical: "decoration-sev-critical", high: "decoration-sev-high" } as const;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

function subscribeReducedMotion(onChange: () => void): () => void {
  const query = window.matchMedia(REDUCED_MOTION);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeReducedMotion,
    () => window.matchMedia(REDUCED_MOTION).matches,
    () => false,
  );
}

export function ZeroUploadDemo() {
  const [phase, setPhase] = useState<Phase>(-1);
  const [visible, setVisible] = useState(false);
  const [paused, setPaused] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const resumeTimer = useRef<number | undefined>(undefined);
  const reduced = usePrefersReducedMotion();

  // Loop only while the demo is on screen.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), {
      threshold: 0.35,
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearTimeout(resumeTimer.current);
    };
  }, []);

  // Scan → Find → Strip → Send, a pause on the result, then again. Reduced motion: result only.
  useEffect(() => {
    if (!visible || paused) return;
    if (reduced) {
      const timer = window.setTimeout(() => setPhase(3), 0);
      return () => window.clearTimeout(timer);
    }
    const delay = phase < 0 ? 300 : DURATION[phase as 0 | 1 | 2 | 3];
    const timer = window.setTimeout(
      () => setPhase((p) => (p < 0 || p >= 3 ? 0 : ((p + 1) as Phase))),
      delay,
    );
    return () => window.clearTimeout(timer);
  }, [visible, paused, phase, reduced]);

  const jump = (target: Phase) => {
    setPhase(target);
    setPaused(true);
    window.clearTimeout(resumeTimer.current);
    resumeTimer.current = window.setTimeout(() => setPaused(false), RESUME_AFTER);
  };

  const found = phase >= 1;
  const stripped = phase >= 2;
  const sent = phase >= 3;
  const flagged = new Map(FINDINGS.map((f) => [f.line, f]));

  return (
    <div ref={rootRef} className="relative">
      {/* Phase stepper */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <ol className="flex items-center gap-1 text-sm" aria-label="Demo steps">
          {PHASES.map((label, index) => {
            const active = phase === index;
            const done = phase > index;
            return (
              <li key={label} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => jump(index as Phase)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "rounded-md px-2 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    active && "bg-foreground text-background",
                    !active && done && "text-foreground",
                    !active && !done && "text-muted-foreground hover:text-foreground",
                  )}
                >
                  <span className="tabular-nums opacity-50">{index + 1}</span> {label}
                </button>
                {index < PHASES.length - 1 ? <span className="text-muted-foreground/50">→</span> : null}
              </li>
            );
          })}
        </ol>
      </div>

      <p className="sr-only" aria-live={paused ? "polite" : "off"}>
        {phase < 0 && "Demo ready."}
        {phase === 0 && "Scanning the file on the developer's machine."}
        {phase === 1 && "Three issues found: SQL injection, cross-site scripting and a hard-coded secret."}
        {phase === 2 && "Source code, strings and secrets are stripped. Only metadata remains."}
        {phase === 3 && "Only three small metadata records are sent to the dashboard. The 12 lines of code stay local."}
      </p>

      <div className="grid overflow-hidden rounded-xl border bg-card lg:grid-cols-[1.35fr_auto_1fr]">
        {/* Left: the developer's machine */}
        <div className="min-w-0">
          <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">Your machine</span> · <span className="font-mono">{FILE}</span>
            </span>
            <span className={cn("transition-opacity", phase === 0 ? "opacity-100" : "opacity-0")}>scanning…</span>
          </div>
          <div className="relative overflow-hidden py-3 font-mono text-[0.75rem] leading-6 sm:text-[0.8125rem]" aria-hidden="true">
            {/* Scan line */}
            <div
              className={cn(
                "pointer-events-none absolute inset-x-0 top-3 h-6 bg-gradient-to-b from-transparent via-primary/20 to-transparent",
                phase === 0 ? "opacity-100 [animation:demo-scan_1.6s_ease-in-out_forwards]" : "opacity-0",
              )}
            />
            {CODE.map((tokens, index) => {
              const line = index + 1;
              const hit = found ? flagged.get(line) : undefined;
              return (
                <div
                  key={line}
                  className={cn(
                    "relative flex items-center pr-4 transition-colors duration-500",
                  )}
                >
                  <span
                    className={cn(
                      "w-10 shrink-0 border-r pr-3 text-right text-muted-foreground/60 select-none",
                      hit && "border-r-2",
                      hit?.severity === "critical" && "border-r-sev-critical",
                      hit?.severity === "high" && "border-r-sev-high",
                    )}
                  >
                    {line}
                  </span>
                  <span className="pl-4 whitespace-pre">
                    {tokens.length === 0
                      ? " "
                      : tokens.map(([text, kind], t) => (
                          <span
                            key={t}
                            className={cn(
                              "rounded-[3px] transition-[color,background-color] duration-700",
                              !stripped && kind && TOKEN_CLASS[kind],
                              hit && !stripped && text.trim() && "underline decoration-wavy decoration-[1.5px] underline-offset-[5px]",
                              hit && !stripped && SEV_WAVE[hit.severity],
                              stripped && text.trim() && "bg-foreground/12 text-transparent",
                            )}
                            style={stripped ? { transitionDelay: `${index * 45}ms` } : undefined}
                          >
                            {text}
                          </span>
                        ))}
                  </span>
                  {hit ? (
                    <span
                      className={cn(
                        "absolute right-0 bg-[linear-gradient(to_right,transparent,var(--card)_1.75rem)] py-0.5 pr-4 pl-9 font-sans text-[0.75rem] italic transition-all duration-500",
                        SEV_TEXT[hit.severity],
                        found ? "translate-x-0 opacity-100" : "translate-x-2 opacity-0",
                      )}
                    >
                      {hit.label} · {hit.severity}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>

        {/* The boundary */}
        <div className="relative flex items-center justify-center border-y bg-muted/40 px-3 py-2 lg:border-x lg:border-y-0 lg:py-0">
          <span
            className={cn(
              "text-[0.6875rem] font-medium tracking-[0.2em] text-muted-foreground uppercase transition-colors lg:[writing-mode:vertical-rl]",
              sent && "text-success",
            )}
          >
            {sent ? "metadata only ↓" : "nothing crosses yet"}
          </span>
        </div>

        {/* Right: what the dashboard receives */}
        <div className="min-w-0">
          <div className="flex items-center justify-between border-b px-4 py-2.5 text-xs text-muted-foreground">
            <span>
              <span className="font-medium text-foreground">Dashboard</span> · <span className="font-mono">POST /api/v1/ingest</span>
            </span>
            <span className={cn("transition-opacity", sent ? "text-success opacity-100" : "opacity-0")}>201</span>
          </div>
          <div className="relative space-y-2 p-3 font-mono text-[0.75rem] leading-5">
            {FINDINGS.map((f, index) => (
              <div
                key={f.type}
                className={cn(
                  "rounded-md border border-l-[3px] bg-background py-2 pr-3 pl-3 transition-all duration-500",
                  SEV_BAR[f.severity],
                  sent ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
                )}
                style={{ transitionDelay: sent ? `${index * 180}ms` : "0ms" }}
              >
                <div className="flex items-baseline justify-between gap-2 font-sans">
                  <span className="text-[0.8125rem] font-medium text-foreground">{f.label}</span>
                  <span className={cn("text-[0.75rem] capitalize", SEV_TEXT[f.severity])}>{f.severity}</span>
                </div>
                <div className="mt-1 font-sans text-[0.75rem] text-muted-foreground">Found by {f.engines}</div>
                <div className="mt-1.5 flex justify-between gap-2 text-[0.6875rem] text-muted-foreground">
                  <span>{FILE}:{f.line}</span>
                  <span>{f.cwe}</span>
                </div>
              </div>
            ))}
            {/* Fades in only after the cards have faded out, so the two never overlap. */}
            <p
              className={cn(
                "pointer-events-none absolute inset-0 flex items-center justify-center text-muted-foreground/70 transition-opacity",
                sent ? "opacity-0 duration-150" : "opacity-100 delay-700 duration-500",
              )}
            >
              {found ? "Nothing sent yet…" : "Waiting for the scan…"}
            </p>
          </div>
        </div>
      </div>

      {/* Tally */}
      <div className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-xl border bg-border text-xs">
        <Tally label="lines of code sent" value={sent ? "0" : "–"} accent={sent} />
        <Tally label="secrets sent" value={sent ? "0" : "–"} accent={sent} />
        <Tally label="findings sent" value={sent ? "3" : "–"} />
      </div>
    </div>
  );
}

function Tally({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <div className="bg-card px-4 py-3">
      <div className={cn("landing-display text-3xl tabular-nums transition-colors", accent ? "text-success" : "text-foreground")}>
        {value}
      </div>
      <div className="text-muted-foreground">{label}</div>
    </div>
  );
}
