// VGT-176: adds 50 fake users to one test organization on staging, for the chat test.
//
// Staging and production share one Firebase project, so the script writes only to
// the tenant of an organization whose admin signed up with an @example.test
// address. It is a dry run unless --apply is given, and it is safe to run again.
//
// From packages/db, which has tsx ("pnpm --filter" does not find the env file):
//
//   pnpm exec tsx --env-file=../../apps/web/.env \
//     ../../apps/web/scripts/chat-test-users.ts --org=<label>
//
//   --apply            create the users (needs CHAT_TEST_PASSWORD in the environment)
//   --remove           show the users that would be removed
//   --remove --apply   remove them
//
// Removing the users does not remove their chats from the realtime server.

import { parseArgs } from "node:util";
import { TernSecureTenantManager } from "@tern-secure/backend/admin";
// Not from "@vogat/db", which is server-only.
import { createPrismaClient } from "../../../packages/db/src/client";
import { passwordProblem } from "../lib/password";
import { tenantDisplayName } from "../lib/tenant-name";

const CREATED_BY = "vgt-176-script";
const ADMIN_DOMAIN = "@example.test";

// Chat shows and searches these names. Some are close to each other, long or
// accented on purpose.
const NAMES = [
  "Alice Martin", "Alicia Martinez", "Ben Carter", "Benoît Lefèvre", "Chloé Dubois",
  "Carlos Núñez", "Daniel Kim", "Danielle King", "Emma Wilson", "Emmanuel Okafor",
  "Fatima Zahra", "Felix Braun", "Grace Lee", "Gustavo Silva", "Hannah Schmidt",
  "Hiro Tanaka", "Ines Costa", "Ivan Petrov", "Jack O'Connor", "Jean-Pierre Tremblay",
  "Kamala Singh", "Karl Jensen", "Laura Rossi", "Liam Murphy", "Maria Garcia",
  "Mario Garcia", "Nadia Haddad", "Noah Brown", "Olivia Jones", "Omar Farouk",
  "Paula Gomez", "Peter Novak", "Quentin Moreau", "Rania Aziz", "Robert Smith",
  "Roberta Smith", "Sofia Andersson", "Søren Nielsen", "Thomas Weber", "Tara Patel",
  "Uma Krishnan", "Umberto Conti", "Vera Ivanova", "Victor Hugo Fernandes", "Wei Chen",
  "Wendy Clark", "Xavier Bernard", "Yara Mansour", "Zoe Taylor",
  "Maximiliana Alexandrina von Hohenberg-Wittelsbach",
];

const USERS = NAMES.map((displayName, index) => {
  const username = `user${String(index + 1).padStart(2, "0")}`;
  return { username, email: `${username}@vogat.test`, displayName };
});
const EMAILS = USERS.map(({ email }) => email);

const { values: args } = parseArgs({
  options: {
    org: { type: "string" },
    apply: { type: "boolean", default: false },
    remove: { type: "boolean", default: false },
  },
});

/** Host and database name. A Neon branch has one host, with and without "-pooler". */
function databaseTarget(url: string): string {
  const { hostname, pathname } = new URL(url);
  return hostname.replace("-pooler.", ".") + pathname;
}

/** The staging URL, after checking that it is no other database we know. */
function stagingDatabaseUrl(): string {
  const url = process.env.DATABASE_URL_STAGING;
  if (!url) throw new Error("DATABASE_URL_STAGING is not set.");
  const others = ["DATABASE_URL", "DATABASE_URL_remote", "DATABASE_URL_STAGING_BASE"];
  for (const name of others) {
    const other = process.env[name];
    // Without the other addresses there is nothing to compare with.
    if (!other) throw new Error(`${name} is not set, so the staging database cannot be checked.`);
    if (databaseTarget(other) === databaseTarget(url)) {
      throw new Error(`DATABASE_URL_STAGING is the same database as ${name}.`);
    }
  }
  return url;
}

const prisma = createPrismaClient(stagingDatabaseUrl());

/** The test organization, or an error that lists every reason to refuse it. */
async function findTestOrg(label: string) {
  const org = await prisma.pbx_domains.findUnique({
    where: { portalName: label },
    select: {
      id: true,
      firebaseTenantId: true,
      pbx_users: {
        where: { auth_group: { name: "admin" } },
        select: { email: true },
      },
    },
  });
  if (!org) throw new Error(`There is no organization "${label}" in the staging database.`);

  const problems: string[] = [];
  const admins = org.pbx_users;
  if (admins.length === 0 || !admins.every(({ email }) => email.endsWith(ADMIN_DOMAIN))) {
    problems.push(`its admin did not sign up with an ${ADMIN_DOMAIN} address`);
  }
  const tenant = await TernSecureTenantManager.getTenant(org.firebaseTenantId);
  if (tenant.displayName !== tenantDisplayName(label)) {
    problems.push(`its Firebase tenant has another name, "${tenant.displayName}"`);
  }
  if (problems.length > 0) {
    throw new Error(`"${label}" is not a test organization: ${problems.join("; ")}.`);
  }
  return { id: org.id, tenantId: org.firebaseTenantId };
}

type TestOrg = Awaited<ReturnType<typeof findTestOrg>>;

function tenantAuth(org: TestOrg) {
  return TernSecureTenantManager.authForTenant(org.tenantId);
}

/** What exists now: Firebase user IDs and database rows, both by email. */
async function readState(org: TestOrg) {
  const [{ users }, rows] = await Promise.all([
    tenantAuth(org).getUsers(EMAILS.map((email) => ({ email }))),
    prisma.pbx_users.findMany({
      where: { domainId: org.id, email: { in: EMAILS } },
      select: { email: true, firebaseUid: true, updatedBy: true },
    }),
  ]);
  const foreign = rows.filter(({ updatedBy }) => updatedBy !== CREATED_BY);
  if (foreign.length > 0) {
    throw new Error(`Not created by this script: ${foreign.map(({ email }) => email).join(", ")}.`);
  }
  return {
    uids: new Map(users.map(({ email, uid }) => [email, uid])),
    rows: new Map(rows.map(({ email, firebaseUid }) => [email, firebaseUid])),
  };
}

async function addUsers(org: TestOrg) {
  const { uids, rows } = await readState(org);
  const missing = USERS.filter(({ email }) => {
    const uid = uids.get(email);
    return !uid || rows.get(email) !== uid;
  });
  console.log(`${USERS.length - missing.length} users are complete, ${missing.length} to add.`);
  if (missing.length === 0) return;
  console.table(
    missing.map(({ email, displayName }) => ({
      email,
      displayName,
      account: uids.has(email) ? "exists" : "create",
      row: rows.has(email) ? "update" : "create",
    })),
  );
  if (!args.apply) return;

  const password = process.env.CHAT_TEST_PASSWORD;
  const badPassword = passwordProblem(password);
  if (badPassword) throw new Error(`CHAT_TEST_PASSWORD: ${badPassword}`);
  const role = await prisma.auth_group.findUniqueOrThrow({
    where: { name: "user" },
    select: { id: true },
  });

  for (const { username, email, displayName } of missing) {
    const uid =
      uids.get(email) ??
      (await tenantAuth(org).createUser({ email, emailVerified: true, password, displayName })).uid;
    const now = new Date();
    await prisma.pbx_users.upsert({
      where: { domainId_email: { domainId: org.id, email } },
      update: { firebaseUid: uid, updated: now },
      create: {
        user_uuid: crypto.randomUUID(),
        username,
        email,
        status: "active",
        created: now,
        updated: now,
        updatedBy: CREATED_BY,
        domainId: org.id,
        firebaseUid: uid,
        homeTenantId: org.tenantId,
        userType: "member",
        groupId: role.id,
      },
    });
    console.log(`Added ${email}`);
  }
}

async function removeUsers(org: TestOrg) {
  const { uids, rows } = await readState(org);
  console.log(`To remove: ${rows.size} database rows and ${uids.size} Firebase accounts.`);
  if (!args.apply) return;

  await prisma.pbx_users.deleteMany({
    where: { domainId: org.id, email: { in: EMAILS }, updatedBy: CREATED_BY },
  });
  if (uids.size > 0) {
    const { failureCount, errors } = await tenantAuth(org).deleteUsers([...uids.values()]);
    if (failureCount > 0) {
      throw new Error(`${failureCount} accounts were not deleted: ${errors[0]?.error.message}`);
    }
  }
  console.log("Removed.");
}

async function main() {
  if (!args.org) throw new Error("Give the organization's label: --org=<label>");
  const org = await findTestOrg(args.org);
  console.log(`Organization "${args.org}", tenant ${org.tenantId}, staging database.`);
  await (args.remove ? removeUsers(org) : addUsers(org));
  if (!args.apply) console.log("Dry run: nothing was written. Add --apply to write.");
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
