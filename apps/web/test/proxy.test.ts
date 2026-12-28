import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { decodeOrg } from "@/lib/org-header";

const { protect, domainFindUnique, userFindUnique } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_ROOT_DOMAIN = "app.example";
  // Each test sets its own rows, so nothing may stay cached between them.
  process.env.ORG_ACCESS_CACHE_SECONDS = "0";
  return { protect: vi.fn(), domainFindUnique: vi.fn(), userFindUnique: vi.fn() };
});
vi.mock("@tern-secure/nextjs/server", async (importActual) => ({
  createRouteMatcher: (await importActual<typeof import("@tern-secure/nextjs/server")>())
    .createRouteMatcher,
  ternSecureProxy: (handler: (auth: unknown, request: NextRequest) => unknown) =>
    (request: NextRequest) => handler({ protect }, request),
}));
vi.mock("@vogat/db", () => ({
  default: {
    pbx_domains: { findUnique: domainFindUnique },
    pbx_users: { findUnique: userFindUnique },
  },
}));

import proxy from "@/proxy";

const org = { id: "org-1", name: "a.sip", portalName: "acme", firebaseTenantId: "t-1", disabled: false };

const send = (path: string, init: { method?: string; headers?: Record<string, string> } = {}, host = "acme.app.example") =>
  (proxy as unknown as (request: NextRequest) => Promise<Response>)(
    new NextRequest(`https://${host}${path}`, { ...init, headers: { host, ...init.headers } }),
  );

const passes = (response: Response) => response.headers.get("x-middleware-next") === "1";
const rewrittenTo = (response: Response) => response.headers.get("x-middleware-rewrite");

beforeEach(() => {
  vi.resetAllMocks();
  protect.mockResolvedValue({ userId: "ann" });
  domainFindUnique.mockResolvedValue(org);
  userFindUnique.mockResolvedValue(null);
});

describe("proxy access check", () => {
  it("lets an active member or guest through, with the organization header", async () => {
    userFindUnique.mockResolvedValue({ status: "active" });
    const response = await send("/admin");
    expect(passes(response)).toBe(true);
    expect(decodeOrg(response.headers.get("x-middleware-request-x-vgt-org"))).toEqual(org);
    expect(userFindUnique.mock.calls[0][0].where).toEqual({
      domainId_firebaseUid: { domainId: "org-1", firebaseUid: "ann" },
    });
  });

  it("shows the no-access page to a user without access, without a redirect", async () => {
    const response = await send("/admin/users?tab=1");
    expect(response.status).toBe(403);
    expect(rewrittenTo(response)).toBe("https://acme.app.example/no-access");
    expect(response.headers.get("location")).toBeNull();
  });

  it("refuses a user whose row is not active", async () => {
    userFindUnique.mockResolvedValue({ status: "disabled" });
    expect((await send("/")).status).toBe(403);
  });

  it.each([
    ["an API call", "/api/members", {}],
    ["a server action", "/admin/users", { method: "POST", headers: { "next-action": "abc" } }],
    ["a server action on the no-access page", "/no-access", { method: "POST", headers: { "next-action": "abc" } }],
  ])("refuses %s with JSON and no rewrite", async (_, path, init) => {
    const response = await send(path, init);
    expect(response.status).toBe(403);
    expect(rewrittenTo(response)).toBeNull();
    expect(await response.json()).toEqual({ error: "You do not have access to this organization" });
  });

  it.each([["unknown", null], ["disabled", { ...org, disabled: true }]])(
    "answers not found for an organization that is %s",
    async (_, row) => {
      domainFindUnique.mockResolvedValue(row);
      await expect(send("/")).rejects.toThrow("NEXT_HTTP_ERROR_FALLBACK;404");
      expect(protect).not.toHaveBeenCalled();
    },
  );

  it("checks the session before the access", async () => {
    protect.mockRejectedValue(new Error("redirect to sign-in"));
    await expect(send("/")).rejects.toThrow("redirect to sign-in");
    expect(userFindUnique).not.toHaveBeenCalled();
  });

  it("fails when the database does", async () => {
    userFindUnique.mockRejectedValue(new Error("down"));
    await expect(send("/")).rejects.toThrow("down");
  });

  it.each([
    ["/accept-invite", 1],
    ["/api/v1/xmlhandler/directory", 1],
    ["/api/v1/httpapihandler", 1],
    ["/api/auth/sign-out", 0],
    ["/api/ternsecure-realtime/token", 0],
  ])("does not check the access on %s", async (path, sessionChecks) => {
    expect(passes(await send(path))).toBe(true);
    expect(userFindUnique).not.toHaveBeenCalled();
    expect(protect).toHaveBeenCalledTimes(sessionChecks);
  });

  it("does not check the access on the root host, which has no organization", async () => {
    expect(passes(await send("/onboarding", {}, "app.example"))).toBe(true);
    expect(userFindUnique).not.toHaveBeenCalled();
  });
});
