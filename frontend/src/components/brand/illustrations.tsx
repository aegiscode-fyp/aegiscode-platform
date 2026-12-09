/**
 * Spot illustrations in the Aegis Midnight style: a soft brand-tinted backdrop, card-coloured
 * objects with quiet outlines, electric-blue and cyan accents, and the AegisCode mark as a badge.
 * Colours come from theme tokens, so they follow light and dark mode. Decorative only.
 */
import type { ReactNode } from "react";

import { MarkSvg } from "@/components/brand/logo";
import { cn } from "@/lib/utils";

const LINE = "stroke-foreground/25";
const SOFT_LINE = "stroke-foreground/12";

function Sparkle({ x, y, r = 4, className = "fill-brand-accent" }: { x: number; y: number; r?: number; className?: string }) {
  const k = r * 0.28;
  return (
    <path
      className={className}
      d={`M${x} ${y - r}Q${x + k} ${y - k} ${x + r} ${y}Q${x + k} ${y + k} ${x} ${y + r}Q${x - k} ${y + k} ${x - r} ${y}Q${x - k} ${y - k} ${x} ${y - r}Z`}
    />
  );
}

function Frame({ children, className, label }: { children: ReactNode; className?: string; label?: string }) {
  return (
    <svg
      viewBox="0 0 200 140"
      fill="none"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn("h-28 w-auto shrink-0 select-none", className)}
    >
      <circle cx="100" cy="72" r="56" className="fill-brand-soft" />
      <circle cx="100" cy="72" r="66" className="stroke-brand/25" strokeDasharray="1.5 6" strokeLinecap="round" />
      <Sparkle x={34} y={34} r={5} />
      <Sparkle x={168} y={30} r={3.5} className="fill-brand/60" />
      <Sparkle x={162} y={116} r={4} />
      <circle cx="40" cy="108" r="2.5" className="fill-brand/40" />
      {children}
    </svg>
  );
}

/** Window card with a title bar, used by several illustrations. */
function Window({ x, y, w, h }: { x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x} y={y + 3} width={w} height={h} rx="9" className="fill-brand/10" />
      <rect x={x} y={y} width={w} height={h} rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <path d={`M${x} ${y + 15}h${w}`} className={SOFT_LINE} strokeWidth="1.5" />
      <circle cx={x + 9} cy={y + 7.5} r="2" className="fill-sev-critical/70" />
      <circle cx={x + 16} cy={y + 7.5} r="2" className="fill-sev-medium/80" />
      <circle cx={x + 23} cy={y + 7.5} r="2" className="fill-success/70" />
    </>
  );
}

function Lines({ x, y, widths, gap = 9 }: { x: number; y: number; widths: Array<[number, string?]>; gap?: number }) {
  return (
    <>
      {widths.map(([w, cls], i) => (
        <rect key={i} x={x} y={y + i * gap} width={w} height="4" rx="2" className={cls ?? "fill-foreground/12"} />
      ))}
    </>
  );
}

type IllustrationProps = { className?: string; label?: string };

/** No organizations yet: a team gathered under the AegisCode shield. */
export function TeamIllustration(props: IllustrationProps) {
  const person = (cx: number, top: number, s: number, cls: string) => (
    <g className={cls}>
      <circle cx={cx} cy={top + 10 * s} r={10 * s} className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <path
        d={`M${cx - 19 * s} ${top + 44 * s}c0-11 8.5-18 ${19 * s}-18s${19 * s} 7 ${19 * s} 18z`}
        className={cn("fill-card", LINE)}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </g>
  );
  return (
    <Frame {...props}>
      <path d="M62 66c10-16 66-16 76 0" className="stroke-brand-accent/60" strokeWidth="1.5" strokeDasharray="3 4" strokeLinecap="round" />
      {person(66, 62, 0.82, "opacity-80")}
      {person(134, 62, 0.82, "opacity-80")}
      {person(100, 46, 1.1, "")}
      <MarkSvg x="112" y="84" width="26" height="26" />
    </Frame>
  );
}

/** No projects yet: a code window protected by the mark. */
export function RepoIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <Window x={50} y={34} w={100} h={74} />
      <Lines
        x={60}
        y={58}
        widths={[[34, "fill-brand/70"], [58], [44, "fill-brand-accent/80"], [52], [30]]}
      />
      <MarkSvg x="130" y="86" width="30" height="30" />
    </Frame>
  );
}

/** Waiting for the first scan or finding: a radar sweeping. */
export function RadarIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <circle cx="100" cy="72" r="42" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <circle cx="100" cy="72" r="28" className={SOFT_LINE} strokeWidth="1.5" strokeDasharray="3 4" />
      <circle cx="100" cy="72" r="14" className={SOFT_LINE} strokeWidth="1.5" />
      <path d="M100 30v84M58 72h84" className={SOFT_LINE} strokeWidth="1.5" />
      <path d="M100 72V30a42 42 0 0 1 36.4 21z" className="fill-brand-accent/25" />
      <path d="M100 72 136.4 51" className="stroke-brand-accent" strokeWidth="2" strokeLinecap="round" />
      <circle cx="120" cy="56" r="3.5" className="fill-brand-accent" />
      <circle cx="84" cy="92" r="3" className="fill-brand/70" />
      <circle cx="112" cy="98" r="2.5" className="fill-brand/40" />
      <circle cx="100" cy="72" r="3.5" className="fill-brand" />
    </Frame>
  );
}

/** Not enough scans to compare: two reports side by side. */
export function CompareIllustration(props: IllustrationProps) {
  const doc = (x: number, y: number, accent: string) => (
    <>
      <rect x={x} y={y} width="52" height="68" rx="8" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <Lines x={x + 9} y={y + 12} widths={[[22, accent], [34], [28], [34], [18]]} />
    </>
  );
  return (
    <Frame {...props}>
      {doc(42, 40, "fill-brand/70")}
      {doc(106, 34, "fill-brand-accent/80")}
      <circle cx="100" cy="76" r="13" className="fill-brand" />
      <path d="M94 72h12m-3-3 3 3-3 3M106 80H94m3 3-3-3 3-3" className="stroke-primary-foreground" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** No exports yet: a report with a chart and a download badge. */
export function ReportIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <rect x="60" y="28" width="80" height="88" rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <Lines x={70} y={40} widths={[[36, "fill-foreground/25"], [52]]} />
      <path d="M70 100h60" className={SOFT_LINE} strokeWidth="1.5" />
      <rect x="72" y="80" width="9" height="20" rx="2" className="fill-sev-critical/70" />
      <rect x="86" y="70" width="9" height="30" rx="2" className="fill-sev-high/70" />
      <rect x="100" y="76" width="9" height="24" rx="2" className="fill-brand/70" />
      <rect x="114" y="64" width="9" height="36" rx="2" className="fill-brand-accent/80" />
      <circle cx="140" cy="108" r="13" className="fill-brand" />
      <path d="M140 101v12m-4.5-4.5L140 113l4.5-4.5" className="stroke-primary-foreground" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** Activity log: a timeline. */
export function TimelineIllustration(props: IllustrationProps) {
  const row = (y: number, dot: string, w: number) => (
    <>
      <circle cx="70" cy={y} r="5" className={cn(dot, "stroke-card")} strokeWidth="2" />
      <rect x="82" y={y - 6} width={w} height="4" rx="2" className="fill-foreground/25" />
      <rect x="82" y={y + 2} width={w - 14} height="4" rx="2" className="fill-foreground/12" />
    </>
  );
  return (
    <Frame {...props}>
      <rect x="50" y="32" width="100" height="80" rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <path d="M70 48v48" className={SOFT_LINE} strokeWidth="2" />
      {row(50, "fill-brand", 52)}
      {row(72, "fill-brand-accent", 44)}
      {row(94, "fill-foreground/30", 48)}
    </Frame>
  );
}

/** Admins only: a padlock sealed with the mark. */
export function LockedIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <path d="M86 66V54a14 14 0 0 1 28 0v12" className="stroke-foreground/30" strokeWidth="5" strokeLinecap="round" />
      <rect x="74" y="64" width="52" height="44" rx="10" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <circle cx="100" cy="82" r="5" className="fill-brand" />
      <rect x="98" y="84" width="4" height="12" rx="2" className="fill-brand" />
      <MarkSvg x="116" y="92" width="24" height="24" />
    </Frame>
  );
}

/** Nothing matches / not found: a magnifier over a page. */
export function SearchIllustration({ code, ...props }: IllustrationProps & { code?: string }) {
  return (
    <Frame {...props}>
      <rect x="52" y="34" width="80" height="70" rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      {code ? (
        <text x="92" y="66" textAnchor="middle" className="fill-foreground/30 font-mono" fontSize="20" fontWeight="600">
          {code}
        </text>
      ) : (
        <Lines x={62} y={46} widths={[[40, "fill-foreground/25"], [56], [48], [30]]} />
      )}
      <Lines x={62} y={code ? 80 : 86} widths={code ? [[56], [36]] : []} />
      <circle cx="126" cy="88" r="18" className="fill-brand-soft stroke-brand" strokeWidth="4" />
      <path d="m139 101 12 12" className="stroke-brand" strokeWidth="6" strokeLinecap="round" />
      <path d="M121.5 84a4.5 4.5 0 1 1 6.4 4c-1.2.6-1.9 1.4-1.9 2.6" className="stroke-brand-accent" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="126" cy="95.5" r="1.6" className="fill-brand-accent" />
    </Frame>
  );
}

/** Email on its way: an envelope sealed with the mark. */
export function MailIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <rect x="64" y="28" width="72" height="50" rx="5" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <Lines x={74} y={38} widths={[[36, "fill-brand/60"], [52], [44]]} />
      <path d="M52 56a8 8 0 0 1 8-8h80a8 8 0 0 1 8 8v48a8 8 0 0 1-8 8H60a8 8 0 0 1-8-8z" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <path d="m54 54 46 30 46-30" className={LINE} strokeWidth="1.5" strokeLinejoin="round" />
      <MarkSvg x="87" y="72" width="26" height="26" />
    </Frame>
  );
}

/** No open findings: the shield with a check. */
export function AllClearIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <g transform="translate(60 26) scale(2.5)">
        <path d="M16 5 8 8.1v6.4c0 5.3 3.4 9.3 8 11 4.6-1.7 8-5.7 8-11V8.1L16 5Z" className="fill-card stroke-brand" strokeWidth=".7" strokeLinejoin="round" />
        <path d="m12.6 15.3 2.4 2.4 4.6-4.8" className="stroke-success" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" />
      </g>
    </Frame>
  );
}

/** Something went wrong: a window with a warning. */
export function ErrorIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <Window x={48} y={34} w={104} h={74} />
      <path d="M100 58 116 88H84z" className="fill-sev-medium/20 stroke-sev-medium" strokeWidth="2" strokeLinejoin="round" />
      <path d="M100 68v9" className="stroke-sev-medium" strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="100" cy="82.5" r="1.5" className="fill-sev-medium" />
      <path d="m60 98 8-6 8 6 8-6" className="stroke-brand-accent/70" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** Preview, then approve: the anonymized payload with an eye and an approval check. */
export function ApproveIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <rect x="54" y="30" width="84" height="80" rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <text x="64" y="47" className="fill-foreground/35 font-mono" fontSize="9">{"{ payload }"}</text>
      <Lines x={64} y={56} widths={[[44, "fill-brand/60"], [58], [36, "fill-brand-accent/70"], [50]]} />
      <path d="M64 100c5-7 11-10 17-10s12 3 17 10c-5 7-11 10-17 10s-12-3-17-10Z" className="fill-brand-soft stroke-brand" strokeWidth="1.6" />
      <circle cx="81" cy="100" r="3.6" className="fill-brand" />
      <circle cx="138" cy="104" r="14" className="fill-success" />
      <path d="m131.5 104 4.5 4.5 8-8.5" className="stroke-card" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </Frame>
  );
}

/** Standards mapping: a checklist. */
export function ChecklistIllustration(props: IllustrationProps) {
  const row = (y: number, done: boolean, w: number) => (
    <>
      <rect x="66" y={y - 6} width="12" height="12" rx="3" className={done ? "fill-brand" : cn("fill-card", LINE)} strokeWidth="1.5" />
      {done ? <path d={`m68.8 ${y}2.4 2.4 4.4-4.6`} className="stroke-primary-foreground" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /> : null}
      <rect x="86" y={y - 2} width={w} height="4" rx="2" className="fill-foreground/20" />
    </>
  );
  return (
    <Frame {...props}>
      <rect x="54" y="30" width="92" height="80" rx="9" className={cn("fill-card", LINE)} strokeWidth="1.5" />
      <rect x="66" y="40" width="30" height="5" rx="2.5" className="fill-brand-accent/80" />
      {row(60, true, 46)}
      {row(78, true, 38)}
      {row(96, false, 42)}
      <MarkSvg x="128" y="88" width="26" height="26" />
    </Frame>
  );
}

/** The closing call to action: a large shield being scanned. */
export function ShieldScanIllustration(props: IllustrationProps) {
  return (
    <Frame {...props}>
      <g transform="translate(62 22) scale(2.4)">
        <path d="M16 5 8 8.1v6.4c0 5.3 3.4 9.3 8 11 4.6-1.7 8-5.7 8-11V8.1L16 5Z" className="fill-card stroke-brand" strokeWidth=".75" strokeLinejoin="round" />
        <path d="m13.6 12.6-2.6 2.8 2.6 2.8M18.4 12.6l2.6 2.8-2.6 2.8" className="stroke-brand-accent" strokeWidth=".95" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M8.6 19.2h14.8" className="stroke-brand-accent/70" strokeWidth=".45" strokeLinecap="round" />
      </g>
      <circle cx="56" cy="62" r="3" className="fill-sev-critical/80" />
      <circle cx="146" cy="84" r="3" className="fill-sev-medium/90" />
      <circle cx="140" cy="48" r="2.5" className="fill-success/80" />
    </Frame>
  );
}
