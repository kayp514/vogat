import type { Member, Message, MyRoom, Room } from './types'

/** The server's times all have the same format, so they compare as text. */
export const isAfter = (time: string | null | undefined, other: string | null | undefined) =>
  !!time && (!other || time > other)

export const latest = (a: string | null, b: string | null) => (isAfter(a, b) ? a : b)

/** The newer version of one message: events can arrive in the wrong order. */
export function newerMessage(known: Message | null | undefined, incoming: Message): Message {
  if (!known) return incoming
  if (known.deletedAt && !incoming.deletedAt) return known
  if (!incoming.deletedAt && isAfter(known.editedAt, incoming.editedAt)) return known
  return incoming
}

/** Adds and updates messages: sorted by `createdAt`, one per `id`. */
export function mergeMessages(known: Message[], incoming: Message[]): Message[] {
  const byId = new Map(known.map((message) => [message.id, message]))
  for (const message of incoming) byId.set(message.id, newerMessage(byId.get(message.id), message))
  return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))
}

/** Applies a receipt. Receipts only move forward. */
export function applyReceipt(
  members: Member[],
  receipt: { userId: string; lastReadAt: string | null; lastDeliveredAt: string | null }
): Member[] {
  return members.map((member) =>
    member.userId === receipt.userId
      ? {
          ...member,
          lastReadAt: latest(member.lastReadAt, receipt.lastReadAt),
          lastDeliveredAt: latest(member.lastDeliveredAt, receipt.lastDeliveredAt),
        }
      : member
  )
}

/** `room:updated` has no `favorite`, `unreadCount` and `lastMessage`: the known ones stay. */
export function mergeRoom(known: MyRoom, incoming: Room): MyRoom {
  return {
    ...known,
    ...incoming,
    lastMessageAt: latest(known.lastMessageAt, incoming.lastMessageAt),
    members: known.members.reduce(applyReceipt, incoming.members),
    favorite: known.favorite,
    unreadCount: known.unreadCount,
    lastMessage: known.lastMessage,
  }
}

/** Latest activity first, like `room:list`. */
export function sortRooms(rooms: Iterable<MyRoom>): MyRoom[] {
  const activity = (room: MyRoom) => room.lastMessageAt ?? room.createdAt
  return [...rooms].sort((a, b) => {
    const [x, y] = [activity(a), activity(b)]
    if (x !== y) return x < y ? 1 : -1
    return a.id < b.id ? 1 : -1
  })
}
