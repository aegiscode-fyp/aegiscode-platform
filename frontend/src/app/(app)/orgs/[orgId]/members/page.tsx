import type { Metadata } from "next";

import { MembersView } from "@/features/orgs/components/members-view";

export const metadata: Metadata = { title: "Members" };

export default async function MembersPage({ params }: PageProps<"/orgs/[orgId]/members">) {
  const { orgId } = await params;
  return <MembersView orgId={orgId} />;
}
