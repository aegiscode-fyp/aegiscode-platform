"use client";

import { LoaderCircleIcon, MailWarningIcon } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { useMe, useProviders, useResendVerification } from "@/features/auth/api";
import { errorMessage } from "@/lib/api/errors";

/** Shown in the app shell until the account's email address is verified. */
export function VerifyEmailBanner() {
  const me = useMe();
  const providers = useProviders();
  const resend = useResendVerification();

  if (!me.data || me.data.emailVerified || !providers.data?.email) return null;

  return (
    <div
      role="status"
      className="mb-6 flex flex-col gap-3 rounded-lg border border-sev-medium/40 bg-sev-medium/10 px-4 py-3 text-sm sm:flex-row sm:items-center"
    >
      <MailWarningIcon className="size-4 shrink-0 text-sev-medium" aria-hidden="true" />
      <p className="flex-1">
        Your email address <span className="font-medium">{me.data.email}</span> is not verified
        yet. Until it is, this account can only be a viewer in other organizations.
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={resend.isPending || resend.isSuccess}
        onClick={() =>
          resend.mutate(undefined, {
            onSuccess: (data) => toast.success(data.message),
            onError: (error) => toast.error(errorMessage(error)),
          })
        }
      >
        {resend.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
        {resend.isSuccess ? "Link sent: check your inbox" : "Send verification link"}
      </Button>
    </div>
  );
}
