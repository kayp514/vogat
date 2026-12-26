# @vogat/db

The shared database package: Prisma schema, migrations, seed and client for the one PBX database.

Install, Turborepo and repo conventions are in the [root README](../../README.md).

## What it holds

| Path | Contents |
| --- | --- |
| `prisma/schema.prisma` | The schema. Generates the client as TypeScript into `generated/client` (git-ignored). It holds no connection URL. |
| `prisma/migrations/` | Migration history. Never edit a migration that has been applied. |
| `prisma/seed.ts` | Development seed: roles, a default domain, switch defaults. Uses `upsert`, so it is safe to run again. |
| `prisma.config.ts` | Prisma CLI config: schema and migrations paths, seed command, `DATABASE_URL`. |
| `src/index.ts` | `import prisma, { createPrismaClient } from "@vogat/db"`. Server-only (`server-only`). |
| `src/client.ts` | `createPrismaClient`, the only place that calls `new PrismaClient`. The seed and scripts import it directly, because `server-only` fails outside Next.js. |
| `src/types.ts` | `import type { pbx_users, Prisma } from "@vogat/db/types"`. Generated model types only. |

## Who may use it

- `apps/web` (customer app), for runtime queries and types.
- Later: the admin app, the ESL server, and the mobile app (types only, through `@vogat/db/types`).
- **Not `apps/auth`.** The auth app has no database access and must not depend on this package.

## Commands

Run them from the repo root:

```bash
pnpm --filter @vogat/db db:generate   # prisma generate, writes generated/client
pnpm --filter @vogat/db db:migrate    # prisma migrate dev
pnpm --filter @vogat/db db:seed       # prisma db seed (tsx prisma/seed.ts)
pnpm --filter @vogat/db typecheck     # tsc --noEmit
```

`pnpm turbo db:generate` from the root does the same as the first line. `build` and `typecheck` in the apps run it first.

## Prisma version

Prisma 7 (VGT-94). `prisma`, `@prisma/client` and `@prisma/adapter-pg` are pinned to the same exact version; change them together. Do not install `prisma@latest`: that is Prisma 8, which has no matching `@prisma/client`.

- The client uses the `prisma-client` generator and the `pg` driver adapter. There is no native query engine, so nothing has to be copied into a deployment (VGT-156).
- The Prisma CLI needs Node 20.19+, 22.12+ or 24+. The repo uses Node 26.
- `migrate dev` and `migrate reset` no longer run `prisma generate` or the seed. Run `db:generate` and `db:seed` yourself.

## DATABASE_URL

There are two places, one for each kind of use:

- **Prisma CLI** (`db:generate`, `db:migrate`, `db:seed`): `prisma.config.ts` loads `packages/db/.env` through `dotenv/config`. Copy `.env.example` to `.env` and set `DATABASE_URL`.
- **At runtime**: the client reads `DATABASE_URL` from the environment of the app that imports it, so each app sets it in its own `.env`. `createPrismaClient(url)` takes an explicit connection string when an app needs a different role.

`.env` files are git-ignored. Never commit a connection string.

## Schema rules

- Every PBX row belongs to a `pbx_domains` row, directly or through its parent. The domain column has three names (`domain_uuid`, `domain_id_id`, `domainId`), so check each table.
- Only two columns refer to Firebase: `pbx_domains.firebaseTenantId` (one tenant per customer) and `pbx_users.firebaseUid`.
- No profile data. Name and photo come from Firebase. `pbx_users.email` is the one exception, because guest invites need it.
- Platform-only tables (`pbx_sip_profiles`, `pbx_vars`, `pbx_modules`, `pbx_access_controls`, `pbx_default_settings`) have no domain column. They apply to the whole switch and belong to the admin app.
- `auth_group` is the role catalogue. The other `auth_*` tables and `invite` were removed in VGT-10.

## Adding a migration

1. Edit `prisma/schema.prisma`.
2. Create and apply the migration against your development database:

   ```bash
   pnpm --filter @vogat/db db:migrate --name vgt_<n>_short_description
   ```

3. Run `pnpm --filter @vogat/db db:generate` to update the client.
4. Commit the new folder under `prisma/migrations/` together with the schema change.
5. If the change adds a required column or a new reference table, update `prisma/seed.ts` and run `db:seed` to check it. To test the seed from scratch, point `DATABASE_URL` at a throwaway local database and run `pnpm --filter @vogat/db exec prisma migrate reset`, then `db:seed`. It drops every table, so never run it against a shared database.

If `migrate dev` keeps proposing the same `ALTER` with no schema change, a `dbgenerated(...)` default probably does not match the form Postgres stores. Compare with `prisma migrate diff` and write the default the way Postgres prints it.
