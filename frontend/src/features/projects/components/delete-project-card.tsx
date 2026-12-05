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
import { useDeleteProject } from "@/features/projects/api";
import { errorMessage } from "@/lib/api/errors";
import type { Project } from "@/lib/api/types";

/** Admins only. Deleting needs the project's name typed again (checked by the server too). */
export function DeleteProjectCard({ project }: { project: Project }) {
  const router = useRouter();
  const remove = useDeleteProject(project.id);
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const inputId = useId();
  const matches = typed.trim().toLowerCase() === project.name.toLowerCase();

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-base">Delete project</CardTitle>
        <CardDescription>
          Permanently deletes this project with its API key, findings, scan history, trend data and export
          records. The organization and its members are not affected. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardFooter className="mt-4 border-t">
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2Icon /> Delete project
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
                  toast.success(`Project ${project.name} deleted`);
                  router.replace(`/orgs/${project.orgId}`);
                },
                onError: (error) => toast.error(errorMessage(error)),
              });
            }}
            className="grid gap-4"
          >
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {project.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                All findings, scans, trend data and export records of this project are deleted, and its API key
                stops working at once. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <div className="grid gap-2">
              <label htmlFor={inputId} className="text-sm">
                Type <span className="font-mono font-medium">{project.name}</span> to confirm
              </label>
              <Input
                id={inputId}
                value={typed}
                autoComplete="off"
                spellCheck={false}
                maxLength={200}
                onChange={(event) => setTyped(event.target.value)}
              />
            </div>
            <AlertDialogFooter>
              <AlertDialogCancel type="button" disabled={remove.isPending}>
                Cancel
              </AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={!matches || remove.isPending}>
                {remove.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
                Delete project
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
