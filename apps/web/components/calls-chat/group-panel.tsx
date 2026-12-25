"use client";

import { useState } from "react";
import { Loader2, LogOut, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import type { MyRoom, UseRoom } from "@tern-secure/chat/nextjs";
import { MemberPicker } from "@/components/calls-chat/member-picker";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  chatErrorMessage,
  currentMembers,
  personOf,
  type Directory,
  type Person,
} from "@/lib/calls-chat/rooms";

interface GroupPanelProps {
  room: MyRoom;
  title: string;
  myId: string;
  directory: Directory;
  addMembers: UseRoom["addMembers"];
  onRemove: (person: Person) => void;
  onLeave: () => void;
}

/** The members of a group. Its owner can add and remove people; everyone can leave. */
export function GroupPanel({ room, title, myId, directory, addMembers, onRemove, onLeave }: GroupPanelProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const members = currentMembers(room);
  const isOwner = members.some(({ userId, role }) => userId === myId && role === "owner");

  const add = async () => {
    setIsSaving(true);
    try {
      await addMembers(selectedIds);
      setSelectedIds([]);
      setIsAdding(false);
    } catch (error) {
      toast.error("Could not add the members", { description: chatErrorMessage(error) });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h4 className="font-medium break-words">{title}</h4>
        <p className="text-xs text-muted-foreground">
          {members.length} {members.length === 1 ? "member" : "members"}
        </p>
      </div>
      <ul aria-label="Group members" className="flex max-h-60 flex-col gap-2 overflow-y-auto overscroll-contain">
        {members.map(({ userId, role }) => {
          const person = personOf(userId, room, directory);
          return (
            <li key={userId} className="flex items-center gap-2">
              <Avatar className="size-8">
                <AvatarImage src={person.avatar} alt="" />
                <AvatarFallback>{person.name[0]?.toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="min-w-0 flex-1 truncate text-sm">
                {person.name}
                {userId === myId && " (you)"}
              </span>
              {role === "owner" && <Badge variant="secondary">Owner</Badge>}
              {isOwner && userId !== myId && (
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-8"
                  aria-label={`Remove ${person.name}`}
                  onClick={() => onRemove(person)}
                >
                  <UserMinus aria-hidden="true" />
                </Button>
              )}
            </li>
          );
        })}
      </ul>
      {isAdding && (
        <MemberPicker
          label="Add members"
          selectedIds={selectedIds}
          onChange={setSelectedIds}
          excludedIds={members.map(({ userId }) => userId)}
        />
      )}
      <div className="flex gap-2">
        {isOwner &&
          (isAdding ? (
            <Button
              size="sm"
              className="flex-1"
              disabled={selectedIds.length === 0 || isSaving}
              onClick={() => void add()}
            >
              {isSaving ? (
                <Loader2 aria-hidden="true" className="animate-spin" />
              ) : (
                <UserPlus aria-hidden="true" />
              )}
              Add Selected
            </Button>
          ) : (
            <Button variant="outline" size="sm" className="flex-1" onClick={() => setIsAdding(true)}>
              <UserPlus aria-hidden="true" />
              Add Members
            </Button>
          ))}
        <Button variant="outline" size="sm" className="flex-1" onClick={onLeave}>
          <LogOut aria-hidden="true" />
          Leave Group
        </Button>
      </div>
    </div>
  );
}
