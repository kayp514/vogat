import "server-only";
import { auth } from "@tern-secure/nextjs/server";
import type { RealtimeIdentity } from "@tern-secure/realtime/nextjs/server";
import { userDataFromSession } from "@/app/(shell)/user-data";
import { isActiveMember } from "@/lib/db/membership";
import { getCurrentOrg } from "@/lib/org";

/**
 * Who a realtime token is for: an active member or guest of the organization of
 * this host. The name and photo that other members see come from the verified session.
 */
export async function getRealtimeIdentity(): Promise<RealtimeIdentity> {
  const { userId, sessionClaims } = await auth();
  if (!userId) return { status: "signed_out" };

  const org = await getCurrentOrg();
  if (!org || !(await isActiveMember(org.id, userId))) return { status: "forbidden" };

  const { name, avatar } = userDataFromSession(userId, sessionClaims);
  return {
    status: "allowed",
    userId,
    tenantId: org.firebaseTenantId,
    profile: { name, avatar: avatar || undefined },
  };
}
