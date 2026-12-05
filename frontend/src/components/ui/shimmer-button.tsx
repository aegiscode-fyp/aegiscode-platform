// Based on Magic UI "Shimmer Button" (MIT, https://magicui.design). Local changes: the visual
// layers were extracted so the same effect can render as a <button> or as a Next.js <Link>
// (a button nested inside a link is invalid HTML).
import Link from "next/link"
import React, { type ComponentPropsWithoutRef, type CSSProperties } from "react"

import { cn } from "@/lib/utils"

interface ShimmerStyleProps {
  shimmerColor?: string
  shimmerSize?: string
  borderRadius?: string
  shimmerDuration?: string
  background?: string
  className?: string
  children?: React.ReactNode
}

export interface ShimmerButtonProps
  extends ComponentPropsWithoutRef<"button">,
    ShimmerStyleProps {}

export interface ShimmerLinkProps
  extends Omit<ComponentPropsWithoutRef<typeof Link>, "style">,
    ShimmerStyleProps {}

function shimmerStyle({
  shimmerColor = "#ffffff",
  shimmerSize = "0.05em",
  shimmerDuration = "3s",
  borderRadius = "100px",
  background = "rgba(0, 0, 0, 1)",
}: ShimmerStyleProps): CSSProperties {
  return {
    "--spread": "90deg",
    "--shimmer-color": shimmerColor,
    "--radius": borderRadius,
    "--speed": shimmerDuration,
    "--cut": shimmerSize,
    "--bg": background,
  } as CSSProperties
}

const shimmerClassName =
  "group relative z-0 flex cursor-pointer items-center justify-center overflow-hidden [border-radius:var(--radius)] border border-white/10 px-6 py-3 whitespace-nowrap text-white [background:var(--bg)] transform-gpu transition-transform duration-300 ease-in-out active:translate-y-px"

function ShimmerLayers({ children }: { children?: React.ReactNode }) {
  return (
    <>
      {/* spark container */}
      <div className="@container-[size] absolute inset-0 -z-30 overflow-visible blur-[2px]">
        {/* spark */}
        <div className="animate-shimmer-slide absolute inset-0 aspect-[1] h-[100cqh] rounded-none [mask:none]">
          {/* spark before */}
          <div className="animate-spin-around absolute -inset-full w-auto [translate:0_0] rotate-0 [background:conic-gradient(from_calc(270deg-(var(--spread)*0.5)),transparent_0,var(--shimmer-color)_var(--spread),transparent_var(--spread))]" />
        </div>
      </div>
      {children}
      {/* Highlight */}
      <div className="absolute inset-0 size-full transform-gpu rounded-2xl px-4 py-1.5 text-sm font-medium shadow-[inset_0_-8px_10px_#ffffff1f] transition-all duration-300 ease-in-out group-hover:shadow-[inset_0_-6px_10px_#ffffff3f] group-active:shadow-[inset_0_-10px_10px_#ffffff3f]" />
      {/* backdrop */}
      <div className="absolute inset-(--cut) -z-20 [border-radius:var(--radius)] [background:var(--bg)]" />
    </>
  )
}

export const ShimmerButton = React.forwardRef<HTMLButtonElement, ShimmerButtonProps>(
  (
    { shimmerColor, shimmerSize, shimmerDuration, borderRadius, background, className, children, ...props },
    ref
  ) => (
    <button
      style={shimmerStyle({ shimmerColor, shimmerSize, shimmerDuration, borderRadius, background })}
      className={cn(shimmerClassName, className)}
      ref={ref}
      {...props}
    >
      <ShimmerLayers>{children}</ShimmerLayers>
    </button>
  )
)
ShimmerButton.displayName = "ShimmerButton"

export function ShimmerLink({
  shimmerColor,
  shimmerSize,
  shimmerDuration,
  borderRadius,
  background,
  className,
  children,
  ...props
}: ShimmerLinkProps) {
  return (
    <Link
      style={shimmerStyle({ shimmerColor, shimmerSize, shimmerDuration, borderRadius, background })}
      className={cn(shimmerClassName, className)}
      {...props}
    >
      <ShimmerLayers>{children}</ShimmerLayers>
    </Link>
  )
}
