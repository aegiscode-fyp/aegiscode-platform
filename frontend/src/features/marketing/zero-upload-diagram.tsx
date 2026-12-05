"use client";

import { BugIcon, CodeXmlIcon, FlaskConicalIcon, GaugeIcon, LayoutDashboardIcon, RadarIcon } from "lucide-react";
import { forwardRef, useRef, type ReactNode } from "react";

import { LogoMark } from "@/components/brand/logo";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { cn } from "@/lib/utils";

const Node = forwardRef<HTMLDivElement, { children: ReactNode; label: string; className?: string }>(
  ({ children, label, className }, ref) => (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={ref}
        className={cn(
          "z-10 flex size-14 items-center justify-center rounded-2xl border bg-card shadow-sm",
          className,
        )}
      >
        {children}
      </div>
      <span className="text-center font-mono text-[0.7rem] text-muted-foreground">{label}</span>
    </div>
  ),
);
Node.displayName = "Node";

/** Animated "zero-upload" data flow: engines run locally, only findings reach the platform. */
export function ZeroUploadDiagram() {
  const container = useRef<HTMLDivElement>(null);
  const code = useRef<HTMLDivElement>(null);
  const sast = useRef<HTMLDivElement>(null);
  const dast = useRef<HTMLDivElement>(null);
  const iast = useRef<HTMLDivElement>(null);
  const scanner = useRef<HTMLDivElement>(null);
  const platform = useRef<HTMLDivElement>(null);

  const beam = { pathColor: "var(--muted-foreground)", gradientStartColor: "var(--primary)", gradientStopColor: "var(--chart-2)" };

  return (
    <div
      ref={container}
      className="relative mx-auto grid w-full max-w-3xl grid-cols-[auto_1fr_auto_1fr_auto] items-center gap-2 rounded-2xl border bg-background/60 p-6 backdrop-blur sm:p-10"
    >
      <div className="flex flex-col gap-6">
        <Node ref={code} label="your code">
          <CodeXmlIcon className="size-6" />
        </Node>
      </div>
      <div />
      <div className="flex flex-col gap-4">
        <Node ref={sast} label="SAST">
          <BugIcon className="size-5 text-primary" />
        </Node>
        <Node ref={dast} label="DAST">
          <RadarIcon className="size-5 text-primary" />
        </Node>
        <Node ref={iast} label="IAST">
          <FlaskConicalIcon className="size-5 text-primary" />
        </Node>
      </div>
      <div />
      <div className="flex flex-col items-center gap-6">
        <Node ref={scanner} label="local report" className="size-16 border-primary/40">
          <LogoMark className="size-8" />
        </Node>
        <Node ref={platform} label="dashboard" className="size-16">
          <LayoutDashboardIcon className="size-6" />
        </Node>
      </div>

      <AnimatedBeam containerRef={container} fromRef={code} toRef={sast} curvature={30} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={code} toRef={dast} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={code} toRef={iast} curvature={-30} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={sast} toRef={scanner} curvature={10} delay={0.6} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={dast} toRef={scanner} delay={0.6} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={iast} toRef={scanner} curvature={-10} delay={0.6} {...beam} />
      <AnimatedBeam containerRef={container} fromRef={scanner} toRef={platform} delay={1.2} {...beam} />

      <div className="col-span-5 mt-4 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 font-mono text-[0.7rem] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span className="size-1.5 rounded-full bg-primary" /> sent: fingerprint · type · severity · CWE
        </span>
        <span className="inline-flex items-center gap-1.5">
          <GaugeIcon className="size-3" /> never sent: code · paths · snippets
        </span>
      </div>
    </div>
  );
}
