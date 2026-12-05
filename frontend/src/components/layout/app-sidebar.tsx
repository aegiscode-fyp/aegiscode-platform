"use client";

import {
  ActivityIcon,
  BugIcon,
  FileBarChartIcon,
  FolderGit2Icon,
  HistoryIcon,
  LayoutDashboardIcon,
  PanelLeftCloseIcon,
  ScrollTextIcon,
  SettingsIcon,
  ShieldCheckIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";

import { LogoMark } from "@/components/brand/logo";
import { OrgSwitcher } from "@/components/layout/org-switcher";
import { UserMenu } from "@/components/layout/user-menu";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { useOrganization } from "@/features/orgs/api";
import { useProject } from "@/features/projects/api";
import { useHydrated } from "@/hooks/use-hydrated";

interface NavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  exact?: boolean;
}

function NavGroup({ label, items }: { label: string; items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <SidebarGroup>
      <SidebarGroupLabel className="h-7 truncate text-[0.6875rem] font-medium tracking-wide text-sidebar-foreground/50 uppercase">
        {label}
      </SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => {
          const active = item.exact
            ? pathname === item.href
            : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <SidebarMenuItem key={item.href}>
              <SidebarMenuButton
                asChild
                isActive={active}
                tooltip={item.title}
                className="h-8 text-[0.8125rem] text-sidebar-foreground/80 data-[active=true]:bg-sidebar-accent data-[active=true]:font-medium data-[active=true]:text-sidebar-accent-foreground [&>svg]:text-sidebar-foreground/60 data-[active=true]:[&>svg]:text-sidebar-accent-foreground"
              >
                <Link href={item.href} aria-current={active ? "page" : undefined}>
                  <item.icon />
                  <span>{item.title}</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          );
        })}
      </SidebarMenu>
    </SidebarGroup>
  );
}

function OrgNav({ orgId }: { orgId: string }) {
  const org = useOrganization(orgId);
  const hydrated = useHydrated();
  const isAdmin = hydrated && org.data?.myRole === "admin";
  return (
    <NavGroup
      label="Organization"
      items={[
        { title: "Projects", href: `/orgs/${orgId}`, icon: FolderGit2Icon, exact: true },
        { title: "Members", href: `/orgs/${orgId}/members`, icon: UsersIcon },
        ...(isAdmin ? [{ title: "Activity", href: `/orgs/${orgId}/activity`, icon: HistoryIcon }] : []),
        { title: "Settings", href: `/orgs/${orgId}/settings`, icon: SettingsIcon },
      ]}
    />
  );
}

function ProjectNav({ orgId, projectId }: { orgId: string; projectId: string }) {
  const project = useProject(projectId);
  const base = `/orgs/${orgId}/projects/${projectId}`;
  return (
    <NavGroup
      label={project.data?.name ?? "Project"}
      items={[
        { title: "Overview", href: base, icon: LayoutDashboardIcon, exact: true },
        { title: "Findings", href: `${base}/findings`, icon: BugIcon },
        { title: "Scans", href: `${base}/scans`, icon: ActivityIcon },
        { title: "Compliance", href: `${base}/compliance`, icon: ShieldCheckIcon },
        { title: "Reports", href: `${base}/reports`, icon: FileBarChartIcon },
        { title: "Project settings", href: `${base}/settings`, icon: SettingsIcon },
      ]}
    />
  );
}

function HideSidebarButton() {
  const { toggleSidebar, isMobile } = useSidebar();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={toggleSidebar}
          aria-label="Hide sidebar"
          className="text-sidebar-foreground/60 hover:text-sidebar-foreground"
        >
          <PanelLeftCloseIcon />
        </Button>
      </TooltipTrigger>
      {isMobile ? null : (
        <TooltipContent side="right">
          Hide sidebar <kbd className="ml-1 font-mono text-[0.625rem] opacity-70">Ctrl B</kbd>
        </TooltipContent>
      )}
    </Tooltip>
  );
}

export function AppSidebar() {
  const params = useParams<{ orgId?: string; projectId?: string }>();
  const { orgId, projectId } = params;

  return (
    <Sidebar collapsible="offcanvas" variant="inset">
      <SidebarHeader>
        <div className="flex items-center justify-between gap-2 pt-1 pb-2">
          <Link
            href="/orgs"
            className="flex items-center gap-2 px-2 text-[0.9375rem] font-semibold tracking-tight"
          >
            <LogoMark className="size-6" />
            <span>AegisCode</span>
          </Link>
          <HideSidebarButton />
        </div>
        <OrgSwitcher orgId={orgId} />
      </SidebarHeader>
      <SidebarContent>
        {orgId ? <OrgNav orgId={orgId} /> : null}
        {orgId && projectId ? <ProjectNav orgId={orgId} projectId={projectId} /> : null}
        {!orgId ? (
          <NavGroup
            label="Workspace"
            items={[{ title: "Organizations", href: "/orgs", icon: FolderGit2Icon, exact: true }]}
          />
        ) : null}
        <NavGroup
          label="Resources"
          items={[{ title: "Ingest contract", href: "/docs/ingest", icon: ScrollTextIcon }]}
        />
      </SidebarContent>
      <SidebarFooter>
        <UserMenu />
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
