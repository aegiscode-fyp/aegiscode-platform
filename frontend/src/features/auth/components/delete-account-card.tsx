"use client";

import { LoaderCircleIcon, TriangleAlertIcon, Trash2Icon } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";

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
import { PasswordInput } from "@/components/ui/password-input";
import { Skeleton } from "@/components/ui/skeleton";
import { useAccountDeletionPlan, useDeleteAccount } from "@/features/auth/api";
import { errorMessage } from "@/lib/api/errors";
import type { User } from "@/lib/api/types";

/** Danger zone on the Account page: delete your account permanently (like GitHub). */
export function DeleteAccountCard({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  return (
    <Card className="border-destructive/40">
      <CardHeader>
        <CardTitle className="text-base text-destructive">Delete account</CardTitle>
        <CardDescription>
          Permanently deletes your account. Organizations where you are the only member are deleted with all their
          projects; you leave every other organization. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardFooter className="mt-4 border-t">
        <Button variant="destructive" onClick={() => setOpen(true)}>
          <Trash2Icon /> Delete your account
        </Button>
      </CardFooter>
      {open ? <DeleteAccountDialog user={user} onClose={() => setOpen(false)} /> : null}
    </Card>
  );
}

function DeleteAccountDialog({ user, onClose }: { user: User; onClose: () => void }) {
  const plan = useAccountDeletionPlan(true);
  const remove = useDeleteAccount();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const emailId = useId();
  const passwordId = useId();

  const blocked = plan.data?.blockedBy ?? [];
  const needsPassword = plan.data?.needsPassword ?? true;
  const ready =
    !!plan.data &&
    blocked.length === 0 &&
    email.trim().toLowerCase() === user.email.toLowerCase() &&
    (!needsPassword || password.length > 0);

  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !remove.isPending) onClose();
      }}
    >
      <AlertDialogContent>
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!ready || remove.isPending) return;
            remove.mutate({ confirmEmail: email.trim(), ...(needsPassword ? { password } : {}) });
          }}
        >
          <AlertDialogHeader>
            <AlertDialogTitle>Delete your account?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone. You will be signed out everywhere.</AlertDialogDescription>
          </AlertDialogHeader>

          {plan.isPending ? <Skeleton className="h-20 rounded-md" /> : null}
          {plan.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(plan.error)}
            </p>
          ) : null}

          {blocked.length > 0 ? (
            <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <TriangleAlertIcon className="size-4 text-destructive" aria-hidden="true" />
                You are the only admin of {blocked.length === 1 ? "this organization" : "these organizations"}
              </p>
              <p className="mt-1 text-muted-foreground">
                Make another member an admin, or delete the organization, first.
              </p>
              <ul className="mt-2 list-inside list-disc">
                {blocked.map((org) => (
                  <li key={org.id}>
                    <Link href={`/orgs/${org.id}/members`} className="font-medium underline-offset-4 hover:underline">
                      {org.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {plan.data && blocked.length === 0 ? (
            <div className="grid gap-2 text-sm">
              {plan.data.deletes.length > 0 ? (
                <p>
                  <span className="font-medium text-destructive">Deleted with everything in them:</span>{" "}
                  {plan.data.deletes.map((o) => o.name).join(", ")}
                </p>
              ) : null}
              {plan.data.leaves.length > 0 ? (
                <p>
                  <span className="font-medium">You leave:</span> {plan.data.leaves.map((o) => o.name).join(", ")}
                </p>
              ) : null}
            </div>
          ) : null}

          {plan.data && blocked.length === 0 ? (
            <>
              <div className="grid gap-2">
                <label htmlFor={emailId} className="text-sm">
                  Type your email <span className="font-mono font-medium">{user.email}</span> to confirm
                </label>
                <Input
                  id={emailId}
                  type="email"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={254}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </div>
              {needsPassword ? (
                <div className="grid gap-2">
                  <label htmlFor={passwordId} className="text-sm">
                    Your password
                  </label>
                  <PasswordInput
                    id={passwordId}
                    autoComplete="current-password"
                    maxLength={128}
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </div>
              ) : null}
            </>
          ) : null}

          {remove.isError ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(remove.error)}
            </p>
          ) : null}

          <AlertDialogFooter>
            <AlertDialogCancel type="button" disabled={remove.isPending}>
              Cancel
            </AlertDialogCancel>
            <Button type="submit" variant="destructive" disabled={!ready || remove.isPending}>
              {remove.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Delete my account
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
