"use client";

import { AlertTriangleIcon, KeyRoundIcon, LoaderCircleIcon, RefreshCwIcon, ShieldOffIcon } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useApiKeyStatus, useGenerateApiKey, useRevokeApiKey } from "@/features/projects/api";
import { CopyButton } from "@/features/projects/components/copy-button";
import { errorMessage } from "@/lib/api/errors";
import { formatDateTime, timeAgo } from "@/lib/format";

export function ApiKeyCard({ projectId, isAdmin }: { projectId: string; isAdmin: boolean }) {
  const status = useApiKeyStatus(projectId);
  const generate = useGenerateApiKey(projectId);
  const revoke = useRevokeApiKey(projectId);
  const [confirm, setConfirm] = useState<"regenerate" | "revoke" | null>(null);
  // The plaintext key lives only in this component's memory until the dialog is closed.
  const [newKey, setNewKey] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const runGenerate = () =>
    generate.mutate(undefined, {
      onSuccess: (created) => {
        setConfirm(null);
        setSaved(false);
        setNewKey(created.key);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  const runRevoke = () =>
    revoke.mutate(undefined, {
      onSuccess: () => {
        setConfirm(null);
        toast.success("API key revoked. Scanners using it can no longer submit results.");
      },
      onError: (error) => toast.error(errorMessage(error)),
    });

  const key = status.data;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <KeyRoundIcon className="size-4 text-muted-foreground" /> Project API key
        </CardTitle>
        <CardDescription>
          Used by the scanner (CLI, CI, VS Code, MCP) to submit findings. It can only <em>write</em>{" "}
          results to this project; it cannot read anything.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {status.isPending ? (
          <Skeleton className="h-16" />
        ) : status.isError ? (
          <p className="text-sm text-destructive">{errorMessage(status.error)}</p>
        ) : key?.active ? (
          <div className="flex flex-col gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                {/* The API sends a display-ready prefix such as "aegis_k3j9x2ab_…" */}
                <code className="font-mono text-sm">{key.prefix}</code>
                <Badge variant="secondary">Active</Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Created {formatDateTime(key.createdAt)} · Last used {timeAgo(key.lastUsedAt)}
              </p>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
            No active key. {isAdmin ? "Generate one to connect your scanner." : "Ask an admin to generate one."}
          </div>
        )}
      </CardContent>
      {isAdmin && key ? (
        <CardFooter className="flex flex-wrap gap-2 border-t">
          {key.active ? (
            <>
              <Button variant="outline" onClick={() => setConfirm("regenerate")}>
                <RefreshCwIcon /> Regenerate
              </Button>
              <Button variant="destructive" onClick={() => setConfirm("revoke")}>
                <ShieldOffIcon /> Revoke
              </Button>
            </>
          ) : (
            <Button onClick={runGenerate} disabled={generate.isPending}>
              {generate.isPending ? <LoaderCircleIcon className="animate-spin" /> : <KeyRoundIcon />}
              Generate API key
            </Button>
          )}
        </CardFooter>
      ) : null}

      <AlertDialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === "revoke" ? "Revoke this API key?" : "Regenerate the API key?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === "revoke"
                ? "Scanners and CI pipelines using this key will stop being able to submit results."
                : "The current key stops working immediately. You will need to update it everywhere it is used (CI secrets, local config)."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant={confirm === "revoke" ? "destructive" : "default"}
              disabled={generate.isPending || revoke.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (confirm === "revoke") runRevoke();
                else runGenerate();
              }}
            >
              {generate.isPending || revoke.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              {confirm === "revoke" ? "Revoke key" : "Regenerate key"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog
        open={newKey !== null}
        onOpenChange={(open) => {
          if (!open && saved) setNewKey(null);
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-lg" onEscapeKeyDown={(e) => !saved && e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>Copy your new API key</DialogTitle>
            <DialogDescription>
              This is the only time the key is shown. AegisCode stores just a hash of it.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 rounded-lg border bg-muted/40 p-3">
            <code className="min-w-0 flex-1 break-all font-mono text-xs">{newKey}</code>
            {newKey ? <CopyButton value={newKey} label="Copy API key" /> : null}
          </div>
          <Alert>
            <AlertTriangleIcon />
            <AlertTitle>Keep it secret</AlertTitle>
            <AlertDescription>
              Store it as a CI secret named <code className="font-mono">AEGISCODE_API_KEY</code>. Never
              commit it to your repository.
            </AlertDescription>
          </Alert>
          <div className="flex items-center gap-2">
            <Checkbox id="saved-key" checked={saved} onCheckedChange={(v) => setSaved(v === true)} />
            <Label htmlFor="saved-key">I have stored this key somewhere safe</Label>
          </div>
          <DialogFooter>
            <Button disabled={!saved} onClick={() => setNewKey(null)}>
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
