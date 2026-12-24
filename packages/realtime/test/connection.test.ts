import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { box } from 'tweetnacl'
import { decodeBase64, encodeBase64, encodeUTF8 } from 'tweetnacl-util'

const { io } = vi.hoisted(() => ({ io: vi.fn() }))
vi.mock('socket.io-client', () => ({ io }))

import { RealtimeConnection } from '../src/core/connection'
import type { RealtimeEvent } from '../src/core/types'

const serverKeys = box.keyPair()
type Listener = (...args: any[]) => void // eslint-disable-line @typescript-eslint/no-explicit-any

/** Stands in for socket.io: opens on connect(), and lets a test play the server. */
class FakeSocket {
  id = 'socket-1'
  active = false
  listeners: Record<string, Listener> = {}
  sent: { event: string; args: unknown[] }[] = []
  handshake: { token: string; clientPublicKey: string } | null = null
  connects = 0
  io = { engine: { readyState: 'closed' }, on: (event: string, listener: Listener) => this.on(`io:${event}`, listener) }
  auth: (send: Listener) => void = () => {}

  on(event: string, listener: Listener) {
    this.listeners[event] = listener
  }
  emit(event: string, ...args: unknown[]) {
    this.sent.push({ event, args })
  }
  connect() {
    this.connects++
    this.active = true
    this.open()
  }
  open() {
    this.handshake = null
    this.io.engine = { readyState: 'open' }
    this.auth((handshake) => (this.handshake = handshake))
  }
  disconnect() {
    this.active = false
    this.io.engine.readyState = 'closed'
  }
  receive(event: string, ...args: unknown[]) {
    this.listeners[event]?.(...args)
  }
  refuse(code: string) {
    this.disconnect()
    this.receive('connect_error', Object.assign(new Error(code), { data: { code } }))
  }
  session() {
    this.receive('session', { serverPublicKey: encodeBase64(serverKeys.publicKey) })
  }
  /** What the server reads from the encrypted messages. */
  decrypted() {
    return this.sent.map(({ event, args }) => {
      expect(event).toBe('binary')
      const bytes = new Uint8Array(args[0] as ArrayBuffer)
      const key = decodeBase64(this.handshake!.clientPublicKey)
      const opened = box.open(bytes.slice(box.nonceLength), bytes.slice(0, box.nonceLength), key, serverKeys.secretKey)
      return JSON.parse(encodeUTF8(opened!))
    })
  }
}

let socket: FakeSocket
let events: RealtimeEvent[]
let connection: RealtimeConnection
const fetchMock = vi.fn()
const settle = () => vi.advanceTimersByTimeAsync(0)
const status = (code: number) => new Response('', { status: code })

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock)
  let issued = 0
  fetchMock.mockReset().mockImplementation(async () =>
    Response.json({ token: `t${++issued}`, expiresAt: new Date(Date.now() + 900_000).toISOString() })
  )
  socket = new FakeSocket()
  io.mockImplementation((_url: string, options: { auth: FakeSocket['auth'] }) => {
    socket.auth = options.auth
    return socket
  })
  events = []
  connection = new RealtimeConnection({
    url: 'https://rt.example',
    tokenUrl: '/token',
    clientId: 'me',
  })
  connection.onEvent((event) => events.push(event))
})
afterEach(() => {
  connection.stop()
  vi.useRealTimers()
})

const connected = async () => {
  connection.start()
  await settle()
  socket.session()
}

describe('connecting', () => {
  it('connects with a token and a public key, and is connected on the session event', async () => {
    connection.start()
    expect(connection.getSnapshot()).toMatchObject({ connectionState: 'authenticating', hasLoaded: false })
    await settle()
    expect(socket.handshake).toEqual({ token: 't1', clientPublicKey: expect.any(String) })
    expect(connection.getSnapshot()).toMatchObject({ hasLoaded: true, isConnected: false })
    socket.session()
    expect(connection.getSnapshot().isConnected).toBe(true)
    expect(events).toEqual([{ type: 'connected' }])
  })

  it('sends nothing before the session event, then everything encrypted and in order', async () => {
    connection.start()
    await settle()
    connection.socket!.emit('a', 1)
    connection.socket!.emit('b')
    expect(socket.sent).toEqual([])
    socket.session()
    expect(socket.decrypted()).toEqual([{ event: 'a', data: 1 }, { event: 'b' }])
  })

  it('stops on an invalid server key', async () => {
    connection.start()
    await settle()
    connection.socket!.emit('a', 1)
    socket.receive('session', { serverPublicKey: 'nope' })
    expect(connection.getSnapshot().connectionState).toBe('error')
    expect(socket.sent).toEqual([])
  })

  it('survives stop and start with one token request (Strict Mode)', async () => {
    connection.start()
    connection.stop()
    connection.start()
    await settle()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(socket.connects).toBe(1)
  })
})

describe('reconnecting', () => {
  it('holds events, keeps the children loaded, and resubscribes on the new session', async () => {
    const recovered = vi.fn()
    connection.onRecovered(recovered)
    await connected()
    expect(recovered).not.toHaveBeenCalled()

    socket.receive('disconnect', 'transport close')
    expect(connection.getSnapshot()).toMatchObject({ hasLoaded: true, isConnected: false })
    connection.socket!.emit('while-offline', 1)
    expect(socket.sent).toEqual([])

    socket.open()
    await settle()
    expect(socket.handshake?.token).toBe('t1')
    socket.session()
    expect(socket.decrypted()).toEqual([{ event: 'while-offline', data: 1 }])
    expect(recovered).toHaveBeenCalledTimes(1)
    expect(events.at(-1)).toEqual({ type: 'reconnected', attempt: 1 })
  })

  it('renews an expired token when socket.io reconnects', async () => {
    await connected()
    socket.receive('disconnect', 'transport close')
    await vi.advanceTimersByTimeAsync(900_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    socket.open()
    await settle()
    expect(socket.handshake?.token).toBe('t2')
  })

  it('does not answer a transport that closed while the token was on its way', async () => {
    await connected()
    await vi.advanceTimersByTimeAsync(900_000)
    socket.open()
    socket.io.engine.readyState = 'closed'
    await settle()
    expect(socket.handshake).toBeNull()
  })

  it('comes back after the server closes the socket', async () => {
    await connected()
    socket.receive('disconnect', 'io server disconnect')
    await vi.advanceTimersByTimeAsync(7_500)
    expect(socket.connects).toBe(2)
  })

  it('leaves an unreachable server to socket.io', async () => {
    await connected()
    socket.receive('connect_error', new Error('websocket error'))
    await vi.advanceTimersByTimeAsync(60_000)
    expect(socket.connects).toBe(1)
  })
})

describe('refusals', () => {
  it('token_expired: connects again with a new token, and waits if that expires too', async () => {
    await connected()
    socket.refuse('token_expired')
    await settle()
    expect(socket.handshake?.token).toBe('t2')
    socket.refuse('token_expired')
    await settle()
    expect(socket.connects).toBe(2)
    await vi.advanceTimersByTimeAsync(7_500)
    expect(socket.handshake?.token).toBe('t3')
  })

  it.each(['token_missing', 'token_invalid'])('%s: tries one new token, then stops', async (code) => {
    await connected()
    socket.refuse(code)
    await settle()
    expect(socket.handshake?.token).toBe('t2')
    socket.refuse(code)
    await vi.advanceTimersByTimeAsync(120_000)
    expect(socket.connects).toBe(2)
    expect(connection.getSnapshot()).toMatchObject({ connectionState: 'error', hasLoaded: true })
    expect(events.at(-1)?.type).toBe('error')
  })

  it('allows one new token again after a successful session', async () => {
    await connected()
    for (let restart = 0; restart < 3; restart++) {
      socket.refuse('token_invalid')
      await settle()
      socket.session()
    }
    expect(connection.getSnapshot().isConnected).toBe(true)
  })

  it('public_key_invalid: stops at once', async () => {
    connection.start()
    await settle()
    socket.refuse('public_key_invalid')
    await vi.advanceTimersByTimeAsync(120_000)
    expect(socket.connects).toBe(1)
    expect(connection.getSnapshot().connectionState).toBe('error')
  })

  it.each(['rate_limited', 'server_error'])('%s: waits longer each time, with the same token', async (code) => {
    connection.start()
    await settle()
    socket.refuse(code)
    await vi.advanceTimersByTimeAsync(4_900)
    expect(socket.connects).toBe(1)
    await vi.advanceTimersByTimeAsync(2_600)
    expect(socket.connects).toBe(2)
    socket.refuse(code)
    await vi.advanceTimersByTimeAsync(9_900)
    expect(socket.connects).toBe(2)
    await vi.advanceTimersByTimeAsync(5_100)
    expect(socket.connects).toBe(3)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

describe('token route failures', () => {
  it.each([401, 403])('%i: stops with an error, and restart tries again', async (code) => {
    fetchMock.mockResolvedValueOnce(status(code))
    connection.start()
    await vi.advanceTimersByTimeAsync(120_000)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(socket.connects).toBe(0)
    expect(connection.getSnapshot()).toMatchObject({ connectionState: 'error', hasLoaded: false })
    expect(connection.getSnapshot().authError).toBeTruthy()

    connection.restart()
    await settle()
    expect(connection.getSnapshot()).toMatchObject({ hasLoaded: true, authError: null })
  })

  it('401 during a reconnect stops without unloading the children', async () => {
    await connected()
    await vi.advanceTimersByTimeAsync(900_000)
    fetchMock.mockResolvedValueOnce(status(401))
    socket.open()
    await settle()
    expect(socket.active).toBe(false)
    expect(connection.getSnapshot()).toMatchObject({ connectionState: 'error', hasLoaded: true })
  })

  it('5xx and network errors: retries', async () => {
    fetchMock.mockResolvedValueOnce(status(503)).mockRejectedValueOnce(new TypeError('offline'))
    connection.start()
    await settle()
    expect(connection.getSnapshot().connectionState).toBe('authenticating')
    await vi.advanceTimersByTimeAsync(7_500 + 15_000)
    expect(connection.getSnapshot().hasLoaded).toBe(true)
  })
})

describe('presence', () => {
  it('reads presence:leave in clear and ignores other clear events', async () => {
    await connected()
    socket.receive('binary', new ArrayBuffer(8), false)
    expect(Object.keys(socket.listeners).filter((name) => name.startsWith('presence:'))).toEqual(['presence:leave'])
    const presence = { status: 'online', lastUpdated: '', socketId: 's' }
    connection['dispatch']('presence:sync', [{ clientId: 'you', presence }])
    expect(connection.getSnapshot().presenceState.has('you')).toBe(true)
    socket.receive('presence:leave', { clientId: 'you' })
    expect(connection.getSnapshot().presenceState.has('you')).toBe(false)
  })
})
