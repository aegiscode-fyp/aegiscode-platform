import type { Metadata } from "next";
import { Suspense } from "react";

import { ComplianceView } from "@/features/reports/components/compliance-view";

export const metadata: Metadata = { title: "Compliance" };

export default async function CompliancePage({
  params,
}: PageProps<"/orgs/[orgId]/projects/[projectId]/compliance">) {
  const { orgId, projectId } = await params;
  return (
    <Suspense>
      <ComplianceView orgId={orgId} projectId={projectId} />
    </Suspense>
  );
}
