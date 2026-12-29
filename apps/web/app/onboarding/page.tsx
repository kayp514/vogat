import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@tern-secure/nextjs/server";
import { Onboarding } from "@/components/onboard";
import { getPortalNameByUserId } from "@/lib/db/queries_v2";
import { hostPort, orgOrigin } from "@/lib/hosts";

export default async function OnboardingPage() {
  const { userId, sessionClaims, redirectToSignIn } = await auth();

  if (!userId) {
    return redirectToSignIn();
  }

  // A member of an organization has nothing to set up: send them to their
  // organization's host, keeping the development port if there is one.
  const portalName = await getPortalNameByUserId(userId);
  if (portalName) {
    const port = hostPort((await headers()).get("host"));
    redirect(`${orgOrigin(portalName, port)}/admin`);
  }

  const currentUser = { email: sessionClaims?.email || "" };

  return <Onboarding currentUser={currentUser} />;
}
