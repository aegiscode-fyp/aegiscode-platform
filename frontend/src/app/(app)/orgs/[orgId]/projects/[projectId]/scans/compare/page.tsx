import type { Metadata } from "next";
import { Suspense } from "react";

import { CompareScansView } from "@/features/findings/components/compare-scans-view";

export const metadata: Metadata = { title: "Compare scans" };

export default async function CompareScansPage({
  params,
}: PageProps<"/orgs/[orgId]/projects/[projectId]/scans/compare">) {
  const { orgId, projectId } = await params;
  return (
    <Suspense>
      <CompareScansView orgId={orgId} projectId={projectId} />
    </Suspense>
  );
}
