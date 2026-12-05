import type { Metadata } from "next";
import { Suspense } from "react";

import { FindingsView } from "@/features/findings/components/findings-view";

export const metadata: Metadata = { title: "Findings" };

export default async function FindingsPage({ params }: PageProps<"/orgs/[orgId]/projects/[projectId]/findings">) {
  const { projectId } = await params;
  return (
    <Suspense>
      <FindingsView projectId={projectId} />
    </Suspense>
  );
}
