import type { Metadata } from "next";

import { ProjectSettingsView } from "@/features/projects/components/project-settings-view";

export const metadata: Metadata = { title: "Project settings" };

export default async function ProjectSettingsPage({
  params,
}: PageProps<"/orgs/[orgId]/projects/[projectId]/settings">) {
  const { projectId } = await params;
  return <ProjectSettingsView projectId={projectId} />;
}
