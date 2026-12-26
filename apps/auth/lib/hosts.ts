/** Base domain, for example `app.ternsecure.com` or `app.localhost`. */
export const ROOT_DOMAIN =
  process.env.NEXT_PUBLIC_ROOT_DOMAIN || "app.ternsecure.com";

/** Port of the auth app in development (`5001`). Empty in production. */
const AUTH_PORT = process.env.NEXT_PUBLIC_AUTH_PORT || "";

/** Origin of the auth app, for example `https://auth.app.localhost:5001`. */
export const AUTH_ORIGIN = `https://auth.${ROOT_DOMAIN}${AUTH_PORT ? `:${AUTH_PORT}` : ""}`;

/**
 * `apiUrl` for TernSecureProvider. The SDK uses a localhost value as is, but adds
 * `https://` to any other one, so production needs the bare host (VGT-155).
 */
export const AUTH_API_URL = ROOT_DOMAIN.includes("localhost")
  ? AUTH_ORIGIN
  : new URL(AUTH_ORIGIN).host;

/**
 * Domain the session cookie must be set on so every org host receives it.
 * Passed as `cookies.domain` in lib/auth.ts (supported since TernSecure canary v20261205173042, TAS-8).
 */
export const SESSION_COOKIE_DOMAIN = `.${ROOT_DOMAIN}`;
