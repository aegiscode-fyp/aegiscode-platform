"use client";

import { FolderGit2Icon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { RepoIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { SEVERITY_DOT } from "@/features/findings/components/badges";
import { useOrganization } from "@/features/orgs/api";
import { useProjects } from "@/features/projects/api";
import { CreateProjectDialog } from "@/features/projects/components/create-project-dialog";
import { errorMessage } from "@/lib/api/errors";
import { SEVERITIES } from "@/lib/api/types";
import { timeAgo } from "@/lib/format";
import { cn } from "@/lib/utils";

/** "2 critical · 5 high · …" as small coloured counts; zero severities are left out. */
function SeverityCounts({ counts, scanned }: { counts?: Record<string, number> | null; scanned: boolean }) {
  if (!scanned) return <span className="text-xs text-muted-foreground">Not scanned yet</span>;
  const shown = SEVERITIES.filter((s) => (counts?.[s] ?? 0) > 0);
  if (!shown.length) return <span className="text-xs text-success">None open</span>;
  return (
    <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      {shown.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2 rounded-[3px]", SEVERITY_DOT[s])} aria-hidden="true" />
          <span className="font-medium tabular-nums">{counts?.[s]}</span>
          <span className="text-muted-foreground">{s}</span>
        </span>
      ))}
    </span>
  );
}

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
        <Skeleton className="h-48 rounded-lg" />
      ) : projects.isError ? (
        <ErrorState message={errorMessage(projects.error)} onRetry={() => void projects.refetch()} />
      ) : projects.data.length === 0 ? (
        <EmptyState
          icon={FolderGit2Icon}
          illustration={<RepoIllustration />}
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
        <div className="overflow-hidden rounded-lg border bg-card shadow-xs dark:shadow-none">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead className="w-72">Open findings</TableHead>
                <TableHead className="hidden md:table-cell">Last scan</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Scanner key</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {projects.data.map((project) => {
                const href = `/orgs/${orgId}/projects/${project.id}`;
                return (
                  <TableRow key={project.id} className="group relative">
                    <TableCell className="max-w-80">
                      {/* The link covers the whole row; other cells stay plain text. */}
                      <Link
                        href={href}
                        className="font-medium outline-none after:absolute after:inset-0 group-hover:underline group-hover:underline-offset-4 focus-visible:underline"
                      >
                        {project.name}
                      </Link>
                      <p className="truncate text-xs text-muted-foreground">
                        {project.description || "No description"}
                      </p>
                    </TableCell>
                    <TableCell>
                      <SeverityCounts counts={project.openBySeverity} scanned={!!project.lastScanAt} />
                    </TableCell>
                    <TableCell className="hidden text-muted-foreground md:table-cell">
                      {project.lastScanAt ? timeAgo(project.lastScanAt) : "Never"}
                    </TableCell>
                    <TableCell className="hidden text-right sm:table-cell">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs",
                          project.hasApiKey ? "text-foreground/80" : "text-muted-foreground",
                        )}
                      >
                        <span
                          className={cn("size-1.5 rounded-full", project.hasApiKey ? "bg-success" : "bg-muted-foreground/40")}
                          aria-hidden="true"
                        />
                        {project.hasApiKey ? "Active" : "None"}
                      </span>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>
      )}

      {isAdmin ? <CreateProjectDialog orgId={orgId} open={creating} onOpenChange={setCreating} /> : null}
    </div>
  );
}
