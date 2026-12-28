# Customer app (`@vogat/web`)

The app customers use to manage their PBX domain: extensions, dialplans, SIP trunks, users, settings. It also serves the configuration that FreeSWITCH fetches.

Install, Turborepo and repo conventions are in the [root README](../../README.md).

## What it serves

- **`<org>.app.ternsecure.com`**, one organization per host. `proxy.ts` takes the label in front of `NEXT_PUBLIC_ROOT_DOMAIN`, looks it up as `pbx_domains.portalName` and passes the row to server code (`getCurrentOrg()` in `lib/org.ts`). An unknown or disabled label shows the not-found page (VGT-14). Paths carry no slug: `acme.app.ternsecure.com/users` (VGT-19).
- **`app.ternsecure.com`**, the bare root domain, is never an organization. `/` redirects to `/onboarding`; organization pages there show the not-found page.
- **FreeSWITCH config routes** `/api/v1/xmlhandler` and `/api/v1/httpapihandler`. The switch calls them, browsers don't. They must stay outside the user session check.

## Auth

The auth app ([`apps/auth`](../auth/README.md)) signs users in and creates the session cookie. This app only verifies it, server side, through `@tern-secure/nextjs/server` (`proxy.ts` and `auth()`).

Target design (spike section 5):

- No sign-in pages and no `/api/auth` here. Signed-out users are redirected to the auth app with `redirect_url` and `org_id`.
- `proxy.ts` resolves the org from the host and checks that the user is an active member or guest of it (VGT-14, VGT-16, VGT-55). See "Access check" below.
- Server pages and server actions re-check membership and role in `pbx_users`. The proxy check alone is not enough.

Current state, still to change:

- `app/api/auth` still exists here (VGT-21). `/sign-in` and `/sign-up` only redirect to the auth app.
- `proxy.ts` does not exclude `/api/v1/xmlhandler` and `/api/v1/httpapihandler` yet, so the switch's requests go through `auth.protect()`. Making them public needs a way to authenticate the switch first, because they return SIP credentials.

### Access check

The session cookie is shared by every org host, so `proxy.ts` also checks for an active `pbx_users` row in the org (`lib/access.ts`). A user without one gets status 403: the no-access page (`app/no-access`) for a page, JSON for an API call, a form or a server action.

- The proxy remembers for 60 seconds that an org is enabled and that a user has access. Set `ORG_ACCESS_CACHE_SECONDS` to change it; `0` turns it off.
- Removing a guest or member, or disabling an org, takes effect within that time. Adding one takes effect at once, because "no access" and "unknown org" are never remembered.
- A server action sent after the session has ended, or for an unknown or disabled org, is refused and the browser reloads the page, which leads to sign-in or the not-found page (VGT-169).
- In layouts, route handlers and server actions, call `isActiveMember` (`lib/db/membership.ts`), which always reads the database.
- The check does not look at the role: every active member and guest passes. The admin guard is VGT-93.
- `/accept-invite`, `/api/auth` and the FreeSWITCH routes skip it. `/api/ternsecure-realtime/token` does its own check.

## Folder guide

| Path | What is there |
| --- | --- |
| `app/` | App Router root. |
| `app/(shell)/` | Shared shell (VGT-114): the layout requires the org and holds the voice (`@tern-secure/voice`), realtime, chat and React Query providers, the icon rail, the call overlay and the incoming-call card (`components/calls-chat/call-shell.tsx`). They stay mounted across soft navigations, so a call survives moving between `/` and `/admin`. |
| `app/(shell)/page.tsx` | Calls and chat app at the org root (VGT-91, from dev-vogat-v1). Chat uses the rooms of `@tern-secure/chat`; names of people who never opened Vogat come from `GET /api/members` (VGT-100). The Contacts tab lists members, the shared directory and personal contacts, from `GET /api/address-book` on `pbx_contacts`; the shared directory is managed at `/admin/contacts` (VGT-101). Calls use the manual SIP settings dialog for now (VGT-104). |
| `app/(shell)/admin/` | Customer admin under `/admin` (VGT-90): overview (`/admin`), dialplan, SIP trunks, users, settings, switch. The layout renders the admin sidebar and header next to the icon rail. |
| `components/calls-chat/`, `lib/calls-chat/`, `ternsecure-realtime/` | Components, the saved SIP settings getter and the realtime client used by `app/(shell)`. SIP itself is in `packages/voice` (VGT-116). |
| `app/onboarding/` | Creates a new organization for a signed-in user with no `pbx_users` row, then sends them to `https://<portalName>.<root domain>/`. A user who already has one is sent to their org's host. |
| `app/api/v1/` | Route handlers: FreeSWITCH config (`xmlhandler`, `httpapihandler`) and the domains, users and invites APIs. |
| `app/actions.ts` | Server actions. |
| `components/` | UI components; `components/ui` is shadcn/ui. |
| `ctx/`, `hooks/` | React context providers and hooks. |
| `lib/db/` | Queries and types on top of `@vogat/db`. |
| `proxy.ts` | Next.js proxy (formerly middleware): resolves the org from the host, then checks the session and the user's access to the org, before every matched request. |
| `instrumentation*.ts`, `sentry.*.config.ts` | TernSecure instrumentation and Sentry. |

## Run

From the repo root:

```bash
pnpm --filter @vogat/web dev   # https://<org>.app.localhost:3000
```

Run the auth app as well (`pnpm --filter auth dev`, port 5001), or use `pnpm dev` to start both. For org subdomains in development, see the root README.

## Environment

Copy `.env.example` to `.env` in this folder and fill it in. Never commit `.env`.

| Group | Variables | Used for |
| --- | --- | --- |
| Database | `DATABASE_URL` | Read by `@vogat/db` at runtime. Only this app connects to the database. |
| Firebase Admin | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Verifying session cookies and Admin SDK calls on the server. |
| Firebase client | `NEXT_PUBLIC_FIREBASE_*` | Firebase web config read by TernSecure. Must be the same Firebase project as the auth app. |
| Access check | `ORG_ACCESS_CACHE_SECONDS` | Optional. How long the proxy remembers that an org is enabled and that a user has access (default 60). |
| Sign-in URLs | `NEXT_PUBLIC_SIGN_IN_URL`, `NEXT_PUBLIC_SIGN_UP_URL` | Where the proxy sends signed-out users. In the target design, the auth app's `/sign-in`. |
| Calls and chat | `NEXT_PUBLIC_SOCKET_URL`, `TERNSECURE_REALTIME_SECRET` | The realtime server for presence and chat, and the app's secret on it. Only the token route (`app/api/ternsecure-realtime/token`) reads the secret; the browser gets a token that lasts 15 minutes. |
| Root domain | `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_AUTH_PORT` | Base domain (`app.ternsecure.com`, or `app.localhost` in dev) and the auth app's dev port. The proxy resolves the org from `<portalName>.<root domain>`; `lib/hosts.ts` also derives the auth app's origin from them for `TernSecureProvider`. |
| Services | `NEXT_PUBLIC_API_URL`, `REALTIME_VGT_URL`, `PUBSUB_SWITCH_PROVISIONING_TOPIC` | API base URL, realtime switch service, and the Pub/Sub topic for provisioning. |
| SIP domain | `SIP_DOMAIN_SUFFIX` | Suffix of the SIP domain written at signup (`pbx_domains.name`). Optional; defaults to `app.ternsecure.com`. |

Variables to watch:

- `NEXT_PUBLIC_SIGN_IN_FORCE_REDIRECT_URL` and `NEXT_PUBLIC_SIGN_UP_FORCE_REDIRECT_URL` must stay **empty**. A value overrides `redirect_url`, and users would no longer return to the page they asked for.
- `FIREBASE_PRIVATE_KEYY` (double Y) is read by nothing. It looks like a typo left over from editing the key; use `FIREBASE_PRIVATE_KEY`.
- `pbx_domains.name` is the SIP domain, not the web host. New ones are `<label>.<SIP_DOMAIN_SUFFIX>` (default `app.ternsecure.com`) in every environment, so a development org `acme.app.localhost` has the SIP domain `acme.app.ternsecure.com`.
- `DATABASE_URL_local`, `DATABASE_URL_remote`, `POSTGRES_*`, `NEXT_PUBLIC_APP_ID` and `NEXT_PUBLIC_APP_KEY` are not read by this app's code. Keep them only if a script outside the app needs them.
