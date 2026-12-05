"use client";

import { ArrowRightIcon, Building2Icon, FolderGit2Icon, PlusIcon, UsersIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { EmptyState, ErrorState, PageHeader } from "@/components/layout/page";
import { Badge } from "@/components/ui/badge";
import { BorderBeam } from "@/components/ui/border-beam";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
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
        title={firstName ? `Welcome, ${firstName}` : "Organizations"}
        description="Pick an organization to see its projects, or create a new one for your team."
        actions={
          orgs.data?.length ? (
            <Button onClick={() => setCreating(true)}>
              <PlusIcon /> New organization
            </Button>
          ) : null
        }
      />

      {orgs.isPending ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-36 rounded-xl" />
          ))}
        </div>
      ) : orgs.isError ? (
        <ErrorState message={errorMessage(orgs.error)} onRetry={() => void orgs.refetch()} />
      ) : orgs.data.length === 0 ? (
        <div className="relative overflow-hidden rounded-xl">
          <EmptyState
            icon={Building2Icon}
            title="Create your first organization"
            description="Organizations group your projects and team. You become the admin and can add teammates as admins or viewers by email."
            action={
              <Button onClick={() => setCreating(true)}>
                <PlusIcon /> Create organization
              </Button>
            }
          />
          <BorderBeam size={120} duration={9} colorFrom="var(--primary)" colorTo="var(--chart-2)" />
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {orgs.data.map((org) => (
            <Link key={org.id} href={`/orgs/${org.id}`} className="group rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <Card className="h-full transition-colors group-hover:border-primary/40">
                <CardHeader className="flex flex-row items-start justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                      <Building2Icon className="size-4" />
                    </div>
                    <CardTitle className="truncate text-base">{org.name}</CardTitle>
                  </div>
                  <Badge variant={org.myRole === "admin" ? "default" : "secondary"} className="capitalize">
                    {org.myRole}
                  </Badge>
                </CardHeader>
                <CardContent className="flex items-center justify-between text-sm text-muted-foreground">
                  <div className="flex gap-4">
                    <span className="inline-flex items-center gap-1.5">
                      <FolderGit2Icon className="size-3.5" /> {plural(org.projectCount, "project")}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <UsersIcon className="size-3.5" /> {plural(org.memberCount, "member")}
                    </span>
                  </div>
                  <ArrowRightIcon className="size-4 transition-transform group-hover:translate-x-0.5" />
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      <CreateOrganizationDialog open={creating} onOpenChange={setCreating} />
    </div>
  );
}
