"use server";

import { deleteContactFor, NOT_ALLOWED, saveContactFor } from "@/lib/contact-actions";
import type { ContactInput, ContactResult } from "@/lib/contacts";
import { getCurrentMember } from "@/lib/current-member";

/** Creates (`id` null) or changes a contact in the signed-in member's own address book. */
export async function savePersonalContact(id: string | null, input: ContactInput): Promise<ContactResult> {
  const member = await getCurrentMember();
  if (!member) return NOT_ALLOWED;
  return saveContactFor(member, member, id, input);
}

export async function deletePersonalContact(id: string): Promise<boolean> {
  const member = await getCurrentMember();
  return member !== null && deleteContactFor(member, id);
}
