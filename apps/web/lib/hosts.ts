// Every host lives under one base domain: app.ternsecure.com in production,
// app.localhost in development (see the root README, "Local subdomains").
// The same file exists in apps/auth/lib/hosts.ts; keep them in sync.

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

/**
 * Port of a `Host` header (`acme.app.localhost:3000` → `"3000"`), or undefined.
 * Development hosts carry one; keep it when building another host's URL.
 */
export function hostPort(host: string | null | undefined): string | undefined {
  return host?.match(/:(\d+)$/)?.[1];
}

/**
 * Origin of an organization's web host, built from `pbx_domains.portalName` and
 * ROOT_DOMAIN, never from `pbx_domains.name`: for example
 * `https://acme.app.localhost:3000`. Pass the development port when there is one.
 */
export function orgOrigin(portalName: string, port?: string): string {
  return `https://${portalName}.${ROOT_DOMAIN}${port ? `:${port}` : ""}`;
}
