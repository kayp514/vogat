'use client'

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react"
import { initialSnapshot, RealtimeConnection } from "../../core/connection"
import type { Presence, RealtimeEventHandler } from "../../core/types"
import { RealtimeStatusCtx, type RealtimeStatus } from "./auth-context"
import { RealtimeClientCtx, type RealtimeClient } from "./connection-context"

export interface RealtimeProviderProps {
  children: ReactNode
  /** The realtime server's socket URL, for example `wss://realtime.example.com`. */
  url: string
  /** The signed-in user's ID. The server takes the real ID from the token. */
  clientId: string
  /** The app's token route, made with `createRealtimeTokenHandler`. */
  tokenUrl?: string
  /** Rendered instead of `children` until the first token arrives, never during a reconnect. */
  fallback?: ReactNode
  /** Connection lifecycle and errors, for the app to display. */
  onEvent?: RealtimeEventHandler
}

const getInitialSnapshot = () => initialSnapshot

/**
 * Gets a token from the app's token route and holds one encrypted socket
 * connection to the realtime server.
 */
export function RealtimeProvider({ tokenUrl = '/api/ternsecure-realtime/token', ...props }: RealtimeProviderProps) {
  // A connection belongs to one user: another user gets a new one.
  return <Connection key={`${props.clientId} ${props.url} ${tokenUrl}`} tokenUrl={tokenUrl} {...props} />
}

function Connection({
  children,
  url,
  clientId,
  tokenUrl,
  fallback,
  onEvent,
}: RealtimeProviderProps & { tokenUrl: string }) {
  const [connection] = useState(() => new RealtimeConnection({ url, tokenUrl, clientId }))
  const { connectionState, authError, hasLoaded, isConnected, connectionError, socketId, presenceState } =
    useSyncExternalStore(connection.subscribe, connection.getSnapshot, getInitialSnapshot)

  useEffect(() => (onEvent ? connection.onEvent(onEvent) : undefined), [connection, onEvent])

  useEffect(() => {
    connection.start()
    return connection.stop
  }, [connection])

  const setPresence = useCallback(
    (presence: Presence) => {
      if (connection.getSnapshot().isConnected) {
        connection.socket?.emit("presence:update", presence)
      } else {
        console.warn("Cannot set presence - socket not connected")
      }
    },
    [connection]
  )

  const status = useMemo<RealtimeStatus>(
    () => ({ connectionState, authError, reAuthenticate: connection.restart }),
    [connectionState, authError, connection]
  )
  const client = useMemo<RealtimeClient>(
    () => ({
      socket: hasLoaded ? connection.socket : null,
      isConnected,
      connectionError,
      socketId,
      clientId,
      presenceState,
      setPresence,
      disconnect: connection.stop,
      registerEventHandler: connection.registerEventHandler,
      onRecovered: connection.onRecovered,
    }),
    [connection, hasLoaded, isConnected, connectionError, socketId, clientId, presenceState, setPresence]
  )

  return (
    <RealtimeStatusCtx.Provider value={status}>
      <RealtimeClientCtx.Provider value={client}>{hasLoaded ? children : fallback}</RealtimeClientCtx.Provider>
    </RealtimeStatusCtx.Provider>
  )
}
