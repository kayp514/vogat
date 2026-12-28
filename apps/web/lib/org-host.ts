import { classifyHost, type HostKind } from "@/lib/org-label";
import { findOrgCached } from "@/lib/access";
import type { ResolvedOrg } from "@/lib/org-header";

export type HostOrg = {
  host: HostKind;
  /** The `pbx_domains` row for an organization host, or `null` (unknown label, or not an org host). */
  org: ResolvedOrg | null;
};

// The proxy options callback and the proxy handler both need the organization
// for the same request. Keyed by the request object so the lookup runs once.
// lib/access.ts caches the organization across requests (VGT-55).
const perRequest = new WeakMap<Request, Promise<HostOrg>>();

/**
 * Resolves the request host to its organization (VGT-14, VGT-70). The TernSecure
 * SDK has no database, so this lookup is app code that the proxy hands to it.
 */
export function getOrgByHost(request: Request): Promise<HostOrg> {
  let pending = perRequest.get(request);
  if (!pending) {
    pending = resolve(request.headers.get("host"));
    perRequest.set(request, pending);
  }
  return pending;
}

async function resolve(hostHeader: string | null): Promise<HostOrg> {
  const host = classifyHost(hostHeader);
  if (host.kind !== "org") return { host, org: null };
  return { host, org: await findOrgCached(host.label) };
}
