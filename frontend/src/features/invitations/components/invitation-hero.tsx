import { PlusIcon } from "lucide-react";

import { UserAvatar } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { cn } from "cn";

export const ROLE_CAN = {
  viewer: "see its projects, findings and reports",
  admin: "manage its projects, scanner keys and members",
} as const;

export function orgInitials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((word) => word[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** The organization's tile, a rounded square like an org avatar on GitHub. */
export function OrgTile({ name, className }: { name: string; className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center rounded-xl bg-primary font-semibold text-primary-foreground",
        className,
      )}
    >
      {orgInitials(name)}
    </div>
  );
}

/** "Sara invited you to join Demo Lab": the inviter and the organization side by side. */
export function InvitationHero({
  inviterName,
  inviterAvatarUrl,
  orgName,
  role,
  memberCount,
  projectCount,
}: {
  inviterName: string;
  inviterAvatarUrl?: string | null;
  orgName: string;
  role: "admin" | "viewer";
  memberCount?: number;
  projectCount?: number;
}) {
  const facts = [
    memberCount !== undefined ? `${memberCount} member${memberCount === 1 ? "" : "s"}` : null,
    projectCount !== undefined ? `${projectCount} project${projectCount === 1 ? "" : "s"}` : null,
  ].filter(Boolean);

  return (
    <div className="space-y-5 text-center">
      <div className="flex items-center justify-center gap-3" aria-hidden="true">
        <UserAvatar name={inviterName} src={inviterAvatarUrl} className="size-16 text-lg ring-4 ring-background" />
        <PlusIcon className="size-5 text-muted-foreground" />
        <OrgTile name={orgName} className="size-16 text-xl ring-4 ring-background" />
      </div>
      <h1 className="text-xl leading-snug font-normal text-balance">
        <span className="font-semibold">{inviterName}</span> invited you to join{" "}
        <span className="font-semibold">{orgName}</span>
      </h1>
      <div className="flex flex-wrap items-center justify-center gap-2 text-sm text-muted-foreground">
        <Badge variant={role === "admin" ? "default" : "secondary"} className="capitalize">
          {role}
        </Badge>
        <span>You can {ROLE_CAN[role]}.</span>
      </div>
      {facts.length > 0 ? <p className="text-xs text-muted-foreground">{facts.join(" · ")}</p> : null}
    </div>
  );
}
