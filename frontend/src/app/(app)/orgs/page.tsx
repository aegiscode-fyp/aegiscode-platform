import type { Metadata } from "next";

import { OrganizationsView } from "@/features/orgs/components/organizations-view";

export const metadata: Metadata = { title: "Organizations" };

export default function OrganizationsPage() {
  return <OrganizationsView />;
}
