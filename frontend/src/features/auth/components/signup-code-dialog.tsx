"use client";

import { LoaderCircleIcon, MailCheckIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useResendSignupCode, useVerifySignup } from "@/features/auth/api";
import { CodeInput } from "@/features/auth/components/code-input";
import { errorMessage } from "@/lib/api/errors";

/** Step 2 of signing up: enter the 6-digit code from the email. No account exists before. */
export function SignupCodeDialog({
  email,
  resendAfterSeconds = 60,
  onVerified,
  onCancel,
}: {
  email: string;
  resendAfterSeconds?: number;
  onVerified: () => void;
  onCancel: () => void;
}) {
  const verify = useVerifySignup();
  const resend = useResendSignupCode();
  const [code, setCode] = useState("");
  const [wait, setWait] = useState(resendAfterSeconds);

  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  const submit = (value: string) => {
    if (value.length !== 6 || verify.isPending) return;
    verify.mutate(
      { email, code: value },
      {
        onSuccess: onVerified,
        onError: () => setCode(""),
      },
    );
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !verify.isPending) onCancel();
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            submit(code);
          }}
        >
          <DialogHeader className="items-center text-center">
            <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-primary/10">
              <MailCheckIcon className="size-6 text-primary" aria-hidden="true" />
            </div>
            <DialogTitle>Check your email</DialogTitle>
            <DialogDescription>
              We sent a 6-digit code to <span className="font-medium text-foreground">{email}</span>. Enter it
              to create your account. It expires in 10 minutes.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-6">
            <CodeInput
              value={code}
              onChange={setCode}
              onComplete={submit}
              disabled={verify.isPending}
              invalid={verify.isError}
            />
            {verify.isError ? (
              <p role="alert" className="text-center text-sm text-destructive">
                {errorMessage(verify.error)}
              </p>
            ) : null}
            <p className="text-center text-sm text-muted-foreground">
              Didn&apos;t get it? Check spam, or{" "}
              {wait > 0 ? (
                <span>send a new code in {wait}s</span>
              ) : (
                <button
                  type="button"
                  className="font-medium text-foreground underline-offset-4 hover:underline disabled:opacity-50"
                  disabled={resend.isPending}
                  onClick={() =>
                    resend.mutate(email, {
                      onSuccess: (data) => {
                        setCode("");
                        verify.reset();
                        setWait(data.resendAfterSeconds ?? 60);
                        toast.success("New code sent");
                      },
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  send a new code
                </button>
              )}
              .
            </p>
          </div>

          <DialogFooter className="sm:justify-between">
            <Button type="button" variant="ghost" onClick={onCancel} disabled={verify.isPending}>
              Use a different email
            </Button>
            <Button type="submit" disabled={code.length !== 6 || verify.isPending}>
              {verify.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Verify and create account
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
