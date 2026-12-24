"use client";

import { ChatHeader } from "@/components/calls-chat/chat-header";
import { MessageList } from "@/components/calls-chat/message-list";
import type { User } from "@/lib/calls-chat/user";
import { useChat } from "@/lib/calls-chat/legacy-chat";
import { useRealtimeClient } from "@tern-secure/realtime/nextjs";
import { MessageInput } from "@/components/calls-chat/message-input";
import { fetcher } from "@/lib/calls-chat/fetcher";

interface ChatAreaProps {
  selectedUser: User | null;
  onBackToList?: () => void;
  isMobile?: boolean;
}

export function ChatArea({
  selectedUser,
  onBackToList,
  isMobile,
}: ChatAreaProps) {
  const { clientId } = useRealtimeClient();
  const { sendMessage, setTypingStatus } = useChat();

  const handleSendMessage = async (content: string) => {
    if (selectedUser && content.trim()) {
      // 1. Send message via socket for real-time delivery
      await sendMessage(content, selectedUser.uid, selectedUser);
      
      // 2. Save message to database for persistence
      try {
        await fetcher('/api/chats', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            recipientId: selectedUser.uid,
            content: content.trim(),
            workspaceId: '', // Empty string for direct chats
          }),
        });
      } catch (error) {
        console.error('Failed to save message to database:', error);
        // Message was sent via socket, so don't throw error to user
        // Just log it for debugging
      }
    }
  };

  const handleTyping = (isTyping: boolean) => {
    if (selectedUser) {
      setTypingStatus(isTyping, selectedUser.uid);
    }
  };

  return (
    <div className="flex flex-col h-full">
      <ChatHeader
        selectedUser={selectedUser}
        onBackToList={onBackToList}
        isMobile={isMobile}
      />
      <MessageList currentUserId={clientId} selectedUser={selectedUser} />
      <MessageInput
        onSendMessage={handleSendMessage}
        onTyping={handleTyping}
        disabled={!selectedUser}
      />
    </div>
  );
}
