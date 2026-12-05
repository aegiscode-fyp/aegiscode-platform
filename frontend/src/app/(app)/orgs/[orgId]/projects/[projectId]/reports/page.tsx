import type { Metadata } from "next";

import { ReportsView } from "@/features/reports/components/reports-view";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage({ params }: PageProps<"/orgs/[orgId]/projects/[projectId]/reports">) {
  const { projectId } = await params;
  return <ReportsView projectId={projectId} />;
}
