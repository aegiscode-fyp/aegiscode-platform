"use client";

import { BracesIcon, ChevronDownIcon, DownloadIcon, FileTextIcon, Loader2Icon } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { reportKeys } from "../api";
import { downloadReport, EXPORT_FAILED, type ExportFormat, type ExportOptions } from "../export";

/**
 * "Export" menu (FR-27, plan F8). Any member may export (UC-07 A1). One export at a time: the
 * button shows "Generating…" and ignores further clicks until the file is saved or has failed.
 */
export function ExportMenu({
  projectId,
  options,
  hint,
}: {
  projectId: string;
  options?: ExportOptions;
  hint?: string;
}) {
  const [running, setRunning] = useState<ExportFormat | null>(null);
  const busy = useRef(false); // set synchronously, so a fast double click cannot start two
  const queryClient = useQueryClient();

  const start = async (format: ExportFormat) => {
    if (busy.current) return;
    busy.current = true;
    setRunning(format);
    try {
      await downloadReport(projectId, format, options);
      toast.success(format === "pdf" ? "PDF report downloaded" : "JSON data downloaded");
      void queryClient.invalidateQueries({ queryKey: reportKeys.exports(projectId) });
    } catch {
      toast.error(EXPORT_FAILED); // UC-07 E5: nothing was saved
    } finally {
      busy.current = false;
      setRunning(null);
    }
  };

  return (
    <DropdownMenu>
      {/* disabled on the Radix trigger itself: pointer events still reach a disabled button and
          Radix opens on pointer-down, so disabling only the button would not be enough. */}
      <DropdownMenuTrigger asChild disabled={running !== null}>
        <Button variant="outline" aria-busy={running !== null}>
          {running ? <Loader2Icon className="animate-spin" aria-hidden="true" /> : <DownloadIcon aria-hidden="true" />}
          {running ? "Generating…" : "Export"}
          {running ? null : <ChevronDownIcon className="opacity-60" aria-hidden="true" />}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
          {hint ?? "Summary, OWASP mapping and open findings"}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void start("pdf")}>
          <FileTextIcon aria-hidden="true" />
          <div className="grid">
            <span>PDF report</span>
            <span className="text-xs text-muted-foreground">To read, print or share</span>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void start("json")}>
          <BracesIcon aria-hidden="true" />
          <div className="grid">
            <span>JSON data</span>
            <span className="text-xs text-muted-foreground">Every finding, for other tools</span>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
