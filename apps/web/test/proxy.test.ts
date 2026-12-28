import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { decodeOrg } from "@/lib/org-header";

const { auth, protect, domainFindUnique, userFindUnique } = vi.hoisted(() => {
  process.env.NEXT_PUBLIC_ROOT_DOMAIN = "app.example";
  // Each test sets its own rows, so nothing may stay cached between them.
  process.env.ORG_ACCESS_CACHE_SECONDS = "0";
  return { auth: vi.fn(), protect: vi.fn(), domainFindUnique: vi.fn(), userFindUnique: vi.fn() };
});
vi.mock("@tern-secure/nextjs/server", async (importActual) => ({
  createRouteMatcher: (await importActual<typeof import("@tern-secure/nextjs/server")>())
    .createRouteMatcher,
  ternSecureProxy: (handler: (auth: unknown, request: NextRequest) => unknown) =>
    (request: NextRequest) => handler(Object.assign(auth, { protect }), request),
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
  auth.mockResolvedValue({ userId: "ann" });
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

describe("proxy answer to a refused server action", () => {
  const action = { method: "POST", headers: { "next-action": "abc" } };

  it("reloads the page when there is no session, so that the page request goes to sign-in", async () => {
    auth.mockResolvedValue({ userId: null });
    const response = await send("/admin/users?tab=a;b", action);
    expect(response.status).toBe(401);
    expect(response.headers.get("x-action-redirect")).toBe("/admin/users?tab=a%3Bb;replace");
    // The browser shows the text only for exactly this content type.
    expect(response.headers.get("content-type")).toBe("text/plain");
    expect(await response.text()).toBe("Your session has ended. Sign in again.");
    expect(rewrittenTo(response)).toBeNull();
    expect(protect).not.toHaveBeenCalled();
  });

  it.each([
    ["unknown", null, "acme.app.example"],
    ["disabled", { ...org, disabled: true }, "acme.app.example"],
    ["not an organization host", null, "other.example"],
  ])("answers 404 without a rewrite when the organization is %s", async (_, row, host) => {
    domainFindUnique.mockResolvedValue(row);
    const response = await send("/admin", action, host);
    expect(response.status).toBe(404);
    expect(response.headers.get("x-action-redirect")).toBe("/admin;replace");
    expect(rewrittenTo(response)).toBeNull();
  });

  it("lets the action of a signed-in member through", async () => {
    userFindUnique.mockResolvedValue({ status: "active" });
    expect(passes(await send("/admin", action))).toBe(true);
  });

  it("still sends a signed-out page request to protect", async () => {
    auth.mockResolvedValue({ userId: null });
    protect.mockRejectedValue(new Error("redirect to sign-in"));
    await expect(send("/admin")).rejects.toThrow("redirect to sign-in");
  });
});
