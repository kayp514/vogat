import { describe, expect, it } from "vitest";
import type { Member, Message, MyRoom } from "@tern-secure/chat/nextjs";
import { describeRoom, personOf, statusOf } from "@/lib/calls-chat/rooms";

const member = (userId: string, change: Partial<Member> = {}): Member => ({
  userId,
  kind: "user",
  role: "member",
  externalRef: null,
  joinedAt: "2026-12-01T00:00:00.000Z",
  leftAt: null,
  lastReadAt: null,
  lastDeliveredAt: null,
  ...change,
});
const room = (type: MyRoom["type"], members: Member[], title: string | null = null): MyRoom => ({
  id: "r1",
  type,
  channel: "internal",
  title,
  metadata: null,
  createdBy: null,
  createdAt: "2026-12-01T00:00:00.000Z",
  lastMessageAt: null,
  members,
  favorite: false,
  unreadCount: 0,
  lastMessage: null,
});
const directory = new Map([["bob", { uid: "bob", name: "Bob Directory", email: "bob@acme.example" }]]);
const message: Message = {
  id: "m1",
  roomId: "r1",
  senderId: "ann",
  kind: "text",
  body: "hi",
  metadata: null,
  createdAt: "2026-12-02T10:00:00.000Z",
  editedAt: null,
  deletedAt: null,
};
const before = "2026-12-02T09:00:00.000Z";
const after = "2026-12-02T11:00:00.000Z";

describe("names", () => {
  it("uses the room, then the directory, then a placeholder", () => {
    expect(personOf("bob", room("direct", [member("bob", { name: "Bob Room" })]), directory).name).toBe("Bob Room");
    expect(personOf("bob", room("direct", [member("bob")]), directory).name).toBe("Bob Directory");
    expect(personOf("eve", null, directory).name).toBe("Unknown member");
  });

  it("titles a direct room by the other person, and a group by its title or current members", () => {
    expect(describeRoom(room("direct", [member("ann"), member("bob")]), "ann", directory).title).toBe("Bob Directory");
    const members = [member("ann"), member("bob"), member("cat", { name: "Cat", leftAt: after })];
    expect(describeRoom(room("group", members, "Sales"), "ann", directory).title).toBe("Sales");
    expect(describeRoom(room("group", members), "ann", directory).title).toBe("Bob Directory");
    expect(describeRoom(room("group", [member("ann")]), "ann", directory).title).toBe("Empty group");
  });
});

describe("statusOf", () => {
  const status = (...others: Member[]) => statusOf(message, room("group", [member("ann"), ...others]), "ann");

  it("needs every current member", () => {
    expect(status(member("bob", { lastReadAt: after }), member("cat", { lastReadAt: before }))).toBe("sent");
    expect(status(member("bob", { lastReadAt: after }), member("cat", { lastDeliveredAt: after }))).toBe("delivered");
    expect(status(member("bob", { lastReadAt: after }), member("cat", { leftAt: before }))).toBe("read");
  });

  it("is sent when nobody else is in the room", () => {
    expect(status()).toBe("sent");
    expect(statusOf(message, null, "ann")).toBe("sent");
  });
});
