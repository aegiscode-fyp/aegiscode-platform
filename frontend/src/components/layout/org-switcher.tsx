"use client";

import { Building2Icon, CheckIcon, ChevronsUpDownIcon, PlusIcon } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { useOrganizations } from "@/features/orgs/api";
import { CreateOrganizationDialog } from "@/features/orgs/components/create-organization-dialog";
import { plural } from "@/lib/format";

export function OrgSwitcher({ orgId }: { orgId?: string }) {
  const orgs = useOrganizations();
  const [creating, setCreating] = useState(false);
  const current = orgs.data?.find((org) => org.id === orgId);

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
              <div className="flex aspect-square size-8 items-center justify-center rounded-md border border-primary/20 bg-brand-soft text-primary">
                <Building2Icon className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                {orgs.isPending ? (
                  <Skeleton className="h-4 w-24" />
                ) : (
                  <>
                    <span className="truncate font-medium">{current?.name ?? "All organizations"}</span>
                    <span className="truncate text-xs text-muted-foreground">
                      {current ? (
                        <span className="capitalize">{current.myRole}</span>
                      ) : (
                        plural(orgs.data?.length ?? 0, "organization")
                      )}
                    </span>
                  </>
                )}
              </div>
              <ChevronsUpDownIcon className="ml-auto size-4 text-muted-foreground" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>
          <DropdownMenuContent className="w-(--radix-dropdown-menu-trigger-width) min-w-60" align="start">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Organizations</DropdownMenuLabel>
            {orgs.data?.map((org) => (
              <DropdownMenuItem key={org.id} asChild>
                <Link href={`/orgs/${org.id}`}>
                  <Building2Icon />
                  <span className="truncate">{org.name}</span>
                  {org.id === orgId ? <CheckIcon className="ml-auto" /> : null}
                </Link>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/orgs">All organizations</Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setCreating(true)}>
              <PlusIcon />
              Create organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <CreateOrganizationDialog open={creating} onOpenChange={setCreating} />
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
