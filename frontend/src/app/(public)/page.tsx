import {
  ArrowRightIcon,
  FingerprintIcon,
  GitBranchIcon,
  KeyRoundIcon,
  ShieldCheckIcon,
  SparklesIcon,
  UsersIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { AnimatedShinyText } from "@/components/ui/animated-shiny-text";
import { Button } from "@/components/ui/button";
import { MagicCard } from "@/components/ui/magic-card";
import { RetroGrid } from "@/components/ui/retro-grid";
import { ShimmerLink } from "@/components/ui/shimmer-button";
import { ZeroUploadDiagram } from "@/features/marketing/zero-upload-diagram";

export const metadata: Metadata = { title: { absolute: "AegisCode · Zero-upload application security" } };

const FEATURES = [
  {
    icon: ShieldCheckIcon,
    title: "Your code stays home",
    text: "SAST, DAST and IAST run on your machine or CI runner. The platform only receives fingerprinted findings and where they are, never your code.",
  },
  {
    icon: FingerprintIcon,
    title: "Findings with memory",
    text: "Every issue keeps its history across scans: new, fixed, reopened, plus your team's triage notes.",
  },
  {
    icon: SparklesIcon,
    title: "OWASP Top 10 mapping",
    text: "Every finding is mapped to OWASP Top 10:2021 and 2025 from its CWE, ready for compliance reporting.",
  },
  {
    icon: UsersIcon,
    title: "Built for teams",
    text: "Organizations with admin and viewer roles. Admins triage and manage keys; viewers follow along.",
  },
  {
    icon: KeyRoundIcon,
    title: "Write-only API keys",
    text: "One key per project, shown once, stored as a hash. A leaked key cannot read a single finding.",
  },
  {
    icon: GitBranchIcon,
    title: "Fits your workflow",
    text: "Submit from the CLI, GitHub Actions, the VS Code extension or the MCP server.",
  },
];

const SESSION_HINT_COOKIES = ["__Host-aegis_session", "aegis_session"];

export default async function LandingPage() {
  const jar = await cookies();
  const signedIn = SESSION_HINT_COOKIES.some((name) => jar.get(name)?.value === "1");

  return (
    <div className="flex flex-1 flex-col">
      <header className="sticky top-0 z-40 border-b bg-background/70 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
          <Logo />
          <nav className="flex items-center gap-1">
            <ThemeToggle />
            {signedIn ? (
              <Button asChild size="sm">
                <Link href="/orgs">Dashboard</Link>
              </Button>
            ) : (
              <>
                <Button asChild variant="ghost" size="sm">
                  <Link href="/login">Sign in</Link>
                </Button>
                <Button asChild size="sm">
                  <Link href="/signup">Get started</Link>
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1">
        <section className="relative overflow-hidden">
          <RetroGrid className="opacity-60" />
          <div className="relative mx-auto flex max-w-4xl flex-col items-center gap-6 px-4 pb-16 pt-20 text-center sm:pt-28">
            <div className="rounded-full border bg-background/70 px-4 py-1 text-xs backdrop-blur">
              <AnimatedShinyText className="inline-flex items-center gap-1.5">
                <ShieldCheckIcon className="size-3.5" /> Zero-upload SAST · DAST · IAST for JavaScript & TypeScript
              </AnimatedShinyText>
            </div>
            <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-6xl">
              Find vulnerabilities.
              <br />
              <span className="bg-linear-to-r from-primary to-chart-2 bg-clip-text text-transparent">
                Keep your code.
              </span>
            </h1>
            <p className="max-w-2xl text-balance text-base text-muted-foreground sm:text-lg">
              AegisCode correlates static, dynamic and runtime analysis on your own machine, then
              gives your team one dashboard to triage findings, track fixes and map them to OWASP Top 10.
            </p>
            <div className="flex flex-col items-center gap-3 sm:flex-row">
              <ShimmerLink
                href={signedIn ? "/orgs" : "/signup"}
                background="var(--primary)"
                shimmerColor="#ffffff"
                className="px-6 py-2.5 text-sm font-medium text-primary-foreground"
              >
                {signedIn ? "Open dashboard" : "Create free account"}
                <ArrowRightIcon className="ml-2 size-4" />
              </ShimmerLink>
              {!signedIn ? (
                <Button asChild variant="outline" size="lg" className="rounded-full px-5">
                  <Link href="/login">I already have an account</Link>
                </Button>
              ) : null}
            </div>
          </div>
          <div className="relative px-4 pb-20">
            <ZeroUploadDiagram />
          </div>
        </section>

        <section className="border-t bg-card/40">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="font-mono text-xs uppercase tracking-[0.2em] text-primary">Platform</p>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight">Everything after the scan</h2>
              <p className="mt-3 text-muted-foreground">
                The scanner finds issues. The platform turns them into a shared, auditable workflow.
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <MagicCard
                  key={title}
                  className="rounded-xl"
                  gradientColor="color-mix(in oklch, var(--primary) 18%, transparent)"
                  gradientFrom="var(--primary)"
                  gradientTo="var(--chart-2)"
                >
                  <div className="space-y-3 p-6">
                    <div className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Icon className="size-4" />
                    </div>
                    <h3 className="font-medium">{title}</h3>
                    <p className="text-sm text-muted-foreground">{text}</p>
                  </div>
                </MagicCard>
              ))}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
