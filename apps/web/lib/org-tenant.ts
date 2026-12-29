import "server-only";
import { adminTernSecureAuth, TernSecureTenantManager } from "@tern-secure/backend/admin";
import { constants } from "@tern-secure/backend";
import { cookies } from "next/headers";
import { authCookies } from "@/lib/auth";
import { AUTH_ORIGIN } from "@/lib/hosts";
import { tenantDisplayName } from "@/lib/tenant-name";

// The Firebase side of onboarding (VGT-27). The user signs up in the default
// pool, because no tenant is known yet, and is moved to the tenant of the
// organization they create.

/** The account in the default pool, or `null` if it does not exist or has no email. */
export async function getDefaultPoolUser(uid: string) {
  try {
    const user = await adminTernSecureAuth.getUser(uid);
    const { uid: id, email, emailVerified, displayName, photoURL, providerData } = user;
    return email ? { uid: id, email, emailVerified, displayName, photoURL, providerData } : null;
  } catch (error) {
    if ((error as { code?: string }).code === "auth/user-not-found") return null;
    throw error;
  }
}

export type DefaultPoolUser = NonNullable<Awaited<ReturnType<typeof getDefaultPoolUser>>>;

/** Creates the organization's tenant with email/password sign-in and returns its ID. */
export async function createOrgTenant(label: string): Promise<string> {
  const tenant = await TernSecureTenantManager.createTenant({
    displayName: tenantDisplayName(label),
    emailSignInConfig: { enabled: true, passwordRequired: true },
  });
  return tenant.tenantId;
}

export async function deleteOrgTenant(tenantId: string): Promise<void> {
  await TernSecureTenantManager.deleteTenant(tenantId);
}

/**
 * Copies the account to the tenant with the same user ID and sets the password.
 * The old password cannot be copied: Firebase hides the hash from our service
 * account. Set the password before creating a session, because Firebase ends the
 * sessions that are older than the password.
 */
export async function copyUserToTenant(
  user: DefaultPoolUser,
  tenantId: string,
  password: string,
): Promise<void> {
  const tenantAuth = TernSecureTenantManager.authForTenant(tenantId);
  const { failureCount, errors } = await tenantAuth.importUsers([
    {
      uid: user.uid,
      email: user.email,
      emailVerified: user.emailVerified,
      displayName: user.displayName,
      photoURL: user.photoURL,
      // Linked sign-in providers such as Google.
      providerData: user.providerData
        .filter(({ providerId }) => providerId !== "password" && providerId !== "phone")
        .map(({ uid, providerId, email, displayName, photoURL }) => ({
          uid,
          providerId,
          email,
          displayName,
          photoURL,
        })),
    },
  ]);
  if (failureCount > 0) {
    throw errors[0]?.error ?? new Error("The user import failed.");
  }
  await tenantAuth.updateUser(user.uid, { password });
}

export async function deleteDefaultPoolUser(uid: string): Promise<void> {
  await adminTernSecureAuth.deleteUser(uid);
}

/**
 * Signs the user in to the tenant without asking for the password and replaces
 * the session cookies. Call it only from a server action or a route handler.
 */
export async function startTenantSession(uid: string, tenantId: string): Promise<void> {
  const token = await TernSecureTenantManager.authForTenant(tenantId).createCustomToken(uid);
  const response = await fetch(
    "https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken",
    {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": process.env.NEXT_PUBLIC_FIREBASE_API_KEY ?? "",
        // The API key only accepts requests from our own sites.
        referer: `${AUTH_ORIGIN}/`,
      },
      body: JSON.stringify({ token, tenantId, returnSecureToken: true }),
      cache: "no-store",
    },
  );
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(`Tenant sign-in failed: ${body?.error?.message ?? response.status}`);
  }
  const { idToken, refreshToken } = (await response.json()) as {
    idToken: string;
    refreshToken: string;
  };
  const { auth_time } = await TernSecureTenantManager.authForTenant(tenantId).verifyIdToken(idToken);

  // Same names and attributes as the SDK's own sign-in (refreshCookieWithIdToken
  // and getAuthTimeCookieOptions). The SDK has no function to call for this.
  const production = process.env.NODE_ENV === "production";
  const prefix = production ? "__Secure-" : "__dev_";
  const options = { ...authCookies, path: "/", secure: production, priority: "high" as const };
  const store = await cookies();
  store.set(`${prefix}${constants.Cookies.IdToken}`, idToken, options);
  store.set(`${prefix}${constants.Cookies.Refresh}`, refreshToken, options);
  store.set(constants.Cookies.TernAut, String(auth_time), {
    path: "/",
    domain: authCookies?.domain,
    secure: true,
    sameSite: "strict",
    maxAge: 365 * 24 * 60 * 60,
  });
}
