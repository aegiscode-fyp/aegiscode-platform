"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  CircleAlertIcon,
  CircleCheckIcon,
  LoaderCircleIcon,
  MailCheckIcon,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";

import { AllClearIllustration, ErrorIllustration, MailIllustration } from "@/components/brand/illustrations";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import {
  useForgotPassword,
  useProviders,
  useResendVerification,
  useResetPassword,
  useVerifyEmail,
} from "@/features/auth/api";
import { PasswordStrength } from "@/features/auth/components/password-strength";
import {
  forgotPasswordSchema,
  resetPasswordSchema,
  type ForgotPasswordValues,
  type ResetPasswordValues,
} from "@/features/auth/schemas";
import { ApiError, errorMessage } from "@/lib/api/errors";
import { stripLinkToken, useLinkToken } from "@/lib/link-token";
import { useSignedInHint } from "@/lib/session-hint";
import { cn } from "@/lib/utils";

/** A centred status message for the auth pages. */
export function AuthStatus({
  icon: Icon,
  illustration,
  tone = "default",
  title,
  children,
  actions,
}: {
  icon: LucideIcon;
  /** A spot illustration; shown instead of the icon. */
  illustration?: ReactNode;
  tone?: "default" | "success" | "error";
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-6 text-center" role={tone === "error" ? "alert" : "status"}>
      {illustration ? (
        <div className="flex justify-center">{illustration}</div>
      ) : (
        <div
          className={cn(
            "mx-auto flex size-12 items-center justify-center rounded-full border bg-card",
            tone === "success" && "text-success",
            tone === "error" && "text-destructive",
            tone === "default" && "text-muted-foreground",
          )}
        >
          <Icon className={cn("size-5", Icon === LoaderCircleIcon && "animate-spin")} aria-hidden="true" />
        </div>
      )}
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {children ? <div className="text-sm text-muted-foreground">{children}</div> : null}
      </div>
      {actions ? <div className="flex flex-col gap-2">{actions}</div> : null}
    </div>
  );
}

// ---------------------------------------------------------------- forgot password
export function ForgotPasswordForm() {
  const providers = useProviders();
  const forgot = useForgotPassword();
  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });
  const onSubmit = form.handleSubmit((values) => forgot.mutate(values));

  if (forgot.isSuccess) {
    return (
      <AuthStatus
        icon={MailCheckIcon}
        illustration={<MailIllustration />}
        tone="success"
        title="Check your inbox"
        actions={
          <Button variant="outline" asChild>
            <Link href="/login">Back to sign in</Link>
          </Button>
        }
      >
        <p>{forgot.data.message}</p>
        <p className="mt-2">The link expires in 30 minutes. If you do not see it, check your spam folder.</p>
      </AuthStatus>
    );
  }

  if (providers.data && !providers.data.email) {
    return (
      <AuthStatus
        icon={CircleAlertIcon}
        illustration={<ErrorIllustration />}
        title="Password reset is not available"
        actions={
          <Button variant="outline" asChild>
            <Link href="/login">Back to sign in</Link>
          </Button>
        }
      >
        This server cannot send email yet. If you signed up with GitHub or Google, sign in with it instead.
      </AuthStatus>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Forgot your password?</h1>
        <p className="text-sm text-muted-foreground">
          Enter the email of your account and we will send you a link to choose a new password.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <Field data-invalid={!!form.formState.errors.email}>
            <FieldLabel htmlFor="email">Email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              aria-invalid={!!form.formState.errors.email}
              {...form.register("email")}
            />
            <FieldError errors={[form.formState.errors.email]} />
          </Field>
          {forgot.error ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(forgot.error)}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={forgot.isPending}>
            {forgot.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Send reset link
          </Button>
        </FieldGroup>
      </form>
      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/login" className="font-medium text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}

// ---------------------------------------------------------------- reset password
export function ResetPasswordForm() {
  const router = useRouter();
  const token = useLinkToken();
  const reset = useResetPassword();
  const form = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { newPassword: "", confirm: "" },
  });
  const newPassword = useWatch({ control: form.control, name: "newPassword" });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) => {
    if (!token) return;
    reset.mutate(
      { token, newPassword: values.newPassword },
      {
        onSuccess: () => {
          stripLinkToken();
          router.replace("/login?reset=1");
        },
        onError: (error) => {
          if (error instanceof ApiError && error.fieldErrors.newPassword) {
            form.setError("newPassword", { message: error.fieldErrors.newPassword });
          }
        },
      },
    );
  });

  if (token === undefined) {
    return <AuthStatus icon={LoaderCircleIcon} title="Opening your link" />;
  }
  const linkDead =
    token === null || (reset.error instanceof ApiError && reset.error.code === "invalid_link");
  if (linkDead && !reset.isSuccess) {
    return (
      <AuthStatus
        icon={CircleAlertIcon}
        illustration={<ErrorIllustration />}
        tone="error"
        title="This link does not work"
        actions={
          <Button asChild>
            <Link href="/forgot-password">Send a new link</Link>
          </Button>
        }
      >
        Reset links work once and expire after 30 minutes. Open the newest link we sent you, or ask
        for a new one.
      </AuthStatus>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
        <p className="text-sm text-muted-foreground">
          After the change, every browser signed in to your account is signed out.
        </p>
      </div>
      <form onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <Field data-invalid={!!errors.newPassword}>
            <FieldLabel htmlFor="new-password">New password</FieldLabel>
            <PasswordInput
              id="new-password"
              autoComplete="new-password"
              aria-invalid={!!errors.newPassword}
              {...form.register("newPassword")}
            />
            <FieldError errors={[errors.newPassword]} />
            <PasswordStrength value={newPassword} />
          </Field>
          <Field data-invalid={!!errors.confirm}>
            <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
            <PasswordInput
              id="confirm-password"
              autoComplete="new-password"
              aria-invalid={!!errors.confirm}
              {...form.register("confirm")}
            />
            <FieldError errors={[errors.confirm]} />
          </Field>
          {reset.error && !(reset.error instanceof ApiError && reset.error.fieldErrors.newPassword) ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(reset.error)}
            </p>
          ) : null}
          <Button type="submit" size="lg" className="w-full" disabled={reset.isPending}>
            {reset.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Change password
          </Button>
        </FieldGroup>
      </form>
    </div>
  );
}

// ---------------------------------------------------------------- verify email
export function VerifyEmailView() {
  const token = useLinkToken();
  const signedIn = useSignedInHint();
  const verify = useVerifyEmail();
  const resend = useResendVerification();
  const { mutate } = verify;
  const started = useRef(false);

  useEffect(() => {
    if (!token || started.current) return;
    started.current = true; // a link works once: never send it twice (e.g. React Strict Mode)
    mutate(token, { onSettled: stripLinkToken });
  }, [token, mutate]);

  const continueButton = (
    <Button asChild>
      <Link href={signedIn ? "/orgs" : "/login"}>{signedIn ? "Go to your dashboard" : "Sign in"}</Link>
    </Button>
  );

  if (verify.isSuccess) {
    return (
      <AuthStatus icon={CircleCheckIcon} illustration={<AllClearIllustration />} tone="success" title="Email verified" actions={continueButton}>
        <span className="font-medium text-foreground">{verify.data.user.email}</span> is confirmed.
        Admins can now give this account the admin role.
      </AuthStatus>
    );
  }
  if (token === undefined || (token && !verify.isError)) {
    return <AuthStatus icon={LoaderCircleIcon} title="Verifying your email" />;
  }

  const sendNew = signedIn ? (
    <Button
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
      {resend.isSuccess ? "New link sent" : "Send a new link"}
    </Button>
  ) : null;

  return (
    <AuthStatus
      icon={CircleAlertIcon}
        illustration={<ErrorIllustration />}
      tone="error"
      title="This link does not work"
      actions={
        <>
          {sendNew}
          {continueButton}
        </>
      }
    >
      {verify.isError && !(verify.error instanceof ApiError && verify.error.code === "invalid_link")
        ? errorMessage(verify.error)
        : "Verification links work once and expire after 24 hours. Open the newest link we sent you" +
          (signedIn ? ", or get a new one." : ", or sign in to get a new one.")}
    </AuthStatus>
  );
}
