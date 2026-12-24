/**
 * The objects of the realtime server's chat API. Contract:
 * https://github.com/TernSecure/realtime-server/blob/main/docs/chat-api.md
 *
 * Times are ISO 8601 strings in UTC.
 */
export interface Member {
  userId: string
  /** `external`: someone who can't sign in, such as a phone number. */
  kind: 'user' | 'external'
  role: 'owner' | 'member'
  name?: string
  avatar?: string
  externalRef: string | null
  joinedAt: string
  /** Not null: no longer a member. */
  leftAt: string | null
  /** They have read every message up to this time. */
  lastReadAt: string | null
  lastDeliveredAt: string | null
}

export interface Room {
  id: string
  type: 'direct' | 'group'
  /** `internal` unless the app's backend chose another name, such as `sms`. */
  channel: string
  title: string | null
  metadata: Record<string, unknown> | null
  createdBy: string | null
  createdAt: string
  lastMessageAt: string | null
  /** Includes people who left, so that their old messages can show a name. */
  members: Member[]
}

/** A room as the signed-in user sees it. */
export interface MyRoom extends Room {
  favorite: boolean
  unreadCount: number
  lastMessage: Message | null
}

export interface Message {
  id: string
  roomId: string
  /** Null for a system message. */
  senderId: string | null
  /** `file` is reserved: files can't be sent yet. */
  kind: 'text' | 'file' | 'system'
  /** Empty when the message was deleted. */
  body: string
  metadata: Record<string, unknown> | null
  createdAt: string
  editedAt: string | null
  deletedAt: string | null
}

export type ServerErrorCode = 'invalid_request' | 'not_found' | 'forbidden' | 'rate_limited' | 'server_error'

/**
 * `not_connected`: the request was not sent, or the connection dropped before the reply.
 * `timeout`: no reply came. After either, the server may still have done it.
 */
export type ChatErrorCode = ServerErrorCode | 'not_connected' | 'timeout'

/** A message of this user that the server has not confirmed yet. */
export interface PendingMessage {
  clientMessageId: string
  roomId: string
  body: string
  createdAt: string
  /** `sending` also while waiting for the connection. `failed`: call `retry` or `discard`. */
  status: 'sending' | 'failed'
  error: ChatErrorCode | null
}

export type LoadStatus = 'loading' | 'ready' | 'error'

/** The requests of the contract that have a reply: payload and `data`. */
export interface ChatRequests {
  'room:open': [{ userId: string }, { room: MyRoom }]
  'room:create': [{ userIds: string[]; title?: string }, { room: MyRoom }]
  'room:list': [{ limit?: number; cursor?: string }, { rooms: MyRoom[]; nextCursor: string | null }]
  'room:add': [{ roomId: string; userIds: string[] }, { room: MyRoom }]
  'room:remove': [{ roomId: string; userId: string }, { room: MyRoom }]
  'room:leave': [{ roomId: string }, object]
  'room:favorite': [{ roomId: string; favorite: boolean }, object]
  'room:read': [{ roomId: string; messageId: string }, { unreadCount: number }]
  'room:delivered': [{ roomId: string; messageId: string }, object]
  'message:list': [
    { roomId: string; limit?: number; before?: string; after?: string },
    { messages: Message[]; hasMore: boolean },
  ]
  'message:send': [{ roomId: string; body: string; clientMessageId?: string }, { message: Message }]
  'message:edit': [{ messageId: string; body: string }, { message: Message }]
  'message:delete': [{ messageId: string }, { message: Message }]
}
