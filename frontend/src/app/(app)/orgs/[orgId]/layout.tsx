import { notFound } from "next/navigation";

import { isObjectId } from "@/lib/format";

/** Reject malformed ids before any request is made (the API validates them too). */
export default async function OrgLayout({ children, params }: LayoutProps<"/orgs/[orgId]">) {
  const { orgId } = await params;
  if (!isObjectId(orgId)) notFound();
  return children;
}
