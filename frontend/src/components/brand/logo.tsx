import Link from "next/link";

import { cn } from "@/lib/utils";

/** AegisCode mark: a shield with a code chevron on a solid tile, drawn inline (no external assets). */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" aria-hidden="true" className={cn("size-7 shrink-0", className)} fill="none">
      <rect width="32" height="32" rx="8" className="fill-foreground" />
      <path
        d="M16 6.5 9 9.2v5.6c0 4.7 3 8.2 7 9.7 4-1.5 7-5 7-9.7V9.2l-7-2.7Z"
        className="stroke-background"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <path
        d="m14.2 13-2.2 2.3 2.2 2.3M17.8 13l2.2 2.3-2.2 2.3"
        className="stroke-background"
        strokeWidth="1.6"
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
      <span className="text-[0.9375rem]">AegisCode</span>
    </Link>
  );
}
