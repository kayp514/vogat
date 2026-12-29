# Auth app (`auth`)

The one sign-in for every organization. Customers' apps send signed-out users here, and this app sends them back after sign-in.

Install, Turborepo and repo conventions are in the [root README](../../README.md).

## What it serves

`auth.app.ternsecure.com`:

| Path | Purpose |
| --- | --- |
| `/sign-in`, `/sign-up` | TernSecure `<SignIn>` and `<SignUp>` |
| `/api/auth/*` | Creates and refreshes the server session cookie, and handles sign-out (clears the cookie, revokes refresh tokens) |
| `/__/auth/*`, `/__/firebase/*` | Rewritten to the Firebase auth domain (see `next.config.ts`) |

The session cookie is set on `.app.ternsecure.com` (`.app.localhost` in development), so every org host receives it ([TAS-8](https://lifesprintcare.atlassian.net/browse/TAS-8), VGT-60). `lib/auth.ts` holds one `authCookies` object, used by the API handler and by `proxy.ts`, so a token refresh keeps the same domain ([TAS-13](https://lifesprintcare.atlassian.net/browse/TAS-13), VGT-64). The customer app uses the same settings.

## Sign-up

1. `<SignUp strategy="email_code">` asks for an email address and sends a 6-digit code to it. No password is chosen here.
2. The correct code creates the account, or signs in to the one that address already has.
3. The user continues to `/onboarding` in the customer app, unless there is a `redirect_url`. They choose their password there, in the last step.

`lib/email-code.ts` stores the codes in Upstash Redis and sends them with Resend. When a required variable is missing, codes are off and the server log names the variable.

To test without sending emails, set `EMAIL_CODE_TEST_CODE` and sign up with any address at `example.test`. This works in development and on staging, and is refused in production.

## No database

This app has no database access and must not depend on `@vogat/db`. Every PBX check (does the org exist, is the user a member or guest) runs in the customer app.

## Inputs

The customer app's proxy sends users to `/sign-in` with two query parameters:

| Parameter | Meaning | Rule |
| --- | --- | --- |
| `redirect_url` | The full URL to return to after sign-in | Only `https://*.app.ternsecure.com` may be accepted. Anything else is ignored. |
| `org_id` | The Firebase tenant ID of the org, chosen by the customer app | A hint only: it picks which tenant to sign in against. The customer proxy always re-checks the cookie's tenant, so a tampered `org_id` gains nothing. |

Neither rule is in place yet:

- With `allowedRedirectOrigins` unset, the SDK allows every origin ([TAS-6](https://lifesprintcare.atlassian.net/browse/TAS-6)).
- `org_id` is not read yet; the tenant is not chosen per request ([TAS-9](https://lifesprintcare.atlassian.net/browse/TAS-9)).

## TernSecure SDK notes

- `<SignIn>` and `<SignUp>` need `routing="path"` and `path="/sign-in"` (or `/sign-up`). With the default hash router they ignore `?redirect_url` ([VGT-52](https://lifesprintcare.atlassian.net/browse/VGT-52), [TAS-11](https://lifesprintcare.atlassian.net/browse/TAS-11)). Both pages use path routing.
- Open SDK gaps that block the full flow:
  - [TAS-6](https://lifesprintcare.atlassian.net/browse/TAS-6): cross-origin redirect allow-list.
  - [TAS-9](https://lifesprintcare.atlassian.net/browse/TAS-9): per-request tenant.

## Run

From the repo root:

```bash
pnpm --filter auth dev   # https://auth.app.localhost:5001
```

## Environment

Copy `.env.example` to `.env` in this folder and fill it in. Never commit `.env`.

| Group | Variables | Used for |
| --- | --- | --- |
| Firebase Admin | `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY` | Creating session cookies in `/api/auth` |
| Firebase client | `NEXT_PUBLIC_FIREBASE_*` | Firebase web config for the sign-in UI. Must be the same Firebase project as the customer app. |
| Sign-up codes | `KV_REST_API_URL`, `KV_REST_API_TOKEN`, `RESEND_API_KEY`, `EMAIL_CODE_SECRET`, `EMAIL_CODE_TEST_CODE` | Storing and sending the codes. Use a different `EMAIL_CODE_SECRET` (at least 32 random characters) in each environment. Never set the test code in production. |
| Sign-in URLs | `NEXT_PUBLIC_SIGN_IN_URL=/sign-in`, `NEXT_PUBLIC_SIGN_UP_URL=/sign-up` | This app's own pages |
| Redirect overrides | `NEXT_PUBLIC_SIGN_IN_FORCE_REDIRECT_URL`, `NEXT_PUBLIC_SIGN_UP_FORCE_REDIRECT_URL` | Leave empty. A value overrides `redirect_url`. |
| Root domain | `NEXT_PUBLIC_ROOT_DOMAIN`, `NEXT_PUBLIC_AUTH_PORT` | Base domain (`app.ternsecure.com`, or `app.localhost` in dev) and this app's dev port. `lib/hosts.ts` builds the `apiUrl` and the session cookie domain (`SESSION_COOKIE_DOMAIN`) from them. |

No `DATABASE_URL`: this app must not have one.
