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
      className="mb-6 flex flex-col gap-3 rounded-lg border border-l-[3px] border-l-sev-medium bg-card px-4 py-2.5 text-sm shadow-xs sm:flex-row sm:items-center dark:shadow-none"
    >
      <MailWarningIcon className="size-4 shrink-0 text-sev-medium" aria-hidden="true" />
      <p className="flex-1">
        <span className="font-medium">Verify {me.data.email}.</span>{" "}
        <span className="text-muted-foreground">
          Until then, this account can only be a viewer in other organizations.
        </span>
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
