import prisma from "@vogat/db";

/** True when the user has an active `pbx_users` row in the organization, as a member or a guest. */
export async function isActiveMember(domainId: string, firebaseUid: string): Promise<boolean> {
  const row = await prisma.pbx_users.findUnique({
    where: { domainId_firebaseUid: { domainId, firebaseUid } },
    select: { status: true },
  });
  return row?.status === "active";
}

/** The user's `pbx_users` row in the organization when it is active, otherwise null. */
export function getActiveMember(domainId: string, firebaseUid: string) {
  return prisma.pbx_users.findFirst({
    where: { domainId, firebaseUid, status: "active" },
    select: { id: true, userType: true },
  });
}
