"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useCreateOrganization } from "@/features/orgs/api";
import { errorMessage } from "@/lib/api/errors";

const schema = z.object({ name: z.string().trim().min(1, "Enter a name.").max(80) });
type Values = z.infer<typeof schema>;

export function CreateOrganizationDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const create = useCreateOrganization();
  const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues: { name: "" } });

  const close = (next: boolean) => {
    if (!next) {
      form.reset();
      create.reset();
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit((values) =>
    create.mutate(values, {
      onSuccess: (org) => {
        toast.success(`Organization "${org.name}" created. You are its admin.`);
        close(false);
        router.push(`/orgs/${org.id}`);
      },
    }),
  );

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>Create organization</DialogTitle>
            <DialogDescription>
              An organization holds your team&apos;s projects. You will be its first admin and can
              invite teammates afterwards.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="py-5">
            <Field data-invalid={!!form.formState.errors.name}>
              <FieldLabel htmlFor="org-name">Name</FieldLabel>
              <Input
                id="org-name"
                placeholder="e.g. FAST NUCES FYP Team"
                autoComplete="off"
                autoFocus
                aria-invalid={!!form.formState.errors.name}
                {...form.register("name")}
              />
              <FieldDescription>Names are unique on AegisCode, like on GitHub.</FieldDescription>
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            {create.error ? (
              <p role="alert" className="text-sm text-destructive">
                {errorMessage(create.error)}
              </p>
            ) : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Create
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
