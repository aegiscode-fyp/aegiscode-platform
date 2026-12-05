"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Fragment } from "react";

import { ThemeToggle } from "@/components/layout/theme-toggle";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { Separator } from "@/components/ui/separator";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useOrganization } from "@/features/orgs/api";
import { useProject } from "@/features/projects/api";

const SECTION_LABELS: Record<string, string> = {
  findings: "Findings",
  scans: "Scans",
  compliance: "Compliance",
  reports: "Reports",
  settings: "Settings",
  members: "Members",
  activity: "Activity",
  account: "Account",
};

function useCrumbs() {
  const pathname = usePathname();
  const { orgId, projectId } = useParams<{ orgId?: string; projectId?: string }>();
  const org = useOrganization(orgId);
  const project = useProject(projectId);
  const crumbs: { label: string; href: string }[] = [];

  if (pathname === "/account") return [{ label: "Account", href: "/account" }];
  crumbs.push({ label: "Organizations", href: "/orgs" });
  if (orgId) crumbs.push({ label: org.data?.name ?? "…", href: `/orgs/${orgId}` });
  if (orgId && projectId) {
    crumbs.push({ label: project.data?.name ?? "…", href: `/orgs/${orgId}/projects/${projectId}` });
  }
  const parts = pathname.split("/");
  const last = parts.at(-1) ?? "";
  if (last === "compare" && parts.at(-2) === "scans") {
    crumbs.push({ label: "Scans", href: parts.slice(0, -1).join("/") });
    crumbs.push({ label: "Compare", href: pathname });
    return crumbs;
  }
  const section = SECTION_LABELS[last];
  if (section) crumbs.push({ label: section, href: pathname });
  return crumbs;
}

export function AppHeader() {
  const crumbs = useCrumbs();
  return (
    <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 data-[orientation=vertical]:h-4" />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.href}>
              {index > 0 ? <BreadcrumbSeparator className="hidden md:block" /> : null}
              <BreadcrumbItem className={index < crumbs.length - 1 ? "hidden md:inline-flex" : "min-w-0"}>
                {index === crumbs.length - 1 ? (
                  <BreadcrumbPage className="truncate">{crumb.label}</BreadcrumbPage>
                ) : (
                  <BreadcrumbLink asChild>
                    <Link href={crumb.href} className="max-w-48 truncate">
                      {crumb.label}
                    </Link>
                  </BreadcrumbLink>
                )}
              </BreadcrumbItem>
            </Fragment>
          ))}
        </BreadcrumbList>
      </Breadcrumb>
      <ThemeToggle />
    </header>
  );
}
