"use client";

import { CheckIcon, XIcon } from "lucide-react";

import { cn } from "@/lib/utils";

const RULES = [
  { label: "At least 12 characters", test: (v: string) => v.length >= 12 },
  { label: "Upper and lower case letters", test: (v: string) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
  { label: "At least one number", test: (v: string) => /\d/.test(v) },
  { label: "At least one symbol", test: (v: string) => /[^A-Za-z0-9]/.test(v) },
];

const LEVELS = [
  { label: "Too weak", bar: "bg-sev-critical" },
  { label: "Weak", bar: "bg-sev-high" },
  { label: "Fair", bar: "bg-sev-medium" },
  { label: "Good", bar: "bg-sev-low" },
  { label: "Strong", bar: "bg-primary" },
];

/** Live password guidance. Length is enforced by the server; the rest is advice. */
export function PasswordStrength({ value }: { value: string }) {
  const passed = RULES.map((rule) => rule.test(value));
  const score = value.length < 12 ? Math.min(passed.filter(Boolean).length, 1) : passed.filter(Boolean).length;
  const level = LEVELS[score] ?? LEVELS[0]!;

  return (
    <div className="space-y-2" aria-live="polite">
      <div className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className={cn("h-1 flex-1 rounded-full bg-muted transition-colors", score >= step && level.bar)}
          />
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        Password strength: <span className="font-medium text-foreground">{value ? level.label : "—"}</span>
      </p>
      <ul className="grid gap-1 text-xs sm:grid-cols-2">
        {RULES.map((rule, index) => (
          <li
            key={rule.label}
            className={cn("flex items-center gap-1.5", passed[index] ? "text-success" : "text-muted-foreground")}
          >
            {passed[index] ? <CheckIcon className="size-3" /> : <XIcon className="size-3" />}
            <span className="sr-only">{passed[index] ? "Met:" : "Not met:"}</span>
            {rule.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
