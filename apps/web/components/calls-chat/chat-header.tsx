"use client";

import { useState } from "react";
import { ChevronLeft, Info, Phone, Star, Users, Video } from "lucide-react";
import { toast } from "sonner";
import { useRooms, type UseRoom } from "@tern-secure/chat/nextjs";
import { usePresence, useRealtimeClient } from "@tern-secure/realtime/nextjs";
import { GroupPanel } from "@/components/calls-chat/group-panel";
import { PresenceDot } from "@/components/calls-chat/presence-dot";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMembers } from "@/hooks/use-members";
import { presenceLabel } from "@/lib/calls-chat/presence";
import { chatErrorMessage, currentMembers, describeRoom, type Person } from "@/lib/calls-chat/rooms";
import { cn } from "@/lib/utils";

interface ChatHeaderProps {
  chat: UseRoom;
  onBackToList: () => void;
  isMobile: boolean;
  /** The user left the group. */
  onLeft: () => void;
}

type Confirmation = { action: "leave" } | { action: "remove"; person: Person };

export function ChatHeader({ chat, onBackToList, isMobile, onLeft }: ChatHeaderProps) {
  const { clientId } = useRealtimeClient();
  const { presenceState } = usePresence();
  const { directory } = useMembers();
  const { setFavorite } = useRooms();
  const [isInfoOpen, setIsInfoOpen] = useState(false);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const { room } = chat;
  const { title, avatar, person } = room
    ? describeRoom(room, clientId, directory)
    : { title: "Conversation", avatar: undefined, person: null };
  const presence = person ? presenceState.get(person.uid)?.presence : undefined;
  const memberCount = room ? currentMembers(room).length : 0;
  const fallback = person ? title[0]?.toUpperCase() : <Users aria-hidden="true" className="size-4" />;

  const run = async (failure: string, action: () => Promise<unknown>) => {
    try {
      await action();
    } catch (error) {
      toast.error(failure, { description: chatErrorMessage(error) });
    }
  };

  const confirm = () => {
    if (confirmation?.action === "remove") {
      const { uid, name } = confirmation.person;
      void run(`Could not remove ${name}`, () => chat.removeMember(uid));
    } else {
      void run("Could not leave the group", async () => {
        await chat.leave();
        onLeft();
      });
    }
  };

  const ask = (next: Confirmation) => {
    setIsInfoOpen(false);
    setConfirmation(next);
  };

  return (
    <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-background/90 p-4 backdrop-blur-xs">
      <div className="flex min-w-0 items-center gap-3">
        {isMobile && (
          <Button variant="ghost" size="icon" className="mr-1" aria-label="Back to Conversations" onClick={onBackToList}>
            <ChevronLeft aria-hidden="true" className="size-5" />
          </Button>
        )}
        <div className="relative shrink-0">
          <Avatar>
            <AvatarImage src={avatar} alt="" />
            <AvatarFallback>{fallback}</AvatarFallback>
          </Avatar>
          {person && (
            <PresenceDot
              presence={presence}
              className="absolute -right-0.5 -bottom-0.5 size-3 ring-2 ring-background"
            />
          )}
        </div>
        <div className="min-w-0">
          <h3 className="truncate font-medium">{title}</h3>
          <p className="text-xs text-muted-foreground">
            {person
              ? presenceLabel(presence)
              : room && `${memberCount} ${memberCount === 1 ? "member" : "members"}`}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        {room && (
          <Button
            variant="ghost"
            size="icon"
            className="rounded-full"
            aria-label="Favorite"
            aria-pressed={room.favorite}
            onClick={() => void run("Could not change the favorite", () => setFavorite(room.id, !room.favorite))}
          >
            <Star aria-hidden="true" className={cn("size-5", room.favorite && "fill-current")} />
          </Button>
        )}
        {/* Voice and video calls from a chat are not available yet: kept, disabled, for the design. */}
        <Button variant="ghost" size="icon" className="rounded-full" aria-label="Voice Call" disabled>
          <Phone aria-hidden="true" className="size-5" />
        </Button>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label="Video Call" disabled>
          <Video aria-hidden="true" className="size-5" />
        </Button>

        {room && (
          <Popover open={isInfoOpen} onOpenChange={setIsInfoOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                className="rounded-full"
                aria-label={room.type === "group" ? "Group Information" : "Contact Information"}
              >
                <Info aria-hidden="true" className="size-5" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80" align="end">
              {room.type === "group" ? (
                <GroupPanel
                  room={room}
                  title={title}
                  myId={clientId}
                  directory={directory}
                  addMembers={chat.addMembers}
                  onRemove={(target) => ask({ action: "remove", person: target })}
                  onLeave={() => ask({ action: "leave" })}
                />
              ) : (
                <div className="flex flex-col gap-4">
                  <h4 className="font-medium">Contact Information</h4>
                  <div className="flex items-center gap-3">
                    <Avatar className="size-16">
                      <AvatarImage src={avatar} alt="" />
                      <AvatarFallback>{fallback}</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-lg font-medium">{title}</p>
                      <p className="truncate text-sm text-muted-foreground">{person?.email}</p>
                      <div className="mt-2 flex items-center">
                        <PresenceDot presence={presence} className="mr-2 inline-block size-2" />
                        <span className="text-xs">{presenceLabel(presence)}</span>
                      </div>
                    </div>
                  </div>
                  <div className="flex gap-2 pt-2">
                    <Button variant="outline" size="sm" className="flex-1" disabled>
                      <Phone aria-hidden="true" />
                      Call
                    </Button>
                    <Button variant="outline" size="sm" className="flex-1" disabled>
                      <Video aria-hidden="true" />
                      Video
                    </Button>
                  </div>
                </div>
              )}
            </PopoverContent>
          </Popover>
        )}
      </div>

      <AlertDialog open={confirmation !== null} onOpenChange={(open) => !open && setConfirmation(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirmation?.action === "remove" ? `Remove ${confirmation.person.name}?` : "Leave this group?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmation?.action === "remove"
                ? "They lose access to the group and its messages. You can add them again later."
                : "You lose access to the group and its messages. Only its owner can add you again."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirm}>
              {confirmation?.action === "remove" ? "Remove Member" : "Leave Group"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
