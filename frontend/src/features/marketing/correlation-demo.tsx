"use client";

import { MergeIcon, SplitIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// The scanner's real rule-based correlation: a SAST finding inside the /products handler and a
// DAST hit on /products?search are the same bug. Confidence uses the scanner's formula:
// 1 - (1 - 0.8)(1 - 0.6) = 0.92.

const SAST = { confidence: 0.8, label: "high" };
const DAST = { confidence: 0.6, label: "medium" };
const MERGED = 1 - (1 - SAST.confidence) * (1 - DAST.confidence);

export function CorrelationDemo() {
  const [merged, setMerged] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  // Once the visitor has used the button, the automatic merge must not undo their choice.
  const touched = useRef(false);

  // Merge once, shortly after the section scrolls into view.
  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    let timer: number | undefined;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) {
          timer = window.setTimeout(() => {
            if (!touched.current) setMerged(true);
          }, 900);
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  const confidence = merged ? MERGED : SAST.confidence;

  return (
    <div ref={rootRef}>
      <p className="sr-only" aria-live="polite">
        {merged
          ? "Merged into one SQL injection finding reported by SAST and DAST, confidence 0.92."
          : "Two separate findings: one from SAST, one from DAST."}
      </p>

      <div className="relative h-[23rem] sm:h-[21rem]" aria-hidden="true">
        {/* SAST finding */}
        <FindingCard
          className={cn(
            "top-0 motion-safe:transition-all motion-safe:duration-700",
            merged ? "translate-y-16 scale-95 opacity-0" : "translate-y-0 opacity-100",
          )}
          engine="SAST"
          engineNote="Semgrep · aegiscode.javascript.sql-injection.tainted-query"
          title="SQL query built from request input"
          where={<span className="font-mono">src/routes/products.js:9</span>}
          confidence={SAST}
        />

        {/* What links them */}
        <div
          className={cn(
            "absolute inset-x-0 top-[9.4rem] flex items-center gap-3 px-4 text-xs text-muted-foreground motion-safe:transition-opacity motion-safe:duration-500 sm:top-[8.9rem]",
            merged ? "opacity-0" : "opacity-100",
          )}
        >
          <span className="h-px flex-1 bg-border" />
          <span>
            same type · <span className="font-mono">/products</span> handler reads{" "}
            <span className="font-mono">search</span>
          </span>
          <span className="h-px flex-1 bg-border" />
        </div>

        {/* DAST finding */}
        <FindingCard
          className={cn(
            "bottom-0 motion-safe:transition-all motion-safe:duration-700",
            merged ? "-translate-y-16 scale-95 opacity-0" : "translate-y-0 opacity-100",
          )}
          engine="DAST"
          engineNote="OWASP ZAP · rule 40018"
          title="Parameter search is injectable"
          where={
            <>
              <span className="font-mono">GET /products?search=</span> · attack{" "}
              <span className="font-mono">&apos; OR 1=1 --</span>
            </>
          }
          confidence={DAST}
        />

        {/* The merged finding */}
        <div
          className={cn(
            "absolute inset-x-0 top-1/2 -translate-y-1/2 rounded-xl border border-l-[3px] border-l-sev-critical bg-card p-5 shadow-[0_18px_40px_-24px_rgb(0_0_0/0.45)] motion-safe:transition-all motion-safe:duration-700",
            merged ? "scale-100 opacity-100" : "pointer-events-none scale-90 opacity-0",
          )}
        >
          <div className="flex items-baseline justify-between gap-3">
            <h3 className="text-lg font-medium">SQL injection</h3>
            <span className="text-sm text-sev-critical">Critical</span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Found by <span className="text-foreground">SAST + DAST</span> · matched by the route-handler rule
          </p>
          <ul className="mt-3 space-y-1 text-[0.8125rem] text-muted-foreground">
            <li>
              <span className="text-foreground">Code</span> · <span className="font-mono">src/routes/products.js:9</span>
            </li>
            <li>
              <span className="text-foreground">Live app</span> · <span className="font-mono">GET /products</span>, parameter{" "}
              <span className="font-mono">search</span>
            </li>
          </ul>
          <p className="mt-4 font-mono text-xs text-muted-foreground">
            1 − (1 − 0.80) × (1 − 0.60) = <span className="text-foreground">0.92</span>
          </p>
        </div>
      </div>

      {/* Confidence meter and control */}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        <div className="min-w-56 flex-1">
          <div className="flex items-baseline justify-between text-sm">
            <span className="text-muted-foreground">Confidence</span>
            <span className="landing-display text-3xl tabular-nums">{confidence.toFixed(2)}</span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full motion-safe:transition-[width,background-color] motion-safe:duration-700",
                merged ? "bg-success" : "bg-foreground/40",
              )}
              style={{ width: `${confidence * 100}%` }}
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            touched.current = true;
            setMerged((m) => !m);
          }}
          className="inline-flex items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm transition-colors hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          {merged ? <SplitIcon className="size-4" aria-hidden="true" /> : <MergeIcon className="size-4" aria-hidden="true" />}
          {merged ? "Show the two findings" : "Correlate them"}
        </button>
      </div>
    </div>
  );
}

function FindingCard({
  className,
  engine,
  engineNote,
  title,
  where,
  confidence,
}: {
  className?: string;
  engine: string;
  engineNote: string;
  title: string;
  where: React.ReactNode;
  confidence: { confidence: number; label: string };
}) {
  return (
    <div className={cn("absolute inset-x-0 rounded-xl border bg-card p-4", className)}>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="rounded-sm bg-foreground px-1.5 py-0.5 font-medium tracking-wide text-background">{engine}</span>
        <span className="truncate text-muted-foreground">{engineNote}</span>
      </div>
      <p className="mt-3 font-medium">{title}</p>
      <p className="mt-1 text-[0.8125rem] text-muted-foreground">{where}</p>
      <p className="mt-2 text-xs text-muted-foreground">
        confidence <span className="text-foreground">{confidence.label}</span> ·{" "}
        <span className="tabular-nums">{confidence.confidence.toFixed(2)}</span>
      </p>
    </div>
  );
}
