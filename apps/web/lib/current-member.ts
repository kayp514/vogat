import "server-only";
import { auth } from "@tern-secure/nextjs/server";
import { getActiveMember } from "@/lib/db/membership";
import { getCurrentOrg } from "@/lib/org";

export interface CurrentMember {
  uid: string;
  /** `pbx_users.id` */
  memberId: bigint;
  domainId: string;
  isGuest: boolean;
}

/** The signed-in user as an active member or guest of this host's organization, otherwise null. */
export async function getCurrentMember(): Promise<CurrentMember | null> {
  const [{ userId }, org] = await Promise.all([auth(), getCurrentOrg()]);
  if (!userId || !org) return null;
  const member = await getActiveMember(org.id, userId);
  return member && { uid: userId, memberId: member.id, domainId: org.id, isGuest: member.userType === "guest" };
}
