"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon, TerminalIcon } from "lucide-react";
import { useSyncExternalStore } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { useProject, useUpdateProject } from "@/features/projects/api";
import { ApiKeyCard } from "@/features/projects/components/api-key-card";
import { DeleteProjectCard } from "@/features/projects/components/delete-project-card";
import { CodeBlock } from "@/features/projects/components/copy-button";
import { ApiError, errorMessage } from "@/lib/api/errors";
import type { Project } from "@/lib/api/types";

export function ProjectSettingsView({ projectId }: { projectId: string }) {
  const project = useProject(projectId);
  const isAdmin = project.data?.myRole === "admin";

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Project settings"
        description="Connect the scanner with a project API key and manage project details."
      />
      {project.data ? (
        <>
          <ApiKeyCard projectId={projectId} isAdmin={isAdmin} />
          <SetupCard />
          {isAdmin ? <GeneralCard project={project.data} /> : null}
          {isAdmin ? <DeleteProjectCard project={project.data} /> : null}
        </>
      ) : (
        <Skeleton className="h-64 rounded-xl" />
      )}
    </div>
  );
}

const noopSubscribe = () => () => {};

function SetupCard() {
  const origin = useSyncExternalStore(
    noopSubscribe,
    () => window.location.origin,
    () => "https://your-aegiscode-host",
  );

  const env = `export AEGISCODE_URL="${origin}"
export AEGISCODE_API_KEY="aegis_xxxxxxxx_..."   # never commit this value`;

  const actions = `# .github/workflows/aegiscode.yml
name: AegisCode
on: [push, pull_request]
jobs:
  scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v5
      - uses: actions/setup-node@v5
        with: { node-version: 26 }
      - run: npx -y @aegiscode/cli scan --report   # CLI name to be confirmed by the scanner team
        env:
          AEGISCODE_URL: ${origin}
          AEGISCODE_API_KEY: \${{ secrets.AEGISCODE_API_KEY }}`;

  const curl = `curl -sS -X POST "${origin}/api/v1/ingest" \\
  -H "Authorization: Bearer $AEGISCODE_API_KEY" \\
  -H "Content-Type: application/json" \\
  --data @aegiscode-report.json`;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <TerminalIcon className="size-4 text-muted-foreground" /> Connect your scanner
        </CardTitle>
        <CardDescription>
          The scanner runs on your machine or CI and sends only findings: type, severity, rule and a
          project-relative location. No source code or snippets. See the ingest contract for the
          exact payload.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue="env">
          <TabsList>
            <TabsTrigger value="env">Local</TabsTrigger>
            <TabsTrigger value="actions">GitHub Actions</TabsTrigger>
            <TabsTrigger value="curl">HTTP</TabsTrigger>
          </TabsList>
          <TabsContent value="env" className="pt-2">
            <CodeBlock label="shell" code={env} />
          </TabsContent>
          <TabsContent value="actions" className="space-y-2 pt-2">
            <CodeBlock label="workflow" code={actions} />
            <p className="text-xs text-muted-foreground">
              Add the key under <strong>Settings → Secrets and variables → Actions</strong> as{" "}
              <code className="font-mono">AEGISCODE_API_KEY</code>.
            </p>
          </TabsContent>
          <TabsContent value="curl" className="pt-2">
            <CodeBlock label="curl" code={curl} />
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

const schema = z.object({
  name: z.string().trim().min(1, "Enter a name.").max(80),
  description: z.string().trim().max(280, "Use at most 280 characters."),
});
type Values = z.infer<typeof schema>;

function GeneralCard({ project }: { project: Project }) {
  const update = useUpdateProject(project.id);
  const form = useForm<Values>({
    resolver: zodResolver(schema),
    values: { name: project.name, description: project.description ?? "" },
  });

  const onSubmit = form.handleSubmit((values) =>
    update.mutate(
      { name: values.name, description: values.description || null },
      {
        onSuccess: () => toast.success("Project updated"),
        onError: (error) => {
          if (error instanceof ApiError && error.code === "project_name_taken") {
            form.setError("name", { message: error.message });
          } else {
            toast.error(errorMessage(error));
          }
        },
      },
    ),
  );

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle className="text-base">General</CardTitle>
          <CardDescription>Name and description shown to your team.</CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup>
            <Field data-invalid={!!form.formState.errors.name}>
              <FieldLabel htmlFor="project-name">Name</FieldLabel>
              <Input id="project-name" aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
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
              <FieldError errors={[form.formState.errors.description]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-4 border-t">
          <Button type="submit" disabled={update.isPending || !form.formState.isDirty}>
            {update.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Save changes
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
