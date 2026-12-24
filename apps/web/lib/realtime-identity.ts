import "server-only";
import { auth } from "@tern-secure/nextjs/server";
import type { RealtimeIdentity } from "@tern-secure/realtime/nextjs/server";
import { isActiveMember } from "@/lib/db/membership";
import { getCurrentOrg } from "@/lib/org";

/** Who a realtime token is for: an active member or guest of the organization of this host. */
export async function getRealtimeIdentity(): Promise<RealtimeIdentity> {
  const { userId } = await auth();
  if (!userId) return { status: "signed_out" };

  const org = await getCurrentOrg();
  if (!org || !(await isActiveMember(org.id, userId))) return { status: "forbidden" };

  return { status: "allowed", userId, tenantId: org.firebaseTenantId };
}
