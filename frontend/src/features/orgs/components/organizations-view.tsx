"use client";

import { Building2Icon, ChevronRightIcon, FolderGit2Icon, PlusIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { TeamIllustration } from "@/components/brand/illustrations";
import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { MyInvitations } from "@/features/invitations/components/my-invitations";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useMe } from "@/features/auth/api";
import { useOrganizations } from "@/features/orgs/api";
import { CreateOrganizationDialog } from "@/features/orgs/components/create-organization-dialog";
import { errorMessage } from "@/lib/api/errors";
import { plural } from "@/lib/format";

export function OrganizationsView() {
  const me = useMe();
  const orgs = useOrganizations();
  const [creating, setCreating] = useState(false);
  const firstName = me.data?.name.split(" ")[0];

  return (
    <div className="space-y-8">
      <PageHeader
        title="Organizations"
        description={
          firstName
            ? `Signed in as ${firstName}. Pick an organization to see its projects, or create one for your team.`
            : "Pick an organization to see its projects, or create one for your team."
        }
        actions={
          orgs.data?.length ? (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> New organization
            </Button>
          ) : null
        }
      />

      <MyInvitations />

      {orgs.isPending ? (
        <Skeleton className="h-32 rounded-lg" />
      ) : orgs.isError ? (
        <ErrorState message={errorMessage(orgs.error)} onRetry={() => void orgs.refetch()} />
      ) : orgs.data.length === 0 ? (
        <EmptyState
            icon={Building2Icon}
            illustration={<TeamIllustration />}
            title="Create your first organization"
            description="Organizations group your projects and team. You become the admin and can add teammates as admins or viewers by email."
            action={
              <Button onClick={() => setCreating(true)}>
                <PlusIcon /> Create organization
              </Button>
            }
          />
      ) : (
        <div className="overflow-hidden rounded-lg border bg-card shadow-xs dark:shadow-none">
          <ul className="divide-y">
            {orgs.data.map((org) => (
              <li key={org.id}>
                <Link
                  href={`/orgs/${org.id}`}
                  className="group flex items-center gap-4 px-4 py-3.5 outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/50"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-md border border-primary/20 bg-brand-soft text-sm font-semibold text-primary">
                    {org.name.charAt(0).toUpperCase()}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium group-hover:underline group-hover:underline-offset-4">
                      {org.name}
                    </span>
                    <span className="flex gap-4 text-xs text-muted-foreground">
                      <span className="inline-flex items-center gap-1.5">
                        <FolderGit2Icon className="size-3.5" aria-hidden="true" /> {plural(org.projectCount, "project")}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <UsersIcon className="size-3.5" aria-hidden="true" /> {plural(org.memberCount, "member")}
                      </span>
                    </span>
                  </span>
                  <Badge variant="outline" className="capitalize text-muted-foreground">
                    {org.myRole}
                  </Badge>
                  <ChevronRightIcon className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      <CreateOrganizationDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
