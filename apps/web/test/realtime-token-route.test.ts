import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, getCurrentOrg, findUnique, fetchMock } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_SOCKET_URL = "https://rt.example";
  process.env.TERNSECURE_REALTIME_SECRET = "app-secret";
  return { auth: vi.fn(), getCurrentOrg: vi.fn(), findUnique: vi.fn(), fetchMock: vi.fn() };
});
vi.mock("@tern-secure/nextjs/server", () => ({ auth }));
vi.mock("@/lib/org", () => ({ getCurrentOrg }));
vi.mock("@vogat/db", () => ({ default: { pbx_users: { findUnique } } }));

import { POST } from "@/app/api/ternsecure-realtime/token/route";

const issued = { token: "t1", expiresAt: "2026-12-24T10:15:00.000Z" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  auth.mockResolvedValue({
    userId: "user-1",
    sessionClaims: { name: "Ann Lee", picture: "https://img.example/ann.png", email: "ann@acme.example" },
  });
  getCurrentOrg.mockResolvedValue({ id: "org-1", firebaseTenantId: "tenant-1" });
  findUnique.mockResolvedValue({ status: "active" });
  fetchMock.mockImplementation(async () => Response.json(issued));
});

describe("POST /api/ternsecure-realtime/token", () => {
  it("gives an active member a token for the organization's tenant", async () => {
    const response = await POST();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(issued);
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { domainId_firebaseUid: { domainId: "org-1", firebaseUid: "user-1" } } }),
    );
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toBe("https://rt.example/v1/tokens");
    expect(init.headers.Authorization).toBe("Bearer app-secret");
    expect(JSON.parse(init.body)).toEqual({
      userId: "user-1",
      tenantId: "tenant-1",
      profile: { name: "Ann Lee", avatar: "https://img.example/ann.png" },
    });
  });

  it("uses the start of the email when the session has no name or photo", async () => {
    auth.mockResolvedValue({ userId: "user-1", sessionClaims: { email: "ann@acme.example" } });
    expect((await POST()).status).toBe(200);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).profile).toEqual({ name: "ann" });
  });

  it("answers 401 when signed out, without a database lookup", async () => {
    auth.mockResolvedValue({ userId: null });
    expect((await POST()).status).toBe(401);
    expect(findUnique).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["no row in this organization", () => findUnique.mockResolvedValue(null)],
    ["an invited row", () => findUnique.mockResolvedValue({ status: "invited" })],
    ["a host without an organization", () => getCurrentOrg.mockResolvedValue(null)],
  ])("answers 403 for %s", async (_name, arrange) => {
    arrange();
    expect((await POST()).status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers 503 when the membership lookup fails", async () => {
    findUnique.mockRejectedValue(new Error("db.internal unreachable"));
    const response = await POST();
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain("db.internal");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
