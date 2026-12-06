"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon, LogOutIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { ErrorState, PageHeader } from "@/components/layout/page";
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
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/features/auth/api";
import { useOrganization, useRemoveMember, useRenameOrganization } from "@/features/orgs/api";
import { DeleteOrganizationCard } from "@/features/orgs/components/delete-organization-card";
import { errorMessage } from "@/lib/api/errors";
import type { Organization } from "@/lib/api/types";

export function OrgSettingsView({ orgId }: { orgId: string }) {
  const org = useOrganization(orgId);

  if (org.isError) return <ErrorState message={errorMessage(org.error)} />;
  if (!org.data) return <Skeleton className="h-64 rounded-xl" />;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Organization settings" description={org.data.name} />
      {org.data.myRole === "admin" ? <RenameCard org={org.data} /> : null}
      <LeaveCard org={org.data} />
      {org.data.canDelete ? <DeleteOrganizationCard org={org.data} /> : null}
    </div>
  );
}

const schema = z.object({ name: z.string().trim().min(1, "Enter a name.").max(80) });

function RenameCard({ org }: { org: Organization }) {
  const rename = useRenameOrganization(org.id);
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    values: { name: org.name },
  });

  const onSubmit = form.handleSubmit((values) =>
    rename.mutate(values, {
      onSuccess: () => toast.success("Organization renamed"),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle className="text-base">Name</CardTitle>
          <CardDescription>Shown to all members.</CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <Field data-invalid={!!form.formState.errors.name}>
            <FieldLabel htmlFor="org-name" className="sr-only">
              Organization name
            </FieldLabel>
            <Input id="org-name" aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 border-t">
          <Button type="submit" disabled={rename.isPending || !form.formState.isDirty}>
            {rename.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Save
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

function LeaveCard({ org }: { org: Organization }) {
  const me = useMe();
  const leave = useRemoveMember(org.id);
  const router = useRouter();
  const [open, setOpen] = useState(false);

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-base">Leave organization</CardTitle>
        <CardDescription>
          You will lose access to its projects. The last admin cannot leave; promote someone else first.
        </CardDescription>
      </CardHeader>
      <CardFooter className="border-t">
        <Button variant="destructive" onClick={() => setOpen(true)} disabled={!me.data}>
          <LogOutIcon /> Leave {org.name}
        </Button>
      </CardFooter>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {org.name}?</AlertDialogTitle>
            <AlertDialogDescription>An admin will need to add you again to regain access.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={leave.isPending}
              onClick={(event) => {
                event.preventDefault();
                if (!me.data) return;
                leave.mutate(me.data.id, {
                  onSuccess: () => {
                    toast.success(`You left ${org.name}`);
                    router.replace("/orgs");
                  },
                  onError: (error) => {
                    setOpen(false);
                    toast.error(errorMessage(error));
                  },
                });
              }}
            >
              {leave.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Leave
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Card>
  );
}
