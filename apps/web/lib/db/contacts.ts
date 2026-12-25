import prisma, { type Prisma } from "@vogat/db";
import type { Contact, ContactInput, ContactPage } from "@/lib/contacts";
import { toE164 } from "@/lib/phone";

const PAGE_SIZE = 50;

/** Whose contacts: a member's own ones, or the organization's shared ones when `memberId` is null. */
export interface ContactOwner {
  domainId: string;
  memberId: bigint | null;
}

/** Part of every query here, so that no contact of another organization or member is reached. */
const ownedBy = ({ domainId, memberId }: ContactOwner) => ({ domain_id_id: domainId, user_id_id: memberId });

const inOrder = [{ created: "asc" as const }, { id: "asc" as const }];
const select = {
  id: true,
  fn: true,
  given_name: true,
  family_name: true,
  user_id_id: true,
  pbx_contacts_tel: { select: { id: true, tel_type: true, number: true }, orderBy: inOrder },
  pbx_contacts_email: { select: { id: true, email_type: true, email: true }, orderBy: inOrder },
} satisfies Prisma.pbx_contactsSelect;

const toContact = (row: Prisma.pbx_contactsGetPayload<{ select: typeof select }>): Contact => ({
  id: row.id,
  scope: row.user_id_id === null ? "shared" : "personal",
  name: row.fn,
  givenName: row.given_name ?? "",
  familyName: row.family_name,
  phones: row.pbx_contacts_tel.map(({ id, tel_type, number }) => ({ id, type: tel_type, number })),
  emails: row.pbx_contacts_email.map(({ id, email_type, email }) => ({ id, type: email_type, email })),
});

/** Matches a name, an email or a phone number, however the number is typed. */
function matches(query: string): Prisma.pbx_contactsWhereInput {
  const text = { contains: query, mode: "insensitive" as const };
  const looksLikeNumber = /^[\d\s()+.-]+$/.test(query);
  const digits = query.replace(/\D/g, "");
  const number = looksLikeNumber && digits ? (toE164(query) ?? digits) : null;
  return {
    OR: [
      { fn: text },
      { pbx_contacts_email: { some: { email: text } } },
      ...(number ? [{ pbx_contacts_tel: { some: { number: { contains: number } } } }] : []),
    ],
  };
}

/** One page of contacts, by name. `cursor` is the `nextCursor` of the page before. */
export async function listContacts(owner: ContactOwner, query = "", cursor?: string): Promise<ContactPage> {
  const rows = await prisma.pbx_contacts.findMany({
    where: { ...ownedBy(owner), enabled: "true", ...(query ? matches(query) : {}) },
    select,
    orderBy: [{ fn: "asc" }, { id: "asc" }],
    take: PAGE_SIZE + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });
  const page = rows.slice(0, PAGE_SIZE);
  return {
    contacts: page.map(toContact),
    nextCursor: rows.length > PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
  };
}

const nameColumns = ({ givenName, familyName }: ContactInput) => ({
  fn: [givenName, familyName].filter(Boolean).join(" "),
  given_name: givenName || null,
  family_name: familyName,
});

/** `updatedBy` is the Firebase uid. */
export async function createContact(owner: ContactOwner, input: ContactInput, updatedBy: string): Promise<Contact> {
  return save(owner, crypto.randomUUID(), input, updatedBy, async (tx, id, now) => {
    await tx.pbx_contacts.create({
      data: {
        id,
        ...ownedBy(owner),
        ...nameColumns(input),
        enabled: "true",
        created: now,
        updated: now,
        updated_by: updatedBy,
      },
    });
    return true;
  }) as Promise<Contact>;
}

/** Null when the owner has no such contact. Columns that the app doesn't show are kept. */
export function updateContact(
  owner: ContactOwner,
  contactId: string,
  input: ContactInput,
  updatedBy: string,
): Promise<Contact | null> {
  return save(owner, contactId, input, updatedBy, async (tx, id, now) => {
    const { count } = await tx.pbx_contacts.updateMany({
      where: { id, ...ownedBy(owner) },
      data: { ...nameColumns(input), updated: now, updated_by: updatedBy },
    });
    return count > 0;
  });
}

function save(
  owner: ContactOwner,
  id: string,
  { phones, emails }: ContactInput,
  updated_by: string,
  saveContact: (tx: Prisma.TransactionClient, id: string, now: Date) => Promise<boolean>,
): Promise<Contact | null> {
  return prisma.$transaction(async (tx) => {
    const now = new Date();
    if (!(await saveContact(tx, id, now))) return null;

    const ofContact = { contact_id_id: id };
    const kept = (rows: { id?: string }[]) => rows.flatMap((row) => row.id ?? []);
    // `created` also keeps the rows in the order of the form.
    const added = (index: number) => ({
      id: crypto.randomUUID(),
      ...ofContact,
      created: new Date(now.getTime() + index),
    });
    const changed = { updated: now, updated_by };

    await tx.pbx_contacts_tel.deleteMany({ where: { ...ofContact, id: { notIn: kept(phones) } } });
    for (const [index, { id: rowId, type, number }] of phones.entries()) {
      const data = { tel_type: type, number, ...changed };
      const updated = rowId
        ? await tx.pbx_contacts_tel.updateMany({ where: { id: rowId, ...ofContact }, data })
        : null;
      if (!updated?.count) await tx.pbx_contacts_tel.create({ data: { ...added(index), ...data } });
    }
    await tx.pbx_contacts_email.deleteMany({ where: { ...ofContact, id: { notIn: kept(emails) } } });
    for (const [index, { id: rowId, type, email }] of emails.entries()) {
      const data = { email_type: type, email, ...changed };
      const updated = rowId
        ? await tx.pbx_contacts_email.updateMany({ where: { id: rowId, ...ofContact }, data })
        : null;
      if (!updated?.count) await tx.pbx_contacts_email.create({ data: { ...added(index), ...data } });
    }

    return toContact(await tx.pbx_contacts.findFirstOrThrow({ where: { id, ...ownedBy(owner) }, select }));
  });
}

/** False when the owner has no such contact. */
export function deleteContact(owner: ContactOwner, id: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const contact = await tx.pbx_contacts.findFirst({ where: { id, ...ownedBy(owner) }, select: { id: true } });
    if (!contact) return false;

    // The foreign keys don't cascade.
    const where = { contact_id_id: id };
    await tx.pbx_contacts_address.deleteMany({ where });
    await tx.pbx_contacts_category.deleteMany({ where });
    await tx.pbx_contacts_dates.deleteMany({ where });
    await tx.pbx_contacts_email.deleteMany({ where });
    await tx.pbx_contacts_geo.deleteMany({ where });
    await tx.pbx_contacts_groups.deleteMany({ where });
    await tx.pbx_contacts_org.deleteMany({ where });
    await tx.pbx_contacts_tel.deleteMany({ where });
    await tx.pbx_contacts_url.deleteMany({ where });
    await tx.pbx_contacts.delete({ where: { id } });
    return true;
  });
}
