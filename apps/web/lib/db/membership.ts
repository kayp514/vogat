import prisma from "@vogat/db";

/** True when the user has an active `pbx_users` row in the organization, as a member or a guest. */
export async function isActiveMember(domainId: string, firebaseUid: string): Promise<boolean> {
  const row = await prisma.pbx_users.findUnique({
    where: { domainId_firebaseUid: { domainId, firebaseUid } },
    select: { status: true },
  });
  return row?.status === "active";
}
