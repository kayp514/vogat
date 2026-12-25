import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { auth, getCurrentOrg, users, contacts, transaction } = vi.hoisted(() => ({
  auth: vi.fn(),
  getCurrentOrg: vi.fn(),
  users: { findFirst: vi.fn() },
  contacts: { findMany: vi.fn(), findFirst: vi.fn(), updateMany: vi.fn(), delete: vi.fn() },
  transaction: vi.fn(),
}));
vi.mock("@tern-secure/nextjs/server", () => ({ auth }));
vi.mock("@/lib/org", () => ({ getCurrentOrg }));
vi.mock("@vogat/db", () => ({
  default: { pbx_users: users, pbx_contacts: contacts, $transaction: transaction },
}));

import { deleteSharedContact, saveSharedContact } from "@/app/(shell)/admin/contacts/actions";
import { deletePersonalContact, savePersonalContact } from "@/app/(shell)/contacts/actions";
import { GET } from "@/app/api/address-book/route";

const ID = "00000000-0000-4000-8000-00000000000a";
const input = { givenName: "Zoe", familyName: "", phones: [{ type: "work", number: "101" }], emails: [] };
const get = (query: string) => GET(new NextRequest(`https://acme.example/api/address-book?${query}`));

beforeEach(() => {
  vi.resetAllMocks();
  auth.mockResolvedValue({ userId: "ann" });
  getCurrentOrg.mockResolvedValue({ id: "org-1" });
  users.findFirst.mockResolvedValue({ id: BigInt(7), userType: "member" });
  contacts.findMany.mockResolvedValue([]);
  contacts.findFirst.mockResolvedValue(null);
  contacts.updateMany.mockResolvedValue({ count: 0 });
  transaction.mockImplementation((run) => run({ pbx_contacts: contacts }));
});

describe("GET /api/address-book", () => {
  it.each([
    ["personal", BigInt(7)],
    ["shared", null],
  ])("reads %s contacts of this organization only", async (scope, owner) => {
    expect((await get(`scope=${scope}`)).status).toBe(200);
    expect(contacts.findMany.mock.calls[0][0].where).toEqual({
      domain_id_id: "org-1",
      user_id_id: owner,
      enabled: "true",
    });
  });

  it("matches a number in E.164, however it is typed", async () => {
    await get(`scope=shared&q=${encodeURIComponent("(514) 555-0100")}`);
    expect(contacts.findMany.mock.calls[0][0].where.OR).toContainEqual({
      pbx_contacts_tel: { some: { number: { contains: "+15145550100" } } },
    });
  });

  it("refuses anyone who is not an active member", async () => {
    users.findFirst.mockResolvedValue(null);
    expect((await get("scope=shared")).status).toBe(403);
    auth.mockResolvedValue({ userId: null });
    expect((await get("scope=shared")).status).toBe(403);
    expect(contacts.findMany).not.toHaveBeenCalled();
  });

  it("refuses an unknown scope or cursor", async () => {
    expect((await get("scope=all")).status).toBe(400);
    expect((await get("scope=shared&cursor=x")).status).toBe(400);
  });
});

describe("contact actions", () => {
  it.each([
    ["personal", savePersonalContact, deletePersonalContact, BigInt(7)],
    ["shared", saveSharedContact, deleteSharedContact, null],
  ])("changes a %s contact only for its owner", async (_, save, remove, owner) => {
    const where = { id: ID, domain_id_id: "org-1", user_id_id: owner };
    expect(await save(ID, input)).toMatchObject({ ok: false });
    expect(contacts.updateMany.mock.calls[0][0].where).toEqual(where);
    await remove(ID);
    expect(contacts.findFirst.mock.calls[0][0].where).toEqual(where);
    expect(contacts.delete).not.toHaveBeenCalled();
  });

  it("keeps a guest away from the shared directory", async () => {
    users.findFirst.mockResolvedValue({ id: BigInt(8), userType: "guest" });
    expect(await saveSharedContact(null, input)).toMatchObject({ ok: false });
    expect(await deleteSharedContact(ID)).toBe(false);
    expect(transaction).not.toHaveBeenCalled();
  });
});
