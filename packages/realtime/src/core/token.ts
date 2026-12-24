/** A client token from the app's token route (see `createRealtimeTokenHandler`). */
export interface RealtimeToken {
  token: string
  /** ISO 8601. */
  expiresAt: string
}

/** The token route did not return a token. `status` is null when there was no answer. */
export class TokenRequestError extends Error {
  constructor(readonly status: number | null) {
    super(status === null ? 'The token route did not answer' : `The token route answered ${status}`)
  }
}

/** Renew a token this long before it expires, so it is still valid when the server checks it. */
const EXPIRY_MARGIN_MS = 60_000

// Below the realtime server's connect timeout (10 s): the socket is already open
// while a reconnect waits for its token.
const REQUEST_TIMEOUT_MS = 8_000

export interface TokenSource {
  /** The current token, or a new one when it is missing or about to expire. */
  get(): Promise<string>
  /** Forgets the current token, so the next `get` asks for a new one. */
  invalidate(): void
}

/** Holds the client token in memory only. Simultaneous callers share one request. */
export function createTokenSource(tokenUrl: string): TokenSource {
  let current: { token: string; expiresAt: number } | null = null
  let pending: Promise<string> | null = null

  const request = async (): Promise<string> => {
    let response: Response
    try {
      response = await fetch(tokenUrl, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      })
    } catch {
      throw new TokenRequestError(null)
    }
    if (!response.ok) throw new TokenRequestError(response.status)

    let body: RealtimeToken
    try {
      body = await response.json()
    } catch {
      throw new TokenRequestError(null)
    }
    current = { token: body.token, expiresAt: Date.parse(body.expiresAt) }
    return body.token
  }

  return {
    get() {
      if (current && current.expiresAt - Date.now() > EXPIRY_MARGIN_MS) return Promise.resolve(current.token)
      pending ??= request().finally(() => {
        pending = null
      })
      return pending
    },
    invalidate() {
      current = null
    },
  }
}
