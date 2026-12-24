'use client'

import { createContext, useContext } from "react"
import type { Socket } from 'socket.io-client'
import type { EventHandler } from "../../core/connection"
import type { Presence, PresenceUpdate } from "../../core/types"

export type { EventHandler }

export interface RealtimeClient {
  /** The socket.io socket. `emit` encrypts, and waits until the connection is ready. */
  socket: Socket | null
  isConnected: boolean
  connectionError: string | null
  socketId: string | null
  /** The signed-in user's ID, as passed to `RealtimeProvider`. */
  clientId: string
  presenceState: Map<string, PresenceUpdate>
  setPresence: (presence: Presence) => void
  disconnect: () => void
  /** Handlers for events that arrive encrypted in the `binary` envelope. */
  registerEventHandler: (eventName: string, handler: EventHandler) => () => void
  /** Runs after every reconnect: the server has forgotten the subscriptions by then. */
  onRecovered: (handler: () => void) => () => void
}

const initialClient: RealtimeClient = {
  socket: null,
  isConnected: false,
  connectionError: null,
  socketId: null,
  clientId: '',
  presenceState: new Map(),
  setPresence: () => {},
  disconnect: () => {},
  registerEventHandler: () => () => {},
  onRecovered: () => () => {},
}

export const RealtimeClientCtx = createContext<RealtimeClient>(initialClient)
RealtimeClientCtx.displayName = "RealtimeClientContext"

/**
 * Low-level access to the connection, for protocol packages such as chat
 * (until `@tern-secure/chat`, VGT-122). Apps should prefer the higher-level hooks.
 */
export function useRealtimeClient(): RealtimeClient {
  return useContext(RealtimeClientCtx)
}
