import { normalizePhone } from "@/lib/phone";

/** `shared`: the organization's directory. `personal`: only for the member who made it. */
export type ContactScope = "shared" | "personal";

export interface ContactPhone {
  id: string;
  type: string;
  number: string;
}

export interface ContactEmail {
  id: string;
  type: string;
  email: string;
}

/** An entry of the address book (`pbx_contacts`). Not a member of the organization. */
export interface Contact {
  id: string;
  scope: ContactScope;
  name: string;
  givenName: string;
  familyName: string;
  phones: ContactPhone[];
  emails: ContactEmail[];
}

export interface ContactPage {
  contacts: Contact[];
  nextCursor: string | null;
}

/** What the form sends. A row without an `id` is new. */
export interface ContactInput {
  givenName: string;
  familyName: string;
  phones: { id?: string; type: string; number: string }[];
  emails: { id?: string; type: string; email: string }[];
}

/** By field: `name`, `phones.0`, `emails.1`, or `form`. */
export type ContactErrors = Record<string, string>;

export type ContactResult = { ok: true; contact: Contact } | { ok: false; errors: ContactErrors };

export const CONTACT_TYPES = ["mobile", "work", "home", "other"];
export const MAX_ROWS = 10;
const MAX_NAME = 64;
const MAX_EMAIL = 254;
/** `pbx_contacts_email.email_type` is the shortest. */
const MAX_TYPE = 16;

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const text = (value: unknown) => (typeof value === "string" ? value.trim() : "");
const rows = (value: unknown) => (Array.isArray(value) ? value.filter(isObject) : []);

/** Checks and normalizes a contact, in the form and again on the server. Empty rows are left out. */
export function parseContactInput(
  value: unknown,
): { ok: true; input: ContactInput } | { ok: false; errors: ContactErrors } {
  const source = isObject(value) ? value : {};
  const errors: ContactErrors = {};
  const givenName = text(source.givenName);
  const familyName = text(source.familyName);
  if (!givenName && !familyName) errors.name = "Enter a first or last name.";
  else if (givenName.length > MAX_NAME || familyName.length > MAX_NAME) {
    errors.name = `Use at most ${MAX_NAME} characters for each name.`;
  }

  const idAndType = (row: Record<string, unknown>) => ({
    id: isUuid(row.id) ? row.id : undefined,
    type: text(row.type).slice(0, MAX_TYPE) || "other",
  });

  const phones: ContactInput["phones"] = [];
  rows(source.phones).forEach((row, index) => {
    const typed = text(row.number);
    if (!typed) return;
    const number = normalizePhone(typed);
    if (number) phones.push({ ...idAndType(row), number });
    else errors[`phones.${index}`] = "Enter a full number, such as +1 514 555 0100, or an extension.";
  });

  const emails: ContactInput["emails"] = [];
  rows(source.emails).forEach((row, index) => {
    const email = text(row.email).toLowerCase();
    if (!email) return;
    if (email.length <= MAX_EMAIL && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      emails.push({ ...idAndType(row), email });
    } else errors[`emails.${index}`] = "Enter an email address, such as name@example.com.";
  });

  if (phones.length > MAX_ROWS || emails.length > MAX_ROWS) {
    errors.form = `Use at most ${MAX_ROWS} numbers and ${MAX_ROWS} emails.`;
  } else if (Object.keys(errors).length === 0 && phones.length + emails.length === 0) {
    errors.form = "Add a phone number or an email.";
  }

  return Object.keys(errors).length > 0
    ? { ok: false, errors }
    : { ok: true, input: { givenName, familyName, phones, emails } };
}
