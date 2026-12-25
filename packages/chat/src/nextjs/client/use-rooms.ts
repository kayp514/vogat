'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { initialChatState } from '../../core/chat-store'
import type { ChatError } from '../../core/requests'
import type { LoadStatus, MyRoom } from '../../core/types'
import { useChatStore } from './chat-context'

export interface UseRooms {
  /** The user's rooms, latest activity first. */
  rooms: MyRoom[]
  /** Other members who are typing, by room ID. */
  typing: ReadonlyMap<string, string[]>
  status: LoadStatus
  error: ChatError | null
  hasMore: boolean
  isLoadingMore: boolean
  loadMore: () => Promise<void>
  /** Rejects with a `ChatError`. */
  setFavorite: (roomId: string, favorite: boolean) => Promise<void>
}

const getInitialState = () => initialChatState

/** The signed-in user's rooms, with unread counts and favorites, kept up to date. */
export function useRooms(): UseRooms {
  const store = useChatStore()
  const state = useSyncExternalStore(store.subscribe, store.getState, getInitialState)
  const { roomList, typing, roomsStatus, roomsError, hasMoreRooms, isLoadingMoreRooms } = state

  useEffect(() => store.start(), [store])

  return useMemo(
    () => ({
      rooms: roomList,
      typing,
      status: roomsStatus,
      error: roomsError,
      hasMore: hasMoreRooms,
      isLoadingMore: isLoadingMoreRooms,
      loadMore: store.loadMoreRooms,
      setFavorite: store.setFavorite,
    }),
    [store, roomList, typing, roomsStatus, roomsError, hasMoreRooms, isLoadingMoreRooms]
  )
}
