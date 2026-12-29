"use server";

import { auth } from "@tern-secure/nextjs/server";
import prisma from "@vogat/db";
import { sipDomainFor } from "@vogat/db/sip-domain";
import { labelProblem, nameProblem } from "@/lib/org-label";
import {
  copyUserToTenant,
  createOrgTenant,
  deleteDefaultPoolUser,
  deleteOrgTenant,
  getDefaultPoolUser,
  startTenantSession,
} from "@/lib/org-tenant";
import { passwordProblem } from "@/lib/password";
import { getCurrentOrg } from "@/lib/org";
import { revalidatePath } from "next/cache";
import { after } from "next/server";

import {
  createNextSessionCookie,
  clearNextSessionCookie,
  clearSessionCookieServer,
  createSessionCookieServer,
  setNextServerSession,
} from "@tern-secure/nextjs/admin";
import { publishSwitchProvisioning } from "@/utils/RestPubSub";
import type { PbxDomain, SwitchStatus } from "@/lib/provisioning";

export async function addExtension(formData: FormData) {
  const extension = formData.get("extension") as string;
  const password = formData.get("password") as string;
  const user_context = formData.get("user_context") as string;

  // The organization comes from the host (VGT-14), never from the form.
  const org = await getCurrentOrg();
  if (!org) {
    return { success: false, error: "Organization not found" };
  }
  const domain_uuid = org.id;

  try {
    const newExtension = await prisma.pbx_extensions.create({
      data: {
        id: crypto.randomUUID(),
        extension,
        password,
        domain_uuid,
        user_context,
        created: new Date(),
        updated: new Date(),
        updated_by: "system",
        disabled: false,
        directory_visible: "true",
        directory_exten_visible: "true",
        call_screen_enabled: "false",
        do_not_disturb: "false",
        forward_all_enabled: "false",
        forward_busy_enabled: "false",
        forward_no_answer_enabled: "false",
        forward_user_not_registered_enabled: "false",
        follow_me_enabled: "false",
        force_ping: "false",
      },
    });

    revalidatePath("/admin/accounts/extensions");
    return { success: true, data: newExtension };
  } catch (error) {
    console.error("Error adding extension:", error);
    return { success: false, error: "Failed to add extension" };
  }
}

interface OnboardingInput {
  companyName: string;
  domain: string;
  /** Password of the first admin in the new organization. */
  password: string;
}

interface OnboardingResult {
  success: boolean;
  /** Web label of the new organization; its host is orgOrigin(portalName). */
  portalName?: string;
  error?: {
    message: string;
    code?: number;
  };
  data?: {
    tenant: {
      id: string;
      name: string;
    };
    domain: {
      id: string;
      name: string;
    };
  };
}

/**
 * Creates an organization with its own Firebase tenant and makes the signed-in
 * user its first admin (VGT-27).
 *
 * Firebase and Postgres cannot share a transaction, so the order matters: the
 * tenant first, then the database rows, and the tenant is deleted if a step
 * fails. The account in the default pool is deleted last, so until then the user
 * can always try again.
 */
export async function completeOnboarding(
  input: OnboardingInput,
): Promise<OnboardingResult> {
  // Who the first admin is comes from the session, never from the browser (VGT-27).
  const { userId } = await auth();
  if (!userId) {
    return {
      success: false,
      error: { message: "Your session has ended. Sign in again.", code: 401 },
    };
  }

  const badName = nameProblem(input.companyName);
  if (badName) {
    return { success: false, error: { message: badName, code: 400 } };
  }
  const companyName = input.companyName.trim();

  // The label is the web host label (portalName) and the start of the SIP
  // domain (name). See lib/org-label.ts and @vogat/db/sip-domain (VGT-14).
  const label = String(input.domain).trim().toLowerCase();
  const problem = labelProblem(label);
  if (problem) {
    return { success: false, error: { message: problem, code: 400 } };
  }
  const sipDomain = sipDomainFor(label);

  const weakPassword = passwordProblem(input.password);
  if (weakPassword) {
    return { success: false, error: { message: weakPassword, code: 400 } };
  }

  // Set while a failure must still delete the tenant.
  let unusedTenantId: string | undefined;

  try {
    // Independent reads, so they run together.
    const [membership, adminRole, existingDomain, user] = await Promise.all([
      // /onboarding sends a member to their organization, but this action can be
      // called without the page.
      prisma.pbx_users.findFirst({
        where: { firebaseUid: userId },
        select: { id: true },
      }),
      // Created by the seed (packages/db/prisma/seed.ts).
      prisma.auth_group.findUnique({
        where: { name: "admin" },
        select: { id: true },
      }),
      prisma.pbx_domains.findFirst({
        where: { OR: [{ name: sipDomain }, { portalName: label }] },
        select: { id: true },
      }),
      getDefaultPoolUser(userId),
    ]);

    if (membership) {
      return {
        success: false,
        error: { message: "You already belong to an organization.", code: 409 },
      };
    }
    if (!adminRole) {
      throw new Error("The admin role is missing. Run the database seed.");
    }
    if (existingDomain) {
      return {
        success: false,
        error: {
          message:
            "This web address is already taken. Go back and choose a different name.",
          code: 409,
        },
      };
    }
    if (!user) {
      return {
        success: false,
        error: {
          message:
            "This account cannot create an organization. Sign up with your email address first.",
          code: 403,
        },
      };
    }
    // Read from Firebase, not from the session, which can be older (VGT-172).
    if (!user.emailVerified) {
      return {
        success: false,
        error: {
          message:
            "Your email address is not confirmed. Sign up again with the same address to get a code.",
          code: 403,
        },
      };
    }
    const { email } = user;

    const tenantId = await createOrgTenant(label);
    unusedTenantId = tenantId;
    await copyUserToTenant(user, tenantId, input.password);

    const result = await prisma.$transaction(async (tx) => {
      const pbxDomain = await tx.pbx_domains.create({
        data: {
          id: crypto.randomUUID(),
          name: sipDomain,
          portalName: label,
          disabled: false,
          updatedBy: "system",
          description: `PBX domain for ${companyName}`,
          firebaseTenantId: tenantId,
        },
      });

      const trialEndsAt = new Date();
      trialEndsAt.setDate(trialEndsAt.getDate() + 14);

      await tx.subscription.create({
        data: {
          domainId: pbxDomain.id,
          // Reference only. Nothing routes on it (VGT-19).
          slug: label,
          displayName: companyName,
          plan: "basic",
          maxUsers: 5,
          maxExtensions: 10,
          billingEmail: email,
          billingCycle: "monthly",
          status: "trialing",
          trialEndsAt,
        },
      });

      await tx.pbx_users.create({
        data: {
          user_uuid: crypto.randomUUID(),
          username: email.split("@")[0],
          email,
          status: "active",
          updatedBy: "system",
          domainId: pbxDomain.id,
          firebaseUid: userId,
          homeTenantId: tenantId,
          userType: "member",
          groupId: adminRole.id,
        },
      });

      return { pbxDomain };
    });
    unusedTenantId = undefined;

    // The organization exists now, so nothing below may report a failure. If the
    // new session cannot be created, the old one still works, because the user ID
    // is the same. Keep the default account then: deleting it would end that session.
    try {
      await startTenantSession(userId, tenantId);
      await deleteDefaultPoolUser(userId);
    } catch (error) {
      console.error(
        `Onboarding: could not finish moving the user to tenant ${tenantId}:`,
        error,
      );
    }

    // Runs after the response, so the user does not wait for it. A failure is
    // only logged: provisioning can be started again from the admin pages.
    after(async () => {
      try {
        await publishSwitchProvisioning({
          domainId: result.pbxDomain.id,
          slug: label,
          tenantId,
        });
      } catch (pubsubError) {
        console.error(
          "Failed to publish switch provisioning message:",
          pubsubError,
        );
      }
    });

    return {
      success: true,
      portalName: label,
      data: {
        tenant: {
          id: tenantId,
          name: companyName,
        },
        domain: {
          id: result.pbxDomain.id,
          name: result.pbxDomain.name,
        },
      },
    };
  } catch (error) {
    console.error("Onboarding error:", error);

    if (unusedTenantId) {
      try {
        await deleteOrgTenant(unusedTenantId);
      } catch (cleanupError) {
        console.error(
          `Onboarding: tenant ${unusedTenantId} is unused and could not be deleted:`,
          cleanupError,
        );
      }
    }

    if (error instanceof Error && error.message.includes("Unique constraint")) {
      return {
        success: false,
        error: {
          message: "This domain or username is already taken.",
          code: 409,
        },
      };
    }

    return {
      success: false,
      error: {
        message: "Failed to complete onboarding. Please try again.",
        code: 500,
      },
    };
  }
}

/**
 * Provisioning status of the organization resolved from the host (VGT-14).
 */
export async function getProvisioningStatus(): Promise<PbxDomain | null> {
  // Outside the try: reading the request headers marks the page as dynamic,
  // and Next.js signals that with an error that must not be caught here.
  const org = await getCurrentOrg();
  if (!org) {
    return null;
  }

  try {
    const domain = await prisma.pbx_domains.findUnique({
      where: { id: org.id },
      select: {
        id: true,
        name: true,
        homeSwitch: true,
        switchStatus: true,
        ipAddress: true,
      },
    });

    if (!domain) {
      return null;
    }

    return {
      id: domain.id,
      domainName: domain.name,
      status: domain.switchStatus as SwitchStatus,
      homeSwitch: domain.homeSwitch,
      ipAddress: domain.ipAddress,
    };
  } catch (error) {
    console.error("Error getting provisioning status:", error);
    return null;
  }
}

/**
 * Trigger provisioning (or re-provisioning) for the organization resolved from
 * the host (VGT-14). Used when status is failed or for manual retry.
 */
export async function triggerProvisioning(): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const org = await getCurrentOrg();
    if (!org) {
      return { success: false, error: "Domain not found" };
    }

    // Update status to pending
    await prisma.pbx_domains.update({
      where: { id: org.id },
      data: { switchStatus: "pending" },
    });

    // Publish provisioning message. `slug` carries the web label for the
    // provisioning service; it is not used for routing.
    await publishSwitchProvisioning({
      domainId: org.id,
      slug: org.portalName,
      tenantId: "", // tenantId will be resolved by Cloud Run if needed
    });

    return { success: true };
  } catch (error) {
    console.error("Error triggering provisioning:", error);
    return { success: false, error: "Failed to trigger provisioning" };
  }
}

export {
  clearNextSessionCookie,
  clearSessionCookieServer,
  createSessionCookieServer,
  setNextServerSession,
  createNextSessionCookie,
};
