"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  LoaderCircleIcon,
  MailIcon,
  MailWarningIcon,
  MoreHorizontalIcon,
  SendIcon,
  UserMinusIcon,
  UserPlusIcon,
} from "lucide-react";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { ErrorState, PageHeader } from "@/components/layout/page";
import { UserAvatar } from "@/components/layout/user-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useProviders } from "@/features/auth/api";
import { useInvitations, useInvite, useRevokeInvitation } from "@/features/invitations/api";
import { MemberSearchCard } from "@/features/invitations/components/member-search";
import {
  useAddMember,
  useChangeMemberRole,
  useMembers,
  useOrganization,
  useRemoveMember,
} from "@/features/orgs/api";
import { ApiError, errorMessage } from "@/lib/api/errors";
import type { Member, Role } from "@/lib/api/types";
import { formatDate } from "@/lib/format";

const ROLE_HELP: Record<Role, string> = {
  admin: "Manage members, projects, API keys and finding status",
  viewer: "Read-only access to projects and findings",
};

export function MembersView({ orgId }: { orgId: string }) {
  const org = useOrganization(orgId);
  const members = useMembers(orgId);
  const isAdmin = org.data?.myRole === "admin";
  const providers = useProviders();

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Members"
        description="Admins manage the organization. Viewers can see projects and findings but cannot change anything."
      />
      {isAdmin ? (
        // With email set up: GitHub-style search and emailed invitations. Without it, invitations
        // cannot be delivered, so admins add existing accounts by email directly.
        providers.data?.email ? <MemberSearchCard orgId={orgId} /> : <AddMemberCard orgId={orgId} />
      ) : null}
      {isAdmin ? <InvitationsCard orgId={orgId} /> : null}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            Team{members.data ? ` (${members.data.length})` : ""}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {members.isError ? (
            <div className="p-4">
              <ErrorState message={errorMessage(members.error)} onRetry={() => void members.refetch()} />
            </div>
          ) : members.isPending ? (
            <div className="space-y-2 p-4">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : (
            <ul className="divide-y">
              {members.data.map((member) => (
                <MemberRow key={member.user.id} orgId={orgId} member={member} canManage={isAdmin} />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

const addSchema = z.object({
  email: z.email("Enter a valid email address.").max(254),
  role: z.enum(["admin", "viewer"]),
});
type AddValues = z.infer<typeof addSchema>;

function AddMemberCard({ orgId }: { orgId: string }) {
  const add = useAddMember(orgId);
  const invite = useInvite(orgId);
  const providers = useProviders();
  // Set when the address has no account yet: the admin can invite it by email instead.
  const [offerInvite, setOfferInvite] = useState<AddValues | null>(null);
  const form = useForm<AddValues>({
    resolver: zodResolver(addSchema),
    defaultValues: { email: "", role: "viewer" },
  });

  const onSubmit = form.handleSubmit((values) => {
    setOfferInvite(null);
    add.mutate(values, {
      onSuccess: (member) => {
        toast.success(`${member.user.name} added as ${member.role}`);
        form.reset({ email: "", role: values.role });
      },
      onError: (error) => {
        if (error instanceof ApiError && error.code === "user_not_found" && providers.data?.email) {
          setOfferInvite(values);
        } else if (
          error instanceof ApiError &&
          ["user_not_found", "already_member", "email_unverified"].includes(error.code)
        ) {
          form.setError("email", { message: error.message });
        } else {
          toast.error(errorMessage(error));
        }
      },
    });
  });

  const sendInvite = () => {
    if (!offerInvite) return;
    invite.mutate(offerInvite, {
      onSuccess: (created) => {
        toast.success(`Invitation sent to ${created.email}`);
        setOfferInvite(null);
        form.reset({ email: "", role: offerInvite.role });
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlusIcon className="size-4 text-muted-foreground" /> Add a member
        </CardTitle>
        <CardDescription>
          Add teammates by the email of their AegisCode account, or invite them by email if they
          have no account yet. The admin role needs a verified email address.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field data-invalid={!!form.formState.errors.email} className="flex-1">
            <FieldLabel htmlFor="member-email" className="sr-only">
              Email
            </FieldLabel>
            <Input
              id="member-email"
              type="email"
              placeholder="teammate@company.com"
              autoComplete="off"
              aria-invalid={!!form.formState.errors.email}
              {...form.register("email", { onChange: () => setOfferInvite(null) })}
            />
            <FieldError errors={[form.formState.errors.email]} />
          </Field>
          <Controller
            control={form.control}
            name="role"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="w-full sm:w-32" aria-label="Role">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="viewer">Viewer</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          <Button type="submit" disabled={add.isPending}>
            {add.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
            Add member
          </Button>
        </form>
        {offerInvite ? (
          <div
            role="status"
            className="mt-3 flex flex-col gap-3 rounded-lg border bg-muted/40 p-3 text-sm sm:flex-row sm:items-center"
          >
            <MailIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <p className="flex-1">
              No AegisCode account uses <span className="font-medium">{offerInvite.email}</span> yet.
              Send an invitation to join as {offerInvite.role}? It expires in 7 days.
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" onClick={() => setOfferInvite(null)}>
                Cancel
              </Button>
              <Button size="sm" onClick={sendInvite} disabled={invite.isPending}>
                {invite.isPending ? <LoaderCircleIcon className="animate-spin" /> : <SendIcon />}
                Send invitation
              </Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

function InvitationsCard({ orgId }: { orgId: string }) {
  const invitations = useInvitations(orgId, true);
  const invite = useInvite(orgId);
  const revoke = useRevokeInvitation(orgId);

  if (!invitations.data?.length) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Pending invitations ({invitations.data.length})</CardTitle>
        <CardDescription>
          Invitations expire after 7 days. Resending emails a new link, and the old link stops
          working.
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        <ul className="divide-y">
          {invitations.data.map((invitation) => {
            // Picked from the search: the address stays hidden, so resend by account instead.
            const target = invitation.inviteeId
              ? { userId: invitation.inviteeId, role: invitation.role }
              : { email: invitation.email, role: invitation.role };
            const label = invitation.inviteeName ?? invitation.email;
            const resending =
              invite.isPending &&
              (invitation.inviteeId
                ? invite.variables?.userId === invitation.inviteeId
                : invite.variables?.email === invitation.email);
            const revoking = revoke.isPending && revoke.variables === invitation.id;
            return (
              <li key={invitation.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                <div className="flex size-9 items-center justify-center rounded-full border bg-muted/40">
                  <MailIcon className="size-4 text-muted-foreground" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  {invitation.inviteeName ? (
                    <p className="truncate text-sm">
                      <span className="font-medium">{invitation.inviteeName}</span>{" "}
                      <span className="text-muted-foreground">{invitation.email}</span>
                    </p>
                  ) : (
                    <p className="truncate font-mono text-sm">{invitation.email}</p>
                  )}
                  <p className="truncate text-xs text-muted-foreground">
                    {invitation.invitedBy ? `Invited by ${invitation.invitedBy.name} · ` : ""}
                    expires {formatDate(invitation.expiresAt)}
                  </p>
                </div>
                <Badge variant="outline" className="capitalize">
                  {invitation.role}
                </Badge>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={resending}
                  onClick={() =>
                    invite.mutate(target, {
                      onSuccess: () => toast.success(`New invitation sent to ${label}`),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  {resending ? <LoaderCircleIcon className="animate-spin" /> : null}
                  Resend
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive hover:text-destructive"
                  disabled={revoking}
                  onClick={() =>
                    revoke.mutate(invitation.id, {
                      onSuccess: () => toast.success(`Invitation for ${label} revoked`),
                      onError: (error) => toast.error(errorMessage(error)),
                    })
                  }
                >
                  {revoking ? <LoaderCircleIcon className="animate-spin" /> : null}
                  Revoke
                </Button>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function MemberRow({ orgId, member, canManage }: { orgId: string; member: Member; canManage: boolean }) {
  const changeRole = useChangeMemberRole(orgId);
  const remove = useRemoveMember(orgId);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const setRole = (role: string) => {
    if (role === member.role) return;
    changeRole.mutate(
      { userId: member.user.id, role: role as Role },
      {
        onSuccess: () => toast.success(`${member.user.name} is now ${role}`),
        onError: (error) => toast.error(errorMessage(error)),
      },
    );
  };

  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <UserAvatar name={member.user.name} src={member.user.avatarUrl} className="size-9" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {member.user.name}
          {member.isYou ? <span className="ml-1.5 text-xs text-muted-foreground">(you)</span> : null}
        </p>
        <p className="flex items-center gap-1.5 truncate text-xs text-muted-foreground">
          {member.user.email}
          {!member.user.emailVerified ? (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="inline-flex items-center gap-1 text-sev-medium">
                  <MailWarningIcon className="size-3" aria-hidden="true" />
                  Unverified
                </span>
              </TooltipTrigger>
              <TooltipContent className="max-w-64">
                Nobody has proven they own this email address yet, so this account can only be a
                viewer. It becomes verified when its owner opens the link we emailed them, or signs
                in with GitHub or Google.
              </TooltipContent>
            </Tooltip>
          ) : null}
        </p>
      </div>
      <span className="hidden text-xs text-muted-foreground md:inline">Joined {formatDate(member.joinedAt)}</span>
      <Badge variant={member.role === "admin" ? "default" : "secondary"} className="capitalize" title={ROLE_HELP[member.role]}>
        {member.role}
      </Badge>
      {canManage && !member.isYou ? (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label={`Manage ${member.user.name}`}>
              {changeRole.isPending ? <LoaderCircleIcon className="animate-spin" /> : <MoreHorizontalIcon />}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="min-w-64">
            <DropdownMenuLabel className="text-xs text-muted-foreground">Role</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={member.role} onValueChange={setRole}>
              {(["admin", "viewer"] as const).map((role) => (
                <DropdownMenuRadioItem
                  key={role}
                  value={role}
                  className="items-start"
                  disabled={role === "admin" && !member.user.emailVerified}
                >
                  <div>
                    <p className="capitalize">{role}</p>
                    <p className="text-xs text-muted-foreground">{ROLE_HELP[role]}</p>
                  </div>
                </DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onSelect={() => setConfirmRemove(true)}>
              <UserMinusIcon /> Remove from organization
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      ) : (
        <div className="size-7" aria-hidden="true" />
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {member.user.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              They will lose access to every project in this organization. You can add them again later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(event) => {
                event.preventDefault();
                remove.mutate(member.user.id, {
                  onSuccess: () => {
                    setConfirmRemove(false);
                    toast.success(`${member.user.name} removed`);
                  },
                  onError: (error) => toast.error(errorMessage(error)),
                });
              }}
            >
              {remove.isPending ? <LoaderCircleIcon className="animate-spin" /> : null}
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </li>
  );
}
