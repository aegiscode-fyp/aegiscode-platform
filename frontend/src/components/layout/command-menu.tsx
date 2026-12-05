"use client";

import {
  ActivityIcon,
  BugIcon,
  Building2Icon,
  FileBarChartIcon,
  FolderGit2Icon,
  GitCompareArrowsIcon,
  HistoryIcon,
  LayoutDashboardIcon,
  MonitorIcon,
  MoonIcon,
  ScrollTextIcon,
  SearchIcon,
  SettingsIcon,
  ShieldCheckIcon,
  SunIcon,
  UserCogIcon,
  UsersIcon,
  type LucideIcon,
} from "lucide-react";
import { useParams, useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
  CommandShortcut,
} from "@/components/ui/command";
import { useOrganization, useOrganizations } from "@/features/orgs/api";
import { useProject, useProjects } from "@/features/projects/api";

interface Entry {
  label: string;
  href: string;
  icon: LucideIcon;
  keywords?: string[];
}

/** ⌘K / Ctrl+K: jump to any organization, project or page, or switch the theme. */
export function CommandMenu() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setTheme } = useTheme();
  const { orgId, projectId } = useParams<{
    orgId?: string;
    projectId?: string;
  }>();

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const orgs = useOrganizations();
  const org = useOrganization(orgId);
  const projects = useProjects(open && orgId ? orgId : "");
  const project = useProject(projectId);

  const go = (href: string) => {
    setOpen(false);
    router.push(href);
  };
  const theme = (value: string) => {
    setOpen(false);
    setTheme(value);
  };

  const base =
    orgId && projectId ? `/orgs/${orgId}/projects/${projectId}` : null;
  const projectPages: Entry[] = base
    ? [
        {
          label: "Overview",
          href: base,
          icon: LayoutDashboardIcon,
          keywords: ["dashboard", "summary"],
        },
        {
          label: "Findings",
          href: `${base}/findings`,
          icon: BugIcon,
          keywords: ["vulnerabilities", "issues"],
        },
        {
          label: "Critical and high findings",
          href: `${base}/findings?severity=critical&severity=high`,
          icon: BugIcon,
        },
        {
          label: "Scans",
          href: `${base}/scans`,
          icon: ActivityIcon,
          keywords: ["history"],
        },
        {
          label: "Compare scans",
          href: `${base}/scans/compare`,
          icon: GitCompareArrowsIcon,
          keywords: ["diff"],
        },
        {
          label: "Compliance",
          href: `${base}/compliance`,
          icon: ShieldCheckIcon,
          keywords: ["owasp"],
        },
        {
          label: "Reports",
          href: `${base}/reports`,
          icon: FileBarChartIcon,
          keywords: ["export", "pdf"],
        },
        {
          label: "Project settings",
          href: `${base}/settings`,
          icon: SettingsIcon,
          keywords: ["api key"],
        },
      ]
    : [];
  const isAdmin = org.data?.myRole === "admin";
  const orgPages: Entry[] = orgId
    ? [
        { label: "Projects", href: `/orgs/${orgId}`, icon: FolderGit2Icon },
        {
          label: "Members",
          href: `/orgs/${orgId}/members`,
          icon: UsersIcon,
          keywords: ["team", "invite"],
        },
        ...(isAdmin
          ? [
              {
                label: "Activity",
                href: `/orgs/${orgId}/activity`,
                icon: HistoryIcon,
                keywords: ["audit"],
              },
            ]
          : []),
        {
          label: "Organization settings",
          href: `/orgs/${orgId}/settings`,
          icon: SettingsIcon,
        },
      ]
    : [];

  const group = (heading: string, entries: Entry[]) =>
    entries.length ? (
      <CommandGroup heading={heading}>
        {entries.map((entry) => (
          <CommandItem
            key={entry.href}
            value={`${entry.label} ${entry.href}`}
            keywords={entry.keywords}
            onSelect={() => go(entry.href)}
          >
            <entry.icon />
            {entry.label}
          </CommandItem>
        ))}
      </CommandGroup>
    ) : null;

  return (
    <>
      <Button
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 w-8 justify-center gap-2 px-0 font-normal text-muted-foreground sm:w-56 sm:justify-start sm:px-2.5"
        aria-label="Search and jump to (Ctrl+K)"
      >
        <SearchIcon />
        <span className="hidden flex-1 text-left sm:inline">Search or jump to…</span>
        <kbd className="pointer-events-none hidden rounded border bg-muted px-1.5 font-mono text-[0.625rem] font-medium sm:inline-block">
          Ctrl K
        </kbd>
      </Button>
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Search and jump to"
        description="Find an organization, project or page"
      >
        <Command>
          <CommandInput placeholder="Type a page, project or organization…" />
          <CommandList>
            <CommandEmpty>Nothing matches.</CommandEmpty>
            {group(project.data ? project.data.name : "Project", projectPages)}
            {group(org.data ? org.data.name : "Organization", orgPages)}
            {group(
              "Projects",
              (projects.data ?? [])
                .filter((p) => p.id !== projectId)
                .map((p) => ({
                  label: p.name,
                  href: `/orgs/${p.orgId}/projects/${p.id}`,
                  icon: FolderGit2Icon,
                })),
            )}
            {group(
              "Organizations",
              (orgs.data ?? []).map((o) => ({
                label: o.name,
                href: `/orgs/${o.id}`,
                icon: Building2Icon,
              })),
            )}
            <CommandSeparator />
            {group("General", [
              {
                label: "Account",
                href: "/account",
                icon: UserCogIcon,
                keywords: ["profile", "password"],
              },
              {
                label: "Ingest contract",
                href: "/docs/ingest",
                icon: ScrollTextIcon,
                keywords: ["scanner", "api"],
              },
            ])}
            <CommandGroup heading="Theme">
              <CommandItem value="theme light" onSelect={() => theme("light")}>
                <SunIcon /> Light theme
              </CommandItem>
              <CommandItem value="theme dark" onSelect={() => theme("dark")}>
                <MoonIcon /> Dark theme
              </CommandItem>
              <CommandItem
                value="theme system"
                onSelect={() => theme("system")}
              >
                <MonitorIcon /> Match system
                <CommandShortcut>auto</CommandShortcut>
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </>
  );
}
