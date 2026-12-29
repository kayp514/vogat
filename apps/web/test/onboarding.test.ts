import { beforeEach, describe, expect, it, vi } from "vitest";

const { auth, db, publish, pool, tenants, tenant, cookieStore } = vi.hoisted(() => ({
  auth: vi.fn(),
  pool: { getUser: vi.fn(), deleteUser: vi.fn() },
  tenants: { createTenant: vi.fn(), deleteTenant: vi.fn(), authForTenant: vi.fn() },
  tenant: {
    importUsers: vi.fn(),
    updateUser: vi.fn(),
    createCustomToken: vi.fn(),
    verifyIdToken: vi.fn(),
  },
  cookieStore: { set: vi.fn() },
  publish: vi.fn(),
  db: {
    pbx_users: { findFirst: vi.fn(), create: vi.fn() },
    pbx_domains: { findFirst: vi.fn(), create: vi.fn() },
    auth_group: { findUnique: vi.fn() },
    subscription: { create: vi.fn() },
    $transaction: vi.fn(),
  },
}));
vi.mock("@tern-secure/nextjs/server", () => ({ auth }));
vi.mock("@tern-secure/nextjs/admin", () => ({}));
vi.mock("@/lib/org", () => ({ getCurrentOrg: vi.fn() }));
vi.mock("@/utils/RestPubSub", () => ({ publishSwitchProvisioning: publish }));
vi.mock("@tern-secure/backend/admin", () => ({
  adminTernSecureAuth: pool,
  TernSecureTenantManager: tenants,
}));
vi.mock("next/server", () => ({ after: (run: () => unknown) => run() }));
vi.mock("next/headers", () => ({ cookies: async () => cookieStore }));
vi.mock("@vogat/db", () => ({ default: db }));

import { completeOnboarding } from "@/app/actions";
import { labelFromName } from "@/lib/org-label";
import { tenantDisplayName } from "@/lib/tenant-name";

const input = { companyName: "Acme Inc", domain: "acme", password: "a new password" };

beforeEach(() => {
  vi.resetAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
  auth.mockResolvedValue({ userId: "ann" });
  pool.getUser.mockResolvedValue({
    uid: "ann",
    email: "ann@acme.example",
    emailVerified: true,
    displayName: "Ann",
    providerData: [
      { providerId: "password", uid: "ann@acme.example" },
      { providerId: "google.com", uid: "g-1", email: "ann@acme.example" },
    ],
  });
  tenants.createTenant.mockResolvedValue({ tenantId: "acme-x1" });
  tenants.authForTenant.mockReturnValue(tenant);
  tenant.importUsers.mockResolvedValue({ failureCount: 0, errors: [] });
  tenant.createCustomToken.mockResolvedValue("one-time");
  tenant.verifyIdToken.mockResolvedValue({ auth_time: 123 });
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ idToken: "id", refreshToken: "refresh" })));
  db.pbx_users.findFirst.mockResolvedValue(null);
  db.pbx_domains.findFirst.mockResolvedValue(null);
  db.pbx_domains.create.mockResolvedValue({ id: "org-1", name: "acme.sip" });
  db.auth_group.findUnique.mockResolvedValue({ id: 7 });
  db.$transaction.mockImplementation((run: (tx: typeof db) => unknown) => run(db));
});

describe("completeOnboarding", () => {
  it("makes the user of the session the admin, whatever the browser sends", async () => {
    const forged = { ...input, uid: "bob", email: "bob@evil.example", tenantId: "other" };
    expect(await completeOnboarding(forged)).toMatchObject({ success: true, portalName: "acme" });
    expect(db.pbx_users.create.mock.calls[0][0].data).toMatchObject({
      firebaseUid: "ann",
      email: "ann@acme.example",
      userType: "member",
      groupId: 7,
    });
    expect(db.pbx_users.create.mock.calls[0][0].data.homeTenantId).toBe("acme-x1");
    expect(db.pbx_domains.create.mock.calls[0][0].data.firebaseTenantId).toBe("acme-x1");
  });

  it("refuses a signed-out user", async () => {
    auth.mockResolvedValue({ userId: null, });
    expect(await completeOnboarding(input)).toMatchObject({ success: false, error: { code: 401 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("refuses a user who already belongs to an organization", async () => {
    db.pbx_users.findFirst.mockResolvedValue({ id: BigInt(1) });
    expect(await completeOnboarding(input)).toMatchObject({ success: false, error: { code: 409 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("writes nothing when the admin role is missing", async () => {
    db.auth_group.findUnique.mockResolvedValue(null);
    expect(await completeOnboarding(input)).toMatchObject({ success: false, error: { code: 500 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it.each([" a ", "a".repeat(101), undefined])("refuses the company name %j", async (companyName) => {
    const forged = { ...input, companyName: companyName as string };
    expect(await completeOnboarding(forged)).toMatchObject({ success: false, error: { code: 400 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
  });

  it("keeps the organization when provisioning cannot be started", async () => {
    publish.mockRejectedValue(new Error("no"));
    expect(await completeOnboarding(input)).toMatchObject({ success: true });
    expect(publish).toHaveBeenCalledWith({ domainId: "org-1", slug: "acme", tenantId: "acme-x1" });
  });

  it("refuses a short password and an account without an email", async () => {
    expect(await completeOnboarding({ ...input, password: "short" })).toMatchObject({
      success: false,
      error: { code: 400 },
    });
    pool.getUser.mockResolvedValue({ uid: "ann", providerData: [] });
    expect(await completeOnboarding(input)).toMatchObject({ success: false, error: { code: 403 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
  });

  it("refuses an account whose email is not confirmed", async () => {
    pool.getUser.mockResolvedValue({
      uid: "ann",
      email: "ann@acme.example",
      emailVerified: false,
      providerData: [],
    });
    expect(await completeOnboarding(input)).toMatchObject({ success: false, error: { code: 403 } });
    expect(tenants.createTenant).not.toHaveBeenCalled();
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it("moves the account in the safe order", async () => {
    await completeOnboarding(input);
    expect(tenant.importUsers).toHaveBeenCalledWith([
      expect.objectContaining({
        uid: "ann",
        email: "ann@acme.example",
        emailVerified: true,
        providerData: [expect.objectContaining({ providerId: "google.com", uid: "g-1" })],
      }),
    ]);
    expect(tenant.updateUser).toHaveBeenCalledWith("ann", { password: "a new password" });
    const order = [
      tenants.createTenant,
      tenant.importUsers,
      tenant.updateUser,
      db.$transaction,
      tenant.createCustomToken,
      cookieStore.set,
      pool.deleteUser,
    ].map((step) => step.mock.invocationCallOrder[0]);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(tenants.deleteTenant).not.toHaveBeenCalled();
  });

  it("signs in to the new tenant on every organization host", async () => {
    await completeOnboarding(input);
    const [, request] = vi.mocked(fetch).mock.calls[0];
    expect(JSON.parse(String(request?.body))).toMatchObject({ token: "one-time", tenantId: "acme-x1" });
    expect(cookieStore.set.mock.calls.map(([name, value]) => [name, value])).toEqual([
      ["__dev_TernSecure_[DEFAULT]", "id"],
      ["__dev_TernSecureID_[DEFAULT]", "refresh"],
      ["tern_aut", "123"],
    ]);
    for (const [, , options] of cookieStore.set.mock.calls) {
      expect(options).toMatchObject({ domain: ".app.ternsecure.com", path: "/", sameSite: "strict" });
    }
  });

  it.each([
    ["the import is refused", () => tenant.importUsers.mockResolvedValue({ failureCount: 1, errors: [{ error: new Error("no") }] })],
    ["the password is refused", () => tenant.updateUser.mockRejectedValue(new Error("no"))],
    ["the database write fails", () => db.$transaction.mockRejectedValue(new Error("no"))],
  ])("deletes the tenant and keeps the default account when %s", async (_, fail) => {
    fail();
    expect(await completeOnboarding(input)).toMatchObject({ success: false });
    expect(tenants.deleteTenant).toHaveBeenCalledWith("acme-x1");
    expect(pool.deleteUser).not.toHaveBeenCalled();
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("keeps the organization and the default account when the new session fails", async () => {
    vi.mocked(fetch).mockResolvedValue(Response.json({ error: { message: "no" } }, { status: 400 }));
    expect(await completeOnboarding(input)).toMatchObject({ success: true });
    expect(tenants.deleteTenant).not.toHaveBeenCalled();
    expect(pool.deleteUser).not.toHaveBeenCalled();
  });
});

describe("labelFromName", () => {
  it.each([
    ["Acme Inc.", "acme-inc"],
    ["  Smith & Co", "smith-co"],
    ["!!", ""],
    [`${"a".repeat(62)} b`, "a".repeat(62)],
  ])("turns %s into %s", (name, expected) => {
    expect(labelFromName(name)).toBe(expected);
  });
});

describe("tenantDisplayName", () => {
  it.each([
    ["acme", "acme"],
    ["abc", "org-abc"],
    ["3cx-reseller", "org-3cx-reseller"],
    ["a-very-long-company-name", "a-very-long-company"],
    ["a".repeat(63), "a".repeat(20)],
  ])("turns %s into %s", (label, expected) => {
    const name = tenantDisplayName(label);
    expect(name).toBe(expected);
    expect(name).toMatch(/^[a-z][a-z0-9-]{3,19}$/);
  });
});
