"use client";

import { CircleAlertIcon, CircleCheckIcon, LoaderCircleIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { ErrorIllustration, TeamIllustration } from "@/components/brand/illustrations";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout, useMe, useProviders } from "@/features/auth/api";
import { AuthStatus } from "@/features/auth/components/email-link-views";
import { OAuthButtons } from "@/features/auth/components/oauth-buttons";
import { useAcceptInvitation, useDeclineInvitation, useInvitationPreview } from "@/features/invitations/api";
import { InvitationHero } from "@/features/invitations/components/invitation-hero";
import { errorMessage } from "@/lib/api/errors";
import {
  forgetRememberedLinkToken,
  rememberLinkToken,
  stripLinkToken,
  useLinkToken,
} from "@/lib/link-token";
import { formatDate } from "@/lib/format";
import { useSignedInHint } from "@/lib/session-hint";

const INVITE_KEY = "aegis_invite";
const HERE = "/invite";

export function InviteView() {
  const router = useRouter();
  const token = useLinkToken(INVITE_KEY);
  const signedIn = useSignedInHint();
  const providers = useProviders();
  const preview = useInvitationPreview(token);
  const me = useMe({ enabled: signedIn === true });
  const accept = useAcceptInvitation();
  const declining = useDeclineInvitation();
  const [declined, setDeclined] = useState(false);
  const logout = useLogout(`/login?next=${encodeURIComponent(HERE)}`);

  // Keep the token for this tab while the person signs in or signs up, and take it out of
  // the address bar right away.
  useEffect(() => {
    if (!token) return;
    rememberLinkToken(INVITE_KEY, token);
    stripLinkToken();
  }, [token]);

  useEffect(() => {
    if (preview.isError) forgetRememberedLinkToken(INVITE_KEY);
  }, [preview.isError]);

  if (token === undefined || (token && preview.isPending)) {
    return <AuthStatus icon={LoaderCircleIcon} title="Opening your invitation" />;
  }
  if (token === null) {
    return (
      <AuthStatus
        icon={CircleAlertIcon}
        illustration={<ErrorIllustration />}
        title="Open the link from your invitation email"
        actions={
          <Button variant="outline" asChild>
            <Link href="/orgs">Go to AegisCode</Link>
          </Button>
        }
      >
        This page needs the full link from the email. Copy it from the email into the address bar.
      </AuthStatus>
    );
  }
  if (preview.isError) {
    return (
      <AuthStatus
        icon={CircleAlertIcon}
        illustration={<ErrorIllustration />}
        tone="error"
        title="This invitation does not work"
        actions={
          <Button variant="outline" asChild>
            <Link href="/orgs">Go to AegisCode</Link>
          </Button>
        }
      >
        {errorMessage(preview.error)}
      </AuthStatus>
    );
  }

  const invitation = preview.data;
  if (!invitation) {
    return <AuthStatus icon={LoaderCircleIcon} title="Opening your invitation" />;
  }
  if (declined) {
    return (
      <AuthStatus
        icon={CircleCheckIcon}
        illustration={<TeamIllustration />}
        title="Invitation declined"
        actions={
          <Button variant="outline" asChild>
            <Link href={signedIn ? "/orgs" : "/"}>Go to AegisCode</Link>
          </Button>
        }
      >
        You will not join {invitation.orgName}. The admins can invite you again later.
      </AuthStatus>
    );
  }

  const onDecline = () =>
        declining.mutate(token, {
          onSuccess: () => {
            forgetRememberedLinkToken(INVITE_KEY);
            setDeclined(true);
          },
          onError: (error) => toast.error(errorMessage(error)),
        });

  const decline = (
    <Button
      variant="outline"
      size="lg"
      disabled={declining.isPending || accept.isPending}
      onClick={onDecline}
    >
      {declining.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
      Decline
    </Button>
  );

  let actions: ReactNode;
  if (!signedIn) {
    const next = encodeURIComponent(HERE);
    actions = (
      <div className="space-y-3">
        <p className="text-center text-sm text-muted-foreground">
          Sign in or create an account with <span className="font-medium text-foreground">{invitation.email}</span>{" "}
          to accept. You come back here afterwards.
        </p>
        <OAuthButtons providers={providers.data} next={HERE} verb="Continue with" />
        <div className="grid gap-2 sm:grid-cols-2">
          <Button asChild size="lg">
            <Link href={`/signup?next=${next}`}>Create an account</Link>
          </Button>
          <Button variant="outline" size="lg" asChild>
            <Link href={`/login?next=${next}`}>Sign in</Link>
          </Button>
        </div>
        <div className="text-center">
          <Button
            variant="link"
            className="text-muted-foreground"
            disabled={declining.isPending}
            onClick={onDecline}
          >
            Decline this invitation
          </Button>
        </div>
      </div>
    );
  } else if (me.isPending) {
    actions = <Skeleton className="h-10 rounded-md" />;
  } else if (me.data && me.data.email !== invitation.email) {
    actions = (
      <div className="space-y-3">
        <Alert>
          <CircleAlertIcon />
          <AlertDescription>
            This invitation is for <span className="font-medium text-foreground">{invitation.email}</span>, but you
            are signed in as <span className="font-medium text-foreground">{me.data.email}</span>.
          </AlertDescription>
        </Alert>
        <Button className="w-full" size="lg" onClick={() => logout.mutate()} disabled={logout.isPending}>
          {logout.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
          Sign out and switch account
        </Button>
      </div>
    );
  } else {
    actions = (
      <div className="space-y-3">
        <div className="grid gap-2 sm:grid-cols-[2fr_1fr]">
          <Button
            size="lg"
            disabled={accept.isPending || declining.isPending}
            onClick={() =>
              accept.mutate(token, {
                onSuccess: (result) => {
                  forgetRememberedLinkToken(INVITE_KEY);
                  toast.success(
                    result.alreadyMember
                      ? `You are already a member of ${result.orgName}`
                      : `You joined ${result.orgName}`,
                  );
                  router.replace(`/orgs/${result.orgId}`);
                },
              })
            }
          >
            {accept.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Accept invitation
          </Button>
          {decline}
        </div>
        {accept.error ? (
          <p role="alert" className="text-center text-sm text-destructive">
            {errorMessage(accept.error)}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-6 rounded-2xl border bg-card p-6 shadow-sm sm:p-8">
        <InvitationHero
          inviterName={invitation.inviterName}
          inviterAvatarUrl={invitation.inviterAvatarUrl}
          orgName={invitation.orgName}
          role={invitation.role}
          memberCount={invitation.orgMemberCount}
          projectCount={invitation.orgProjectCount}
        />
        {actions}
      </div>
      <div className="space-y-2 px-1 text-xs leading-relaxed text-muted-foreground">
        <p className="font-medium text-foreground/80">If you accept, the admins of {invitation.orgName} will see:</p>
        <ul className="list-inside list-disc space-y-0.5">
          <li>your name, email address and avatar;</li>
          <li>what you do in this organization, in its activity log (for example status changes).</li>
        </ul>
        <p>
          This invitation was sent to {invitation.email} on {formatDate(invitation.invitedAt)} and expires on{" "}
          {formatDate(invitation.expiresAt)}. If you were not expecting it, you can ignore it or decline it.
        </p>
      </div>
    </div>
  );
}
