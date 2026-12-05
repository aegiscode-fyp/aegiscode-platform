"use client";

import { ActivityIcon, FolderGit2Icon, KeyRoundIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganization } from "@/features/orgs/api";
import { useProjects } from "@/features/projects/api";
import { CreateProjectDialog } from "@/features/projects/components/create-project-dialog";
import { errorMessage } from "@/lib/api/errors";
import { timeAgo } from "@/lib/format";

export function ProjectsView({ orgId }: { orgId: string }) {
  const org = useOrganization(orgId);
  const projects = useProjects(orgId);
  const [creating, setCreating] = useState(false);
  const isAdmin = org.data?.myRole === "admin";

  if (org.isError) return <ErrorState message={errorMessage(org.error)} />;

  return (
    <div className="space-y-8">
      <PageHeader
        title={org.data?.name ?? "Projects"}
        description={
          isAdmin
            ? "Each project is one application. Create a project, generate its API key and run the scanner."
            : "Projects in this organization. You have read-only (viewer) access."
        }
        actions={
          isAdmin && projects.data?.length ? (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> New project
            </Button>
          ) : null
        }
      />

      {projects.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40 rounded-xl" />
          ))}
        </div>
      ) : projects.isError ? (
        <ErrorState message={errorMessage(projects.error)} onRetry={() => void projects.refetch()} />
      ) : projects.data.length === 0 ? (
        <EmptyState
          icon={FolderGit2Icon}
          title="No projects yet"
          description={
            isAdmin
              ? "Create a project for the application you want to scan."
              : "An admin of this organization has not created any projects yet."
          }
          action={
            isAdmin ? (
              <Button onClick={() => setCreating(true)}>
                <PlusIcon /> Create project
              </Button>
            ) : null
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projects.data.map((project) => (
            <Link
              key={project.id}
              href={`/orgs/${orgId}/projects/${project.id}`}
              className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Card className="h-full transition-colors group-hover:border-primary/40">
                <CardHeader>
                  <CardTitle className="truncate font-mono text-[0.95rem]">{project.name}</CardTitle>
                  <CardDescription className="line-clamp-2 min-h-10">
                    {project.description || "No description"}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <ActivityIcon className="size-3.5" />
                    {project.lastScanAt ? `Scanned ${timeAgo(project.lastScanAt)}` : "No scans yet"}
                  </span>
                  <Badge variant={project.hasApiKey ? "secondary" : "outline"} className="ml-auto gap-1">
                    <KeyRoundIcon className="size-3" />
                    {project.hasApiKey ? "Key active" : "No key"}
                  </Badge>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {isAdmin ? <CreateProjectDialog orgId={orgId} open={creating} onOpenChange={setCreating} /> : null}
    </div>
  );
}
