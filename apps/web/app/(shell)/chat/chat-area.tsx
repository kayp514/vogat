"use client";

import { useRoom } from "@tern-secure/chat/nextjs";
import { ChatHeader } from "@/components/calls-chat/chat-header";
import { MessageInput } from "@/components/calls-chat/message-input";
import { EmptyMessageState, MessageList } from "@/components/calls-chat/message-list";
import { useMembers } from "@/hooks/use-members";
import { personOf } from "@/lib/calls-chat/rooms";

interface ChatAreaProps {
  roomId: string | null;
  onBackToList: () => void;
  isMobile: boolean;
  onLeft: () => void;
}

export function ChatArea({ roomId, ...props }: ChatAreaProps) {
  if (roomId) return <OpenRoom key={roomId} roomId={roomId} {...props} />;

  return (
    <div className="flex h-full flex-col">
      <div className="border-b px-6 py-4">
        <h2 className="text-sm font-semibold text-muted-foreground">Select a conversation</h2>
      </div>
      <EmptyMessageState message="Select a conversation to start chatting" />
      <MessageInput disabled />
    </div>
  );
}

function OpenRoom({ roomId, ...headerProps }: Omit<ChatAreaProps, "roomId"> & { roomId: string }) {
  const chat = useRoom(roomId);
  const { directory } = useMembers();
  const typingNames = chat.typingUserIds.map((uid) => personOf(uid, chat.room, directory).name);

  return (
    <div className="flex h-full flex-col">
      <ChatHeader chat={chat} {...headerProps} />
      <MessageList chat={chat} directory={directory} />
      <p aria-live="polite" className="truncate px-4 text-xs text-muted-foreground italic">
        {typingNames.length > 0 && `${typingNames.join(", ")} ${typingNames.length === 1 ? "is" : "are"} typing…`}
      </p>
      <MessageInput
        onSendMessage={chat.send}
        onTyping={chat.setTyping}
        disabled={chat.error?.code === "not_found"}
      />
    </div>
  );
}
