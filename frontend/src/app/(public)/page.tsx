import {
  ArrowRightIcon,
  FingerprintIcon,
  GitBranchIcon,
  KeyRoundIcon,
  ListChecksIcon,
  ShieldCheckIcon,
  UsersIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { CorrelationDemo } from "@/features/marketing/correlation-demo";
import { landingFontVariables } from "@/features/marketing/fonts";
import { RedactedBackdrop } from "@/features/marketing/redacted-backdrop";
import { ZeroUploadDemo } from "@/features/marketing/zero-upload-demo";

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
    icon: ListChecksIcon,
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

const STEPS = [
  {
    title: "Scan where the code lives",
    text: "Run the scanner from the CLI, GitHub Actions, VS Code or the MCP server. Analysis happens locally.",
  },
  {
    title: "Send findings, not files",
    text: "A write-only project key submits fingerprints, rule ids and locations. No source, no secrets.",
  },
  {
    title: "Triage as a team",
    text: "Confirm or dismiss, watch fixes land scan after scan, compare scans and export reports.",
  },
];

const SESSION_HINT_COOKIES = ["__Host-aegis_session", "aegis_session"];

export default async function LandingPage() {
  const jar = await cookies();
  const signedIn = SESSION_HINT_COOKIES.some((name) => jar.get(name)?.value === "1");

  return (
    <div className={`landing flex flex-1 flex-col ${landingFontVariables}`}>
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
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
        <section className="relative overflow-hidden border-b">
          <RedactedBackdrop />
          <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-16 sm:pt-24">
            <p className="text-sm text-muted-foreground">
              Zero-upload application security for JavaScript &amp; TypeScript
            </p>
            <h1 className="landing-display mt-4 max-w-4xl text-6xl leading-[0.95] tracking-[-0.02em] text-balance sm:text-7xl lg:text-[6.5rem]">
              Your code stays home.
              <br />
              <em className="text-muted-foreground">Your findings don&apos;t.</em>
            </h1>
            <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_auto] lg:items-end">
              <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
                AegisCode runs SAST and DAST on your machine or CI runner, then sends your team only
                what a finding is, how bad it is and where it lives. Never a line of source.
              </p>
              <div className="flex flex-wrap items-center gap-3">
                <Button asChild size="lg" className="h-10 px-4">
                  <Link href={signedIn ? "/orgs" : "/signup"}>
                    {signedIn ? "Open dashboard" : "Create a free account"} <ArrowRightIcon />
                  </Link>
                </Button>
                {!signedIn ? (
                  <Button asChild variant="ghost" size="lg" className="h-10 px-4">
                    <Link href="/login">Sign in</Link>
                  </Button>
                ) : null}
              </div>
            </div>
            <div className="mt-14">
              <ZeroUploadDemo />
            </div>
          </div>
        </section>

        <section className="border-b">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
            <div className="lg:pt-6">
              <p className="text-sm text-muted-foreground">Correlation</p>
              <h2 className="landing-display mt-3 text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-6xl">
                Two engines.
                <br />
                <em className="text-muted-foreground">One finding.</em>
              </h2>
              <p className="mt-6 max-w-md text-muted-foreground">
                SAST reads the code. DAST attacks the running app. When both point at the same bug, AegisCode
                merges them into a single finding with both locations, so your team fixes it once, and trusts
                it more.
              </p>
              <dl className="mt-8 max-w-md divide-y border-y text-sm">
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">How</dt>
                  <dd className="text-right">Rule-based, no machine learning</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Same place</dt>
                  <dd className="text-right">Same file and line, or same URL and parameter</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Same route</dt>
                  <dd className="text-right">DAST hit on a route whose handler holds the SAST finding</dd>
                </div>
              </dl>
            </div>
            <CorrelationDemo />
          </div>
        </section>

        <section className="border-b bg-card/50">
          <div className="mx-auto max-w-6xl px-4 py-16">
            <h2 className="text-sm font-semibold">How it works</h2>
            <ol className="mt-6 grid gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-3">
              {STEPS.map((step, index) => (
                <li key={step.title} className="space-y-2 bg-card p-6">
                  <span className="font-mono text-xs text-muted-foreground">0{index + 1}</span>
                  <h3 className="font-medium">{step.title}</h3>
                  <p className="text-sm text-muted-foreground">{step.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section>
          <div className="mx-auto max-w-6xl px-4 py-16">
            <div className="max-w-2xl">
              <h2 className="text-2xl font-semibold tracking-tight">Everything after the scan</h2>
              <p className="mt-2 text-muted-foreground">
                The scanner finds issues. The platform turns them into a shared, auditable workflow.
              </p>
            </div>
            <dl className="mt-10 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <div key={title} className="space-y-2">
                  <dt className="flex items-center gap-2.5 font-medium">
                    <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {title}
                  </dt>
                  <dd className="text-sm text-muted-foreground">{text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
