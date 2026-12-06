// What AegisCode gives a team, stated as plain numbers instead of icon cards. Every value here
// is a real property of the scanner or the platform.

const ENTRIES: { value: string; title: string; text: string }[] = [
  {
    value: "52",
    title: "SAST rules, written by us",
    text: "Twelve vulnerability classes, every rule with its own tests. Semgrep runs offline, in Docker with networking switched off.",
  },
  {
    value: "4",
    title: "Targeted attack rules",
    text: "OWASP ZAP tries SQL injection, reflected and stored XSS, and path traversal on your running app, in about five minutes.",
  },
  {
    value: "0",
    title: "Lines of source code uploaded",
    text: "The dashboard gets fingerprints, types, severities and file and line. Your code, strings and secrets never leave.",
  },
  {
    value: "2021 + 2025",
    title: "OWASP Top 10 editions",
    text: "Every finding is mapped to both editions from its CWE, ready for the compliance report.",
  },
  {
    value: "4",
    title: "Statuses, tracked for you",
    text: "Open, confirmed, dismissed, fixed. A later scan marks fixes and reopened issues on its own, with history.",
  },
  {
    value: "1",
    title: "Write-only key per project",
    text: "Shown once, stored as a hash. It can submit results and nothing else: a leaked key cannot read a single finding.",
  },
  {
    value: "2",
    title: "Roles, nothing more",
    text: "Admins triage findings and manage keys. Viewers follow along. Every organization's data stays its own.",
  },
  {
    value: "PDF · JSON",
    title: "Reports to hand over",
    text: "Export severity breakdowns, trends and OWASP mapping for a project, built in full before you download it.",
  },
];

export function Ledger() {
  return (
    <dl className="grid border-t sm:grid-cols-2 sm:gap-x-12">
      {ENTRIES.map((entry) => (
        <div
          key={entry.title}
          className="group grid grid-cols-[minmax(7.5rem,9.5rem)_1fr] gap-x-5 border-b py-7 sm:grid-cols-[minmax(8.5rem,10.5rem)_1fr]"
        >
          <dt className="order-2 col-start-2 font-medium">{entry.title}</dt>
          <dd className="landing-display order-1 row-span-2 text-4xl leading-none tracking-tight text-muted-foreground/70 transition-colors duration-300 group-hover:text-foreground sm:text-5xl">
            {entry.value}
          </dd>
          <dd className="order-3 col-start-2 mt-1.5 text-sm text-muted-foreground">{entry.text}</dd>
        </div>
      ))}
    </dl>
  );
}
