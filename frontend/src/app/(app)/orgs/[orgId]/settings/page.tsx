import type { Metadata } from "next";

import { OrgSettingsView } from "@/features/orgs/components/org-settings-view";

export const metadata: Metadata = { title: "Organization settings" };

export default async function OrgSettingsPage({ params }: PageProps<"/orgs/[orgId]/settings">) {
  const { orgId } = await params;
  return <OrgSettingsView orgId={orgId} />;
}
