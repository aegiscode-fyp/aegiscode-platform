"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { LoaderCircleIcon } from "lucide-react";
import { useEffect } from "react";
import { useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { PageHeader } from "@/components/layout/page";
import { UserAvatar } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useChangePassword,
  useLinkOAuth,
  useMe,
  useProviders,
  useUnlinkOAuth,
  useUpdateProfile,
} from "@/features/auth/api";
import { DeleteAccountCard } from "@/features/auth/components/delete-account-card";
import { OAUTH_ICONS, OAUTH_LABELS, type OAuthProvider } from "@/features/auth/components/oauth-buttons";
import { oauthErrorMessage } from "@/features/auth/schemas";
import { PasswordStrength } from "@/features/auth/components/password-strength";
import { ApiError, errorMessage } from "@/lib/api/errors";
import type { User } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

export function AccountView() {
  const me = useMe();
  if (!me.data) return <Skeleton className="h-96 rounded-xl" />;
  const user = me.data;

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader title="Account" description="Your profile and sign-in methods." />
      <LinkResultToast />
      <ProfileCard user={user} />
      <SignInMethodsCard user={user} />
      <PasswordCard user={user} />
      <DeleteAccountCard user={user} />
    </div>
  );
}

const profileSchema = z.object({ name: z.string().trim().min(1, "Enter your name.").max(100) });

function ProfileCard({ user }: { user: User }) {
  const update = useUpdateProfile();
  const form = useForm<z.infer<typeof profileSchema>>({
    resolver: zodResolver(profileSchema),
    values: { name: user.name },
  });

  const onSubmit = form.handleSubmit((values) =>
    update.mutate(values, {
      onSuccess: () => toast.success("Profile updated"),
      onError: (error) => toast.error(errorMessage(error)),
    }),
  );

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate>
        <CardHeader className="flex flex-row items-center gap-4">
          <UserAvatar name={user.name} src={user.avatarUrl} className="size-12" />
          <div className="min-w-0 space-y-1">
            <CardTitle className="truncate text-base">{user.email}</CardTitle>
            <CardDescription className="flex flex-wrap items-center gap-2">
              Member since {formatDate(user.createdAt)}
              {user.emailVerified ? (
                <Badge variant="secondary">Email verified</Badge>
              ) : (
                <Badge variant="outline" title="Open the link we emailed you, or sign in once with GitHub or Google">
                  Email not verified
                </Badge>
              )}
              {user.hasPassword ? <Badge variant="secondary">Password set</Badge> : null}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent className="pt-4">
          <Field data-invalid={!!form.formState.errors.name}>
            <FieldLabel htmlFor="profile-name">Full name</FieldLabel>
            <Input id="profile-name" autoComplete="name" aria-invalid={!!form.formState.errors.name} {...form.register("name")} />
            <FieldError errors={[form.formState.errors.name]} />
          </Field>
        </CardContent>
        <CardFooter className="mt-4 border-t">
          <Button type="submit" disabled={update.isPending || !form.formState.isDirty}>
            {update.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Save profile
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}

/** Shows the result of a link round-trip (?linked=github or ?error=github_already_linked) once. */
function LinkResultToast() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const linked = params.get("linked");
    const error = params.get("error");
    if (!linked && !error) return;
    if (linked === "github" || linked === "google") {
      toast.success(`${OAUTH_LABELS[linked]} account linked. You can now sign in with it.`);
    } else if (error?.endsWith("_account_mismatch")) {
      toast.error("Unlink the account that is linked now, then link the new one.");
    } else {
      toast.error(oauthErrorMessage(error) ?? "Linking failed. Please try again.");
    }
    window.history.replaceState(null, "", window.location.pathname); // a reload shows nothing
  }, []);
  return null;
}

function SignInMethodsCard({ user }: { user: User }) {
  const providers = useProviders();
  const link = useLinkOAuth();
  const unlink = useUnlinkOAuth();
  const linked: Record<OAuthProvider, boolean> = { github: user.githubLinked, google: user.googleLinked };
  // Shown when the provider is enabled on this server, or still linked from earlier.
  const shown = (["github", "google"] as const).filter((p) => providers.data?.[p] || linked[p]);
  if (!shown.length) return null;
  const busy = link.isPending || unlink.isPending;
  const methods = Number(user.hasPassword) + Number(linked.github) + Number(linked.google);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sign-in methods</CardTitle>
        <CardDescription>
          Link GitHub or Google to sign in with one click. The account&apos;s email does not change.
        </CardDescription>
      </CardHeader>
      <CardContent className="divide-y pt-2">
        {shown.map((provider) => {
          const Icon = OAUTH_ICONS[provider];
          const label = OAUTH_LABELS[provider];
          const lastMethod = linked[provider] && methods <= 1;
          return (
            <div key={provider} className="flex items-center justify-between gap-4 py-3">
              <div className="flex items-center gap-3">
                <Icon />
                <div>
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">
                    {linked[provider]
                      ? lastMethod
                        ? "Linked. Set a password before you unlink it."
                        : "Linked"
                      : "Not linked"}
                  </p>
                </div>
              </div>
              {linked[provider] ? (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || lastMethod}
                  onClick={() =>
                    unlink.mutate(provider, {
                      onSuccess: () => toast.success(`${label} unlinked`),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  Unlink
                </Button>
              ) : (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy || !providers.data?.[provider]}
                  onClick={() => link.mutate(provider, { onError: (error) => toast.error(errorMessage(error)) })}
                >
                  {link.isPending && link.variables === provider ? <LoaderCircleIcon className="animate-spin" /> : null}
                  Link {label}
                </Button>
              )}
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}

const passwordSchema = z
  .object({
    currentPassword: z.string().max(128),
    newPassword: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
    confirm: z.string(),
  })
  .refine((v) => v.newPassword === v.confirm, { path: ["confirm"], message: "Passwords do not match." });
type PasswordValues = z.infer<typeof passwordSchema>;

function PasswordCard({ user }: { user: User }) {
  const change = useChangePassword();
  const form = useForm<PasswordValues>({
    resolver: zodResolver(passwordSchema),
    defaultValues: { currentPassword: "", newPassword: "", confirm: "" },
  });
  const newPassword = useWatch({ control: form.control, name: "newPassword" });
  const errors = form.formState.errors;

  const onSubmit = form.handleSubmit((values) => {
    if (user.hasPassword && !values.currentPassword) {
      form.setError("currentPassword", { message: "Enter your current password." });
      return;
    }
    change.mutate(
      { currentPassword: user.hasPassword ? values.currentPassword : null, newPassword: values.newPassword },
      {
        onSuccess: () => {
          form.reset();
          toast.success(
            user.hasPassword
              ? "Password changed. Your other sessions were signed out."
              : "Password set. You can now also sign in with email and password.",
          );
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === "wrong_password") {
            form.setError("currentPassword", { message: error.message });
          } else {
            toast.error(errorMessage(error));
          }
        },
      },
    );
  });

  return (
    <Card>
      <form onSubmit={onSubmit} noValidate>
        <CardHeader>
          <CardTitle className="text-base">{user.hasPassword ? "Change password" : "Set a password"}</CardTitle>
          <CardDescription>
            {user.hasPassword
              ? "Changing your password signs out all your other sessions."
              : "You sign in with GitHub or Google. Set a password to also sign in with your email."}
          </CardDescription>
        </CardHeader>
        <CardContent className="pt-4">
          <FieldGroup>
            {user.hasPassword ? (
              <Field data-invalid={!!errors.currentPassword}>
                <FieldLabel htmlFor="current-password">Current password</FieldLabel>
                <Input
                  id="current-password"
                  type="password"
                  autoComplete="current-password"
                  aria-invalid={!!errors.currentPassword}
                  {...form.register("currentPassword")}
                />
                <FieldError errors={[errors.currentPassword]} />
              </Field>
            ) : null}
            <Field data-invalid={!!errors.newPassword}>
              <FieldLabel htmlFor="new-password">New password</FieldLabel>
              <Input
                id="new-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.newPassword}
                {...form.register("newPassword")}
              />
              <FieldError errors={[errors.newPassword]} />
              <PasswordStrength value={newPassword} />
            </Field>
            <Field data-invalid={!!errors.confirm}>
              <FieldLabel htmlFor="confirm-password">Confirm new password</FieldLabel>
              <Input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                aria-invalid={!!errors.confirm}
                {...form.register("confirm")}
              />
              <FieldDescription className="sr-only">Repeat the new password.</FieldDescription>
              <FieldError errors={[errors.confirm]} />
            </Field>
          </FieldGroup>
        </CardContent>
        <CardFooter className="mt-4 border-t">
          <Button type="submit" disabled={change.isPending}>
            {change.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            {user.hasPassword ? "Change password" : "Set password"}
          </Button>
        </CardFooter>
      </form>
    </Card>
  );
}
