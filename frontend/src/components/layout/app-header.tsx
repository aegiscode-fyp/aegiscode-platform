"use client";

import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Fragment } from "react";

import { CommandMenu } from "@/components/layout/command-menu";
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
import { useSidebar } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react";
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
  const { orgId, projectId } = useParams<{
    orgId?: string;
    projectId?: string;
  }>();
  const org = useOrganization(orgId);
  const project = useProject(projectId);
  const crumbs: { label: string; href: string }[] = [];

  if (pathname === "/account") return [{ label: "Account", href: "/account" }];
  crumbs.push({ label: "Organizations", href: "/orgs" });
  if (orgId)
    crumbs.push({ label: org.data?.name ?? "…", href: `/orgs/${orgId}` });
  if (orgId && projectId) {
    crumbs.push({
      label: project.data?.name ?? "…",
      href: `/orgs/${orgId}/projects/${projectId}`,
    });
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

/** Shows or hides the sidebar (also Ctrl/⌘+B). On phones it opens the menu drawer. */
function SidebarToggle() {
  const { state, isMobile, openMobile, toggleSidebar } = useSidebar();
  const open = isMobile ? openMobile : state === "expanded";
  const label = open ? "Hide sidebar" : "Show sidebar";
  // On desktop the open sidebar has its own hide button next to the logo.
  if (!isMobile && open) return null;
  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="-ml-1"
            onClick={toggleSidebar}
            aria-label={label}
            aria-expanded={open}
          >
            {open ? <PanelLeftCloseIcon /> : <PanelLeftOpenIcon />}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {label}{" "}
          <kbd className="ml-1 font-mono text-[0.625rem] opacity-70">
            Ctrl B
          </kbd>
        </TooltipContent>
      </Tooltip>
      <Separator
        orientation="vertical"
        className="mr-1 data-[orientation=vertical]:h-4"
      />
    </>
  );
}

export function AppHeader() {
  const crumbs = useCrumbs();
  return (
    <header className="sticky top-0 z-20 flex h-12 shrink-0 items-center gap-2 rounded-t-lg border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70 md:px-4">
      <SidebarToggle />
      <Breadcrumb className="min-w-0 flex-1">
        <BreadcrumbList className="flex-nowrap">
          {crumbs.map((crumb, index) => (
            <Fragment key={crumb.href}>
              {index > 0 ? (
                <BreadcrumbSeparator className="hidden md:block" />
              ) : null}
              <BreadcrumbItem
                className={
                  index < crumbs.length - 1
                    ? "hidden md:inline-flex"
                    : "min-w-0"
                }
              >
                {index === crumbs.length - 1 ? (
                  <BreadcrumbPage className="truncate">
                    {crumb.label}
                  </BreadcrumbPage>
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
      <div className="flex shrink-0 items-center gap-1.5">
        <CommandMenu />
        <ThemeToggle />
      </div>
    </header>
  );
}
