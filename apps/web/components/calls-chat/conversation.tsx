"use client";

import { useState } from "react";
import { Loader2, MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { useRooms } from "@tern-secure/chat/nextjs";
import { usePresence, useRealtimeClient } from "@tern-secure/realtime/nextjs";
import { ConversationButton } from "@/components/calls-chat/chat-buttons";
import { EmptyState, ErrorDisplay, Loading } from "@/components/calls-chat/chat-component-state";
import {
  ConversationFilters,
  type ActiveFilter,
  type FilterOptions,
} from "@/components/calls-chat/chat-filters";
import { ConversationSearch } from "@/components/calls-chat/conversation-search";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useMembers } from "@/hooks/use-members";
import { chatErrorMessage, describeRoom, personOf } from "@/lib/calls-chat/rooms";

type ConversationProps = {
  filterOptions: FilterOptions;
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
};

const emptyMessages: Record<ActiveFilter, string> = {
  all: "No conversations found",
  unread: "No unread messages",
  favorites: "No favorite conversations",
};

export function Conversation({ filterOptions, selectedRoomId, onSelectRoom }: ConversationProps) {
  const { clientId } = useRealtimeClient();
  const { rooms, typing, status, error, hasMore, isLoadingMore, loadMore } = useRooms();
  const { directory } = useMembers();
  const { presenceState } = usePresence();
  const [activeFilter, setActiveFilter] = useState<ActiveFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const needle = searchQuery.trim().toLowerCase();
  const { showOnlineOnly, showUnreadOnly } = filterOptions;
  const shownRooms = rooms
    .map((room) => {
      const view = describeRoom(room, clientId, directory);
      const presence = view.person ? presenceState.get(view.person.uid)?.presence : undefined;
      return { room, view, presence };
    })
    .filter(({ room, view, presence }) => {
      if (needle && !view.title.toLowerCase().includes(needle)) return false;
      if ((activeFilter === "unread" || showUnreadOnly) && room.unreadCount === 0) return false;
      if (activeFilter === "favorites" && !room.favorite) return false;
      if (showOnlineOnly && (presence?.status ?? "offline") === "offline") return false;
      return true;
    });

  const loadMoreRooms = () =>
    loadMore().catch((cause) =>
      toast.error("Could not load more conversations", { description: chatErrorMessage(cause) }),
    );

  return (
    <>
      <ConversationSearch searchQuery={searchQuery} setSearchQuery={setSearchQuery} />
      <ConversationFilters
        activeFilter={activeFilter}
        setActiveFilter={setActiveFilter}
        unreadCount={rooms.reduce((total, room) => total + room.unreadCount, 0)}
      />

      {/* The viewport's own wrapper is a table, which long messages would widen past the column. */}
      <ScrollArea className="h-[calc(100vh-300px)] [&>[data-slot=scroll-area-viewport]>div]:block!">
        {status === "loading" && rooms.length === 0 ? (
          <Loading message="Loading…" />
        ) : status === "error" && rooms.length === 0 ? (
          <ErrorDisplay message={chatErrorMessage(error)} />
        ) : (
          <div className="p-2">
            {shownRooms.length === 0 ? (
              <EmptyState
                icon={MessageSquare}
                message={
                  rooms.length === 0
                    ? "No conversations yet"
                    : needle
                      ? "No conversations match your search"
                      : emptyMessages[activeFilter]
                }
                secondaryMessage={rooms.length === 0 ? "Use the + button to start one" : undefined}
              />
            ) : (
              <ul aria-label="Conversations" className="flex flex-col gap-1">
                {shownRooms.map(({ room, view, presence }) => (
                  <li key={room.id}>
                    <ConversationButton
                      room={room}
                      view={view}
                      presence={presence}
                      senderName={
                        room.lastMessage?.senderId === clientId
                          ? "You"
                          : room.lastMessage?.senderId
                            ? personOf(room.lastMessage.senderId, room, directory).name
                            : null
                      }
                      isTyping={(typing.get(room.id)?.length ?? 0) > 0}
                      isSelected={room.id === selectedRoomId}
                      onSelect={() => onSelectRoom(room.id)}
                    />
                  </li>
                ))}
              </ul>
            )}

            {hasMore && (
              <div className="flex justify-center pt-4 pb-2">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => void loadMoreRooms()}
                  disabled={isLoadingMore}
                  className="text-muted-foreground"
                >
                  {isLoadingMore && <Loader2 aria-hidden="true" className="animate-spin" />}
                  {isLoadingMore ? "Loading More…" : "Load More"}
                </Button>
              </div>
            )}
          </div>
        )}
      </ScrollArea>
    </>
  );
}
