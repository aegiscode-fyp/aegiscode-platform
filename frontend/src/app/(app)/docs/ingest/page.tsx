import type { Metadata } from "next";

import { PageHeader } from "@/components/layout/page";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CodeBlock } from "@/features/projects/components/copy-button";

export const metadata: Metadata = { title: "Ingest contract" };

const EXAMPLE = `{
  "schemaVersion": "1.0",
  "submissionId": "7d9f2c1e-4b8a-4f6e-9c3d-2a1b0e5f8c47",
  "scan": {
    "startedAt": "2026-12-04T10:00:00Z",
    "finishedAt": "2026-12-04T10:01:12Z",
    "source": "ci",
    "scope": "full",
    "engines": ["SAST", "DAST"],
    "incompleteEngines": [],
    "scannerVersion": "0.1.0",
    "commit": "3f786850e387550fdab836ed7e6dc881de23001b",
    "durationsMs": { "SAST": 2710, "DAST": 284000 }
  },
  "findings": [
    {
      "fingerprint": "9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08",
      "vulnerabilityType": "sql-injection",
      "severity": "high",
      "reportingEngines": ["SAST", "DAST"],
      "confidenceScore": 0.92,
      "cwe": "CWE-89",
      "location": { "file": "src/routes/users.js", "line": 42, "endpoint": "/users", "param": "id" },
      "ruleIds": ["aegiscode.javascript.sql-injection.tainted-query", "zap-40018"],
      "owasp": ["A03:2021", "A05:2025"]
    }
  ]
}`;

const FIELDS: [string, string][] = [
  ["submissionId", "A UUID made once per scan and reused for every retry. A retry gets the first answer back (header Idempotent-Replayed: true); the same id with different data is refused (409)."],
  ["scan.scope", "full | partial. Only a full scan marks findings fixed; a partial scan (one folder, some endpoints) only adds and updates."],
  ["scan.incompleteEngines", "Optional. Engines whose run finished with warnings; their silence never marks a finding fixed."],
  ["scan.commit", "Optional full git commit id (40 or 64 lowercase hex)."],
  ["scan.durationsMs", "Optional milliseconds per engine, e.g. {\"SAST\": 2710}. Shown in the scan history."],
  ["fingerprint", "SHA-256 hex (64 chars), computed by the scanner. Stable across scans; unique per finding."],
  ["vulnerabilityType", "Lowercase slug, e.g. sql-injection, xss, hardcoded-secret (max 128 chars)."],
  ["severity", "info | low | medium | high | critical"],
  ["reportingEngines", "1–3 of SAST | DAST | IAST, each also listed in scan.engines."],
  ["confidenceScore", "Optional number from 0 to 1."],
  ["cwe", "Optional, e.g. CWE-89. Maps the finding to OWASP Top 10:2021 and 2025 categories."],
  ["location", "Optional. file (project-relative, or sha256:<hex> in strict mode) + line, and/or endpoint (URL path, no query string) + param. Updated by each scan; the part not reported is kept."],
  ["ruleIds", "Optional, up to 10 rule ids, e.g. aegiscode.javascript.sql-injection.tainted-query, zap-40018."],
  ["owasp", "Optional, the rule's own categories, at most one per edition, e.g. A03:2021, A05:2025. Used only when the CWE is in no official Top 10 list."],
];

export default function IngestContractPage() {
  return (
    <div className="space-y-6">
      <PageHeader
        title="Ingest contract"
        description="What the scanner sends to POST /api/v1/ingest. The platform rejects anything else."
      />
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Zero-upload by design</CardTitle>
          <CardDescription>
            Unknown fields are rejected with 422, so code snippets, messages, query strings and request
            data can never be stored, even by mistake. Only the location of each finding is sent.
            Authenticate with{" "}
            <code className="font-mono">Authorization: Bearer &lt;project API key&gt;</code>.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <CodeBlock label="application/json" code={EXAMPLE} />
          <dl className="divide-y rounded-lg border text-sm">
            {FIELDS.map(([name, text]) => (
              <div key={name} className="grid gap-1 p-3 sm:grid-cols-[12rem_1fr]">
                <dt className="font-mono text-xs font-medium text-foreground">{name}</dt>
                <dd className="text-muted-foreground">{text}</dd>
              </div>
            ))}
          </dl>
          <p className="text-sm text-muted-foreground">
            Limits: 5 MB per request, up to 10,000 findings, 300 submissions per key per hour (then 429
            with Retry-After). A finding missing from a later full scan in which all its engines ran
            completely is marked fixed; if it comes back it is reopened. Engines are merged: a scan
            never removes an engine that did not run.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
