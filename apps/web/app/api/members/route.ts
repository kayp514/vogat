import { NextResponse } from "next/server";
import { auth } from "@tern-secure/nextjs/server";
import { isActiveMember } from "@/lib/db/membership";
import { listActiveMembers } from "@/lib/members";
import { getCurrentOrg } from "@/lib/org";

/** GET /api/members: the active members of this organization, for its active members. */
export async function GET() {
  const { userId } = await auth();
  if (!userId) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const org = await getCurrentOrg();
  if (!org || !(await isActiveMember(org.id, userId))) {
    return NextResponse.json({ error: "Not a member of this organization" }, { status: 403 });
  }

  return NextResponse.json({ members: await listActiveMembers(org) });
}
