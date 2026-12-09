"use client";

import { ActivityIcon, BotIcon, FileCode2Icon, GlobeIcon, LayoutDashboardIcon } from "lucide-react";
import { useRef } from "react";

import { LogoMark } from "@/components/brand/logo";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { BorderBeam } from "@/components/ui/border-beam";
import { cn } from "@/lib/utils";

// Hero diagram: SAST, DAST and the AI agent meet in AegisCode on the developer's machine; only
// metadata travels on to the dashboard.

function Node({
  nodeRef,
  icon: Icon,
  label,
  note,
  className,
  emphasis,
}: {
  nodeRef: React.RefObject<HTMLDivElement | null>;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  note: string;
  className?: string;
  emphasis?: boolean;
}) {
  return (
    <div className={cn("relative z-10 flex flex-col items-center gap-2 text-center", className)}>
      <div
        ref={nodeRef}
        className={cn(
          "relative flex items-center justify-center rounded-2xl border bg-card shadow-[0_8px_24px_-12px_rgb(0_0_0/0.25)]",
          emphasis ? "size-20 border-primary/40" : "size-14",
        )}
      >
        {emphasis ? (
          <span aria-hidden="true" className="landing-pulse pointer-events-none absolute inset-0 rounded-2xl border border-primary/60" />
        ) : null}
        <Icon className={cn(emphasis ? "size-11 text-primary" : "size-6 text-foreground/80")} />
      </div>
      <div>
        <p className="text-sm font-medium whitespace-nowrap">{label}</p>
        <p className="text-xs whitespace-nowrap text-muted-foreground">{note}</p>
      </div>
    </div>
  );
}

export function FlowDiagram() {
  const containerRef = useRef<HTMLDivElement>(null);
  const sastRef = useRef<HTMLDivElement>(null);
  const dastRef = useRef<HTMLDivElement>(null);
  const iastRef = useRef<HTMLDivElement>(null);
  const agentRef = useRef<HTMLDivElement>(null);
  const coreRef = useRef<HTMLDivElement>(null);
  const dashRef = useRef<HTMLDivElement>(null);

  return (
    <figure aria-label="Data flow: SAST, DAST, IAST and your AI agent run on your machine; only metadata reaches the dashboard.">
      <div ref={containerRef} className="relative flex flex-col items-center gap-8 rounded-3xl border bg-card/60 p-4 backdrop-blur-sm sm:flex-row sm:gap-8 sm:p-6">
        {/* The developer's machine: the three sources and AegisCode */}
        <div className="relative grid w-full grid-cols-[1fr_auto] items-center gap-6 rounded-2xl border border-dashed border-primary/30 bg-primary/[0.03] px-4 pt-10 pb-6 sm:w-auto sm:flex-1 sm:gap-10 sm:px-6">
          <span className="absolute top-3 left-4 text-[0.6875rem] font-medium tracking-wide text-primary/80 uppercase">
            Your machine
          </span>
          <div className="flex flex-col gap-5">
            <Node nodeRef={sastRef} icon={FileCode2Icon} label="SAST" note="reads the code" />
            <Node nodeRef={dastRef} icon={GlobeIcon} label="DAST" note="attacks the app" />
            <Node nodeRef={iastRef} icon={ActivityIcon} label="IAST" note="watches it run · soon" />
            <Node nodeRef={agentRef} icon={BotIcon} label="Your AI agent" note="asks and fixes" />
          </div>
          <Node nodeRef={coreRef} icon={LogoMark} label="AegisCode" note="correlates, anonymizes" emphasis />
        </div>

        <Node nodeRef={dashRef} icon={LayoutDashboardIcon} label="Dashboard" note="metadata only" className="shrink-0 sm:w-24" />

        <BorderBeam size={140} duration={12} colorFrom="var(--primary)" colorTo="var(--brand-accent)" className="opacity-60" />
        <AnimatedBeam containerRef={containerRef} fromRef={sastRef} toRef={coreRef} curvature={-40} pathColor="var(--muted-foreground)" gradientStartColor="var(--primary)" gradientStopColor="var(--brand-accent)" duration={4} />
        <AnimatedBeam containerRef={containerRef} fromRef={dastRef} toRef={coreRef} pathColor="var(--muted-foreground)" gradientStartColor="var(--primary)" gradientStopColor="var(--brand-accent)" duration={4} delay={0.6} />
        <AnimatedBeam containerRef={containerRef} fromRef={iastRef} toRef={coreRef} curvature={15} pathColor="var(--muted-foreground)" gradientStartColor="var(--primary)" gradientStopColor="var(--brand-accent)" duration={4} delay={0.9} />
        <AnimatedBeam containerRef={containerRef} fromRef={agentRef} toRef={coreRef} curvature={40} reverse pathColor="var(--muted-foreground)" gradientStartColor="var(--brand-accent)" gradientStopColor="var(--primary)" duration={4} delay={1.2} />
        <AnimatedBeam containerRef={containerRef} fromRef={coreRef} toRef={dashRef} pathColor="var(--muted-foreground)" gradientStartColor="var(--success)" gradientStopColor="var(--success)" duration={3} delay={2} />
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
