import { ROOT_DOMAIN } from "@/lib/hosts";

/**
 * Labels no organization may take. This is the one shared list (VGT-14, VGT-27).
 * `pbx` is the label of the default domain created by the seed.
 */
export const RESERVED_LABELS: ReadonlySet<string> = new Set([
  "auth",
  "admin",
  "api",
  "www",
  "docs",
  "status",
  "sip",
  "app",
  "localhost",
  "mail",
  "smtp",
  "ftp",
  "ns1",
  "ns2",
  "portal",
  "dashboard",
  "onboarding",
  "support",
  "help",
  "billing",
  "static",
  "cdn",
  "assets",
  "dev",
  "staging",
  "test",
  "pbx",
  "switch",
  "freeswitch",
]);

/** Lowercase `a-z0-9` and `-`, 3 to 63 characters, no `-` at either end. */
const LABEL_PATTERN = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

const MIN_NAME_LENGTH = 2;
/** `pbx_domains.description` holds 128 characters and starts with a short prefix. */
export const MAX_NAME_LENGTH = 100;

/** Why an organization's name is refused, or `null`. Used by the form and by the server. */
export function nameProblem(name: unknown): string | null {
  const length = typeof name === "string" ? name.trim().length : 0;
  return length < MIN_NAME_LENGTH || length > MAX_NAME_LENGTH
    ? `Enter a name with ${MIN_NAME_LENGTH} to ${MAX_NAME_LENGTH} characters.`
    : null;
}

/** The label made from an organization's name. It can still have a `labelProblem`. */
export function labelFromName(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-/, "")
    .slice(0, 63)
    .replace(/-+$/, "");
}

/** Why a label cannot be used for a new organization, or `null` if it can. */
export function labelProblem(label: string): string | null {
  if (!LABEL_PATTERN.test(label)) {
    return "Use 3 to 63 lowercase letters, digits or hyphens, not starting or ending with a hyphen.";
  }
  if (RESERVED_LABELS.has(label)) {
    return "This name is reserved. Please choose a different one.";
  }
  return null;
}

export type HostKind =
  /** `<label>.<root domain>`: look the label up as `pbx_domains.portalName`. */
  | { kind: "org"; label: string }
  /** The bare root domain. Never an organization. */
  | { kind: "root" }
  /** `auth.<root domain>`. Never an organization. */
  | { kind: "auth" }
  /** Anything else: not under the root domain, or more than one label in front of it. */
  | { kind: "unknown" };

/** Classifies a request `Host` header. Removes the port and lowercases first. */
export function classifyHost(hostHeader: string | null | undefined): HostKind {
  const host = (hostHeader ?? "").trim().toLowerCase().replace(/:\d+$/, "");
  const root = ROOT_DOMAIN.toLowerCase();

  if (host === root) return { kind: "root" };

  const suffix = `.${root}`;
  if (!host.endsWith(suffix)) return { kind: "unknown" };

  const label = host.slice(0, -suffix.length);
  if (!label || label.includes(".")) return { kind: "unknown" };
  if (label === "auth") return { kind: "auth" };

  return { kind: "org", label };
}
