'use client'

import { createContext, useContext } from 'react'
import type { ChatStore } from '../../core/chat-store'

export const ChatStoreCtx = createContext<ChatStore | null>(null)
ChatStoreCtx.displayName = 'ChatStoreContext'

export function useChatStore(): ChatStore {
  const store = useContext(ChatStoreCtx)
  if (!store) throw new Error('The chat hooks must be used within a ChatProvider')
  return store
}
