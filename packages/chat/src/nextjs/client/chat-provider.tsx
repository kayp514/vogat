'use client'

import { useEffect, useMemo, type ReactNode } from 'react'
import { useRealtimeClient } from '@tern-secure/realtime/nextjs'
import { ChatStore } from '../../core/chat-store'
import { ChatStoreCtx } from './chat-context'

/**
 * Holds the signed-in user's rooms and messages for the chat hooks. Use it inside
 * `RealtimeProvider`. It makes no requests until one of the hooks is used.
 */
export function ChatProvider({ children }: { children: ReactNode }) {
  const { socket, clientId, isConnected, registerEventHandler, onRecovered } = useRealtimeClient()
  const store = useMemo(
    () =>
      new ChatStore({
        userId: clientId,
        emit: (event, data) => socket?.emit(event, data),
        isOpen: () => socket?.connected ?? false,
        registerEventHandler,
        onRecovered,
      }),
    [socket, clientId, registerEventHandler, onRecovered]
  )

  useEffect(() => store.attach(), [store])
  useEffect(() => store.setConnected(isConnected), [store, isConnected])
  useEffect(() => {
    const onChange = () => store.setPageVisible(document.visibilityState === 'visible')
    onChange()
    document.addEventListener('visibilitychange', onChange)
    return () => document.removeEventListener('visibilitychange', onChange)
  }, [store])

  return <ChatStoreCtx.Provider value={store}>{children}</ChatStoreCtx.Provider>
}
