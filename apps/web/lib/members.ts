import "server-only";
import { TernSecureTenantManager } from "@tern-secure/backend/admin";
import prisma from "@vogat/db";
import type { DirectoryMember } from "@/lib/calls-chat/directory";
import type { ResolvedOrg } from "@/lib/org-header";

/** The most users Firebase returns in one lookup. */
const LOOKUP_SIZE = 100;

type Profile = { name?: string; avatar?: string };

async function lookUpProfiles(tenantId: string, uids: string[]): Promise<[string, Profile][]> {
  try {
    const { users } = await TernSecureTenantManager.authForTenant(tenantId).getUsers(
      uids.map((uid) => ({ uid })),
    );
    return users.map(({ uid, displayName, photoURL }) => [
      uid,
      { name: displayName || undefined, avatar: photoURL || undefined },
    ]);
  } catch (error) {
    // The members are still listed, by email.
    console.error("Member directory: Firebase lookup failed", error);
    return [];
  }
}

/**
 * The organization's active members and guests. Who they are comes from
 * `pbx_users`; the name and photo from Firebase. A member's account is in the
 * organization's own tenant, a guest's in their home tenant.
 */
export async function listActiveMembers(
  org: Pick<ResolvedOrg, "id" | "firebaseTenantId">,
): Promise<DirectoryMember[]> {
  const rows = await prisma.pbx_users.findMany({
    where: { domainId: org.id, status: "active", firebaseUid: { not: null } },
    select: { firebaseUid: true, email: true, userType: true, homeTenantId: true },
  });

  const uidsByTenant = new Map<string, string[]>();
  for (const { firebaseUid, userType, homeTenantId } of rows) {
    if (!firebaseUid) continue;
    const tenantId = (userType === "guest" && homeTenantId) || org.firebaseTenantId;
    uidsByTenant.set(tenantId, [...(uidsByTenant.get(tenantId) ?? []), firebaseUid]);
  }

  const lookups: Promise<[string, Profile][]>[] = [];
  for (const [tenantId, uids] of uidsByTenant) {
    for (let start = 0; start < uids.length; start += LOOKUP_SIZE) {
      lookups.push(lookUpProfiles(tenantId, uids.slice(start, start + LOOKUP_SIZE)));
    }
  }
  const profiles = new Map((await Promise.all(lookups)).flat());

  return rows
    .flatMap(({ firebaseUid, email }) => {
      if (!firebaseUid) return [];
      const { name, avatar } = profiles.get(firebaseUid) ?? {};
      return [{ uid: firebaseUid, name: name ?? email, email, avatar }];
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}
