"use client";

import { CircleAlertIcon, LoaderCircleIcon, MailOpenIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useLogout, useMe, useProviders } from "@/features/auth/api";
import { AuthStatus } from "@/features/auth/components/email-link-views";
import { OAuthButtons } from "@/features/auth/components/oauth-buttons";
import { useAcceptInvitation, useInvitationPreview } from "@/features/invitations/api";
import { errorMessage } from "@/lib/api/errors";
import {
  forgetRememberedLinkToken,
  rememberLinkToken,
  stripLinkToken,
  useLinkToken,
} from "@/lib/link-token";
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
  const header = (
    <div className="space-y-3">
      <p>
        <span className="font-medium text-foreground">{invitation.inviterName}</span> invited you to
        join <span className="font-medium text-foreground">{invitation.orgName}</span> as{" "}
        <Badge variant={invitation.role === "admin" ? "default" : "secondary"} className="capitalize">
          {invitation.role}
        </Badge>
      </p>
      <p>
        Invitation for <span className="font-mono text-foreground">{invitation.email}</span>
      </p>
    </div>
  );

  if (!signedIn) {
    const next = encodeURIComponent(HERE);
    return (
      <AuthStatus
        icon={MailOpenIcon}
        tone="success"
        title={`Join ${invitation.orgName}`}
        actions={
          <>
            <OAuthButtons providers={providers.data} next={HERE} verb="Continue with" />
            <Button asChild>
              <Link href={`/signup?next=${next}`}>Create an account</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href={`/login?next=${next}`}>I already have an account</Link>
            </Button>
          </>
        }
      >
        {header}
        <p className="mt-3">Use the invited email address. You come back here afterwards.</p>
      </AuthStatus>
    );
  }

  if (me.isPending) {
    return <AuthStatus icon={LoaderCircleIcon} title="Opening your invitation" />;
  }

  if (me.data && me.data.email !== invitation.email) {
    return (
      <AuthStatus
        icon={CircleAlertIcon}
        title="Signed in with another email"
        actions={
          <Button onClick={() => logout.mutate()} disabled={logout.isPending}>
            {logout.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Sign out and switch account
          </Button>
        }
      >
        {header}
        <p className="mt-3">
          You are signed in as <span className="font-mono text-foreground">{me.data.email}</span>.
          Sign in with the invited address to accept.
        </p>
      </AuthStatus>
    );
  }

  return (
    <AuthStatus
      icon={MailOpenIcon}
      tone="success"
      title={`Join ${invitation.orgName}`}
      actions={
        <>
          <Button
            size="lg"
            disabled={accept.isPending}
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
          {accept.error ? (
            <p role="alert" className="text-sm text-destructive">
              {errorMessage(accept.error)}
            </p>
          ) : null}
        </>
      }
    >
      {header}
    </AuthStatus>
  );
}
