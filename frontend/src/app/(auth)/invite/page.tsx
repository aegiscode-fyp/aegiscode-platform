import type { Metadata } from "next";

import { InviteView } from "@/features/invitations/components/invite-view";

export const metadata: Metadata = { title: "Invitation", robots: { index: false } };

export default function InvitePage() {
  return <InviteView />;
}
