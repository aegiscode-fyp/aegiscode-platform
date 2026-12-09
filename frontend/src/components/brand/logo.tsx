import Link from "next/link";
import { type ComponentProps, useId } from "react";

import { BRAND_HEX, MARK } from "@/components/brand/mark";
import { cn } from "@/lib/utils";

type MarkProps = Omit<ComponentProps<"svg">, "children"> & { title?: string };

/** The mark as a bare SVG (no size classes): also nested inside illustrations via x/y/width/height. */
export function MarkSvg({ title, ...props }: MarkProps) {
  const id = `aegis-mark-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return (
    <svg
      viewBox={MARK.viewBox}
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
      fill="none"
      {...props}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor={BRAND_HEX.tileFrom} />
          <stop offset="1" stopColor={BRAND_HEX.tileTo} />
        </linearGradient>
      </defs>
      <rect width="32" height="32" rx={MARK.tileRadius} fill={`url(#${id})`} />
      <rect x=".5" y=".5" width="31" height="31" rx={MARK.tileRadius - 0.5} stroke="#fff" strokeOpacity=".14" />
      <path d={MARK.shield} fill={BRAND_HEX.shield} fillOpacity=".1" stroke={BRAND_HEX.shield} strokeWidth={MARK.shieldWidth} strokeLinejoin="round" />
      <path d={MARK.brackets} stroke={BRAND_HEX.accent} strokeWidth={MARK.bracketWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The AegisCode mark: a shield with code brackets on a midnight-blue tile. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return <MarkSvg title={title} className={cn("size-7 shrink-0", className)} />;
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-[0.9375rem]">AegisCode</span>
    </Link>
  );
}
