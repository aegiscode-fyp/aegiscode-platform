"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";

import { cn } from "cn";

const LENGTH = 6;

/**
 * Six boxes for a one-time code. Typing moves to the next box, Backspace to the previous one,
 * and pasting "123456" (or "123 456") fills them all. The first box carries
 * autocomplete="one-time-code", so phones offer the code from the email or SMS.
 */
export function CodeInput({
  value,
  onChange,
  onComplete,
  disabled,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete?: (code: string) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const digits = Array.from({ length: LENGTH }, (_, i) => value[i] ?? "");

  const set = (next: string) => {
    const clean = next.replace(/\D/g, "").slice(0, LENGTH);
    onChange(clean);
    if (clean.length === LENGTH) onComplete?.(clean);
    boxes.current[Math.min(clean.length, LENGTH - 1)]?.focus();
  };

  const onKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const cut = digits[index] ? index : Math.max(0, index - 1);
      onChange(value.slice(0, cut));
      boxes.current[cut]?.focus();
    } else if (event.key === "ArrowLeft") {
      boxes.current[Math.max(0, index - 1)]?.focus();
    } else if (event.key === "ArrowRight") {
      boxes.current[Math.min(LENGTH - 1, index + 1)]?.focus();
    }
  };

  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    set(event.clipboardData.getData("text"));
  };

  return (
    <div role="group" aria-label="Verification code" className="flex justify-center gap-2">
      {digits.map((digit, index) => (
        <input
          key={index}
          ref={(el) => {
            boxes.current[index] = el;
          }}
          value={digit}
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={LENGTH}
          autoComplete={index === 0 ? "one-time-code" : "off"}
          autoFocus={index === 0}
          disabled={disabled}
          aria-label={`Digit ${index + 1} of ${LENGTH}`}
          aria-invalid={invalid || undefined}
          onKeyDown={(event) => onKeyDown(index, event)}
          onPaste={onPaste}
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => {
            const typed = event.target.value.replace(/\D/g, "");
            if (!typed) return;
            // A phone's code autofill puts all six digits into the first box.
            set(value.slice(0, index) + typed);
          }}
          className={cn(
            "size-12 rounded-lg border bg-background text-center font-mono text-xl font-semibold shadow-xs",
            "outline-none transition focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
            "disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20",
          )}
        />
      ))}
    </div>
  );
}
