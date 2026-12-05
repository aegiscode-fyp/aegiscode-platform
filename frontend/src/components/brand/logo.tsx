import Link from "next/link";

import { cn } from "@/lib/utils";

/** AegisCode mark: a shield with a code chevron, drawn inline (no external assets). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      aria-hidden="true"
      className={cn("size-7 shrink-0", className)}
      fill="none"
    >
      <path
        d="M16 2.5 4.5 6.8v8.4c0 7.2 4.9 12.6 11.5 14.3 6.6-1.7 11.5-7.1 11.5-14.3V6.8L16 2.5Z"
        className="fill-primary/15 stroke-primary"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="m13 12-4 4 4 4M19 12l4 4-4 4"
        className="stroke-primary"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function Logo({ href = "/", className }: { href?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2 font-semibold tracking-tight", className)}>
      <LogoMark />
      <span className="text-base">
        Aegis<span className="text-primary">Code</span>
      </span>
    </Link>
  );
}
