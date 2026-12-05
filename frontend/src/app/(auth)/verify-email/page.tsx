import type { Metadata } from "next";

import { VerifyEmailView } from "@/features/auth/components/email-link-views";

export const metadata: Metadata = { title: "Verify email", robots: { index: false } };

export default function VerifyEmailPage() {
  return <VerifyEmailView />;
}
