import type { Metadata } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { auth } from "@tern-secure/nextjs/server";
import { SignOutButton } from "@/app/no-access/sign-out-button";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { isActiveMember } from "@/lib/db/membership";
import { listOrgsForUser } from "@/lib/db/queries_v2";
import { hostPort, orgOrigin } from "@/lib/hosts";
import { requireCurrentOrg } from "@/lib/org";

export const metadata: Metadata = { title: "No access | VogatPBX" };

/**
 * Shown by the proxy, at the address the user opened, when they are signed in
 * but are not an active member or guest of the organization (VGT-55).
 */
export default async function NoAccessPage() {
  const [org, { userId, sessionClaims, redirectToSignIn }] = await Promise.all([
    requireCurrentOrg(),
    auth(),
  ]);
  if (!userId) return redirectToSignIn();

  // Someone with access who opens /no-access directly.
  if (await isActiveMember(org.id, userId)) redirect("/");

  const [orgs, requestHeaders] = await Promise.all([listOrgsForUser(userId), headers()]);
  const port = hostPort(requestHeaders.get("host"));
  const email = sessionClaims?.email;

  return (
    <main className="flex min-h-svh">
      <Empty>
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <LockKeyhole aria-hidden="true" />
          </EmptyMedia>
          <EmptyTitle>
            <h1>You do not have access to this organization</h1>
          </EmptyTitle>
          <EmptyDescription className="wrap-anywhere">
            {email ? `You are signed in as ${email}. ` : ""}
            Ask an administrator of {org.portalName} to add you, or sign in with another account.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {orgs.map(({ id, portalName }) => (
            <Button key={id} asChild className="max-w-full">
              <a href={orgOrigin(portalName, port)}>
                <span className="truncate">Open {portalName}</span>
              </a>
            </Button>
          ))}
          <SignOutButton />
        </EmptyContent>
      </Empty>
    </main>
  );
}
