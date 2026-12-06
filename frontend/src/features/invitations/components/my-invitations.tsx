"use client";

import { LoaderCircleIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { UserAvatar } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useAnswerMyInvitation, useMyInvitations } from "@/features/invitations/api";
import { OrgTile } from "@/features/invitations/components/invitation-hero";
import { errorMessage } from "@/lib/api/errors";
import { formatDate } from "@/lib/format";

/** Invitations waiting for you, shown at the top of the Organizations page (like GitHub). */
export function MyInvitations() {
  const router = useRouter();
  const invitations = useMyInvitations();
  const answer = useAnswerMyInvitation();
  if (!invitations.data?.length) return null;

  return (
    <section aria-labelledby="my-invitations" className="space-y-3">
      <h2 id="my-invitations" className="text-sm font-medium text-muted-foreground">
        Pending invitations ({invitations.data.length})
      </h2>
      <ul className="space-y-3">
        {invitations.data.map((invitation) => {
          const busy = answer.isPending && answer.variables?.id === invitation.id;
          return (
            <li
              key={invitation.id}
              className="flex flex-wrap items-center gap-4 rounded-xl border border-primary/30 bg-primary/5 p-4"
            >
              <div className="flex shrink-0 items-center -space-x-2" aria-hidden="true">
                <UserAvatar
                  name={invitation.inviterName}
                  src={invitation.inviterAvatarUrl}
                  className="size-10 ring-2 ring-background"
                />
                <OrgTile name={invitation.orgName} className="size-10 text-sm ring-2 ring-background" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <span className="font-semibold">{invitation.inviterName}</span> invited you to join{" "}
                  <span className="font-semibold">{invitation.orgName}</span>{" "}
                  <Badge variant="secondary" className="ml-1 capitalize">
                    {invitation.role}
                  </Badge>
                </p>
                <p className="text-xs text-muted-foreground">Expires {formatDate(invitation.expiresAt)}</p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  aria-label={`Accept invitation to ${invitation.orgName}`}
                  onClick={() =>
                    answer.mutate(
                      { id: invitation.id, answer: "accept" },
                      {
                        onSuccess: (result) => {
                          toast.success(`You joined ${invitation.orgName}`);
                          if (result) router.push(`/orgs/${result.orgId}`);
                        },
                        onError: (error) => toast.error(errorMessage(error)),
                      },
                    )
                  }
                >
                  {busy && answer.variables?.answer === "accept" ? <LoaderCircleIcon className="animate-spin" /> : null}
                  Accept
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  aria-label={`Decline invitation to ${invitation.orgName}`}
                  onClick={() =>
                    answer.mutate(
                      { id: invitation.id, answer: "decline" },
                      {
                        onSuccess: () => toast.success(`Invitation to ${invitation.orgName} declined`),
                        onError: (error) => toast.error(errorMessage(error)),
                      },
                    )
                  }
                >
                  Decline
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
