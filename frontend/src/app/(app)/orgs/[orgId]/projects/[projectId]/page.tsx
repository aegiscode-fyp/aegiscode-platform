import type { Metadata } from "next";

import { OverviewView } from "@/features/projects/components/overview-view";

export const metadata: Metadata = { title: "Overview" };

export default async function ProjectOverviewPage({ params }: PageProps<"/orgs/[orgId]/projects/[projectId]">) {
  const { orgId, projectId } = await params;
  return <OverviewView orgId={orgId} projectId={projectId} />;
}
