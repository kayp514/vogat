"use client";

import { useId, useState } from "react";
import { Check, Search } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMembers } from "@/hooks/use-members";

interface MemberPickerProps {
  label: string;
  selectedIds: string[];
  onChange: (selectedIds: string[]) => void;
  /** Not offered, such as the signed-in user or people already in the group. */
  excludedIds: string[];
}

/** Search and select active members of the organization. */
export function MemberPicker({ label, selectedIds, onChange, excludedIds }: MemberPickerProps) {
  const { members, isPending, isError, refetch } = useMembers();
  const [query, setQuery] = useState("");
  const searchId = useId();

  const needle = query.trim().toLowerCase();
  const available = members.filter(({ uid }) => !excludedIds.includes(uid));
  const shown = available.filter(
    ({ name, email }) => name.toLowerCase().includes(needle) || email.toLowerCase().includes(needle),
  );

  const toggle = (uid: string) =>
    onChange(selectedIds.includes(uid) ? selectedIds.filter((id) => id !== uid) : [...selectedIds, uid]);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={searchId}>{label}</Label>
      <div className="relative">
        <Search aria-hidden="true" className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
        <Input
          id={searchId}
          type="search"
          autoComplete="off"
          placeholder="Search members…"
          className="pl-8"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="max-h-40 overflow-y-auto overscroll-contain rounded-md border bg-background">
        {isPending ? (
          <p className="p-2 text-center text-sm text-muted-foreground">Loading…</p>
        ) : isError ? (
          <div className="flex flex-col items-center gap-1 p-2 text-sm text-muted-foreground">
            <p>Could not load the members.</p>
            <Button type="button" variant="link" size="sm" onClick={() => void refetch()}>
              Try Again
            </Button>
          </div>
        ) : shown.length === 0 ? (
          <p className="p-2 text-center text-sm text-muted-foreground">
            {available.length === 0 ? "No other members" : "No members found"}
          </p>
        ) : (
          <ul aria-label="Members">
            {shown.map(({ uid, name, email, avatar }) => {
              const isSelected = selectedIds.includes(uid);
              return (
                <li key={uid}>
                  <button
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => toggle(uid)}
                    className="flex w-full cursor-pointer items-center gap-2 p-2 text-left outline-none hover:bg-accent focus-visible:bg-accent focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                  >
                    <Avatar className="size-6">
                      <AvatarImage src={avatar} alt="" />
                      <AvatarFallback>{name[0]?.toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block truncate font-medium">{name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{email}</span>
                    </span>
                    {isSelected && <Check aria-hidden="true" className="size-4 shrink-0" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
