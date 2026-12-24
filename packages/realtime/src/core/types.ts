export type UserStatus = 'online' | 'offline' | 'away' | 'busy' | 'dnd' | 'unknown'

export interface Presence {
  status: UserStatus
  customMessage?: string
}

export interface PresenceUpdate {
  clientId: string
  presence: {
    status: UserStatus
    customMessage?: string
    lastUpdated: string
    socketId: string
  }
}

/** Progress until the first connection. `ready_for_socket`: signed in, the socket may connect. */
export type ConnectionState =
  | 'idle'
  | 'authenticating'
  | 'ready_for_socket'
  | 'error'

/**
 * Connection lifecycle events, for the app to show as it likes (toasts, banners).
 * The package renders no UI.
 */
export type RealtimeEvent =
  | { type: 'connected' }
  | { type: 'disconnected'; reason: string }
  | { type: 'reconnecting'; attempt: number }
  | { type: 'reconnected'; attempt: number }
  /** The connection stopped and does not come back until `retry`. */
  | { type: 'error'; title: string; description: string; retry: () => void }

export type RealtimeEventHandler = (event: RealtimeEvent) => void
