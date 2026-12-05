import type { Metadata } from "next";

import { ActivityView } from "@/features/audit/components/activity-view";

export const metadata: Metadata = { title: "Activity" };

export default async function ActivityPage({ params }: PageProps<"/orgs/[orgId]/activity">) {
  const { orgId } = await params;
  return <ActivityView orgId={orgId} />;
}
