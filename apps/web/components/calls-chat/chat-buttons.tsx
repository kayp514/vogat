import { formatDistanceToNow } from "date-fns";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import type { MyRoom } from "@tern-secure/chat/nextjs";
import type { Presence } from "@tern-secure/realtime/nextjs";
import { PresenceDot } from "@/components/calls-chat/presence-dot";
import { Badge } from "@/components/ui/badge";
import { presenceLabel } from "@/lib/calls-chat/presence";
import type { RoomView } from "@/lib/calls-chat/rooms";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Mail, Phone, Users } from "lucide-react";

type ConversationButtonProps = {
  room: MyRoom;
  view: RoomView;
  presence?: Presence;
  /** Who sent the last message. Null for a system message. */
  senderName: string | null;
  isTyping: boolean;
  isSelected: boolean;
  onSelect: () => void;
};

type ContactButtonProps = {
  name: string;
  avatar?: string;
  email?: string;
  phoneNumber?: string;
  isSelected: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

const formatMessageTime = (timestamp: string) => {
  const distance = formatDistanceToNow(new Date(timestamp), { addSuffix: true });
  return distance === "less than a minute ago" ? "now" : distance;
};

const ConversationButton = ({
  room,
  view: { title, avatar, person },
  presence,
  senderName,
  isTyping,
  isSelected,
  onSelect,
}: ConversationButtonProps) => {
  const { lastMessage, unreadCount } = room;
  const preview = lastMessage?.deletedAt ? "Message deleted" : lastMessage?.body;

  return (
    <Button
      onClick={onSelect}
      variant="ghost"
      aria-current={isSelected ? "true" : undefined}
      className={cn(
        "h-auto w-full cursor-pointer justify-start p-3 transition-colors hover:bg-accent/50",
        isSelected && "bg-accent",
      )}
    >
      <div className="flex w-full min-w-0 items-center gap-4">
        <div className="relative shrink-0">
          <Avatar className="size-10 ring-2 ring-background">
            <AvatarImage src={avatar} alt="" />
            <AvatarFallback className="bg-primary/10 text-primary">
              {person ? title[0]?.toUpperCase() : <Users aria-hidden="true" />}
            </AvatarFallback>
          </Avatar>
          {person && (
            <>
              <PresenceDot
                presence={presence}
                className="absolute -right-0.5 -bottom-0.5 size-3.5 ring-2 ring-background"
              />
              <span className="sr-only">{presenceLabel(presence)}</span>
            </>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col text-left">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-sm font-semibold">{title}</span>
            {lastMessage && (
              <span className="shrink-0 text-xs text-muted-foreground">
                {formatMessageTime(lastMessage.createdAt)}
              </span>
            )}
          </div>

          <div className="mt-1 flex items-center justify-between gap-2">
            <p className={cn("truncate text-xs text-muted-foreground", isTyping && "italic")}>
              {isTyping
                ? "Typing…"
                : lastMessage
                  ? `${senderName ? `${senderName}: ` : ""}${preview}`
                  : "No messages yet"}
            </p>
            {unreadCount > 0 && (
              <Badge className="h-5 px-1.5 tabular-nums">
                {unreadCount > 99 ? "99+" : unreadCount}
                <span className="sr-only"> unread</span>
              </Badge>
            )}
          </div>
        </div>
      </div>
    </Button>
  );
};

const ContactButton = ({
  name,
  avatar,
  email,
  phoneNumber,
  isSelected,
  disabled,
  onSelect,
}: ContactButtonProps) => (
  <Button
    onClick={onSelect}
    variant="ghost"
    disabled={disabled}
    aria-current={isSelected ? "true" : undefined}
    className={cn(
      "h-auto w-full cursor-pointer justify-start p-3 transition-colors hover:bg-accent/50",
      isSelected && "bg-accent",
    )}
  >
    <div className="flex w-full min-w-0 items-center gap-4">
      <Avatar className="size-10 ring-2 ring-background">
        <AvatarImage src={avatar} alt="" />
        <AvatarFallback className="bg-primary/10 text-primary">{name[0]?.toUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 text-left">
        <span className="truncate text-sm font-semibold">{name}</span>
        {email && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <Mail aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{email}</span>
          </span>
        )}
        {phoneNumber && (
          <span className="flex min-w-0 items-center gap-1.5 text-xs font-normal text-muted-foreground">
            <Phone aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{phoneNumber}</span>
          </span>
        )}
      </div>
    </div>
  </Button>
);

export { ConversationButton, ContactButton };
