import type { Metadata } from "next";

import { ResetPasswordForm } from "@/features/auth/components/email-link-views";

export const metadata: Metadata = { title: "Choose a new password", robots: { index: false } };

export default function ResetPasswordPage() {
  return <ResetPasswordForm />;
}
