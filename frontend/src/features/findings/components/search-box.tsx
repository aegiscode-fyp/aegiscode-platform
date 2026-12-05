"use client";

import { SearchIcon, XIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { Input } from "@/components/ui/input";
import { SEARCH_MAX_LENGTH } from "@/features/findings/hooks/use-finding-filters";

/** A search field that reports its text after a short pause, not on every key press. */
export function SearchBox({
  value,
  onChange,
  label,
  placeholder,
  delay = 300,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  placeholder?: string;
  delay?: number;
}) {
  const [text, setText] = useState(value);
  const [synced, setSynced] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // The value changed from outside (reset, back button): show it.
  if (value !== synced) {
    setSynced(value);
    if (value !== text.trim()) setText(value);
  }

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  const commit = (next: string, wait: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (next.trim() !== value.trim()) onChange(next.trim());
    }, wait);
  };

  return (
    <div className="relative w-full sm:w-64">
      <SearchIcon
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        type="search"
        aria-label={label}
        placeholder={placeholder}
        value={text}
        maxLength={SEARCH_MAX_LENGTH}
        className="h-8 pr-8 pl-8"
        onChange={(event) => {
          setText(event.target.value);
          commit(event.target.value, delay);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") commit(text, 0);
        }}
      />
      {text ? (
        <button
          type="button"
          aria-label="Clear search"
          className="absolute top-1/2 right-2 -translate-y-1/2 rounded-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          onClick={() => {
            setText("");
            commit("", 0);
          }}
        >
          <XIcon className="size-4" />
        </button>
      ) : null}
    </div>
  );
}
