'use client'

import { useEffect, useMemo, useSyncExternalStore } from 'react'
import { emptyThread, initialChatState } from '../../core/chat-store'
import type { ChatError } from '../../core/requests'
import type { LoadStatus, Message, MyRoom, PendingMessage } from '../../core/types'
import { useChatStore } from './chat-context'

export interface UseRoomOptions {
  /** False while the room is mounted but not on screen: its messages are then not marked as read. */
  isViewed?: boolean
}

/** Functions that return a promise reject with a `ChatError`. */
export interface UseRoom {
  /** Null while the room is not in the loaded part of the user's rooms. */
  room: MyRoom | null
  /** The latest messages without gaps, oldest first. */
  messages: Message[]
  /** This user's messages that the server has not confirmed yet. Show them after `messages`. */
  pending: PendingMessage[]
  /** Other members who are typing. */
  typingUserIds: string[]
  status: LoadStatus
  /** `not_found`: the user left, was removed, or never had access. */
  error: ChatError | null
  hasOlder: boolean
  isLoadingOlder: boolean
  loadOlder: () => Promise<void>
  reload: () => void
  /** Returns the `clientMessageId` of the pending message. */
  send: (body: string) => string
  retry: (clientMessageId: string) => void
  discard: (clientMessageId: string) => void
  edit: (messageId: string, body: string) => Promise<void>
  remove: (messageId: string) => Promise<void>
  /** Call it on every key press; it limits what is sent. */
  setTyping: (typing: boolean) => void
  addMembers: (userIds: string[]) => Promise<MyRoom>
  removeMember: (userId: string) => Promise<MyRoom>
  leave: () => Promise<void>
}

const NONE: never[] = []
const getInitialState = () => initialChatState

/** One room: its messages, and everything the user can do in it. */
export function useRoom(roomId: string, { isViewed = true }: UseRoomOptions = {}): UseRoom {
  const store = useChatStore()
  const state = useSyncExternalStore(store.subscribe, store.getState, getInitialState)
  const room = state.rooms.get(roomId) ?? null
  const thread = state.threads.get(roomId) ?? emptyThread
  const pending = state.pending.get(roomId) ?? NONE
  const typingUserIds = state.typing.get(roomId) ?? NONE

  useEffect(() => store.watch(roomId, isViewed), [store, roomId, isViewed])

  const actions = useMemo(
    () => ({
      loadOlder: () => store.loadOlder(roomId),
      reload: () => store.reload(roomId),
      send: (body: string) => store.send(roomId, body),
      retry: (clientMessageId: string) => store.retry(roomId, clientMessageId),
      discard: (clientMessageId: string) => store.discard(roomId, clientMessageId),
      edit: (messageId: string, body: string) => store.edit(roomId, messageId, body),
      remove: (messageId: string) => store.deleteMessage(roomId, messageId),
      setTyping: (typing: boolean) => store.setTyping(roomId, typing),
      addMembers: (userIds: string[]) => store.addMembers(roomId, userIds),
      removeMember: (userId: string) => store.removeMember(roomId, userId),
      leave: () => store.leave(roomId),
    }),
    [store, roomId]
  )

  return useMemo(
    () => ({ room, pending, typingUserIds, ...thread, ...actions }),
    [room, pending, typingUserIds, thread, actions]
  )
}
