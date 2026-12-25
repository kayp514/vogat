"use client";

import { useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import type { FilterOptions } from "@/components/calls-chat/chat-filters";
import { Conversation } from "@/components/calls-chat/conversation";
import { ConversationHeader } from "@/components/calls-chat/conversation-header";

interface ChatSidebarProps {
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
}

export function ChatSidebar({ selectedRoomId, onSelectRoom }: ChatSidebarProps) {
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    showOnlineOnly: false,
    showUnreadOnly: false,
  });

  return (
    <div className="flex h-full flex-col">
      <Tabs defaultValue="chats" className="flex flex-1 flex-col">
        <ConversationHeader
          filterOptions={filterOptions}
          setFilterOptions={setFilterOptions}
          onCreated={onSelectRoom}
        />
        <TabsContent value="chats" className="m-0 flex flex-1 flex-col overflow-hidden p-0">
          <Conversation
            filterOptions={filterOptions}
            selectedRoomId={selectedRoomId}
            onSelectRoom={onSelectRoom}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
