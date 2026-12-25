import { ChatError, type Member, type Message, type MyRoom } from "@tern-secure/chat/nextjs";
import type { DirectoryMember } from "@/lib/calls-chat/directory";

export type Directory = ReadonlyMap<string, DirectoryMember>;

export interface Person {
  uid: string;
  name: string;
  email?: string;
  avatar?: string;
}

/**
 * A chat participant's name and photo. The room has them once the person has
 * opened Vogat; until then they come from the member directory (VGT-99).
 */
export function personOf(uid: string, room: MyRoom | null, directory: Directory): Person {
  const member = room?.members.find(({ userId }) => userId === uid);
  const entry = directory.get(uid);
  return {
    uid,
    name: member?.name || entry?.name || "Unknown member",
    email: entry?.email,
    avatar: member?.avatar || entry?.avatar,
  };
}

export const currentMembers = (room: MyRoom): Member[] => room.members.filter(({ leftAt }) => !leftAt);

export interface RoomView {
  title: string;
  avatar?: string;
  /** The other person of a direct room. Null for a group. */
  person: Person | null;
}

/** How a room looks to the signed-in user. */
export function describeRoom(room: MyRoom, myId: string, directory: Directory): RoomView {
  if (room.type === "direct") {
    const other = room.members.find(({ userId }) => userId !== myId);
    const person = other ? personOf(other.userId, room, directory) : null;
    return { title: person?.name ?? "Unknown member", avatar: person?.avatar, person };
  }
  const names = currentMembers(room)
    .filter(({ userId }) => userId !== myId)
    .map(({ userId }) => personOf(userId, room, directory).name);
  return { title: room.title || names.join(", ") || "Empty group", person: null };
}

export type MessageStatus = "sent" | "delivered" | "read";

/** The status of the signed-in user's own message: `read` when every other member has read it. */
export function statusOf(message: Message, room: MyRoom | null, myId: string): MessageStatus {
  const others = room ? currentMembers(room).filter(({ userId }) => userId !== myId) : [];
  if (others.length === 0) return "sent";
  const reached = (time: string | null) => time !== null && time >= message.createdAt;
  if (others.every(({ lastReadAt }) => reached(lastReadAt))) return "read";
  if (others.every((member) => reached(member.lastDeliveredAt) || reached(member.lastReadAt))) return "delivered";
  return "sent";
}

/** What went wrong and what to do, for a toast. */
export function chatErrorMessage(error: unknown): string {
  switch (error instanceof ChatError ? error.code : null) {
    case "not_connected":
    case "timeout":
      return "The connection was interrupted. Check whether the change was made before you try again.";
    case "rate_limited":
      return "Too many requests. Wait a minute, then try again.";
    case "forbidden":
      return "You don’t have permission to do this.";
    case "not_found":
      return "This conversation is no longer available to you.";
    case "invalid_request":
      return "The server didn’t accept this. Check what you entered, then try again.";
    default:
      return "Something went wrong. Try again in a moment.";
  }
}
