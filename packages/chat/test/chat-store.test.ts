import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ChatStore, TYPING_VISIBLE_MS } from '../src/core/chat-store'
import { REPLY_TIMEOUT_MS } from '../src/core/requests'
import type { Member, Message, MyRoom, Room } from '../src/core/types'

const ME = 'ann'
const OTHER = 'bob'
const time = (minute: number) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString()

const member = (userId: string, change: Partial<Member> = {}): Member => ({
  userId,
  kind: 'user',
  role: 'member',
  externalRef: null,
  joinedAt: time(0),
  leftAt: null,
  lastReadAt: null,
  lastDeliveredAt: null,
  ...change,
})

const message = (minute: number, change: Partial<Message> = {}): Message => ({
  id: `m${minute}`,
  roomId: 'r1',
  senderId: OTHER,
  kind: 'text',
  body: `message ${minute}`,
  metadata: null,
  createdAt: time(minute),
  editedAt: null,
  deletedAt: null,
  ...change,
})

const room = (id: string, change: Partial<MyRoom> = {}): MyRoom => ({
  id,
  type: 'direct',
  channel: 'internal',
  title: null,
  metadata: null,
  createdBy: ME,
  createdAt: time(0),
  lastMessageAt: change.lastMessage?.createdAt ?? null,
  members: [member(ME), member(OTHER)],
  favorite: false,
  unreadCount: 0,
  lastMessage: null,
  ...change,
})

/** `room:updated` carries a Room, without what only the user sees. */
const asRoom = ({ favorite: _f, unreadCount: _u, lastMessage: _l, ...rest }: MyRoom): Room => rest // eslint-disable-line @typescript-eslint/no-unused-vars

type Payload = Record<string, unknown> & { requestId: string }

/** Plays the realtime connection and the server. */
class FakeServer {
  open = true
  sent: { event: string; data: Payload }[] = []
  handlers = new Map<string, (data: unknown) => void>()
  recovered: () => void = () => {}
  /** Answers a request. No answer: the reply is lost, or `reply` gives it later. */
  answers: Record<string, (data: Payload) => unknown> = {
    'room:list': () => ({ rooms: [], nextCursor: null }),
    'message:list': () => ({ messages: [], hasMore: false }),
    'room:read': () => ({ unreadCount: 0 }),
    'room:delivered': () => ({}),
  }

  store = new ChatStore({
    userId: ME,
    emit: (event, data) => this.receive(event, data as Payload),
    isOpen: () => this.open,
    registerEventHandler: (event, handler) => {
      this.handlers.set(event, handler)
      return () => this.handlers.delete(event)
    },
    onRecovered: (handler) => {
      this.recovered = handler
      return () => {}
    },
  })

  private receive(event: string, data: Payload) {
    this.sent.push({ event, data })
    const answer = this.answers[event]?.(data)
    if (answer instanceof Error) {
      this.push('chat:reply', { requestId: data.requestId, ok: false, error: { code: answer.message, message: '' } })
    } else if (answer !== undefined) {
      this.push('chat:reply', { requestId: data.requestId, ok: true, data: answer })
    }
  }

  push(event: string, data: unknown) {
    this.handlers.get(event)?.(data)
  }
  requests(event: string) {
    return this.sent.filter((request) => request.event === event).map(({ data }) => data)
  }
  drop() {
    this.open = false
    this.store.setConnected(false)
  }
  reconnect() {
    this.open = true
    this.recovered()
  }
}

let server: FakeServer
let store: ChatStore
const settle = (ms = 0) => vi.advanceTimersByTimeAsync(ms)
const ids = (roomId = 'r1') => store.getState().threads.get(roomId)?.messages.map(({ id }) => id)
const roomOf = (roomId = 'r1') => store.getState().rooms.get(roomId)!

beforeEach(() => {
  vi.useFakeTimers()
  server = new FakeServer()
  store = server.store
  store.attach()
  store.setConnected(true)
})
afterEach(() => vi.useRealTimers())

/** A room with messages 1 and 2, the second one unread. */
async function openRoom(isViewed = false) {
  const last = message(2)
  server.answers['room:list'] = () => ({
    rooms: [room('r1', { lastMessage: last, unreadCount: 1, members: [member(ME, { lastReadAt: time(1) }), member(OTHER)] })],
    nextCursor: null,
  })
  server.answers['message:list'] = () => ({ messages: [message(1), last], hasMore: false })
  const close = store.watch('r1', isViewed)
  await settle()
  return close
}

describe('requests', () => {
  it('sends nothing until chat is used', async () => {
    server.push('message:new', { message: message(1) })
    server.drop()
    server.reconnect()
    await settle(60_000)
    expect(server.sent).toEqual([])
  })

  it('matches replies by requestId, in any order', async () => {
    const first = store.openDirectRoom('bob')
    const second = store.openDirectRoom('cid')
    const [a, b] = server.requests('room:open')
    server.push('chat:reply', { requestId: b.requestId, ok: true, data: { room: room('r-cid') } })
    server.push('chat:reply', { requestId: a.requestId, ok: true, data: { room: room('r-bob') } })
    expect((await first).id).toBe('r-bob')
    expect((await second).id).toBe('r-cid')
  })

  it('reports an error code of the server', async () => {
    server.answers['room:add'] = () => new Error('forbidden')
    await expect(store.addMembers('r1', ['cid'])).rejects.toMatchObject({ code: 'forbidden' })
  })

  it('gives up on a lost reply, looks at the rooms again, and does not repeat the request', async () => {
    store.start()
    await settle()
    const result = expect(store.createGroup(['bob'], 'Team')).rejects.toMatchObject({ code: 'timeout' })
    await settle(REPLY_TIMEOUT_MS + 5_000)
    await result
    expect(server.requests('room:create')).toHaveLength(1)
    expect(server.requests('room:list')).toHaveLength(2)
  })

  it('sends nothing while disconnected, and fails what was waiting', async () => {
    const waiting = expect(store.openDirectRoom('bob')).rejects.toMatchObject({ code: 'not_connected' })
    server.drop()
    await waiting
    await expect(store.createGroup(['bob'])).rejects.toMatchObject({ code: 'not_connected' })
    expect(server.requests('room:create')).toEqual([])
  })
})

describe('rooms', () => {
  it('pages through the rooms, latest activity first', async () => {
    const all = [3, 2, 1].map((n) => room(`r${n}`, { lastMessageAt: time(n) }))
    server.answers['room:list'] = ({ cursor }) =>
      cursor ? { rooms: all.slice(2), nextCursor: null } : { rooms: all.slice(0, 2), nextCursor: 'next' }
    store.start()
    await settle()
    expect(store.getState().hasMoreRooms).toBe(true)
    await store.loadMoreRooms()
    expect(store.getState().roomList.map(({ id }) => id)).toEqual(['r3', 'r2', 'r1'])
    expect(store.getState().hasMoreRooms).toBe(false)
  })

  it('keeps favorite, unread count and last message when a room is updated', async () => {
    const mine = room('r1', { favorite: true, unreadCount: 2, lastMessage: message(2) })
    server.answers['room:list'] = () => ({ rooms: [mine], nextCursor: null })
    store.start()
    await settle()
    server.push('room:updated', { room: asRoom({ ...mine, title: 'New', members: [...mine.members, member('cid')] }) })
    expect(roomOf()).toMatchObject({ title: 'New', favorite: true, unreadCount: 2, lastMessage: { id: 'm2' } })
    expect(roomOf().members).toHaveLength(3)
  })

  it('loads the rooms once for a new room and its first message', async () => {
    store.start()
    await settle(5_000)
    const created = room('r1', { lastMessage: message(1), unreadCount: 1 })
    server.answers['room:list'] = () => ({ rooms: [created], nextCursor: null })
    server.push('room:updated', { room: asRoom(created) })
    server.push('message:new', { message: message(1) })
    await settle(5_000)
    expect(server.requests('room:list')).toHaveLength(2)
    expect(roomOf().unreadCount).toBe(1)
  })

  it('changes a favorite after the server agreed', async () => {
    await openRoom()
    server.answers['room:favorite'] = () => new Error('server_error')
    await expect(store.setFavorite('r1', true)).rejects.toMatchObject({ code: 'server_error' })
    expect(roomOf().favorite).toBe(false)
    server.answers['room:favorite'] = () => ({})
    await store.setFavorite('r1', true)
    expect(roomOf().favorite).toBe(true)
  })

  it('forgets a room when the user is removed, and loads it again when they are back', async () => {
    await openRoom()
    server.push('room:removed', { roomId: 'r1' })
    expect(store.getState().rooms.size).toBe(0)
    expect(store.getState().threads.get('r1')).toMatchObject({ messages: [], status: 'error', error: { code: 'not_found' } })
    server.push('room:updated', { room: asRoom(room('r1')) })
    await settle(5_000)
    expect(ids()).toEqual(['m1', 'm2'])
  })

  it('does not bring a room back from an answer older than the removal', async () => {
    await openRoom()
    server.answers['room:list'] = () => undefined
    server.push('room:updated', { room: asRoom(room('r2')) })
    await settle(3_000)
    const { requestId } = server.requests('room:list').at(-1)!
    server.push('room:removed', { roomId: 'r1' })
    server.push('chat:reply', { requestId, ok: true, data: { rooms: [room('r1'), room('r2')], nextCursor: null } })
    await settle()
    expect([...store.getState().rooms.keys()]).toEqual(['r2'])
  })
})

describe('unread counts', () => {
  it('counts messages of other people once', async () => {
    await openRoom()
    server.push('message:new', { message: message(2) })
    expect(roomOf().unreadCount).toBe(1)
    server.push('message:new', { message: message(4) })
    server.push('message:new', { message: message(3) })
    server.push('message:new', { message: message(4) })
    server.push('message:new', { message: message(5, { senderId: null, kind: 'system' }) })
    expect(roomOf()).toMatchObject({ unreadCount: 3, lastMessage: { id: 'm5' } })
  })

  it('is zero when another tab of the user sends a message or reads everything', async () => {
    await openRoom()
    server.push('message:new', { message: message(3, { senderId: ME }) })
    expect(roomOf().unreadCount).toBe(0)
    server.push('message:new', { message: message(4) })
    expect(roomOf().unreadCount).toBe(1)
    server.push('room:receipt', { roomId: 'r1', userId: ME, lastReadAt: time(4), lastDeliveredAt: time(4) })
    expect(roomOf().unreadCount).toBe(0)
  })

  it('asks the server when another tab read only a part, or a message was deleted', async () => {
    await openRoom()
    await settle(5_000)
    server.push('message:new', { message: message(3) })
    server.push('message:new', { message: message(4) })
    server.push('room:receipt', { roomId: 'r1', userId: ME, lastReadAt: time(3), lastDeliveredAt: time(4) })
    await settle(5_000)
    expect(server.requests('room:list')).toHaveLength(2)
    server.push('message:updated', { message: message(4, { body: '', deletedAt: time(5) }) })
    await settle(5_000)
    expect(server.requests('room:list')).toHaveLength(3)
  })

  it('keeps receipts of other members, and never moves them back', async () => {
    await openRoom()
    server.push('room:receipt', { roomId: 'r1', userId: OTHER, lastReadAt: time(2), lastDeliveredAt: time(2) })
    server.push('room:receipt', { roomId: 'r1', userId: OTHER, lastReadAt: time(1), lastDeliveredAt: time(1) })
    expect(roomOf().members[1]).toMatchObject({ lastReadAt: time(2), lastDeliveredAt: time(2) })
    expect(roomOf().unreadCount).toBe(1)
  })
})

describe('read and delivered', () => {
  it('marks a room as read only when it is viewed on a visible page', async () => {
    store.setPageVisible(false)
    const close = await openRoom(true)
    await settle(1_500)
    expect(server.requests('room:read')).toEqual([])
    store.setPageVisible(true)
    await settle()
    expect(server.requests('room:read')).toMatchObject([{ messageId: 'm2' }])
    expect(roomOf().unreadCount).toBe(0)
    close()
    server.push('message:new', { message: message(3) })
    await settle(1_500)
    expect(server.requests('room:read')).toHaveLength(1)
    expect(roomOf().unreadCount).toBe(1)
  })

  it('combines many messages into few requests', async () => {
    await openRoom(true)
    await settle(5_000)
    for (let n = 3; n < 23; n++) server.push('message:new', { message: message(n) })
    await settle(5_000)
    expect(server.requests('room:read').map(({ messageId }) => messageId)).toEqual(['m2', 'm22'])
    expect(server.requests('room:delivered')).toEqual([])
    expect(roomOf().unreadCount).toBe(0)
  })

  it('confirms messages of rooms that are not open, one room at a time', async () => {
    server.answers['room:list'] = () => ({
      rooms: [
        room('r1', { lastMessage: message(1) }),
        room('r2', { lastMessage: message(2, { roomId: 'r2' }) }),
        room('r3', { lastMessage: message(3, { roomId: 'r3', senderId: ME }) }),
      ],
      nextCursor: null,
    })
    store.start()
    await settle(2_000)
    expect(server.requests('room:delivered')).toHaveLength(1)
    await settle(60_000)
    expect(server.requests('room:delivered').map(({ roomId }) => roomId)).toEqual(['r2', 'r1'])
  })
})

describe('messages', () => {
  it('pages back, and sorts and merges what it gets', async () => {
    await openRoom()
    server.answers['message:list'] = ({ before }) =>
      before === 'm3'
        ? { messages: [message(1), message(2)], hasMore: false }
        : { messages: [message(3), message(4)], hasMore: true }
    store.reload('r1')
    await settle()
    expect(ids()).toEqual(['m3', 'm4'])
    server.push('message:new', { message: message(6) })
    server.push('message:new', { message: message(5) })
    server.push('message:new', { message: message(5) })
    await store.loadOlder('r1')
    expect(ids()).toEqual(['m1', 'm2', 'm3', 'm4', 'm5', 'm6'])
    expect(store.getState().threads.get('r1')!.hasOlder).toBe(false)
  })

  it('leaves no gap: a change to a message that is not loaded is ignored', async () => {
    await openRoom()
    server.answers['message:list'] = () => ({ messages: [message(3)], hasMore: true })
    store.reload('r1')
    await settle()
    server.push('message:updated', { message: message(1, { body: 'edited', editedAt: time(5) }) })
    expect(ids()).toEqual(['m3'])
  })

  it('keeps events that arrive while messages are loading', async () => {
    server.answers['message:list'] = () => undefined
    store.watch('r1', false)
    await settle()
    server.push('message:new', { message: message(3) })
    server.push('message:updated', { message: message(2, { body: 'edited', editedAt: time(3) }) })
    const [{ requestId }] = server.requests('message:list')
    server.push('chat:reply', { requestId, ok: true, data: { messages: [message(1), message(2)], hasMore: false } })
    await settle()
    expect(store.getState().threads.get('r1')!.messages.map(({ body }) => body)).toEqual(['message 1', 'edited', 'message 3'])
  })

  it('keeps the newest version of a message', async () => {
    await openRoom()
    server.push('message:updated', { message: message(2, { body: 'second', editedAt: time(9) }) })
    server.push('message:updated', { message: message(2, { body: 'first', editedAt: time(8) }) })
    expect(roomOf().lastMessage?.body).toBe('second')
    server.push('message:updated', { message: message(2, { body: '', deletedAt: time(10) }) })
    server.push('message:updated', { message: message(2, { body: 'second', editedAt: time(9) }) })
    expect(store.getState().threads.get('r1')!.messages[1]).toMatchObject({ body: '', deletedAt: time(10) })
  })

  it('edits and deletes', async () => {
    await openRoom()
    server.answers['message:edit'] = ({ body }) => ({ message: message(2, { body: body as string, editedAt: time(3) }) })
    server.answers['message:delete'] = () => ({ message: message(2, { body: '', deletedAt: time(4) }) })
    await store.edit('r1', 'm2', 'better')
    expect(roomOf().lastMessage?.body).toBe('better')
    await store.deleteMessage('r1', 'm2')
    expect(roomOf().lastMessage?.deletedAt).toBe(time(4))
  })
})

describe('sending', () => {
  /** Stores each clientMessageId once, like the server. */
  const saved = new Map<unknown, Message>()
  const save = ({ clientMessageId, body }: Payload) => {
    if (!saved.has(clientMessageId)) {
      saved.set(clientMessageId, message(10 + saved.size, { senderId: ME, body: body as string }))
    }
    return { message: saved.get(clientMessageId)! }
  }
  const pending = () => store.getState().pending.get('r1') ?? []
  beforeEach(() => saved.clear())

  it('sends in order, and marks the room as read', async () => {
    await openRoom()
    server.answers['message:send'] = save
    store.send('r1', 'one')
    store.send('r1', 'two')
    expect(pending()).toHaveLength(2)
    await settle()
    expect(pending()).toEqual([])
    expect(store.getState().threads.get('r1')!.messages.map(({ body }) => body).slice(2)).toEqual(['one', 'two'])
    expect(roomOf()).toMatchObject({ unreadCount: 0, lastMessage: { body: 'two' } })
  })

  it('sends again after a lost reply, with the same clientMessageId', async () => {
    await openRoom()
    server.answers['message:send'] = (data) => void save(data)
    store.send('r1', 'hello')
    await settle(REPLY_TIMEOUT_MS)
    expect(pending()).toMatchObject([{ status: 'sending' }])
    server.answers['message:send'] = save
    await settle(2_000)
    expect(new Set(server.requests('message:send').map(({ clientMessageId }) => clientMessageId)).size).toBe(1)
    expect(saved.size).toBe(1)
    expect(pending()).toEqual([])
    expect(ids()).toEqual(['m1', 'm2', 'm10'])
  })

  it('sends after a reconnect, before it loads the messages', async () => {
    await openRoom()
    server.answers['message:send'] = (data) => void save(data)
    store.send('r1', 'lost reply')
    server.drop()
    store.send('r1', 'written offline')
    await settle(60_000)
    expect(server.requests('message:send')).toHaveLength(1)
    server.answers['message:send'] = save
    server.sent = []
    server.reconnect()
    await settle()
    expect(server.sent.map(({ event }) => event)).toEqual(['room:list', 'message:send', 'message:send', 'message:list'])
    expect(saved.size).toBe(2)
    expect(pending()).toEqual([])
  })

  it('fails at once when the server refuses, and can be sent again or discarded', async () => {
    await openRoom()
    server.answers['message:send'] = () => new Error('invalid_request')
    const first = store.send('r1', 'one')
    const second = store.send('r1', 'two')
    await settle()
    expect(pending()).toMatchObject([
      { status: 'failed', error: 'invalid_request' },
      { status: 'failed', error: 'invalid_request' },
    ])
    store.discard('r1', first)
    server.answers['message:send'] = save
    store.retry('r1', second)
    await settle()
    expect([...saved.keys()]).toEqual([second])
    expect(pending()).toEqual([])
  })

  it('waits when it is over the rate limit, then fails', async () => {
    await openRoom()
    server.answers['message:send'] = () => new Error('rate_limited')
    store.send('r1', 'hello')
    await settle(30_000)
    expect(pending()).toMatchObject([{ status: 'sending' }])
    await settle(60_000)
    expect(pending()).toMatchObject([{ status: 'failed', error: 'rate_limited' }])
    expect(server.requests('message:send')).toHaveLength(4)
  })
})

describe('reconnect', () => {
  it('loads the rooms and the latest messages of the open room again', async () => {
    await openRoom()
    server.drop()
    server.sent = []
    // Missed: message 1 was deleted, message 3 is new.
    server.answers['room:list'] = () => ({ rooms: [room('r1', { lastMessage: message(3), unreadCount: 2 })], nextCursor: null })
    server.answers['message:list'] = () => ({
      messages: [message(1, { body: '', deletedAt: time(3) }), message(2), message(3)],
      hasMore: false,
    })
    server.reconnect()
    await settle()
    expect(server.requests('message:list')[0]).not.toHaveProperty('after')
    expect(roomOf().unreadCount).toBe(2)
    expect(ids()).toEqual(['m1', 'm2', 'm3'])
    expect(store.getState().threads.get('r1')!.messages[0].deletedAt).toBe(time(3))
  })

  it('forgets rooms and messages that are not open any more', async () => {
    const close = await openRoom()
    close()
    server.drop()
    server.answers['room:list'] = () => ({ rooms: [], nextCursor: null })
    server.reconnect()
    await settle()
    expect(store.getState().rooms.size).toBe(0)
    expect(store.getState().threads.size).toBe(0)
  })

  it('tries again when loading fails for now', async () => {
    server.answers['message:list'] = () => new Error('server_error')
    store.watch('r1', false)
    await settle()
    expect(store.getState().threads.get('r1')).toMatchObject({ status: 'error', error: { code: 'server_error' } })
    server.answers['message:list'] = () => ({ messages: [message(1)], hasMore: false })
    await settle(10_000)
    expect(store.getState().threads.get('r1')).toMatchObject({ status: 'ready', error: null })
  })
})

describe('typing', () => {
  it('shows others until they stop, send, or go quiet', () => {
    store.start()
    const typing = () => store.getState().typing.get('r1')
    server.push('room:typing', { roomId: 'r1', userId: ME, typing: true })
    expect(typing()).toBeUndefined()
    server.push('room:typing', { roomId: 'r1', userId: OTHER, typing: true })
    expect(typing()).toEqual([OTHER])
    server.push('message:new', { message: message(1) })
    expect(typing()).toBeUndefined()
    server.push('room:typing', { roomId: 'r1', userId: OTHER, typing: true })
    vi.advanceTimersByTime(TYPING_VISIBLE_MS)
    expect(typing()).toBeUndefined()
  })

  it('sends little, whatever the number of key presses', async () => {
    for (let n = 0; n < 40; n++) {
      store.setTyping('r1', true)
      await settle(100)
    }
    store.setTyping('r1', false)
    store.setTyping('r1', false)
    expect(server.requests('room:typing').map(({ typing }) => typing)).toEqual([true, true, false])
  })
})
