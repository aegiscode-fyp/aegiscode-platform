import type { Metadata } from "next";

import { ProjectsView } from "@/features/projects/components/projects-view";

export const metadata: Metadata = { title: "Projects" };

export default async function OrgProjectsPage({ params }: PageProps<"/orgs/[orgId]">) {
  const { orgId } = await params;
  return <ProjectsView orgId={orgId} />;
}
