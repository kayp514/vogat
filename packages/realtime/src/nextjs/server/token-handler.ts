/** How other users see this user. The server keeps the one sent with the last token request. */
export interface RealtimeProfile {
  name?: string
  /** Image URL. */
  avatar?: string
}

/** Who the token is for, decided by the app from its own session. */
export type RealtimeIdentity =
  | { status: 'allowed'; userId: string; tenantId?: string; profile?: RealtimeProfile }
  | { status: 'signed_out' }
  | { status: 'forbidden' }

export interface RealtimeTokenHandlerOptions {
  /** Realtime server base URL, for example `https://realtime.example.com`. */
  serverUrl: string | undefined
  /** The app's secret on the realtime server. Server only; never sent to the browser. */
  appSecret: string | undefined
  getIdentity: () => Promise<RealtimeIdentity>
}

// Below the client's own timeout for this route (8 s).
const REQUEST_TIMEOUT_MS = 5_000

// The server refuses the whole request, so no token, when a profile is over its limits.
const MAX_NAME_LENGTH = 200
const MAX_AVATAR_LENGTH = 2_048

/** Shortens a long name, and leaves out an avatar that is too long: a cut URL is broken. */
const fitProfile = ({ name, avatar }: RealtimeProfile): RealtimeProfile => ({
  name: name?.slice(0, MAX_NAME_LENGTH),
  avatar: avatar && avatar.length <= MAX_AVATAR_LENGTH ? avatar : undefined,
})

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
  })

/**
 * POST route handler that gives the signed-in user a short-lived client token.
 * The user, tenant and profile come from `getIdentity`, never from the request.
 *
 * 401 signed out, 403 not allowed, 5xx when no token could be issued.
 */
export function createRealtimeTokenHandler({ serverUrl, appSecret, getIdentity }: RealtimeTokenHandlerOptions) {
  return async (): Promise<Response> => {
    try {
      const identity = await getIdentity()
      if (identity.status === 'signed_out') return json({ error: 'Not signed in' }, 401)
      if (identity.status === 'forbidden') return json({ error: 'Not allowed' }, 403)

      if (!serverUrl || !appSecret) {
        console.error('Realtime token: the server URL or the app secret is not configured')
        return json({ error: 'Realtime is not configured' }, 500)
      }

      const response = await fetch(new URL('/v1/tokens', serverUrl), {
        method: 'POST',
        headers: { Authorization: `Bearer ${appSecret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: identity.userId,
          tenantId: identity.tenantId,
          profile: identity.profile && fitProfile(identity.profile),
        }),
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
      if (!response.ok) {
        console.error(`Realtime token: the realtime server answered ${response.status}`)
        return json({ error: 'Realtime is unavailable' }, response.status === 429 || response.status === 503 ? 503 : 502)
      }

      const { token, expiresAt } = await response.json()
      if (typeof token !== 'string' || typeof expiresAt !== 'string') throw new TypeError('Unexpected token response')
      return json({ token, expiresAt })
    } catch (error) {
      // The name only: messages can contain hosts or user data.
      console.error('Realtime token failed:', error instanceof Error ? error.name : 'unknown error')
      return json({ error: 'Realtime is unavailable' }, 503)
    }
  }
}
