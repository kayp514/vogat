import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TtlCache } from "@/lib/ttl-cache";

const { domainFindUnique, userFindUnique } = vi.hoisted(() => ({
  domainFindUnique: vi.fn(),
  userFindUnique: vi.fn(),
}));
vi.mock("@vogat/db", () => ({
  default: {
    pbx_domains: { findUnique: domainFindUnique },
    pbx_users: { findUnique: userFindUnique },
  },
}));

const org = { id: "org-1", name: "a.sip", portalName: "acme", firebaseTenantId: "t-1", disabled: false };

// A new copy of the module, so that every test starts with an empty cache.
async function loadAccess(ttlSeconds?: string) {
  vi.resetModules();
  vi.stubEnv("ORG_ACCESS_CACHE_SECONDS", ttlSeconds);
  return import("@/lib/access");
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

describe("findOrgCached", () => {
  it("reads the database once within the TTL, and sees a disabled organization after it", async () => {
    const { findOrgCached } = await loadAccess();
    domainFindUnique.mockResolvedValue(org);
    await findOrgCached("acme");
    domainFindUnique.mockResolvedValue({ ...org, disabled: true });
    vi.advanceTimersByTime(59_999);
    expect(await findOrgCached("acme")).toEqual(org);
    expect(domainFindUnique).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(await findOrgCached("acme")).toMatchObject({ disabled: true });
  });

  it.each([["unknown", null], ["disabled", { ...org, disabled: true }]])(
    "does not remember an organization that is %s",
    async (_, row) => {
      const { findOrgCached } = await loadAccess();
      domainFindUnique.mockResolvedValue(row);
      await findOrgCached("acme");
      domainFindUnique.mockResolvedValue(org);
      expect(await findOrgCached("acme")).toEqual(org);
    },
  );
});

describe("hasOrgAccessCached", () => {
  it("reads the database once within the TTL, and sees a removed user after it", async () => {
    const { hasOrgAccessCached } = await loadAccess("10");
    userFindUnique.mockResolvedValue({ status: "active" });
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(true);
    userFindUnique.mockResolvedValue(null);
    vi.advanceTimersByTime(9_999);
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(true);
    expect(userFindUnique).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(false);
  });

  it("keeps organizations and users apart", async () => {
    const { hasOrgAccessCached } = await loadAccess();
    userFindUnique.mockResolvedValueOnce({ status: "active" }).mockResolvedValue(null);
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(true);
    expect(await hasOrgAccessCached("org-2", "ann")).toBe(false);
    expect(await hasOrgAccessCached("org-1", "bob")).toBe(false);
  });

  it("refuses a user who is not active, and lets them in as soon as they are", async () => {
    const { hasOrgAccessCached } = await loadAccess();
    userFindUnique.mockResolvedValue({ status: "disabled" });
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(false);
    userFindUnique.mockResolvedValue({ status: "active" });
    expect(await hasOrgAccessCached("org-1", "ann")).toBe(true);
  });

  it("throws on a database error", async () => {
    const { hasOrgAccessCached } = await loadAccess();
    userFindUnique.mockRejectedValue(new Error("down"));
    await expect(hasOrgAccessCached("org-1", "ann")).rejects.toThrow("down");
  });
});

describe("accessCacheTtlMs", () => {
  it.each([
    [undefined, 60_000],
    ["", 60_000],
    ["abc", 60_000],
    ["-5", 60_000],
    ["0", 0],
    ["15", 15_000],
  ])("reads %j as %d ms", async (value, expected) => {
    const { accessCacheTtlMs } = await loadAccess(value);
    expect(accessCacheTtlMs()).toBe(expected);
  });
});

describe("TtlCache", () => {
  it("drops the oldest entry when it is full, and stores nothing with a TTL of 0", () => {
    const cache = new TtlCache<number>(1000, 2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.set("c", 3);
    expect([cache.get("a"), cache.get("b"), cache.get("c")]).toEqual([undefined, 2, 3]);

    const off = new TtlCache<number>(0);
    off.set("a", 1);
    expect(off.get("a")).toBeUndefined();
  });
});
