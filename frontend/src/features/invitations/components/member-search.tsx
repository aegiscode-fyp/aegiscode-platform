"use client";

import { LoaderCircleIcon, MailIcon, SearchIcon, UserPlusIcon } from "lucide-react";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { UserAvatar } from "@/components/layout/user-menu";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useInvite, useMemberSearch, type MemberCandidate } from "@/features/invitations/api";
import { errorMessage } from "@/lib/api/errors";
import type { Role } from "@/lib/api/types";
import { cn } from "@/lib/utils";

const isEmail = (value: string) => z.email().max(254).safeParse(value).success;

type Option =
  | { kind: "account"; candidate: MemberCandidate }
  | { kind: "email"; email: string };

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

/**
 * GitHub "add collaborator" style: type a name or email, pick an account from the dropdown, and
 * it receives an emailed invitation to accept. A full address with no account can be invited too.
 */
export function MemberSearchCard({ orgId }: { orgId: string }) {
  const [text, setText] = useState("");
  const [role, setRole] = useState<Role>("viewer");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const query = useDebounced(text.trim());
  const search = useMemberSearch(orgId, query);
  const invite = useInvite(orgId);
  const listId = useId();

  const typed = text.trim();
  const accounts = typed.length >= 2 ? (search.data ?? []) : [];
  const exactAccount = accounts.some((c) => c.emailHint.toLowerCase() === typed.toLowerCase());
  const options: Option[] = [
    ...accounts.map((candidate) => ({ kind: "account" as const, candidate })),
    ...(isEmail(typed) && !exactAccount ? [{ kind: "email" as const, email: typed.toLowerCase() }] : []),
  ];
  const selectable = (o: Option) => o.kind === "email" || o.candidate.status === "available";
  const showList = open && typed.length >= 2;
  const searching = search.isFetching && query === typed;

  const choose = (option: Option) => {
    if (!selectable(option) || invite.isPending) return;
    const body =
      option.kind === "account" ? { userId: option.candidate.id, role } : { email: option.email, role };
    const label = option.kind === "account" ? option.candidate.name : option.email;
    invite.mutate(body, {
      onSuccess: () => {
        toast.success(`Invitation sent to ${label}`, {
          description: "They can join after accepting the email. It expires in 7 days.",
        });
        setText("");
        setOpen(false);
      },
      onError: (error) => toast.error(errorMessage(error)),
    });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showList && event.key === "ArrowDown") return setOpen(true);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (options.length) {
        const step = event.key === "ArrowDown" ? 1 : -1;
        setActive((i) => (i + step + options.length) % options.length);
      }
    } else if (event.key === "Enter") {
      event.preventDefault();
      const option = options[active];
      if (showList && option) choose(option);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const optionId = (i: number) => `${listId}-option-${i}`;

  return (
    // overflow-visible: the results dropdown must be able to hang below the card
    <Card className="relative z-10 overflow-visible">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base">
          <UserPlusIcon className="size-4 text-muted-foreground" /> Add a member
        </CardTitle>
        <CardDescription>
          Search by name or email and pick the person. They get an email invitation and join once
          they accept. The admin role needs a verified email address.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <div className="relative flex-1">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              role="combobox"
              aria-label="Search people by name or email"
              aria-expanded={showList}
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={showList && options[active] ? optionId(active) : undefined}
              placeholder="Name or email, e.g. sara or sara@company.com"
              autoComplete="off"
              spellCheck={false}
              maxLength={100}
              className="pl-8"
              value={text}
              disabled={invite.isPending}
              onChange={(event) => {
                setText(event.target.value);
                setActive(0);
                setOpen(true);
              }}
              onFocus={() => setOpen(true)}
              onBlur={() => setOpen(false)}
              onKeyDown={onKeyDown}
            />
            {invite.isPending || searching ? (
              <LoaderCircleIcon
                className="absolute top-1/2 right-2.5 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
                aria-hidden="true"
              />
            ) : null}
            {showList ? (
              <ul
                id={listId}
                role="listbox"
                aria-label="People"
                className="absolute z-50 mt-1 max-h-80 w-full overflow-y-auto rounded-lg border bg-popover p-1 text-popover-foreground shadow-md"
              >
                {options.length === 0 ? (
                  <li className="px-3 py-6 text-center text-sm text-muted-foreground" role="presentation">
                    {searching || query !== typed
                      ? "Searching…"
                      : "No account found. Type their full email address to invite them."}
                  </li>
                ) : (
                  options.map((option, i) => (
                    <li
                      key={option.kind === "account" ? option.candidate.id : `email-${option.email}`}
                      id={optionId(i)}
                      role="option"
                      aria-selected={i === active}
                      aria-disabled={!selectable(option)}
                      // mousedown, not click: keeps focus in the input so blur does not close first
                      onMouseDown={(event) => {
                        event.preventDefault();
                        choose(option);
                      }}
                      onMouseEnter={() => setActive(i)}
                      className={cn(
                        "flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm",
                        i === active && "bg-accent text-accent-foreground",
                        !selectable(option) && "cursor-default opacity-60",
                      )}
                    >
                      {option.kind === "account" ? (
                        <>
                          <UserAvatar
                            name={option.candidate.name}
                            src={option.candidate.avatarUrl}
                            className="size-7"
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">{option.candidate.name}</span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {option.candidate.emailHint}
                            </span>
                          </span>
                          {option.candidate.status === "member" ? (
                            <Badge variant="secondary">Member</Badge>
                          ) : option.candidate.status === "invited" ? (
                            <Badge variant="outline">Invited</Badge>
                          ) : (
                            <span className="text-xs text-muted-foreground">Invite</span>
                          )}
                        </>
                      ) : (
                        <>
                          <span className="flex size-7 items-center justify-center rounded-full bg-muted">
                            <MailIcon className="size-3.5 text-muted-foreground" aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1 truncate">
                            Invite <span className="font-medium">{option.email}</span> by email
                          </span>
                        </>
                      )}
                    </li>
                  ))
                )}
              </ul>
            ) : null}
          </div>
          <Select value={role} onValueChange={(value) => setRole(value as Role)}>
            <SelectTrigger className="w-full sm:w-32" aria-label="Role for the invitation">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="viewer">Viewer</SelectItem>
              <SelectItem value="admin">Admin</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  );
}
