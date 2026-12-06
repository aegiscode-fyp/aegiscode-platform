"use client";

import { LoaderCircleIcon, Trash2Icon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useDeleteOrganization } from "@/features/orgs/api";
import { errorMessage } from "@/lib/api/errors";
import type { Organization } from "@/lib/api/types";

/** Admins only. Deleting needs the project's name typed again (checked by the server too). */

/** Danger zone: only the organization's creator sees this (or any admin once the creator left). */
export function DeleteOrganizationCard({ org }: { org: Organization }) {
  const router = useRouter();
  const remove = useDeleteOrganization(org.id);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const normalise = (value: string) => value.trim().replace(/\s+/g, " ").toLowerCase();
  const matches = normalise(typed) === normalise(org.name);
  const projects = `${org.projectCount} project${org.projectCount === 1 ? "" : "s"}`;
  const members = `${org.memberCount} member${org.memberCount === 1 ? "" : "s"}`;

  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base text-destructive">Delete this organization</CardTitle>
        <CardDescription>
          Permanently deletes {org.name} with its {projects}, their findings, scans, API keys and reports, its
          pending invitations and its activity log. Its {members} {org.memberCount === 1 ? "loses" : "lose"} access. This
          cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardFooter className="mt-4 border-t">
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2Icon /> Delete organization
        </Button>
      </CardFooter>

      <AlertDialog
        open={open}
        onOpenChange={(next) => {
          if (remove.isPending) return;
          setOpen(next);
          if (!next) setTyped("");
        }}
      >
        <AlertDialogContent>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (!matches || remove.isPending) return;
              remove.mutate(typed.trim(), {
                onSuccess: () => {
                  toast.success(`Organization ${org.name} deleted`);
                  router.replace("/orgs");
                },
                onError: (error) => toast.error(errorMessage(error)),
              });
            }}
            className="grid gap-4"
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {org.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This deletes {projects} and everything in them, and removes {members}. Scanner API keys stop
                working at once. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-2">
              <label htmlFor={inputId} className="text-sm">
                Type <span className="font-mono font-medium">{org.name}</span> to confirm
              </label>
              <Input
                id={inputId}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                maxLength={100}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={remove.isPending}>
                Cancel
              </AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!matches || remove.isPending}>
                {remove.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
                Delete this organization
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
