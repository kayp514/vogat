/**
 * Display name of an organization's Firebase tenant, made from its label (VGT-27).
 * Firebase allows 4 to 20 letters, digits and hyphens, starting with a letter; a
 * label can be 3 to 63 characters and start with a digit. It is only a name to
 * recognize the tenant by: Firebase adds its own unique suffix to the tenant ID.
 */
export function tenantDisplayName(label: string): string {
  const name = /^[a-z]/.test(label) && label.length >= 4 ? label : `org-${label}`;
  return name.slice(0, 20).replace(/-+$/, "");
}
