import type { Metadata } from "next";

import { ScansView } from "@/features/findings/components/scans-view";

export const metadata: Metadata = { title: "Scans" };

export default async function ScansPage({ params }: PageProps<"/orgs/[orgId]/projects/[projectId]/scans">) {
  const { orgId, projectId } = await params;
  return <ScansView orgId={orgId} projectId={projectId} />;
}
