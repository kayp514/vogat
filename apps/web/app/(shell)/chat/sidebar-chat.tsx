"use client";

import { useState } from "react";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import type { FilterOptions } from "@/components/calls-chat/chat-filters";
import { Contact } from "@/components/calls-chat/contact";
import { Conversation } from "@/components/calls-chat/conversation";
import { ConversationHeader } from "@/components/calls-chat/conversation-header";
import type { Contact as AddressBookContact } from "@/lib/contacts";

export type ChatTab = "chats" | "contacts";

interface ChatSidebarProps {
  tab: ChatTab;
  onTabChange: (tab: ChatTab) => void;
  selectedRoomId: string | null;
  selectedContactId: string | null;
  onSelectRoom: (roomId: string) => void;
  onSelectContact: (contact: AddressBookContact) => void;
}

export function ChatSidebar({
  tab,
  onTabChange,
  selectedRoomId,
  selectedContactId,
  onSelectRoom,
  onSelectContact,
}: ChatSidebarProps) {
  const [filterOptions, setFilterOptions] = useState<FilterOptions>({
    showOnlineOnly: false,
    showUnreadOnly: false,
  });

  return (
    <div className="flex h-full flex-col">
      <Tabs
        value={tab}
        onValueChange={(value) => onTabChange(value as ChatTab)}
        className="flex flex-1 flex-col"
      >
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
        <TabsContent value="contacts" className="m-0 flex flex-1 flex-col overflow-hidden p-0">
          <Contact
            selectedRoomId={selectedRoomId}
            selectedContactId={selectedContactId}
            onSelectRoom={onSelectRoom}
            onSelectContact={onSelectContact}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
