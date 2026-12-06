"use client";

import { CheckIcon, CopyIcon } from "lucide-react";
import { useId, useRef, useState } from "react";

import { cn } from "@/lib/utils";

// The scanner's MCP server, from its GitHub release (the npm package is pending).
const PACKAGE_URL =
  "https://github.com/aegiscode-fyp/aegiscode/releases/download/mcp-server-v0.1.0/aegiscode-mcp-server-0.1.0.tgz";

type Tab = {
  id: string;
  label: string;
  hint: string;
  steps: { caption?: string; code: string }[];
};

const TABS: Tab[] = [
  {
    id: "claude",
    label: "Claude Code",
    hint: "One command. Claude Code starts the server when it needs it.",
    steps: [{ code: `claude mcp add aegiscode -- npx -y ${PACKAGE_URL}` }],
  },
  {
    id: "cursor",
    label: "Cursor",
    hint: "Add a stdio server in .cursor/mcp.json (Windsurf works the same way).",
    steps: [
      {
        code: JSON.stringify(
          { mcpServers: { aegiscode: { command: "npx", args: ["-y", PACKAGE_URL] } } },
          null,
          2,
        ),
      },
    ],
  },
  {
    id: "repo",
    label: "Your repo",
    hint: "Pin it for the whole team: teammates only run npm install.",
    steps: [
      { caption: "1 · add it as a dev dependency", code: `npm install --save-dev ${PACKAGE_URL}` },
      { caption: "2 · register it for the project (writes .mcp.json, commit it)", code: "claude mcp add --scope project aegiscode -- npx aegiscode-mcp" },
    ],
  },
];

export function InstallTabs() {
  const [active, setActive] = useState(TABS[0]!.id);
  const baseId = useId();
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const tab = TABS.find((t) => t.id === active) ?? TABS[0]!;

  // Arrow keys move between tabs (WAI-ARIA tabs pattern).
  const onKeyDown = (event: React.KeyboardEvent, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : TABS.length - 1)) % TABS.length;
    setActive(TABS[next]!.id);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="rounded-xl border bg-card">
      <div role="tablist" aria-label="Install AegisCode" className="flex gap-5 border-b px-5">
        {TABS.map((t, index) => {
          const selected = t.id === active;
          return (
            <button
              key={t.id}
              ref={(node) => {
                tabRefs.current[index] = node;
              }}
              role="tab"
              type="button"
              id={`${baseId}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${baseId}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setActive(t.id)}
              onKeyDown={(event) => onKeyDown(event, index)}
              className={cn(
                "-mb-px border-b-2 py-3 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected ? "border-foreground text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id={`${baseId}-panel-${tab.id}`}
        aria-labelledby={`${baseId}-tab-${tab.id}`}
        className="space-y-4 p-5"
      >
        <p className="text-sm text-muted-foreground">{tab.hint}</p>
        {tab.steps.map((step) => (
          <div key={step.code}>
            {step.caption ? <p className="mb-1.5 text-xs text-muted-foreground">{step.caption}</p> : null}
            <CodeLine code={step.code} />
          </div>
        ))}
      </div>
    </div>
  );
}

function CodeLine({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);
  const codeRef = useRef<HTMLElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // Clipboard blocked (insecure context or permissions): select the code so Ctrl+C works.
      const node = codeRef.current;
      const selection = window.getSelection();
      if (node && selection) {
        const range = document.createRange();
        range.selectNodeContents(node);
        selection.removeAllRanges();
        selection.addRange(range);
      }
    }
  };

  return (
    <div className="group relative rounded-lg border bg-background">
      <pre className="overflow-x-auto py-3 pr-14 pl-4 font-mono text-[0.8125rem] leading-6 break-all whitespace-pre-wrap">
        <code ref={codeRef}>{code}</code>
      </pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy to clipboard"}
        className="absolute top-2 right-2 inline-flex size-8 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {copied ? <CheckIcon className="size-4 text-success" aria-hidden="true" /> : <CopyIcon className="size-4" aria-hidden="true" />}
      </button>
    </div>
  );
}
