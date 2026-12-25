"use server";

import { deleteContactFor, NOT_ALLOWED, saveContactFor } from "@/lib/contact-actions";
import type { ContactInput, ContactResult } from "@/lib/contacts";
import { getCurrentMember } from "@/lib/current-member";

/**
 * TODO(VGT-93): replace with `requireDomainAdmin()`. No user has the admin role in
 * `pbx_users` yet, so until then every active member may do this, but never a guest.
 */
async function getDirectoryManager() {
  const member = await getCurrentMember();
  return member && !member.isGuest ? member : null;
}

/** Creates (`id` null) or changes a contact in the organization's shared directory. */
export async function saveSharedContact(id: string | null, input: ContactInput): Promise<ContactResult> {
  const manager = await getDirectoryManager();
  if (!manager) return NOT_ALLOWED;
  return saveContactFor({ domainId: manager.domainId, memberId: null }, manager, id, input);
}

export async function deleteSharedContact(id: string): Promise<boolean> {
  const manager = await getDirectoryManager();
  return manager !== null && deleteContactFor({ domainId: manager.domainId, memberId: null }, id);
}
