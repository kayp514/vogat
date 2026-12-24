import type { RealtimeClient } from '@tern-secure/realtime/nextjs'
import { applyReceipt, isAfter, latest, mergeMessages, mergeRoom, newerMessage, sortRooms } from './merge'
import { ChatError, isTemporary, RequestClient } from './requests'
import type { LoadStatus, Member, Message, MyRoom, PendingMessage, Room } from './types'

/** What the store needs from the realtime connection. */
export interface ChatConnection {
  /** The signed-in user's ID. */
  userId: string
  emit: (event: string, data: unknown) => void
  /** False as soon as the socket is down. */
  isOpen: () => boolean
  registerEventHandler: RealtimeClient['registerEventHandler']
  /** Runs when the connection is back after a drop. */
  onRecovered: RealtimeClient['onRecovered']
}

/** The loaded messages of one room: always the latest ones, without gaps. */
export interface Thread {
  messages: Message[]
  hasOlder: boolean
  isLoadingOlder: boolean
  status: LoadStatus
  error: ChatError | null
}

export interface ChatState {
  /** Latest activity first. */
  roomList: MyRoom[]
  rooms: ReadonlyMap<string, MyRoom>
  roomsStatus: LoadStatus
  roomsError: ChatError | null
  hasMoreRooms: boolean
  isLoadingMoreRooms: boolean
  threads: ReadonlyMap<string, Thread>
  /** Messages not confirmed yet, by room. */
  pending: ReadonlyMap<string, PendingMessage[]>
  /** User IDs, by room. */
  typing: ReadonlyMap<string, string[]>
}

const PAGE_SIZE = 50
const MAX_PAGE_SIZE = 100
const REFRESH_DELAY_MS = 300
const REFRESH_INTERVAL_MS = 2_000
const RETRY_MS = 10_000
const READ_INTERVAL_MS = 1_000
const DELIVERED_INTERVAL_MS = 2_000
/** Together longer than a minute, the window of the server's rate limit. */
const SEND_RETRY_MS = [2_000, 15_000, 45_000]
export const TYPING_SEND_INTERVAL_MS = 3_000
export const TYPING_VISIBLE_MS = 6_000

export const initialChatState: ChatState = {
  roomList: [],
  rooms: new Map(),
  roomsStatus: 'loading',
  roomsError: null,
  hasMoreRooms: false,
  isLoadingMoreRooms: false,
  threads: new Map(),
  pending: new Map(),
  typing: new Map(),
}

export const emptyThread: Thread = {
  messages: [],
  hasOlder: true,
  isLoadingOlder: false,
  status: 'loading',
  error: null,
}

type Timer = ReturnType<typeof setTimeout>

/** What the store tracks for a room without showing it. */
interface RoomWork {
  watchers: number
  /** Watchers that have the room on screen. */
  viewers: number
  /** Changes with every load, so that answers to an earlier one are ignored. */
  load: number
  /** Messages that arrived during a load: its answer may not have them. */
  arrived: Message[] | null
  sending: Promise<void> | null
  sendAttempts: number
  /** Messages up to here, and these ones, are in `unreadCount` already. */
  countedUntil: string | null
  counted: Set<string>
  readUntil: string | null
  readSentAt: number
  typingSentAt: number
}

const newWork = (): RoomWork => ({
  watchers: 0,
  viewers: 0,
  load: 0,
  arrived: null,
  sending: null,
  sendAttempts: 0,
  countedUntil: null,
  counted: new Set(),
  readUntil: null,
  readSentAt: 0,
  typingSentAt: 0,
})

const toChatError = (error: unknown) =>
  error instanceof ChatError ? error : new ChatError('server_error', 'Unexpected error')

/**
 * One user's rooms and messages, kept up to date over the realtime connection.
 * Does nothing until `start` or `watch`, so an app can mount it without using chat.
 */
export class ChatStore {
  private state = initialChatState
  private readonly listeners = new Set<() => void>()
  private readonly requests: RequestClient
  private readonly work = new Map<string, RoomWork>()
  private readonly timers = new Map<string, Timer>()

  private started = false
  private connected = false
  private pageVisible = true

  private refreshing: Promise<void> | null = null
  private refreshStartedAt = 0
  private nextCursor: string | null = null
  /** Rooms that changed, or went away, during a refresh: its answer may be older. */
  private touched = new Set<string>()
  private removed = new Set<string>()
  /** Newest message to confirm as delivered, by room. */
  private readonly toDeliver = new Map<string, Message>()

  constructor(private readonly connection: ChatConnection) {
    this.requests = new RequestClient(connection.emit, this.canSend)
  }

  getState = () => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  /** Listens to the connection. Returns the function that stops everything. */
  attach = () => {
    const { registerEventHandler, onRecovered } = this.connection
    const undo = [
      registerEventHandler('chat:reply', this.requests.onReply),
      registerEventHandler('message:new', this.onMessageNew),
      registerEventHandler('message:updated', this.onMessageUpdated),
      registerEventHandler('room:updated', this.onRoomUpdated),
      registerEventHandler('room:removed', this.onRoomRemoved),
      registerEventHandler('room:receipt', this.onReceipt),
      registerEventHandler('room:typing', this.onTyping),
      onRecovered(() => {
        this.setConnected(false)
        this.setConnected(true)
      }),
    ]
    return () => {
      undo.forEach((stop) => stop())
      this.setConnected(false)
      this.timers.forEach(clearTimeout)
      this.timers.clear()
    }
  }

  setConnected = (connected: boolean) => {
    if (connected === this.connected) return
    this.connected = connected
    if (connected) this.resume()
    else this.pause()
  }

  /** Whether the user can see the page. Nothing is marked as read while they can't. */
  setPageVisible = (visible: boolean) => {
    this.pageVisible = visible
    if (visible) this.work.forEach((_, roomId) => this.readSoon(roomId))
  }

  /** Loads the rooms and keeps them up to date from now on. */
  start = () => {
    if (this.started) return
    this.started = true
    void this.refreshRooms()
  }

  /** Loads a room's messages and keeps them up to date. `isViewed`: mark them as read. */
  watch = (roomId: string, isViewed: boolean) => {
    this.start()
    const work = this.workOf(roomId)
    work.watchers++
    if (isViewed) work.viewers++
    if (this.state.threads.has(roomId)) this.readSoon(roomId)
    else void this.loadThread(roomId)
    return () => {
      work.watchers--
      if (isViewed) work.viewers--
    }
  }

  // Rooms

  loadMoreRooms = async () => {
    if (this.state.isLoadingMoreRooms) return
    this.update({ isLoadingMoreRooms: true })
    try {
      await this.refreshing
      if (!this.nextCursor) return
      const cursor = this.nextCursor
      const page = await this.requests.request('room:list', { limit: PAGE_SIZE, cursor })
      // A refresh in between has its own cursor.
      if (cursor !== this.nextCursor) return
      this.nextCursor = page.nextCursor
      const rooms = new Map(this.state.rooms)
      for (const room of page.rooms) {
        // Rooms that are known are up to date already.
        if (!rooms.has(room.id) && !this.removed.has(room.id)) rooms.set(room.id, this.adopt(room))
      }
      this.updateRooms(rooms, { hasMoreRooms: page.nextCursor !== null })
      this.deliverSoon()
    } finally {
      this.update({ isLoadingMoreRooms: false })
    }
  }

  openDirectRoom = async (userId: string) =>
    this.keepRoom((await this.change(this.requests.request('room:open', { userId }))).room)

  /** Not retried after a lost reply: the server would create a second group. */
  createGroup = async (userIds: string[], title?: string) =>
    this.keepRoom((await this.change(this.requests.request('room:create', { userIds, title }))).room)

  addMembers = async (roomId: string, userIds: string[]) =>
    this.keepRoom((await this.change(this.requests.request('room:add', { roomId, userIds }))).room)

  removeMember = async (roomId: string, userId: string) =>
    this.keepRoom((await this.change(this.requests.request('room:remove', { roomId, userId }))).room)

  leave = async (roomId: string) => {
    await this.change(this.requests.request('room:leave', { roomId }))
    this.dropRoom(roomId)
  }

  setFavorite = async (roomId: string, favorite: boolean) => {
    await this.change(this.requests.request('room:favorite', { roomId, favorite }))
    this.changeRoom(roomId, (room) => ({ ...room, favorite }))
  }

  // Messages

  loadOlder = async (roomId: string) => {
    const thread = this.state.threads.get(roomId)
    const oldest = thread?.messages[0]
    const work = this.workOf(roomId)
    if (!thread || !oldest || !thread.hasOlder || work.arrived) return
    const load = ++work.load
    work.arrived = []
    this.changeThread(roomId, { isLoadingOlder: true })
    try {
      const page = await this.requests.request('message:list', { roomId, limit: PAGE_SIZE, before: oldest.id })
      const current = this.state.threads.get(roomId)
      if (!current || load !== work.load) return
      const arrived = work.arrived ?? []
      this.changeThread(roomId, { messages: mergeMessages(page.messages, current.messages), hasOlder: page.hasMore })
      // Changes to messages of this page that came during the load.
      this.putMessages(roomId, arrived)
    } finally {
      if (load === work.load) {
        work.arrived = null
        this.changeThread(roomId, { isLoadingOlder: false })
      }
    }
  }

  /** Loads the latest messages again, for example after an error. */
  reload = (roomId: string) => void this.loadThread(roomId)

  /** Shows the message as pending at once. It is sent now, or when the connection is back. */
  send = (roomId: string, body: string): string => {
    const message: PendingMessage = {
      clientMessageId: crypto.randomUUID(),
      roomId,
      body,
      createdAt: new Date().toISOString(),
      status: 'sending',
      error: null,
    }
    this.setPending(roomId, [...this.pendingIn(roomId), message])
    this.workOf(roomId).typingSentAt = 0
    if (!this.timers.has(`send ${roomId}`)) void this.sendPending(roomId)
    return message.clientMessageId
  }

  /** Sends a failed message again. The same `clientMessageId` stores it only once. */
  retry = (roomId: string, clientMessageId: string) => {
    this.changePending(roomId, clientMessageId, { status: 'sending', error: null })
    this.workOf(roomId).sendAttempts = 0
    this.clearTimer(`send ${roomId}`)
    void this.sendPending(roomId)
  }

  /** Forgets a failed message. */
  discard = (roomId: string, clientMessageId: string) => {
    this.setPending(
      roomId,
      this.pendingIn(roomId).filter((message) => message.clientMessageId !== clientMessageId || message.status !== 'failed')
    )
  }

  edit = async (roomId: string, messageId: string, body: string) => {
    this.onMessageUpdated(await this.change(this.requests.request('message:edit', { messageId, body }), roomId))
  }

  deleteMessage = async (roomId: string, messageId: string) => {
    this.onMessageUpdated(await this.change(this.requests.request('message:delete', { messageId }), roomId))
  }

  /** Call it on every key press: it sends only what the others need. */
  setTyping = (roomId: string, typing: boolean) => {
    const work = this.workOf(roomId)
    if (typing ? Date.now() - work.typingSentAt < TYPING_SEND_INTERVAL_MS : work.typingSentAt === 0) return
    if (!this.canSend()) return
    work.typingSentAt = typing ? Date.now() : 0
    this.connection.emit('room:typing', { roomId, typing })
  }

  // Connection

  private canSend = () => this.connected && this.connection.isOpen()

  private pause() {
    this.requests.failAll()
    this.work.forEach((work) => {
      work.load++
      work.arrived = null
    })
    const threads = new Map(this.state.threads)
    threads.forEach((thread, roomId) => {
      if (thread.isLoadingOlder) threads.set(roomId, { ...thread, isLoadingOlder: false })
    })
    this.update({ threads, typing: new Map() })
  }

  /** Events are not kept for people who are offline, so everything shown is loaded again. */
  private resume() {
    if (!this.started) return
    const threads = new Map(this.state.threads)
    for (const roomId of threads.keys()) if (!this.workOf(roomId).watchers) threads.delete(roomId)
    this.update({ threads })

    void this.refreshRooms()
    for (const [roomId, work] of this.work) {
      work.sendAttempts = 0
      this.clearTimer(`send ${roomId}`)
      if (work.watchers) void this.loadThread(roomId)
      else void this.sendPending(roomId)
    }
  }

  /** After a lost reply the server may have made the change, so look. */
  private async change<T>(request: Promise<T>, roomId?: string): Promise<T> {
    try {
      return await request
    } catch (error) {
      if (toChatError(error).code === 'timeout') {
        this.refreshSoon()
        if (roomId) void this.loadThread(roomId)
      }
      throw error
    }
  }

  // Loading

  private refreshRooms(): Promise<void> {
    if (!this.started || !this.connected) return Promise.resolve()
    if (this.refreshing) {
      this.refreshSoon()
      return this.refreshing
    }
    this.clearTimer('refresh')
    this.refreshStartedAt = Date.now()
    this.touched.clear()
    this.removed.clear()
    this.refreshing = this.loadRooms().finally(() => {
      this.refreshing = null
    })
    return this.refreshing
  }

  /** Loads as many rooms as there were. */
  private async loadRooms() {
    try {
      const wanted = this.state.rooms.size
      const loaded = new Map<string, MyRoom>()
      let cursor: string | null = null
      do {
        const page: { rooms: MyRoom[]; nextCursor: string | null } = await this.requests.request('room:list', {
          limit: Math.min(Math.max(wanted, PAGE_SIZE), MAX_PAGE_SIZE),
          ...(cursor && { cursor }),
        })
        page.rooms.forEach((room) => loaded.set(room.id, room))
        cursor = page.nextCursor
      } while (cursor && loaded.size < wanted)

      const rooms = new Map<string, MyRoom>()
      for (const [roomId, room] of loaded) {
        const known = this.touched.has(roomId) ? this.state.rooms.get(roomId) : undefined
        if (!this.removed.has(roomId)) rooms.set(roomId, known ?? this.adopt(room))
      }
      for (const [roomId, room] of this.state.rooms) {
        const isOnLaterPage = cursor !== null && this.workOf(roomId).watchers > 0
        if (this.touched.has(roomId) || isOnLaterPage) if (!rooms.has(roomId)) rooms.set(roomId, room)
      }
      this.nextCursor = cursor
      this.updateRooms(rooms, { roomsStatus: 'ready', roomsError: null, hasMoreRooms: cursor !== null })
      if (this.touched.size) this.refreshSoon()

      for (const roomId of rooms.keys()) {
        // The user was removed, and is back.
        const isBack = this.state.threads.get(roomId)?.error?.code === 'not_found'
        if (isBack && this.workOf(roomId).watchers) void this.loadThread(roomId)
        this.readSoon(roomId)
      }
      this.deliverSoon()
    } catch (cause) {
      const error = toChatError(cause)
      // A new connection loads the rooms again.
      if (error.code === 'not_connected') {
        if (this.canSend()) this.refreshSoon()
        return
      }
      this.update({ roomsStatus: 'error', roomsError: error })
      if (isTemporary(error)) this.setTimer('refresh', RETRY_MS, () => void this.refreshRooms())
    }
  }

  private refreshSoon() {
    if (this.timers.has('refresh')) return
    const delay = Math.max(REFRESH_DELAY_MS, this.refreshStartedAt + REFRESH_INTERVAL_MS - Date.now())
    this.setTimer('refresh', delay, () => void this.refreshRooms())
  }

  private async loadThread(roomId: string) {
    const known = this.state.threads.get(roomId)
    if (!known) this.setThread(roomId, emptyThread)
    if (!this.connected) return

    const work = this.workOf(roomId)
    const load = ++work.load
    work.arrived = []
    if (known) this.changeThread(roomId, { isLoadingOlder: false, status: known.messages.length ? known.status : 'loading' })
    try {
      // First, so that a message whose reply was lost is not shown twice.
      await this.sendPending(roomId)
      if (load !== work.load) return
      const limit = Math.min(Math.max(known?.messages.length ?? 0, PAGE_SIZE), MAX_PAGE_SIZE)
      const { messages, hasMore } = await this.requests.request('message:list', { roomId, limit })
      if (load !== work.load) return

      const arrived = work.arrived ?? []
      work.arrived = null
      // Older messages are dropped: edits and deletions of them may have been missed.
      this.setThread(roomId, { messages, hasOlder: hasMore, isLoadingOlder: false, status: 'ready', error: null })
      this.putMessages(roomId, arrived)
      this.readSoon(roomId)
    } catch (cause) {
      if (load !== work.load) return
      work.arrived = null
      const error = toChatError(cause)
      if (error.code === 'not_connected') return
      if (error.code === 'not_found') return this.dropRoom(roomId)
      this.changeThread(roomId, { status: 'error', error })
      if (isTemporary(error)) {
        this.setTimer(`load ${roomId}`, RETRY_MS, () => {
          if (work.watchers) void this.loadThread(roomId)
        })
      }
    }
  }

  // Sending

  /** Sends a room's pending messages one after the other, to keep their order. */
  private sendPending(roomId: string): Promise<void> {
    const work = this.workOf(roomId)
    work.sending ??= this.sendAll(roomId, work).finally(() => {
      work.sending = null
    })
    return work.sending
  }

  private async sendAll(roomId: string, work: RoomWork) {
    while (this.canSend()) {
      const next = this.pendingIn(roomId).find(({ status }) => status === 'sending')
      if (!next) return
      const { body, clientMessageId } = next
      try {
        const { message } = await this.requests.request('message:send', { roomId, body, clientMessageId })
        work.sendAttempts = 0
        this.setPending(
          roomId,
          this.pendingIn(roomId).filter((pending) => pending.clientMessageId !== clientMessageId)
        )
        this.onMessageNew({ message })
      } catch (cause) {
        const error = toChatError(cause)
        // Sent again by the next connection.
        if (error.code === 'not_connected') continue
        const delay = SEND_RETRY_MS[work.sendAttempts]
        if (isTemporary(error) && delay) {
          work.sendAttempts++
          this.setTimer(`send ${roomId}`, delay, () => void this.sendPending(roomId))
          return
        }
        work.sendAttempts = 0
        this.changePending(roomId, clientMessageId, { status: 'failed', error: error.code })
      }
    }
  }

  private pendingIn = (roomId: string) => this.state.pending.get(roomId) ?? []

  private setPending(roomId: string, messages: PendingMessage[]) {
    const pending = new Map(this.state.pending)
    if (messages.length) pending.set(roomId, messages)
    else pending.delete(roomId)
    this.update({ pending })
  }

  private changePending(roomId: string, clientMessageId: string, change: Partial<PendingMessage>) {
    this.setPending(
      roomId,
      this.pendingIn(roomId).map((message) => (message.clientMessageId === clientMessageId ? { ...message, ...change } : message))
    )
  }

  // Events

  /** Also for the reply to `message:send`: the tab that sends a message gets no event for it. */
  private onMessageNew = ({ message }: { message: Message }) => {
    if (!this.started) return
    const { roomId, senderId, createdAt } = message
    this.putMessages(roomId, [message])
    if (senderId) this.stopTyping(roomId, senderId)

    const room = this.state.rooms.get(roomId)
    if (!room) return this.refreshSoon()

    const work = this.workOf(roomId)
    const isCounted = !isAfter(createdAt, work.countedUntil) || work.counted.has(message.id)
    work.counted.add(message.id)
    const isLatest = !isAfter(room.lastMessage?.createdAt, createdAt)
    let { unreadCount, members } = room
    if (!isCounted && senderId === this.connection.userId) {
      // Sending marks the room as read for the sender, without a receipt.
      members = applyReceipt(members, { userId: senderId, lastReadAt: createdAt, lastDeliveredAt: createdAt })
      if (isLatest) unreadCount = 0
      else this.refreshSoon()
    } else if (!isCounted && this.isUnread(message, this.meIn(room))) {
      unreadCount++
    }
    this.changeRoom(roomId, () => ({
      ...room,
      members,
      unreadCount,
      lastMessage: isLatest ? newerMessage(room.lastMessage?.id === message.id ? room.lastMessage : null, message) : room.lastMessage,
      lastMessageAt: latest(room.lastMessageAt, createdAt),
    }))
    this.readSoon(roomId)
    this.deliverSoon(roomId)
  }

  private onMessageUpdated = ({ message }: { message: Message }) => {
    if (!this.started) return
    this.putMessages(message.roomId, [message])
    const room = this.state.rooms.get(message.roomId)
    if (!room) return
    if (room.lastMessage?.id === message.id) {
      this.changeRoom(room.id, () => ({ ...room, lastMessage: newerMessage(room.lastMessage, message) }))
    }
    // A deleted message may have been counted as unread. Only the server knows.
    if (message.deletedAt && this.isUnread({ ...message, deletedAt: null }, this.meIn(room))) this.refreshSoon()
  }

  private onRoomUpdated = ({ room }: { room: Room }) => {
    if (!this.started) return
    if (this.state.rooms.has(room.id)) this.changeRoom(room.id, (known) => mergeRoom(known, room))
    else this.refreshSoon()
  }

  private onRoomRemoved = ({ roomId }: { roomId: string }) => {
    if (this.started) this.dropRoom(roomId)
  }

  private onReceipt = (receipt: {
    roomId: string
    userId: string
    lastReadAt: string | null
    lastDeliveredAt: string | null
  }) => {
    if (!this.started) return
    const room = this.state.rooms.get(receipt.roomId)
    if (!room) {
      if (this.refreshing) this.refreshSoon()
      return
    }
    // Another tab of this user has read the room.
    const hasRead = receipt.userId === this.connection.userId && isAfter(receipt.lastReadAt, this.meIn(room)?.lastReadAt)
    const hasReadAll = hasRead && !isAfter(room.lastMessageAt, receipt.lastReadAt)
    this.changeRoom(room.id, () => ({
      ...room,
      members: applyReceipt(room.members, receipt),
      unreadCount: hasReadAll ? 0 : room.unreadCount,
    }))
    // The event has no unread count.
    if (hasRead && !hasReadAll) this.refreshSoon()
  }

  private onTyping = ({ roomId, userId, typing }: { roomId: string; userId: string; typing: boolean }) => {
    if (!this.started || userId === this.connection.userId) return
    if (!typing) return this.stopTyping(roomId, userId)
    const users = this.state.typing.get(roomId) ?? []
    if (!users.includes(userId)) this.update({ typing: new Map(this.state.typing).set(roomId, [...users, userId]) })
    this.setTimer(`typing ${roomId} ${userId}`, TYPING_VISIBLE_MS, () => this.stopTyping(roomId, userId))
  }

  private stopTyping(roomId: string, userId: string) {
    this.clearTimer(`typing ${roomId} ${userId}`)
    const users = this.state.typing.get(roomId)
    if (!users?.includes(userId)) return
    const typing = new Map(this.state.typing)
    if (users.length === 1) typing.delete(roomId)
    else typing.set(roomId, users.filter((id) => id !== userId))
    this.update({ typing })
  }

  // Read and delivered

  /** Tells the server what the user has read, at most once a second and room. */
  private readSoon(roomId: string) {
    if (!this.messageToRead(roomId) || this.timers.has(`read ${roomId}`)) return
    const delay = Math.max(0, this.workOf(roomId).readSentAt + READ_INTERVAL_MS - Date.now())
    this.setTimer(`read ${roomId}`, delay, () => void this.sendRead(roomId))
  }

  private messageToRead(roomId: string): Message | undefined {
    const work = this.workOf(roomId)
    const thread = this.state.threads.get(roomId)
    if (!this.pageVisible || !work.viewers || thread?.status !== 'ready' || !this.canSend()) return
    const newest = thread.messages.at(-1)
    if (!newest || newest.senderId === this.connection.userId) return
    const room = this.state.rooms.get(roomId)
    const readUntil = latest(work.readUntil, (room && this.meIn(room)?.lastReadAt) ?? null)
    return isAfter(newest.createdAt, readUntil) ? newest : undefined
  }

  private async sendRead(roomId: string) {
    const message = this.messageToRead(roomId)
    if (!message) return
    const work = this.workOf(roomId)
    const { readUntil } = work
    work.readUntil = message.createdAt
    work.readSentAt = Date.now()
    this.toDeliver.delete(roomId)
    try {
      const { unreadCount } = await this.requests.request('room:read', { roomId, messageId: message.id })
      this.changeRoom(roomId, (room) => {
        const members = applyReceipt(room.members, {
          userId: this.connection.userId,
          lastReadAt: message.createdAt,
          lastDeliveredAt: message.createdAt,
        })
        const me = members.find(({ userId }) => userId === this.connection.userId)
        // Messages that came during the request are not in the server's count.
        const isCurrent = !isAfter(room.lastMessageAt, message.createdAt)
        const newer = this.state.threads.get(roomId)?.messages.filter((other) => this.isUnread(other, me)) ?? []
        return { ...room, members, unreadCount: isCurrent ? unreadCount : newer.length }
      })
      this.readSoon(roomId)
    } catch (cause) {
      work.readUntil = readUntil
      const error = toChatError(cause)
      if (isTemporary(error) && error.code !== 'not_connected') {
        this.setTimer(`read ${roomId}`, RETRY_MS, () => void this.sendRead(roomId))
      }
    }
  }

  /**
   * Confirms the latest message of a room, or of every loaded room, as received.
   * One room at a time: after a long absence there can be many.
   */
  private deliverSoon(only?: string) {
    const rooms = only ? [this.state.rooms.get(only)] : this.state.roomList
    for (const room of rooms) {
      if (room?.lastMessage && this.needsDelivered(room, room.lastMessage)) this.toDeliver.set(room.id, room.lastMessage)
    }
    if (!this.toDeliver.size || this.timers.has('delivered')) return
    this.setTimer('delivered', DELIVERED_INTERVAL_MS, () => void this.sendDelivered())
  }

  private needsDelivered(room: MyRoom, message: Message) {
    return message.senderId !== this.connection.userId && isAfter(message.createdAt, this.meIn(room)?.lastDeliveredAt)
  }

  private async sendDelivered() {
    for (const [roomId, message] of this.toDeliver) {
      this.toDeliver.delete(roomId)
      const room = this.state.rooms.get(roomId)
      if (!room || !this.needsDelivered(room, message)) continue
      try {
        await this.requests.request('room:delivered', { roomId, messageId: message.id })
        this.changeRoom(roomId, (current) => ({
          ...current,
          members: applyReceipt(current.members, {
            userId: this.connection.userId,
            lastReadAt: null,
            lastDeliveredAt: message.createdAt,
          }),
        }))
      } catch {
        // The next message, or the next connection, confirms this one too.
      }
      break
    }
    if (this.toDeliver.size && this.canSend()) {
      this.setTimer('delivered', DELIVERED_INTERVAL_MS, () => void this.sendDelivered())
    }
  }

  // State

  private meIn = (room: Room) => room.members.find(({ userId }) => userId === this.connection.userId)

  private isUnread = (message: Message, me: Member | undefined) =>
    message.kind !== 'system' &&
    message.senderId !== null &&
    message.senderId !== this.connection.userId &&
    !message.deletedAt &&
    isAfter(message.createdAt, me?.lastReadAt)

  private workOf(roomId: string): RoomWork {
    let work = this.work.get(roomId)
    if (!work) this.work.set(roomId, (work = newWork()))
    return work
  }

  /** Takes a room from the server, with its unread count. */
  private adopt(room: MyRoom): MyRoom {
    const work = this.workOf(room.id)
    work.countedUntil = room.lastMessage?.createdAt ?? null
    work.counted.clear()
    return room
  }

  private keepRoom(room: MyRoom): MyRoom {
    this.touched.add(room.id)
    this.removed.delete(room.id)
    this.updateRooms(new Map(this.state.rooms).set(room.id, this.adopt(room)))
    return room
  }

  private changeRoom(roomId: string, change: (room: MyRoom) => MyRoom) {
    this.touched.add(roomId)
    const room = this.state.rooms.get(roomId)
    if (room) this.updateRooms(new Map(this.state.rooms).set(roomId, change(room)))
  }

  /** The user left, was removed, or never had access. */
  private dropRoom(roomId: string) {
    this.touched.delete(roomId)
    this.removed.add(roomId)
    this.toDeliver.delete(roomId)
    const work = this.workOf(roomId)
    work.load++
    work.arrived = null
    work.readUntil = null

    const rooms = new Map(this.state.rooms)
    const threads = new Map(this.state.threads)
    const pending = new Map(this.state.pending)
    const typing = new Map(this.state.typing)
    for (const map of [rooms, threads, pending, typing]) map.delete(roomId)
    if (work.watchers) {
      const error = new ChatError('not_found', 'Room not found')
      threads.set(roomId, { ...emptyThread, hasOlder: false, status: 'error', error })
    }
    this.updateRooms(rooms, { threads, pending, typing })
  }

  /** Adds messages to a loaded room, except those that belong to a part not loaded yet. */
  private putMessages(roomId: string, messages: Message[]) {
    this.work.get(roomId)?.arrived?.push(...messages)
    const thread = this.state.threads.get(roomId)
    if (!thread || thread.status === 'loading' || !messages.length) return
    const oldest = thread.messages[0]?.createdAt
    const fitting = messages.filter(({ createdAt }) => !thread.hasOlder || (oldest && createdAt >= oldest))
    if (fitting.length) this.changeThread(roomId, { messages: mergeMessages(thread.messages, fitting) })
  }

  private setThread(roomId: string, thread: Thread) {
    this.update({ threads: new Map(this.state.threads).set(roomId, thread) })
  }

  private changeThread(roomId: string, change: Partial<Thread>) {
    const thread = this.state.threads.get(roomId)
    if (thread) this.setThread(roomId, { ...thread, ...change })
  }

  private updateRooms(rooms: ReadonlyMap<string, MyRoom>, change: Partial<ChatState> = {}) {
    this.update({ ...change, rooms, roomList: sortRooms(rooms.values()) })
  }

  private update(change: Partial<ChatState>) {
    this.state = { ...this.state, ...change }
    this.listeners.forEach((listener) => listener())
  }

  /** One timer per name; a new one replaces the old. */
  private setTimer(name: string, delay: number, run: () => void) {
    this.clearTimer(name)
    this.timers.set(
      name,
      setTimeout(() => {
        this.timers.delete(name)
        run()
      }, delay)
    )
  }

  private clearTimer(name: string) {
    clearTimeout(this.timers.get(name))
    this.timers.delete(name)
  }
}
