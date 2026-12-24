'use client'

import { createContext, useContext } from "react"
import type { ConnectionState } from "../../core/types"

export interface RealtimeStatus {
  connectionState: ConnectionState
  authError: string | null
  /** Drops the connection and connects again with a new token. */
  reAuthenticate: () => void
}

const initialStatus: RealtimeStatus = {
  connectionState: 'idle',
  authError: null,
  reAuthenticate: () => {},
}

export const RealtimeStatusCtx = createContext<RealtimeStatus>(initialStatus)
RealtimeStatusCtx.displayName = "RealtimeStatusContext"

/** Sign-in progress. Usable in the provider's `fallback` and in its children. */
export function useRealtimeStatus(): RealtimeStatus {
  return useContext(RealtimeStatusCtx)
}
