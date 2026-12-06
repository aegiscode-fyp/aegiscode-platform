"use client";

import { AnimatedSpan, Terminal, TypingAnimation } from "@/components/ui/terminal";

// A replay of a real first run: add the MCP server, ask for a scan, read the result. The output
// lines are what the scanner printed for the demo shop.

export function InstallTerminal() {
  return (
    <Terminal title="~/shop · zsh" className="max-w-none bg-card font-mono [&_code]:overflow-visible [&_pre]:whitespace-pre-wrap [&_pre]:break-words">
      <TypingAnimation className="text-foreground">
        {"$ claude mcp add aegiscode -- npx -y aegiscode-mcp-server-0.1.0.tgz"}
      </TypingAnimation>
      <AnimatedSpan className="text-success">✓ Added stdio MCP server aegiscode</AnimatedSpan>
      <TypingAnimation className="text-muted-foreground" duration={35}>
        {"> Scan this project for security issues."}
      </TypingAnimation>
      <AnimatedSpan className="text-foreground">Found 3 security issues (1 critical, 2 high) in 3.7s</AnimatedSpan>
      <AnimatedSpan>
        <span>
          <span className="text-sev-critical">critical</span>
          <span className="text-muted-foreground"> sql-injection · src/routes/products.js:9</span>
        </span>
      </AnimatedSpan>
      <AnimatedSpan>
        <span>
          <span className="text-sev-high">high</span>
          <span className="text-muted-foreground"> xss · src/routes/products.js:11</span>
        </span>
      </AnimatedSpan>
      <AnimatedSpan>
        <span>
          <span className="text-sev-high">high</span>
          <span className="text-muted-foreground"> hardcoded-secret · src/routes/products.js:3</span>
        </span>
      </AnimatedSpan>
      <AnimatedSpan className="text-muted-foreground">0 lines of code left this machine.</AnimatedSpan>
    </Terminal>
  );
}
