/**
 * Temporary: the old chat types, and a `useChat` that does nothing, so that the
 * chat screens keep building while chat is off. VGT-100 connects them to
 * `useRooms`, `useRoom` and `useCreateRoom`, and deletes this file.
 */
import type { User } from "@/lib/calls-chat/user";

export type MessageStatus = "pending" | "delivered" | "sent" | "received" | "error";

export interface ChatMessage {
  messageId: string;
  roomId: string;
  message: string;
  fromId: string;
  toId: string;
  timestamp: string;
  metaData?: Partial<User>;
  toData?: Partial<User>;
}

interface LegacyChat {
  selectedUser: User | null;
  setSelectedUser: (user: User | null) => void;
  isTyping: Record<string, boolean>;
  setTypingStatus: (isTyping: boolean, recipientId: string) => void;
  sendMessage: (content: string, recipientId: string, recipient?: unknown) => Promise<string>;
  getLastMessage: (userId: string) => ChatMessage | undefined;
  subscribeToMessages: (callback: (message: ChatMessage) => void) => () => void;
  subscribeToMessageStatus: (callback: (messageId: string, status: string) => void) => () => void;
}

const legacyChat: LegacyChat = {
  selectedUser: null,
  setSelectedUser: () => {},
  isTyping: {},
  setTypingStatus: () => {},
  sendMessage: () => Promise.reject(new Error("Chat is not available yet.")),
  getLastMessage: () => undefined,
  subscribeToMessages: () => () => {},
  subscribeToMessageStatus: () => () => {},
};

export const useChat = () => legacyChat;
