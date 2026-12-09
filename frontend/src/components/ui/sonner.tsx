"use client"

import { useTheme } from "next-themes"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"
import type * as React from "react"

function ToastIcon({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <span
      aria-hidden
      className={`flex size-8 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  )
}

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = "system" } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      position="top-center"
      offset={{ top: 20 }}
      mobileOffset={{ top: 12, left: 12, right: 12 }}
      gap={10}
      visibleToasts={4}
      duration={4500}
      closeButton
      className="toaster group"
      icons={{
        success: (
          <ToastIcon className="bg-success/12 text-success ring-success/25">
            <CircleCheckIcon className="size-4.5" />
          </ToastIcon>
        ),
        info: (
          <ToastIcon className="bg-primary/12 text-primary ring-primary/25">
            <InfoIcon className="size-4.5" />
          </ToastIcon>
        ),
        warning: (
          <ToastIcon className="bg-amber-500/12 text-amber-600 ring-amber-500/25 dark:text-amber-400">
            <TriangleAlertIcon className="size-4.5" />
          </ToastIcon>
        ),
        error: (
          <ToastIcon className="bg-destructive/12 text-destructive ring-destructive/25">
            <OctagonXIcon className="size-4.5" />
          </ToastIcon>
        ),
        loading: (
          <ToastIcon className="bg-muted text-muted-foreground ring-border">
            <Loader2Icon className="size-4.5 animate-spin" />
          </ToastIcon>
        ),
      }}
      style={
        {
          "--width": "400px",
          "--normal-bg": "var(--popover)",
          "--normal-text": "var(--popover-foreground)",
          "--normal-border": "var(--border)",
          "--border-radius": "calc(var(--radius) + 4px)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast:
            "cn-toast items-center! gap-3! rounded-xl! border! border-border/70! bg-popover/95! py-3! pl-3! pr-11! text-popover-foreground! shadow-[0_12px_32px_-8px_rgb(0_0_0/0.18),0_4px_8px_-4px_rgb(0_0_0/0.08)]! backdrop-blur-md! dark:shadow-[0_12px_32px_-8px_rgb(0_0_0/0.6)]!",
          icon: "m-0! size-auto! self-start!",
          content: "gap-0.5! min-w-0!",
          title: "text-sm! font-semibold! leading-5! tracking-tight!",
          description: "text-[13px]! leading-5! text-muted-foreground!",
          success: "border-l-[3px]! border-l-success!",
          error: "border-l-[3px]! border-l-destructive!",
          warning: "border-l-[3px]! border-l-amber-500!",
          info: "border-l-[3px]! border-l-primary!",
          closeButton:
            "top-1/2! right-2! left-auto! size-7! -translate-y-1/2! transform-none! rounded-md! border-0! bg-transparent! text-muted-foreground! transition-colors hover:bg-muted! hover:text-foreground! focus-visible:ring-2! focus-visible:ring-ring/50!",
          actionButton:
            "h-7! rounded-md! bg-primary! px-2.5! text-xs! font-medium! text-primary-foreground!",
          cancelButton: "h-7! rounded-md! bg-muted! px-2.5! text-xs! font-medium! text-foreground!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
