import { ArrowRightIcon } from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import { CorrelationDemo } from "@/features/marketing/correlation-demo";
import { FingerprintField } from "@/features/marketing/fingerprint-field";
import { landingFontVariables } from "@/features/marketing/fonts";
import { InstallTabs } from "@/features/marketing/install-tabs";
import { Ledger } from "@/features/marketing/ledger";
import { ZeroUploadDemo } from "@/features/marketing/zero-upload-demo";

export const metadata: Metadata = {
  title: { absolute: "AegisCode · Zero-upload application security" },
  description:
    "AegisCode runs SAST and DAST for JavaScript and TypeScript on your machine or CI runner and sends your team only what a finding is, how bad it is and where it lives. Never a line of source.",
};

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
          <FingerprintField />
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

        <section className="border-b bg-muted/30">
          <div className="mx-auto grid max-w-6xl gap-12 px-4 py-20 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
            <div className="lg:pt-6">
              <p className="text-sm text-muted-foreground">Get started</p>
              <h2 className="landing-display mt-3 text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-6xl">
                One line
                <br />
                <em className="text-muted-foreground">to install.</em>
              </h2>
              <p className="mt-6 max-w-md text-muted-foreground">
                The scanner is an MCP server, so your AI coding agent can scan, explain and fix issues in the
                conversation you are already having. Nothing to upload, nothing to sign up for until you want a
                dashboard.
              </p>
              <dl className="mt-8 max-w-md divide-y border-y text-sm">
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Needs</dt>
                  <dd className="text-right">Node.js 22+ and Docker</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Works with</dt>
                  <dd className="text-right">Claude Code, Cursor, Windsurf, any MCP client</dd>
                </div>
                <div className="flex justify-between gap-4 py-3">
                  <dt className="shrink-0 text-muted-foreground">Tools</dt>
                  <dd className="text-right font-mono text-[0.8125rem]">scan_static · scan_dynamic · get_findings</dd>
                </div>
              </dl>
            </div>
            <div className="space-y-6">
              <InstallTabs />
              <figure className="rounded-xl border bg-card p-5">
                <figcaption className="text-xs text-muted-foreground">Then just ask</figcaption>
                <p className="mt-3 text-[0.9375rem]">&ldquo;Scan this project for security issues.&rdquo;</p>
                <div className="mt-4 border-l-2 pl-4 font-mono text-[0.75rem] leading-6 text-muted-foreground">
                  <p className="text-foreground">Found 4 security issue(s) (1 critical, 3 high) in 1 file(s) (3.7s)</p>
                  <p>
                    <span className="text-sev-critical">critical</span> sql-injection at target-app.mjs:58
                  </p>
                  <p>
                    <span className="text-sev-high">high</span> xss at target-app.mjs:70
                  </p>
                  <p>
                    <span className="text-sev-high">high</span> path-traversal at target-app.mjs:77
                  </p>
                </div>
              </figure>
            </div>
          </div>
        </section>

        <section className="border-b">
          <div className="mx-auto max-w-6xl px-4 py-20">
            <div className="grid gap-6 lg:grid-cols-[0.85fr_1.15fr] lg:gap-16">
              <div>
                <p className="text-sm text-muted-foreground">After the scan</p>
                <h2 className="landing-display mt-3 text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-6xl">
                  The fine print,
                  <br />
                  <em className="text-muted-foreground">in numbers.</em>
                </h2>
              </div>
              <p className="max-w-lg self-end text-muted-foreground">
                No feature tiles. This is what the scanner checks and what the dashboard does with the result,
                stated plainly so you can hold us to it.
              </p>
            </div>
            <div className="mt-12">
              <Ledger />
            </div>
          </div>
        </section>

        <section>
          <div className="mx-auto max-w-6xl px-4 py-24 text-center">
            <h2 className="landing-display mx-auto max-w-3xl text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-7xl">
              Scan where the code lives.
              <br />
              <em className="text-muted-foreground">Decide together.</em>
            </h2>
            <p className="mx-auto mt-6 max-w-md text-muted-foreground">
              Install the scanner in a minute. Create an organization when your team wants one place to
              triage what it finds.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg" className="h-10 px-4">
                <Link href={signedIn ? "/orgs" : "/signup"}>
                  {signedIn ? "Open dashboard" : "Create a free account"} <ArrowRightIcon />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="lg" className="h-10 px-4">
                <Link href="https://github.com/aegiscode-fyp/aegiscode">Read the scanner&apos;s code</Link>
              </Button>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
