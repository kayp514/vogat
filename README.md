# vogat

A multi-tenant cloud PBX sold as SaaS. Every customer is a separate domain on **one shared FreeSWITCH** instance, with their data in **one shared PostgreSQL database**, where every PBX row belongs to a `pbx_domains` row. Identity lives in **Firebase Identity Platform**, with **one Firebase tenant per customer**. Customers sign in once on a shared auth app and land on their own organization at `<org>.app.ternsecure.com`.

The design is in the spike: [Auth redirect path, org, Prisma](https://lifesprintcare.atlassian.net/wiki/spaces/ICII/pages/16941058).

Repository: [kayp514/vogat](https://github.com/kayp514/vogat). It was named `vgtpbx-clientui` until [VGT-43](https://lifesprintcare.atlassian.net/browse/VGT-43); GitHub redirects the old URL.

## Layout

```text
vogat/
├── apps/
│   ├── web/               customer app: <org>.app.ternsecure.com, FreeSWITCH config routes
│   ├── auth/              auth app: auth.app.ternsecure.com, no database access
│   └── chat-playground/   test page for @tern-secure/chat, development only, never deployed
├── packages/
│   ├── db/                @vogat/db: Prisma schema, migrations, seed, client
│   └── voice/             @tern-secure/voice: softphone (sip.js) core and Next.js provider
├── turbo.json
└── pnpm-workspace.yaml    apps/*, packages/*
```

| Folder | Package | README |
| --- | --- | --- |
| `apps/web` | `@vogat/web` | [Customer app](apps/web/README.md) |
| `apps/auth` | `auth` | [Auth app](apps/auth/README.md) |
| `apps/chat-playground` | `@vogat/chat-playground` | [Chat playground](apps/chat-playground/README.md) |
| `packages/db` | `@vogat/db` | [Database package](packages/db/README.md) |
| `packages/voice` | `@tern-secure/voice` | [Voice package](packages/voice/README.md) |
| `packages/chat` | `@tern-secure/chat` | [Chat package](packages/chat/README.md) |

## How the apps fit together

1. A user opens `https://acme.app.ternsecure.com/extensions` without a session.
2. The customer app's proxy redirects to `https://auth.app.ternsecure.com/sign-in?redirect_url=<that URL>&org_id=<acme's Firebase tenant ID>`.
3. The auth app signs the user in against that tenant. `/api/auth` sets the session cookie on `.app.ternsecure.com`.
4. The auth app redirects to `redirect_url`. The browser sends the cookie to `acme.app.ternsecure.com`.
5. The customer app's proxy verifies the cookie and checks that the user is a member or guest of the org. Server pages and actions check again.

Several steps are not built yet. Some wait on TernSecure SDK changes: the redirect allow-list ([TAS-6](https://lifesprintcare.atlassian.net/browse/TAS-6)) and the per-request tenant ([TAS-9](https://lifesprintcare.atlassian.net/browse/TAS-9)). The cookie domain is done (TAS-8, VGT-60). The org is resolved from the host (VGT-14); the proxy checks that the user is an active member or guest of it (VGT-16, VGT-55). See spike sections 5.2 to 5.5.

## Prerequisites

- **Node 26.** `engines.node` is `26.x` (root, `apps/web`, `apps/auth`), and `.nvmrc` holds `26`. Node 20 is discontinued on the hosting platform (VGT-65).
- **pnpm 10.** `packageManager` pins `pnpm@10.10.0`. Run `corepack enable` to get the pinned version.
- **PostgreSQL** for the PBX database.
- **A Firebase project with Identity Platform** (multi-tenancy enabled) and a service account for the Admin SDK.
- **[mkcert](https://github.com/FiloSottile/mkcert)** for the local HTTPS certificate (see [Local subdomains](#local-subdomains)).

## Install and run

```bash
pnpm install
pnpm db:generate   # generate the Prisma client into packages/db/generated
pnpm dev:certs     # once: local HTTPS certificate (see "Local subdomains")
pnpm dev           # start every app
```

| Script | What it does |
| --- | --- |
| `pnpm dev` | `turbo dev`: both apps at once |
| `pnpm build` | `turbo build` |
| `pnpm lint` | `turbo lint` |
| `pnpm typecheck` | `turbo typecheck` |
| `pnpm db:generate` | `turbo db:generate`: Prisma client |

To run a single app, filter by package name:

```bash
pnpm --filter @vogat/web dev   # customer app, https://<org>.app.localhost:3000
pnpm --filter auth dev               # auth app, https://auth.app.localhost:5001
```

## Database

The schema, migrations and seed live in [`packages/db/prisma`](packages/db/README.md):

```bash
pnpm --filter @vogat/db db:migrate   # prisma migrate dev
pnpm --filter @vogat/db db:seed      # seed roles, default domain, switch defaults
```

Only the customer app connects to the database. The auth app has no database access.

## Environment

Every app and package has its own `.env`, copied from its `.env.example`. `.env` files are git-ignored. Never put secrets in a README or an example file.

| Where | Needs |
| --- | --- |
| `apps/web/.env` | Database URL, Firebase Admin, Firebase client config, sign-in URLs, root domain, switch services |
| `apps/auth/.env` | Firebase Admin, Firebase client config, its own sign-in URLs, root domain. No database URL. |
| `packages/db/.env` | `DATABASE_URL` for the Prisma CLI (`db:migrate`, `db:seed`) |

Each app's README lists its variables.

## Local subdomains

The sign-in flow can't be tested on plain `localhost`: two apps run at once, and the session cookie has to be shared across subdomains. In development every host lives under `app.localhost`, the way production uses `app.ternsecure.com`:

| Host | App |
| --- | --- |
| `https://auth.app.localhost:5001` | auth app |
| `https://acme.app.localhost:3000` | customer app, org `acme` |
| `https://globex.app.localhost:3000` | customer app, org `globex` |

Any `<org>.app.localhost:3000` reaches the customer app. Chrome, Firefox, Safari and curl resolve every `*.localhost` name to `127.0.0.1`, so `/etc/hosts` needs no edits. Each app keeps its own port, because cookies ignore ports.

### One-time setup

1. Install [mkcert](https://github.com/FiloSottile/mkcert), for example `sudo apt install mkcert libnss3-tools` or `brew install mkcert nss`. `mkcert -install` in the next step does **not** install mkcert; it needs the binary first. Check with `mkcert -version`.
2. Trust its local CA. Run it as your own user, **not** with `sudo`. mkcert calls `sudo` itself where it needs to. With `sudo`, the CA is created under `/root`, so later certificates come from a different CA that your browser doesn't trust.

   ```bash
   mkcert -install
   ```

   Install the CA on the machine that runs your **browser**. If you develop on a remote VM (VS Code Remote, SSH), run `mkcert -CAROOT` on the VM, copy `rootCA.pem` from that folder to your laptop, then run `CAROOT=<folder with rootCA.pem> mkcert -install` there. Never copy `rootCA-key.pem`.

3. Create the wildcard certificate in `certs/` (git-ignored):

   ```bash
   pnpm dev:certs
   ```

   It covers `*.app.localhost`, `app.localhost`, `localhost`, `127.0.0.1` and `::1`. Both apps read it from `../../certs/`.
4. In `apps/web/.env` and `apps/auth/.env`, set:

   ```bash
   NEXT_PUBLIC_ROOT_DOMAIN=app.localhost
   NEXT_PUBLIC_AUTH_PORT=5001
   ```

   In `apps/web/.env`, also set:

   ```bash
   NEXT_PUBLIC_SIGN_IN_URL=https://auth.app.localhost:5001/sign-in
   NEXT_PUBLIC_SIGN_UP_URL=https://auth.app.localhost:5001/sign-up
   ```

5. In the Firebase console, add `auth.app.localhost` under **Authentication → Settings → Authorized domains**. If the web API key has HTTP referrer restrictions, add `https://*.app.localhost:*/*` there too.

### Run

```bash
pnpm dev   # or: pnpm turbo dev
```

Open `https://acme.app.localhost:3000`. Signed out, it redirects to `https://auth.app.localhost:5001/sign-in?redirect_url=https%3A%2F%2Facme.app.localhost%3A3000%2F`. Both dev servers serve HTTPS only, so `http://` URLs do not answer.

### Base domain

Both apps read the base domain from `NEXT_PUBLIC_ROOT_DOMAIN` through `lib/hosts.ts`. The two copies must stay in sync.

- It defaults to `app.ternsecure.com`.
- `AUTH_ORIGIN` (`https://auth.<root domain>[:NEXT_PUBLIC_AUTH_PORT]`) is the auth app's origin. The proxy builds the sign-in and sign-up URLs from it.
- `AUTH_API_URL` is the `apiUrl` passed to `TernSecureProvider` in both apps: `AUTH_ORIGIN` on localhost, the bare host (`auth.app.ternsecure.com`) in production, because the SDK adds `https://` itself there (VGT-155).
- In production, set `NEXT_PUBLIC_ROOT_DOMAIN=app.ternsecure.com` and leave `NEXT_PUBLIC_AUTH_PORT` empty.

### Known gaps

- **Cross-origin calls to `/api/auth` are refused.** The customer app's `TernSecureProvider` calls the auth app's API (`apiUrl` is `AUTH_API_URL`) from another origin. In the TernSecure SDK (canary v20261205194300):
  - the allowed origins default to an empty list, so every cross-origin request gets `403 CORS_ORIGIN_NOT_ALLOWED`;
  - the preflight response sends the configured list joined into one `Access-Control-Allow-Origin` header instead of the request's origin, so only a single exact origin can work, never several entries or a pattern such as `*.app.ternsecure.com`; `*` cannot be used with cookies;
  - the actual `GET`/`POST` responses carry no `Access-Control-Allow-Origin` header at all.
- **Secure cookies.** Unless `cookies.secure` is set, the SDK sets `Secure` only when `NODE_ENV=production`. Both dev servers use HTTPS, so `Secure` cookies are accepted when they are set.

No longer gaps: the session cookie is shared on `.app.localhost` (`.app.ternsecure.com` in production) since TernSecure added the cookie `domain` option ([TAS-8](https://lifesprintcare.atlassian.net/browse/TAS-8), VGT-60). Both apps pass the same `authCookies` from `lib/auth.ts` to the API handler and to the proxy, so a token refresh on an org host rewrites the shared cookie instead of adding a host-only one ([TAS-13](https://lifesprintcare.atlassian.net/browse/TAS-13), VGT-64).

## Turborepo

`turbo.json` defines the tasks `build`, `dev`, `lint`, `typecheck` and `db:generate`:

- `build` and `typecheck` depend on `^db:generate`, so the Prisma client in `@vogat/db` is generated before any app that uses it is built or type-checked. `typecheck` also depends on `db:generate`, because `@vogat/db` checks its own types against the client.
- `db:generate` is cached on `prisma/schema.prisma` and `prisma.config.ts`.
- `dev` is persistent and never cached.

### Environment variables in Turborepo

Turborepo runs tasks in strict environment mode: a task only sees the variables declared in `turbo.json`. `NEXT_PUBLIC_*` variables are included automatically for the Next.js apps.

- Server variables (database, Firebase Admin, TernSecure, services, Sentry) are listed in `globalPassThroughEnv`. They reach every task, including the Vercel build, but do not change the cache key.
- When code starts reading a new server variable, add it there. Otherwise it is empty in builds run through Turborepo, and Vercel warns that it is "missing from turbo.json".
- `prisma generate` (`db:generate`) does not need `DATABASE_URL`. Only `db:migrate` and `db:seed` connect to the database (VGT-66).

### Vercel build of the customer app

`apps/web/vercel.json` sets the build command of the Vercel project `vogat` to `apps/web/scripts/vercel-build.sh`:

- On the `staging` branch, it applies the migrations to the staging database and then builds. It stops if `DATABASE_URL` (pooled address) or `MIGRATE_DATABASE_URL` (direct address) is missing, or if they are not the same database.
- On every other branch, including `main`, it only builds. Production migrations are applied by hand.

## Staging

Staging is the `staging` branch, deployed by Vercel to `app.staging.ternsecure.com`, with the auth app at `auth.app.staging.ternsecure.com`. It has its own database. Every staging address asks for a Vercel login first. Setup, variables and common problems: [Vogat staging environment](https://lifesprintcare.atlassian.net/wiki/spaces/ICII/pages/21922039).

**Never merge `staging` into `main` or into a feature branch.** It holds work that is not approved yet. A feature reaches production only through its own pull request to `main`.

### Test a change

1. Create the feature branch from `main` and open a pull request to `main`.
2. Merge the feature branch into `staging`:

   ```bash
   git fetch origin
   git switch staging
   git pull --ff-only
   git merge --no-ff origin/feature/VGT-<n>-short-description
   git push origin staging
   ```

3. Wait for Vercel. The build of `vogat` applies new migrations to the staging database first.
4. Test. Make fixes on the feature branch, then merge it into `staging` again.
5. Once approved, apply the production migration if there is one, then merge the pull request into `main`.

Vercel skips a project that the push does not affect. To deploy it anyway, use **Deployments > Create Deployment** in that project and enter `staging`.

Staging and production share one Firebase project. Never copy organizations or users from production: deleting a copied user on staging would delete the real account.

### Reset staging

Reset after a release, or when staging is in a bad state. This removes every unfinished feature from `staging`, so tell the other developers first. It needs admin rights on the repository.

1. In Neon, open the branch `staging` and choose **Reset from parent**. Its data is replaced by `staging-base`, which holds the test organizations.
2. Put the Git branch back on `main`, plus one empty commit. Without that commit, Vercel can reuse the deployment of `main` and not build staging:

   ```bash
   git fetch origin
   NEW=$(git commit-tree "origin/main^{tree}" -p origin/main -m "Reset staging to main")
   git push --force-with-lease origin "$NEW:refs/heads/staging"
   ```

3. If Vercel skips `vogat-auth` and the reset removed a change to it, deploy it by hand.
4. Merge the features that are still being tested into `staging` again. In a clone that already has `staging`, first run `git fetch origin && git switch staging && git reset --hard origin/staging`, which discards local commits on `staging`.

After a release with a migration, also run `prisma migrate deploy` on `staging-base`, so the next reset starts from the current schema.

## Planned, not created yet

No empty packages are created for these:

- `apps/admin`: platform admin app (switch-wide settings, staff access).
- `apps/esl-server`: FreeSWITCH event socket service.
- `infra/`: switch deployment as code. It stays outside the pnpm workspace unless it is TypeScript.
- A mobile app, which will use the `@vogat/db` types.

## Conventions

- **Jira:** project [VGT](https://lifesprintcare.atlassian.net/browse/VGT).
- **Branches:** `feature/VGT-<n>-short-description`.
- **Commits:** start with the story key, for example `VGT-46 extract Prisma into packages/db`.
