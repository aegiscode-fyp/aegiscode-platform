import {
  ArrowRightIcon,
  BotIcon,
  CheckCircle2Icon,
  CodeIcon,
  GitBranchIcon,
  TerminalSquareIcon,
  WindIcon,
} from "lucide-react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";

import {
  ApproveIllustration,
  RadarIllustration,
  SearchIllustration,
  ShieldScanIllustration,
  TeamIllustration,
} from "@/components/brand/illustrations";
import { Logo } from "@/components/brand/logo";
import { SiteFooter } from "@/components/layout/site-footer";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { GridPattern } from "@/components/ui/grid-pattern";
import { Marquee } from "@/components/ui/marquee";
import { Bento } from "@/features/marketing/bento";
import { FlowDiagram } from "@/features/marketing/flow-diagram";
import { landingFontVariables } from "@/features/marketing/fonts";
import { InstallTabs } from "@/features/marketing/install-tabs";
import { InstallTerminal } from "@/features/marketing/install-terminal";
import { LandingMotion } from "@/features/marketing/landing-motion";
import { ZeroUploadDemo } from "@/features/marketing/zero-upload-demo";

export const metadata: Metadata = {
  title: { absolute: "AegisCode · Zero-upload application security" },
  description:
    "AegisCode runs SAST and DAST for JavaScript and TypeScript on your machine or CI runner and sends your team only what a finding is, how bad it is and where it lives. Never a line of source.",
};

const SESSION_HINT_COOKIES = ["__Host-aegis_session", "aegis_session"];

const SCANNER_REPO = "https://github.com/aegiscode-fyp/aegiscode";

const WORKS_WITH: { icon: React.ComponentType<{ className?: string }>; name: string; soon?: boolean }[] = [
  { icon: BotIcon, name: "Claude Code" },
  { icon: CodeIcon, name: "Cursor" },
  { icon: WindIcon, name: "Windsurf" },
  { icon: TerminalSquareIcon, name: "Any MCP client" },
  { icon: CodeIcon, name: "VS Code", soon: true },
  { icon: GitBranchIcon, name: "GitHub Actions", soon: true },
];

const STEPS = [
  {
    art: RadarIllustration,
    title: "Scan where the code lives",
    text: "Ask your agent, or run it in CI. Semgrep reads the code offline and OWASP ZAP attacks your local app.",
  },
  {
    art: ApproveIllustration,
    title: "Preview, then approve",
    text: "See the exact anonymized payload before anything is sent. Nothing leaves until you say yes.",
  },
  {
    art: TeamIllustration,
    title: "Triage as a team",
    text: "Confirm or dismiss, watch fixes land scan after scan, compare scans and export reports.",
  },
];

const FAQ = [
  {
    q: "Does my source code ever leave my machine?",
    a: "No. Both engines run on your machine or CI runner. Semgrep runs in Docker with networking switched off, and ZAP runs silently against your local app. Only anonymized metadata can be sent, and only after you preview it and approve.",
  },
  {
    q: "What exactly does the dashboard receive?",
    a: "For each finding: a fingerprint (a hash), the vulnerability type, severity, which engines found it, a confidence score, CWE and OWASP category, rule ids, and the project-relative file and line. Pages and parameters of dynamic findings are sent as keyed hashes. Never code, messages, secrets, query strings or absolute paths.",
  },
  {
    q: "Do I need an account to use the scanner?",
    a: "No. The scanner works on its own inside Claude Code, Cursor or any MCP client. You only need an account when your team wants a shared dashboard.",
  },
  {
    q: "Which languages and frameworks does it support?",
    a: "JavaScript and TypeScript, with rules for Express, Koa, NestJS and common libraries. Runtime analysis (IAST) for Express is on the way.",
  },
  {
    q: "Is the dynamic scan safe to run?",
    a: "It sends real attacks, so only scan apps you own. By default it refuses anything outside your computer and private network, and the attack phase is capped at about five minutes.",
  },
  {
    q: "Is it open source?",
    a: "Yes. The scanner and its MCP server are on GitHub under the MIT license, so you can read exactly what runs on your machine.",
  },
];

function SectionHeading({ eyebrow, title, accent, text }: { eyebrow: string; title: string; accent: string; text?: string }) {
  return (
    <div className="mx-auto max-w-2xl text-center">
      <p className="text-sm font-medium text-primary">{eyebrow}</p>
      <h2 className="landing-display mt-3 text-4xl leading-[1.05] tracking-[-0.015em] text-balance sm:text-5xl">
        {title} <em className="text-muted-foreground">{accent}</em>
      </h2>
      {text ? <p className="mt-5 text-[1.0625rem] leading-relaxed text-muted-foreground">{text}</p> : null}
    </div>
  );
}

export default async function LandingPage() {
  const jar = await cookies();
  const signedIn = SESSION_HINT_COOKIES.some((name) => jar.get(name)?.value === "1");

  return (
    <LandingMotion>
      <div className={`landing flex flex-1 flex-col ${landingFontVariables}`}>
        <header className="landing-header sticky top-0 z-40 border-b bg-background/75 backdrop-blur-md">
          <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
            <Logo />
            <nav aria-label="Sections" className="hidden items-center gap-6 text-sm text-muted-foreground md:flex">
              <a href="#product" className="landing-link transition-colors hover:text-foreground">
                Product
              </a>
              <a href="#how" className="landing-link transition-colors hover:text-foreground">
                How it works
              </a>
              <a href="#install" className="landing-link transition-colors hover:text-foreground">
                Install
              </a>
              <a href="#faq" className="landing-link transition-colors hover:text-foreground">
                FAQ
              </a>
            </nav>
            <div className="flex items-center gap-1">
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
            </div>
          </div>
        </header>

        <main className="flex-1">
          {/* Hero */}
          <section className="relative overflow-hidden border-b">
            <GridPattern
              width={56}
              height={56}
              className="stroke-foreground/[0.06] [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,black,transparent)]"
            />
            <div
              aria-hidden="true"
              className="landing-glow pointer-events-none absolute -top-40 left-1/2 h-[28rem] w-[56rem] -translate-x-1/2 rounded-full bg-primary/12 blur-3xl dark:bg-primary/18"
            />
            <div
              aria-hidden="true"
              className="landing-glow pointer-events-none absolute top-24 -right-24 h-[22rem] w-[30rem] rounded-full bg-brand-accent/10 blur-3xl dark:bg-brand-accent/12"
            />
            <div className="relative mx-auto grid max-w-6xl items-center gap-14 px-4 pt-16 pb-20 sm:pt-24 lg:grid-cols-[1.05fr_1fr]">
              <div>
                <div className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-700 motion-reduce:animate-none" style={{ animationDelay: "0ms" }}>
                  <Link
                    href={`${SCANNER_REPO}/releases/latest`}
                    className="inline-flex items-center gap-2 rounded-full border bg-card/70 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
                  >
                    Scanner v0.2.0 is out <ArrowRightIcon className="size-3.5" />
                  </Link>
                </div>
                <div className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-700 motion-reduce:animate-none" style={{ animationDelay: "80ms" }}>
                  <h1 className="landing-display mt-6 text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-6xl lg:text-[3.75rem] xl:text-7xl">
                    Your code stays home.
                    <br />
                    <em className="text-muted-foreground">Your findings don&apos;t.</em>
                  </h1>
                </div>
                <div className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-700 motion-reduce:animate-none" style={{ animationDelay: "160ms" }}>
                  <p className="mt-6 max-w-xl text-[1.0625rem] leading-relaxed text-muted-foreground sm:text-lg">
                    AegisCode finds security bugs in JavaScript and TypeScript with SAST, DAST and soon IAST, right on your
                    machine. Your team gets only what a finding is, how bad it is and where it lives. Never a line
                    of source.
                  </p>
                </div>
                <div className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-700 motion-reduce:animate-none" style={{ animationDelay: "240ms" }}>
                  <div className="mt-8 flex flex-wrap items-center gap-3">
                    <Button asChild size="lg" className="group/cta h-11 px-5">
                      <Link href={signedIn ? "/orgs" : "/signup"}>
                        {signedIn ? "Open dashboard" : "Create a free account"}{" "}
                        <ArrowRightIcon className="transition-transform duration-300 ease-out group-hover/cta:translate-x-0.5" />
                      </Link>
                    </Button>
                    <Button asChild variant="outline" size="lg" className="h-11 px-5">
                      <Link href="#install">Install the scanner</Link>
                    </Button>
                  </div>
                  <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-2 text-sm text-muted-foreground">
                    {["Open source, MIT", "Runs offline", "No code uploaded"].map((item) => (
                      <li key={item} className="flex items-center gap-1.5">
                        <CheckCircle2Icon className="size-4 text-success" aria-hidden="true" />
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="animate-in fade-in slide-in-from-bottom-2 fill-mode-both duration-700 motion-reduce:animate-none" style={{ animationDelay: "200ms" }}>
                <FlowDiagram />
              </div>
            </div>
          </section>

          {/* Works with */}
          <section aria-label="Works with" className="border-b py-8">
            <p className="text-center text-sm text-muted-foreground">Works inside the tools you already use</p>
            <div className="relative mx-auto mt-4 max-w-5xl [mask-image:linear-gradient(to_right,transparent,black_12%,black_88%,transparent)]">
              <Marquee pauseOnHover className="[--duration:36s]">
                {WORKS_WITH.map(({ icon: Icon, name, soon }) => (
                  <span
                    key={name}
                    className="mx-1 inline-flex items-center gap-2 rounded-full border bg-card px-4 py-2 text-sm whitespace-nowrap shadow-(--elevation-1)"
                  >
                    <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                    {name}
                    {soon ? <span className="text-xs text-muted-foreground">· soon</span> : null}
                  </span>
                ))}
              </Marquee>
            </div>
          </section>

          {/* Demo */}
          <section className="border-b bg-muted/25">
            <div className="mx-auto max-w-6xl px-4 py-24">
              <div className="reveal">
                <SectionHeading
                  eyebrow="Zero upload"
                  title="Watch what"
                  accent="leaves your machine."
                  text="A real flow on a small Express route: the scanner finds three bugs, strips the code, and sends only three short records."
                />
              </div>
              <div className="reveal">
                <div className="mt-12">
                  <ZeroUploadDemo />
                </div>
              </div>
            </div>
          </section>

          {/* Product */}
          <section id="product" className="scroll-mt-16 border-b">
            <div className="mx-auto max-w-6xl px-4 py-24">
              <div className="reveal">
                <SectionHeading
                  eyebrow="After the scan"
                  title="One place for your team"
                  accent="to decide what matters."
                />
              </div>
              <div className="mt-12">
                <Bento />
              </div>
            </div>
          </section>

          {/* How it works */}
          <section id="how" className="scroll-mt-16 border-b bg-muted/25">
            <div className="mx-auto max-w-6xl px-4 py-24">
              <div className="reveal">
                <SectionHeading eyebrow="How it works" title="Three steps," accent="nothing hidden." />
              </div>
              <div className="relative mt-14 grid gap-10 md:grid-cols-3 md:gap-8">
                <div aria-hidden="true" className="absolute top-16 right-[22%] left-[22%] hidden border-t border-dashed border-primary/30 md:block" />
                {STEPS.map(({ art: Art, title, text }, index) => (
                  <div key={title} className={`reveal reveal-d${index + 1}`}>
                    <div className="relative flex flex-col items-center text-center">
                      <Art className="h-32" />
                      <p className="mt-3 inline-flex items-center gap-2 text-xs font-medium text-primary">
                        <span className="flex size-5 items-center justify-center rounded-full bg-primary/12 font-mono text-[0.6875rem]">
                          {index + 1}
                        </span>
                        Step {index + 1}
                      </p>
                      <h3 className="mt-1 text-lg font-medium">{title}</h3>
                      <p className="mt-2 max-w-xs text-[0.9375rem] leading-relaxed text-muted-foreground">{text}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Install */}
          <section id="install" className="scroll-mt-16 border-b">
            <div className="mx-auto max-w-6xl px-4 py-24">
              <div className="reveal">
                <SectionHeading
                  eyebrow="Get started"
                  title="One line"
                  accent="to install."
                  text="The scanner is an MCP server, so your AI agent can scan, explain and fix issues in the conversation you are already having. Needs Node.js 22+ and Docker."
                />
              </div>
              <div className="mt-12 grid gap-6 lg:grid-cols-2">
                <div className="reveal">
                  <InstallTabs />
                </div>
                <div className="reveal reveal-d1">
                  <InstallTerminal />
                </div>
              </div>
            </div>
          </section>

          {/* FAQ */}
          <section id="faq" className="scroll-mt-16 border-b bg-muted/25">
            <div className="mx-auto grid max-w-6xl gap-10 px-4 py-24 lg:grid-cols-[0.8fr_1.2fr]">
              <div className="reveal">
                <div>
                  <p className="text-sm font-medium text-primary">FAQ</p>
                  <h2 className="landing-display mt-3 text-4xl leading-[1.05] tracking-[-0.015em] sm:text-5xl">
                    Questions, <em className="text-muted-foreground">answered.</em>
                  </h2>
                  <p className="mt-5 max-w-sm text-[1.0625rem] leading-relaxed text-muted-foreground">
                    Still curious? The scanner&apos;s code is public, so you can check every claim yourself.
                  </p>
                  <Button asChild variant="outline" className="mt-6">
                    <Link href={SCANNER_REPO}>Read the scanner&apos;s code</Link>
                  </Button>
                  <SearchIllustration className="mt-10 -ml-4 hidden h-36 lg:block" />
                </div>
              </div>
              <div className="reveal reveal-d1">
                <Accordion type="single" collapsible defaultValue="q0" className="rounded-2xl border bg-card px-6 shadow-(--elevation-1)">
                  {FAQ.map((item, index) => (
                    <AccordionItem key={item.q} value={`q${index}`}>
                      <AccordionTrigger className="py-4 text-base hover:no-underline">{item.q}</AccordionTrigger>
                      <AccordionContent className="pb-5 text-[0.9375rem] leading-relaxed text-muted-foreground">
                        {item.a}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
                </Accordion>
              </div>
            </div>
          </section>

          {/* Closing */}
          <section className="relative overflow-hidden">
            <GridPattern
              width={56}
              height={56}
              className="stroke-foreground/[0.06] [mask-image:radial-gradient(ellipse_60%_70%_at_50%_100%,black,transparent)]"
            />
            <div
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-1/2 h-[20rem] w-[44rem] -translate-x-1/2 -translate-y-1/2 rounded-full bg-brand/10 blur-3xl dark:bg-brand/14"
            />
            <div className="relative mx-auto max-w-3xl px-4 py-28 text-center">
              <div className="reveal">
                <ShieldScanIllustration className="mx-auto mb-8 h-40" />
                <h2 className="landing-display text-5xl leading-[1] tracking-[-0.02em] text-balance sm:text-6xl">
                  Scan where the code lives.
                  <br />
                  <em className="text-muted-foreground">Decide together.</em>
                </h2>
                <p className="mx-auto mt-6 max-w-md text-[1.0625rem] leading-relaxed text-muted-foreground">
                  Install the scanner in a minute. Create an organization when your team wants one place to triage
                  what it finds.
                </p>
                <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
                  <Button asChild size="lg" className="group/cta h-11 px-5">
                    <Link href={signedIn ? "/orgs" : "/signup"}>
                      {signedIn ? "Open dashboard" : "Create a free account"}{" "}
                        <ArrowRightIcon className="transition-transform duration-300 ease-out group-hover/cta:translate-x-0.5" />
                    </Link>
                  </Button>
                  <Button asChild variant="ghost" size="lg" className="h-11 px-5">
                    <Link href="#install">Install the scanner</Link>
                  </Button>
                </div>
              </div>
            </div>
          </section>
        </main>

        <SiteFooter />
      </div>
    </LandingMotion>
  );
}
