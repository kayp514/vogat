'use client'

import { useMemo } from 'react'
import type { MyRoom } from '../../core/types'
import { useChatStore } from './chat-context'

/** Both reject with a `ChatError`. */
export interface UseCreateRoom {
  /** The direct room with a user. The same two people always get the same one. */
  openDirect: (userId: string) => Promise<MyRoom>
  /**
   * A new group, owned by the signed-in user. After `timeout` or `not_connected` it may
   * exist all the same: look in `useRooms` before trying again.
   */
  createGroup: (userIds: string[], title?: string) => Promise<MyRoom>
}

export function useCreateRoom(): UseCreateRoom {
  const store = useChatStore()
  return useMemo(() => ({ openDirect: store.openDirectRoom, createGroup: store.createGroup }), [store])
}
