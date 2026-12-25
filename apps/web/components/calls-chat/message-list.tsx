"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  AlertCircleIcon,
  CheckCheckIcon,
  CheckIcon,
  ClockIcon,
  Loader2,
  MessageSquare,
  MoreHorizontal,
} from "lucide-react";
import { toast } from "sonner";
import type { Message, UseRoom } from "@tern-secure/chat/nextjs";
import { useRealtimeClient } from "@tern-secure/realtime/nextjs";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Textarea } from "@/components/ui/textarea";
import {
  chatErrorMessage,
  personOf,
  statusOf,
  type Directory,
  type MessageStatus,
  type Person,
} from "@/lib/calls-chat/rooms";
import { cn } from "@/lib/utils";

interface MessageListProps {
  chat: UseRoom;
  directory: Directory;
}

/** A stored message, or one of this user's that the server has not confirmed yet. */
interface Item {
  id: string;
  senderId: string | null;
  body: string;
  createdAt: string;
  status: MessageStatus | "pending" | "error" | null;
  /** Null while it is not stored. */
  message: Message | null;
}

const GROUPING_MS = 2 * 60 * 1000;

const messageSounds =
  typeof window !== "undefined"
    ? { sent: new Audio("/sounds/sent.mp3"), incoming: new Audio("/sounds/incoming.mp3") }
    : null;

if (messageSounds) {
  messageSounds.sent.volume = 0.4;
  messageSounds.incoming.volume = 0.5;
}

const statusIcons = {
  pending: { icon: ClockIcon, label: "Sending", className: "animate-pulse motion-reduce:animate-none" },
  sent: { icon: CheckIcon, label: "Sent", className: "" },
  delivered: { icon: CheckCheckIcon, label: "Delivered", className: "" },
  read: { icon: CheckCheckIcon, label: "Read", className: "text-blue-500" },
  error: { icon: AlertCircleIcon, label: "Not sent", className: "text-destructive" },
};

const MessageStatusIndicator = ({ status }: { status: keyof typeof statusIcons }) => {
  const { icon: Icon, label, className } = statusIcons[status];
  return (
    <span className="flex items-center">
      <Icon aria-hidden="true" className={cn("size-3", className)} />
      <span className="sr-only">{label}</span>
    </span>
  );
};

const formatMessageTime = (timestamp: string) => {
  const distance = formatDistanceToNow(new Date(timestamp), { addSuffix: true });
  return distance === "less than a minute ago" ? "now" : distance;
};

const formatMessageDate = (dateString: string) => {
  const date = new Date(dateString);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  if (date.toDateString() === new Date().toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return date.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
};

function groupByDate(items: Item[]) {
  const groups: { date: string; items: Item[] }[] = [];
  for (const item of items) {
    const date = new Date(item.createdAt).toDateString();
    const last = groups.at(-1);
    if (last?.date === date) last.items.push(item);
    else groups.push({ date, items: [item] });
  }
  return groups;
}

const belongTogether = (a: Item | undefined, b: Item | undefined) =>
  a !== undefined &&
  b !== undefined &&
  a.senderId !== null &&
  a.senderId === b.senderId &&
  new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() < GROUPING_MS;

export const EmptyMessageState = ({ message }: { message: string }) => (
  <div className="flex min-h-0 flex-1 items-center justify-center p-8">
    <div className="flex flex-col items-center gap-3 text-center">
      <div className="flex size-12 items-center justify-center rounded-full bg-primary/10 p-3">
        <MessageSquare aria-hidden="true" className="size-6 text-primary" />
      </div>
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  </div>
);

interface MessageBubbleProps {
  item: Item;
  sender: Person;
  isMine: boolean;
  /** In a group: who wrote it. */
  showName: boolean;
  groupedWithPrevious: boolean;
  groupedWithNext: boolean;
  onEdit: (message: Message) => void;
  onDelete: (message: Message) => void;
  onRetry: () => void;
  onDiscard: () => void;
}

const MessageBubble = ({
  item,
  sender,
  isMine,
  showName,
  groupedWithPrevious,
  groupedWithNext,
  onEdit,
  onDelete,
  onRetry,
  onDiscard,
}: MessageBubbleProps) => {
  const { message, status } = item;
  const isDeleted = Boolean(message?.deletedAt);

  return (
    <div
      className={cn(
        "group flex w-full items-end",
        isMine ? "justify-end" : "justify-start",
        groupedWithPrevious ? "mt-0.5" : "mt-3",
      )}
    >
      <div className={cn("flex max-w-[70%] min-w-0 items-end gap-2", isMine && "flex-row-reverse")}>
        <div className="w-8 shrink-0 self-end">
          {!groupedWithPrevious && (
            <Avatar className="size-8">
              {!isMine && <AvatarImage src={sender.avatar} alt="" />}
              <AvatarFallback className="bg-primary/10 text-xs text-primary">
                {isMine ? "ME" : sender.name[0]?.toUpperCase()}
              </AvatarFallback>
            </Avatar>
          )}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          {showName && !groupedWithPrevious && (
            <span className="truncate text-xs font-medium text-muted-foreground">{sender.name}</span>
          )}
          <div
            className={cn(
              "p-3 shadow-xs wrap-anywhere",
              isMine ? "bg-primary text-primary-foreground" : "bg-muted",
              groupedWithPrevious && groupedWithNext
                ? "rounded-md"
                : groupedWithPrevious
                  ? "rounded-md rounded-tl-sm"
                  : groupedWithNext
                    ? "rounded-md rounded-bl-sm"
                    : "rounded-lg",
            )}
          >
            <p className={cn("text-sm leading-relaxed whitespace-pre-wrap", isDeleted && "italic opacity-70")}>
              {isDeleted ? "Message deleted" : item.body}
            </p>
          </div>
          {(!groupedWithNext || status === "error") && (
            <div className={cn("mt-1 flex items-center gap-2", isMine ? "justify-end" : "justify-start")}>
              <span className="text-xs opacity-70">
                {formatMessageTime(item.createdAt)}
                {message?.editedAt && !isDeleted && " · edited"}
              </span>
              {status && !isDeleted && <MessageStatusIndicator status={status} />}
            </div>
          )}
          {status === "error" && (
            <div className="flex justify-end gap-1">
              <Button variant="ghost" size="sm" onClick={onRetry}>
                Try Again
              </Button>
              <Button variant="ghost" size="sm" onClick={onDiscard}>
                Discard
              </Button>
            </div>
          )}
        </div>
        {isMine && message && !isDeleted && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Message Actions"
                className="size-7 shrink-0 self-center opacity-0 group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100"
              >
                <MoreHorizontal aria-hidden="true" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(message)}>Edit</DropdownMenuItem>
              <DropdownMenuItem variant="destructive" onSelect={() => onDelete(message)}>
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
    </div>
  );
};

export function MessageList({ chat, directory }: MessageListProps) {
  const { clientId } = useRealtimeClient();
  const { room, messages, pending, status, error, hasOlder, isLoadingOlder } = chat;
  const areaRef = useRef<HTMLDivElement>(null);
  const isAtBottom = useRef(true);
  const shown = useRef<{ firstId?: string; lastId?: string; height: number }>({ height: 0 });
  const newest = useRef<Message | null>(null);
  const [editing, setEditing] = useState<{ message: Message; body: string } | null>(null);
  const [deleting, setDeleting] = useState<Message | null>(null);

  const items: Item[] = [
    ...messages.map((message) => ({
      id: message.id,
      senderId: message.senderId,
      body: message.body,
      createdAt: message.createdAt,
      status: message.senderId === clientId ? statusOf(message, room, clientId) : null,
      message,
    })),
    ...pending.map((message) => ({
      id: message.clientMessageId,
      senderId: clientId,
      body: message.body,
      createdAt: message.createdAt,
      status: message.status === "failed" ? ("error" as const) : ("pending" as const),
      message: null,
    })),
  ];
  const first = items[0];
  const last = items.at(-1);

  // Follow new messages at the bottom, and keep the place when older ones are added above.
  useLayoutEffect(() => {
    const viewport = areaRef.current?.querySelector('[data-slot="scroll-area-viewport"]');
    if (!viewport) return;
    const { firstId, lastId, height } = shown.current;
    const sentByMe = last?.id !== lastId && last?.message === null;
    if (isAtBottom.current || sentByMe) viewport.scrollTop = viewport.scrollHeight;
    else if (first?.id !== firstId) viewport.scrollTop += viewport.scrollHeight - height;
    shown.current = { firstId: first?.id, lastId: last?.id, height: viewport.scrollHeight };
  });

  // A sound for each new message, but not for the ones loaded at first.
  const newestMessage = messages.at(-1);
  useEffect(() => {
    if (status !== "ready" || !newestMessage) return;
    const previous = newest.current;
    newest.current = newestMessage;
    if (!previous || newestMessage.createdAt <= previous.createdAt || !newestMessage.senderId) return;
    const sound = newestMessage.senderId === clientId ? messageSounds?.sent : messageSounds?.incoming;
    sound?.play().catch(() => {});
  }, [status, newestMessage, clientId]);

  const loadOlder = () =>
    chat
      .loadOlder()
      .catch((cause) => toast.error("Could not load older messages", { description: chatErrorMessage(cause) }));

  const handleScroll = (event: React.UIEvent<HTMLDivElement>) => {
    const { scrollTop, scrollHeight, clientHeight } = event.target as HTMLDivElement;
    isAtBottom.current = scrollHeight - scrollTop - clientHeight < 100;
    if (scrollTop < 100 && !isAtBottom.current && hasOlder && !isLoadingOlder) void loadOlder();
  };

  const saveEdit = async () => {
    if (!editing) return;
    const { message, body } = editing;
    if (body.trim() === message.body) return setEditing(null);
    try {
      await chat.edit(message.id, body.trim());
      setEditing(null);
    } catch (cause) {
      toast.error("Could not edit the message", { description: chatErrorMessage(cause) });
    }
  };

  const confirmDelete = () => {
    if (!deleting) return;
    chat
      .remove(deleting.id)
      .catch((cause) => toast.error("Could not delete the message", { description: chatErrorMessage(cause) }));
  };

  if (error?.code === "not_found") {
    return <EmptyMessageState message="You no longer have access to this conversation." />;
  }

  if (items.length === 0) {
    if (status === "loading") {
      return (
        <div role="status" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8">
          <Loader2 aria-hidden="true" className="size-8 animate-spin text-primary" />
          <p className="text-sm text-muted-foreground">Loading messages…</p>
        </div>
      );
    }
    if (status === "error") {
      return (
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 p-3">
            <AlertCircleIcon aria-hidden="true" className="size-6 text-destructive" />
          </div>
          <p className="text-sm text-muted-foreground">Could not load the messages.</p>
          <Button variant="outline" size="sm" onClick={chat.reload}>
            Try Again
          </Button>
        </div>
      );
    }
    return <EmptyMessageState message="No messages yet. Start the conversation!" />;
  }

  return (
    <>
      <ScrollArea
        ref={areaRef}
        className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]]:[overflow-anchor:none]"
        onScrollCapture={handleScroll}
      >
        <div className="px-4 py-6">
          {hasOlder && status === "ready" && (
            <div className="flex justify-center pb-4">
              <Button variant="ghost" size="sm" disabled={isLoadingOlder} onClick={() => void loadOlder()}>
                {isLoadingOlder && <Loader2 aria-hidden="true" className="animate-spin" />}
                {isLoadingOlder ? "Loading Older Messages…" : "Load Older Messages"}
              </Button>
            </div>
          )}
          <div role="log" aria-label="Messages" className="mx-auto flex max-w-3xl flex-col gap-6">
            {groupByDate(items).map((group) => (
              <div key={group.date} className="flex flex-col gap-4">
                <div className="sticky top-2 z-10">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center">
                    <span className="rounded-full border bg-background px-3 text-xs text-muted-foreground shadow-xs">
                      {formatMessageDate(group.date)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  {group.items.map((item, index) =>
                    item.senderId === null ? (
                      <p key={item.id} className="text-center text-xs text-muted-foreground">
                        {item.body}
                      </p>
                    ) : (
                      <MessageBubble
                        key={item.id}
                        item={item}
                        sender={personOf(item.senderId, room, directory)}
                        isMine={item.senderId === clientId}
                        showName={room?.type === "group" && item.senderId !== clientId}
                        groupedWithPrevious={belongTogether(group.items[index - 1], item)}
                        groupedWithNext={belongTogether(item, group.items[index + 1])}
                        onEdit={(message) => setEditing({ message, body: message.body })}
                        onDelete={setDeleting}
                        onRetry={() => chat.retry(item.id)}
                        onDiscard={() => chat.discard(item.id)}
                      />
                    ),
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      </ScrollArea>

      <Dialog open={editing !== null} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Edit Message</DialogTitle>
            <DialogDescription>Everyone in the conversation sees the change.</DialogDescription>
          </DialogHeader>
          <Textarea
            aria-label="Message text"
            maxLength={8000}
            className="max-h-60"
            value={editing?.body ?? ""}
            onChange={(event) => setEditing((current) => current && { ...current, body: event.target.value })}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>
              Cancel
            </Button>
            <Button disabled={!editing?.body.trim()} onClick={() => void saveEdit()}>
              Save Changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this message?</AlertDialogTitle>
            <AlertDialogDescription>
              Its text is erased for everyone. You can’t undo this.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={confirmDelete}>Delete Message</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
