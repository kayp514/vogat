import { io, type Socket } from 'socket.io-client'

const SOCKET_OPTIONS = {
  reconnectionAttempts: Infinity,
  reconnectionDelay: 10000,
  reconnectionDelayMax: 5000,
  timeout: 60000,
} as const

/** What the client sends when it connects: the token and its half of the message encryption. */
export interface Handshake {
  token: string
  clientPublicKey: string
}

/**
 * Creates the socket.io client for the realtime server, unconnected (call
 * `connect()`). socket.io calls `auth` on every connect and reconnect.
 */
export function createRealtimeSocket(url: string, auth: (send: (handshake: Handshake) => void) => void): Socket {
  return io(url, {
    transports: ['websocket'],
    reconnection: true,
    autoConnect: false,
    ...SOCKET_OPTIONS,
    auth,
  })
}

/** Base64 helpers for the encrypted `binary` event. */
export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  return bytes.buffer
}

export function arrayBufferToBase64(data: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(data)))
}
