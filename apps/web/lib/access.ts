import { findOrgByPortalName } from "@/lib/db/org";
import { isActiveMember } from "@/lib/db/membership";
import type { ResolvedOrg } from "@/lib/org-header";
import { TtlCache } from "@/lib/ttl-cache";

// Organization access for the proxy (VGT-55): the lookups of lib/db/org.ts and
// lib/db/membership.ts behind a short cache, because the proxy runs on every
// request. Layouts, route handlers and server actions call `isActiveMember`
// directly, so they always read the database.
//
// Only a positive answer is cached:
// - Disabling an organization or removing a member takes effect within one TTL.
// - A new organization, or a member who was just added, is let in at once.
// A database error is thrown, so the request fails instead of being let through.

const DEFAULT_TTL_SECONDS = 60;

/** Reads ORG_ACCESS_CACHE_SECONDS. 0 turns the cache off; anything invalid is the default. */
export function accessCacheTtlMs(value = process.env.ORG_ACCESS_CACHE_SECONDS): number {
  const seconds = value?.trim() ? Number(value) : DEFAULT_TTL_SECONDS;
  return (Number.isFinite(seconds) && seconds >= 0 ? seconds : DEFAULT_TTL_SECONDS) * 1000;
}

const ttlMs = accessCacheTtlMs();
const orgs = new TtlCache<ResolvedOrg>(ttlMs);
const members = new TtlCache<true>(ttlMs);

/** `findOrgByPortalName`, cached while the organization is enabled. */
export async function findOrgCached(portalName: string): Promise<ResolvedOrg | null> {
  const cached = orgs.get(portalName);
  if (cached) return cached;
  const org = await findOrgByPortalName(portalName);
  if (org && !org.disabled) orgs.set(portalName, org);
  return org;
}

/** `isActiveMember` (member or guest), cached while the user has access. */
export async function hasOrgAccessCached(domainId: string, firebaseUid: string): Promise<boolean> {
  const key = `${domainId}:${firebaseUid}`;
  if (members.get(key)) return true;
  const allowed = await isActiveMember(domainId, firebaseUid);
  if (allowed) members.set(key, true);
  return allowed;
}
