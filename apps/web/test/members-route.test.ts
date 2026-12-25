import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, getCurrentOrg, findUnique, findMany, getUsers, authForTenant } = vi.hoisted(() => ({
  auth: vi.fn(),
  getCurrentOrg: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  getUsers: vi.fn(),
  authForTenant: vi.fn(),
}));
vi.mock("@tern-secure/nextjs/server", () => ({ auth }));
vi.mock("@tern-secure/backend/admin", () => ({ TernSecureTenantManager: { authForTenant } }));
vi.mock("@/lib/org", () => ({ getCurrentOrg }));
vi.mock("@vogat/db", () => ({ default: { pbx_users: { findUnique, findMany } } }));

import { GET } from "@/app/api/members/route";

const row = (uid: string, userType = "member", homeTenantId: string | null = null) => ({
  firebaseUid: uid,
  email: `${uid}@acme.example`,
  userType,
  homeTenantId,
});

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.mockResolvedValue({ userId: "ann" });
  getCurrentOrg.mockResolvedValue({ id: "org-1", firebaseTenantId: "tenant-1" });
  findUnique.mockResolvedValue({ status: "active" });
  findMany.mockResolvedValue([row("bob"), row("ann")]);
  authForTenant.mockReturnValue({ getUsers });
  getUsers.mockImplementation(async (ids: { uid: string }[]) => ({
    users: ids.map(({ uid }) => ({ uid, displayName: `Name ${uid}`, photoURL: `https://img.example/${uid}` })),
  }));
});

describe("GET /api/members", () => {
  it("lists the active members of the organization, sorted by name", async () => {
    const response = await GET();
    expect(await response.json()).toEqual({
      members: ["ann", "bob"].map((uid) => ({
        uid,
        name: `Name ${uid}`,
        email: `${uid}@acme.example`,
        avatar: `https://img.example/${uid}`,
      })),
    });
    expect(findMany.mock.calls[0][0].where).toEqual({
      domainId: "org-1",
      status: "active",
      firebaseUid: { not: null },
    });
  });

  it("refuses a signed-out user", async () => {
    auth.mockResolvedValue({ userId: null });
    expect((await GET()).status).toBe(401);
    expect(findMany).not.toHaveBeenCalled();
  });

  it.each([null, { status: "disabled" }])("refuses someone who is not an active member (%o)", async (member) => {
    findUnique.mockResolvedValue(member);
    expect((await GET()).status).toBe(403);
    expect(findMany).not.toHaveBeenCalled();
  });

  it("refuses on a host without an organization", async () => {
    getCurrentOrg.mockResolvedValue(null);
    expect((await GET()).status).toBe(403);
  });

  it("looks up at most 100 users at a time", async () => {
    findMany.mockResolvedValue(Array.from({ length: 250 }, (_, index) => row(`u${index}`)));
    const { members } = await (await GET()).json();
    expect(getUsers.mock.calls.map(([ids]) => ids.length)).toEqual([100, 100, 50]);
    expect(members).toHaveLength(250);
  });

  it("looks up a guest in their home tenant, and a member always in the organization's", async () => {
    findMany.mockResolvedValue([row("ann", "member", "default"), row("gus", "guest", "tenant-2")]);
    await GET();
    expect(authForTenant.mock.calls).toEqual([["tenant-1"], ["tenant-2"]]);
  });

  it("shows the email when Firebase fails or has no name", async () => {
    getUsers.mockRejectedValue(new Error("down"));
    const { members } = await (await GET()).json();
    expect(members[0]).toEqual({ uid: "ann", name: "ann@acme.example", email: "ann@acme.example" });
  });
});
