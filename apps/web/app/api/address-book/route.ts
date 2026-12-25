import { NextResponse, type NextRequest } from "next/server";
import { isUuid } from "@/lib/contacts";
import { getCurrentMember } from "@/lib/current-member";
import { listContacts } from "@/lib/db/contacts";

/**
 * GET /api/address-book?scope=shared|personal&q=&cursor=: the organization's shared
 * contacts, or the signed-in member's own ones.
 */
export async function GET(request: NextRequest) {
  const member = await getCurrentMember();
  if (!member) return NextResponse.json({ error: "Not a member of this organization" }, { status: 403 });

  const { searchParams } = request.nextUrl;
  const scope = searchParams.get("scope");
  const cursor = searchParams.get("cursor") ?? undefined;
  if ((scope !== "shared" && scope !== "personal") || (cursor !== undefined && !isUuid(cursor))) {
    return NextResponse.json({ error: "Invalid scope or cursor" }, { status: 400 });
  }

  const owner = { domainId: member.domainId, memberId: scope === "shared" ? null : member.memberId };
  const query = (searchParams.get("q") ?? "").trim().slice(0, 100);
  return NextResponse.json(await listContacts(owner, query, cursor));
}
