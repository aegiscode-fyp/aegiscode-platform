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
import { Textarea } from "@/components/ui/textarea";
import { useCreateProject } from "@/features/projects/api";
import { ApiError, errorMessage } from "@/lib/api/errors";

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(80),
  description: z.string().trim().max(280, "Use at most 280 characters."),
});
type Values = z.infer<typeof schema>;

export function CreateProjectDialog({
  orgId,
  open,
  onOpenChange,
}: {
  orgId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const create = useCreateProject(orgId);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { name: "", description: "" },
  });

  const close = (next: boolean) => {
    if (!next) {
      form.reset();
      create.reset();
    }
    onOpenChange(next);
  };

  const onSubmit = form.handleSubmit((values) =>
    create.mutate(
      { name: values.name, description: values.description || null },
      {
        onSuccess: (project) => {
          toast.success(`Project "${project.name}" created. Generate an API key to connect your scanner.`);
          close(false);
          router.push(`/orgs/${orgId}/projects/${project.id}/settings`);
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "project_name_taken") {
            form.setError("name", { message: error.message });
          }
        },
      },
    ),
  );

  const generalError =
    create.error && !(create.error instanceof ApiError && create.error.code === "project_name_taken")
      ? errorMessage(create.error)
      : null;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={onSubmit} noValidate>
          <DialogHeader>
            <DialogTitle>Create project</DialogTitle>
            <DialogDescription>
              A project is one application you scan. Each project gets its own API key.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup className="py-5">
            <Field data-invalid={!!form.formState.errors.name}>
              <FieldLabel htmlFor="project-name">Name</FieldLabel>
              <Input
                id="project-name"
                placeholder="e.g. vulnerable-express-api"
                autoComplete="off"
                autoFocus
                aria-invalid={!!form.formState.errors.name}
                {...form.register("name")}
              />
              <FieldError errors={[form.formState.errors.name]} />
            </Field>
            <Field data-invalid={!!form.formState.errors.description}>
              <FieldLabel htmlFor="project-description">Description</FieldLabel>
              <Textarea
                id="project-description"
                rows={3}
                aria-invalid={!!form.formState.errors.description}
                {...form.register("description")}
              />
              <FieldDescription>Optional. Up to 280 characters.</FieldDescription>
              <FieldError errors={[form.formState.errors.description]} />
            </Field>
            {generalError ? (
              <p role="alert" className="text-sm text-destructive">
                {generalError}
              </p>
            ) : null}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={create.isPending}>
              {create.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Create project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
