import "server-only";
import { isUuid, parseContactInput, type ContactResult } from "@/lib/contacts";
import type { CurrentMember } from "@/lib/current-member";
import { createContact, deleteContact, updateContact, type ContactOwner } from "@/lib/db/contacts";

const refused = (message: string): ContactResult => ({ ok: false, errors: { form: message } });
const GONE = "This contact no longer exists. Close this and refresh the list.";
const FAILED = "Could not save the contact. Try again in a moment.";

/** Creates the contact when `id` is null. The caller has checked who may do this. */
export async function saveContactFor(
  owner: ContactOwner,
  { uid }: CurrentMember,
  id: unknown,
  value: unknown,
): Promise<ContactResult> {
  const parsed = parseContactInput(value);
  if (!parsed.ok) return parsed;
  if (id !== null && !isUuid(id)) return refused(GONE);
  try {
    const contact = id ? await updateContact(owner, id, parsed.input, uid) : await createContact(owner, parsed.input, uid);
    return contact ? { ok: true, contact } : refused(GONE);
  } catch (error) {
    console.error("Saving a contact failed", error);
    return refused(FAILED);
  }
}

/** True when the contact is gone, also when it already was. */
export async function deleteContactFor(owner: ContactOwner, id: unknown): Promise<boolean> {
  if (!isUuid(id)) return false;
  try {
    await deleteContact(owner, id);
    return true;
  } catch (error) {
    console.error("Deleting a contact failed", error);
    return false;
  }
}

export const NOT_ALLOWED = refused("You don’t have permission to change this contact.");
