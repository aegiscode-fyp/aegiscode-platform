"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";

import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { safeNextPath, useProviders, useSignup } from "@/features/auth/api";
import { OAuthButtons } from "@/features/auth/components/oauth-buttons";
import { PasswordStrength } from "@/features/auth/components/password-strength";
import { SignupCodeDialog } from "@/features/auth/components/signup-code-dialog";
import { signupSchema, type SignupValues } from "@/features/auth/schemas";
import { ApiError, errorMessage } from "@/lib/api/errors";

export function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNextPath(params.get("next"));
  const providers = useProviders();
  const signup = useSignup();

  const form = useForm<SignupValues>({
    resolver: zodResolver(signupSchema),
    defaultValues: { name: "", email: "", password: "" },
  });
  const password = useWatch({ control: form.control, name: "password" });

  const [pending, setPending] = useState<{ email: string; resendAfterSeconds: number } | null>(null);

  const onSubmit = form.handleSubmit((values) =>
    signup.mutate(values, {
      onSuccess: (data) => {
        if (data.status === "code_sent") {
          setPending({ email: data.email, resendAfterSeconds: data.resendAfterSeconds ?? 60 });
        } else {
          router.replace(next);
        }
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === "email_taken") {
          form.setError("email", { message: error.message });
        }
      },
    }),
  );

  const errors = form.formState.errors;
  const generalError =
    signup.error && !(signup.error instanceof ApiError && signup.error.code === "email_taken")
      ? errorMessage(signup.error)
      : null;

  return (
    <div className="space-y-6">
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
        <p className="text-sm text-muted-foreground">
          Set up an organization, connect your scanner and track findings over time.
        </p>
      </div>

      <OAuthButtons providers={providers.data} next={next} verb="Sign up with" />

      <form onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="name">Full name</FieldLabel>
            <Input id="name" autoComplete="name" aria-invalid={!!errors.name} {...form.register("name")} />
            <FieldError errors={[errors.name]} />
          </Field>

          <Field data-invalid={!!errors.email}>
            <FieldLabel htmlFor="email">Work email</FieldLabel>
            <Input
              id="email"
              type="email"
              autoComplete="email"
              placeholder="you@company.com"
              aria-invalid={!!errors.email}
              {...form.register("email")}
            />
            <FieldError errors={[errors.email]} />
          </Field>

          <Field data-invalid={!!errors.password}>
            <FieldLabel htmlFor="password">Password</FieldLabel>
            <PasswordInput
              id="password"
              autoComplete="new-password"
              aria-invalid={!!errors.password}
              aria-describedby="password-strength"
              {...form.register("password")}
            />
            <FieldError errors={[errors.password]} />
            <div id="password-strength">
              <PasswordStrength value={password} />
            </div>
          </Field>

          {generalError ? (
            <p role="alert" className="text-sm text-destructive">
              {generalError}
            </p>
          ) : null}

          <Button type="submit" size="lg" className="w-full" disabled={signup.isPending}>
            {signup.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Create account
          </Button>
        </FieldGroup>
      </form>

      <p className="text-center text-xs text-muted-foreground">
        By creating an account, with email, GitHub or Google, you agree to the{" "}
        <Link href="/terms" className="underline underline-offset-4 hover:text-foreground">
          Terms of Service
        </Link>{" "}
        and{" "}
        <Link href="/privacy" className="underline underline-offset-4 hover:text-foreground">
          Privacy Policy
        </Link>
        .
      </p>

      {pending ? (
        <SignupCodeDialog
          email={pending.email}
          resendAfterSeconds={pending.resendAfterSeconds}
          onVerified={() => router.replace(next)}
          onCancel={() => {
            setPending(null);
            form.setFocus("email");
          }}
        />
      ) : null}

      <p className="text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-foreground underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  );
}
