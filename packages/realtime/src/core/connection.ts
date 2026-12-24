import type { Socket } from 'socket.io-client'
import {
  clearKeys,
  clearServerPublicKey,
  decryptFromServer,
  encryptForServer,
  generateKeyPair,
  isEncryptionReady,
  setServerPublicKey,
} from './encryption'
import { arrayBufferToBase64, base64ToArrayBuffer, createRealtimeSocket, type Handshake } from './socket'
import { createTokenSource, TokenRequestError, type TokenSource } from './token'
import type { ConnectionState, PresenceUpdate, RealtimeEvent, RealtimeEventHandler } from './types'

export type EventHandler = (data: any) => void // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ConnectionSnapshot {
  connectionState: ConnectionState
  authError: string | null
  /** True from the first token on, also while reconnecting. */
  hasLoaded: boolean
  /** True from the server's `session` event until the connection drops. */
  isConnected: boolean
  connectionError: string | null
  socketId: string | null
  presenceState: Map<string, PresenceUpdate>
}

export interface ConnectionOptions {
  url: string
  tokenUrl: string
  clientId: string
}

const RETRY_MIN_MS = 5_000
const RETRY_MAX_MS = 60_000
const MAX_QUEUED_EVENTS = 100

export const initialSnapshot: ConnectionSnapshot = {
  connectionState: 'authenticating',
  authError: null,
  hasLoaded: false,
  isConnected: false,
  connectionError: null,
  socketId: null,
  presenceState: new Map(),
}

/**
 * One user's connection to the realtime server: gets a token, connects,
 * encrypts, and reconnects.
 *
 * socket.io reconnects by itself after a dropped connection, but not after the
 * server refuses one (`connect_error` with `data.code`), so refusals are handled here.
 */
export class RealtimeConnection {
  private snapshot = initialSnapshot
  private readonly listeners = new Set<() => void>()
  private readonly eventHandlers = new Map<string, Set<EventHandler>>()
  private readonly recoveredHandlers = new Set<() => void>()
  private readonly eventListeners = new Set<RealtimeEventHandler>()
  private readonly tokens: TokenSource

  private currentSocket: Socket | null = null
  private sendNow: Socket['emit'] | null = null
  private clientPublicKey = ''
  /** Events emitted before the server's key arrived. Sent, encrypted, on `session`. */
  private queue: { event: string; data: unknown }[] = []

  /** Changes on every start and stop, so answers to an earlier run are ignored. */
  private run = 0
  private active = false
  private retryTimer: ReturnType<typeof setTimeout> | undefined
  private retries = 0
  private reconnectAttempts = 0
  private expiredRefusals = 0
  private invalidRefusals = 0
  private hadSession = false

  constructor(private readonly options: ConnectionOptions) {
    this.tokens = createTokenSource(options.tokenUrl)
  }

  get socket() {
    return this.currentSocket
  }

  getSnapshot = () => this.snapshot

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }

  registerEventHandler = (eventName: string, handler: EventHandler) => {
    const handlers = this.eventHandlers.get(eventName) ?? new Set()
    this.eventHandlers.set(eventName, handlers.add(handler))
    return () => {
      handlers.delete(handler)
    }
  }

  onRecovered = (handler: () => void) => {
    this.recoveredHandlers.add(handler)
    return () => {
      this.recoveredHandlers.delete(handler)
    }
  }

  /** Connection lifecycle and errors. */
  onEvent = (listener: RealtimeEventHandler) => {
    this.eventListeners.add(listener)
    return () => {
      this.eventListeners.delete(listener)
    }
  }

  start = () => {
    if (this.active) return
    this.active = true
    this.run++
    this.clientPublicKey = generateKeyPair()
    this.currentSocket ??= this.createSocket()
    this.update({ connectionState: 'authenticating', authError: null, connectionError: null })
    void this.connect()
  }

  /** Closes the connection. `start` opens it again. */
  stop = () => {
    this.active = false
    this.run++
    this.closeSocket()
    clearKeys()
    this.queue = []
    this.retries = this.reconnectAttempts = this.expiredRefusals = this.invalidRefusals = 0
    this.update({ isConnected: false, connectionError: null, socketId: null })
  }

  /** Starts again with a new token. */
  restart = () => {
    this.stop()
    this.tokens.invalidate()
    this.start()
  }

  private async connect() {
    const run = this.run
    try {
      await this.tokens.get()
    } catch (error) {
      if (run === this.run) this.onTokenFailure(error)
      return
    }
    if (run !== this.run) return
    this.update({ connectionState: 'ready_for_socket', authError: null, hasLoaded: true })
    this.currentSocket?.connect()
  }

  private createSocket(): Socket {
    const socket = createRealtimeSocket(this.options.url, (send) => void this.authenticate(send))
    this.sendNow = socket.emit
    socket.emit = ((event: string, data?: unknown) => {
      this.send(event, data)
      return socket
    }) as Socket['emit']

    socket.on('session', this.onSession)
    socket.on('binary', this.onBinary)
    // The only other event the server sends in clear.
    socket.on('presence:leave', (data) => this.dispatch('presence:leave', data))
    socket.on('disconnect', this.onDisconnect)
    socket.on('connect_error', this.onConnectError)
    socket.io.on('reconnect_attempt', (attempt) => this.onReconnecting(attempt))
    return socket
  }

  /** Runs on every connect and reconnect, when the transport is open. */
  private async authenticate(send: (handshake: Handshake) => void) {
    const run = this.run
    const engine = this.currentSocket?.io.engine
    const isCurrent = () =>
      run === this.run && this.currentSocket?.io.engine === engine && engine?.readyState === 'open'
    try {
      const token = await this.tokens.get()
      if (isCurrent()) send({ token, clientPublicKey: this.clientPublicKey })
    } catch (error) {
      if (isCurrent()) this.onTokenFailure(error)
    }
  }

  private send(event: string, data: unknown) {
    if (!this.active) return
    if (!isEncryptionReady()) {
      if (this.queue.length >= MAX_QUEUED_EVENTS) this.queue.shift()
      this.queue.push({ event, data })
      return
    }
    const encrypted = encryptForServer(JSON.stringify({ event, data }))
    if (encrypted) this.sendNow?.call(this.currentSocket, 'binary', base64ToArrayBuffer(encrypted), true)
  }

  private onSession = (data: { serverPublicKey?: unknown }) => {
    if (!setServerPublicKey(data?.serverPublicKey)) {
      this.fail('Connection Error', 'The realtime server sent an invalid encryption key.')
      return
    }
    const attempts = Math.max(this.reconnectAttempts, 1)
    const isReconnect = this.hadSession
    this.hadSession = true
    this.retries = this.reconnectAttempts = this.expiredRefusals = this.invalidRefusals = 0
    this.update({ isConnected: true, connectionError: null, socketId: this.currentSocket?.id ?? null })

    const queued = this.queue
    this.queue = []
    queued.forEach(({ event, data }) => this.send(event, data))

    // The server treats every connection as a new one, so subscriptions must be made again.
    if (isReconnect) this.recoveredHandlers.forEach((handler) => handler())
    this.emitEvent(isReconnect ? { type: 'reconnected', attempt: attempts } : { type: 'connected' })
  }

  private onBinary = (data: ArrayBuffer, isEncrypted: boolean) => {
    if (!isEncrypted) return
    const message = decryptFromServer(arrayBufferToBase64(data))
    if (!message) {
      console.warn('Realtime: could not decrypt a message')
      return
    }
    this.dispatch(message.event, message.data)
  }

  private dispatch(event: string, data: unknown) {
    const handlers = this.eventHandlers.get(event)
    if (handlers?.size) {
      handlers.forEach((handler) => {
        try {
          handler(data)
        } catch (error) {
          console.error(`Error in event handler for ${event}:`, error)
        }
      })
      return
    }
    this.updatePresence(event, data)
  }

  private updatePresence(event: string, data: unknown) {
    if (event === 'presence:sync') {
      if (!Array.isArray(data)) return
      this.update({ presenceState: new Map(data.map((entry: PresenceUpdate) => [entry.clientId, entry])) })
      return
    }
    if (event !== 'presence:enter' && event !== 'presence:update' && event !== 'presence:leave') return

    const entry = data as PresenceUpdate
    if (event === 'presence:enter' && entry.clientId === this.options.clientId) return
    const presenceState = new Map(this.snapshot.presenceState)
    if (event === 'presence:leave') presenceState.delete(entry.clientId)
    else presenceState.set(entry.clientId, entry)
    this.update({ presenceState })
  }

  private onDisconnect = (reason: string) => {
    clearServerPublicKey()
    this.update({ isConnected: false, socketId: null })
    this.emitEvent({ type: 'disconnected', reason })
    // socket.io does not reconnect when the server closed this one socket.
    if (this.active && reason === 'io server disconnect') this.retryLater('The server closed the connection.')
  }

  private onConnectError = (error: Error & { data?: { code?: string } }) => {
    // Still active: the server could not be reached, and socket.io tries again.
    if (!this.active || this.currentSocket?.active) return

    switch (error.data?.code) {
      case 'token_expired':
        this.tokens.invalidate()
        if (this.expiredRefusals++ === 0) void this.connect()
        else this.retryLater(error.message)
        return
      case 'token_missing':
      case 'token_invalid':
        this.tokens.invalidate()
        if (this.invalidRefusals++ === 0) void this.connect()
        else this.fail('Connection Refused', 'The realtime server did not accept your sign-in.')
        return
      case 'public_key_invalid':
        this.fail('Connection Error', 'The realtime server did not accept the encryption key.')
        return
      default:
        // rate_limited, server_error
        this.retryLater(error.message)
    }
  }

  private onTokenFailure(error: unknown) {
    const status = error instanceof TokenRequestError ? error.status : null
    if (status === 401) {
      this.fail('Signed Out', 'You are signed out. Sign in again to connect.')
    } else if (status === 403) {
      this.fail('No Access', 'Your account is not an active member of this organization.')
    } else if (status !== null && status < 500 && status !== 429) {
      this.fail('Connection Error', 'Could not get access to the realtime server.')
    } else {
      this.closeSocket()
      this.retryLater('The realtime server is not available.')
    }
  }

  private retryLater(reason: string) {
    // Up to half as long again, so that clients do not all come back at the same moment.
    const delay = Math.min(RETRY_MIN_MS * 2 ** this.retries * (1 + Math.random() / 2), RETRY_MAX_MS)
    this.retries++
    clearTimeout(this.retryTimer)
    this.retryTimer = setTimeout(() => void this.connect(), delay)
    if (!this.snapshot.hasLoaded) this.update({ authError: `${reason} Trying again shortly.` })
    this.onReconnecting(this.retries, reason)
  }

  private onReconnecting(attempt: number, reason?: string) {
    this.reconnectAttempts = attempt
    this.update({ connectionError: reason ?? `Reconnecting (attempt ${attempt})...` })
    this.emitEvent({ type: 'reconnecting', attempt })
  }

  /** Stops for good, until `restart`. */
  private fail(title: string, description: string) {
    this.stop()
    this.update({ connectionState: 'error', authError: description, connectionError: description })
    this.emitEvent({ type: 'error', title, description, retry: this.restart })
  }

  private closeSocket() {
    clearTimeout(this.retryTimer)
    this.currentSocket?.disconnect()
  }

  private emitEvent(event: RealtimeEvent) {
    this.eventListeners.forEach((listener) => listener(event))
  }

  private update(change: Partial<ConnectionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change }
    this.listeners.forEach((listener) => listener())
  }
}
