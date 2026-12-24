import { describe, it, expect, vi, beforeEach } from 'vitest'
import { box, randomBytes } from 'tweetnacl'
import { encodeBase64, decodeBase64, decodeUTF8, encodeUTF8 } from 'tweetnacl-util'

const { io } = vi.hoisted(() => ({ io: vi.fn(() => ({ connect: () => {} })) }))
vi.mock('socket.io-client', () => ({ io }))

import {
  generateKeyPair,
  setServerPublicKey,
  clearKeys,
  isEncryptionReady,
  encryptForServer,
  decryptFromServer,
} from '../src/core/encryption'
import { createRealtimeSocket } from '../src/core/socket'

describe('encryption', () => {
  const server = box.keyPair()

  beforeEach(() => {
    clearKeys()
    localStorage.clear()
    sessionStorage.clear()
  })

  it('is not ready until both keys are set', () => {
    expect(isEncryptionReady()).toBe(false)
    generateKeyPair()
    expect(isEncryptionReady()).toBe(false)
    setServerPublicKey(encodeBase64(server.publicKey))
    expect(isEncryptionReady()).toBe(true)
    expect(encryptForServer('x')).not.toBeNull()
    clearKeys()
    expect(isEncryptionReady()).toBe(false)
    expect(encryptForServer('x')).toBeNull()
  })

  it('refuses a server key that is not a public key', () => {
    generateKeyPair()
    for (const key of [undefined, '', 'not base64!', encodeBase64(new Uint8Array(8))]) {
      expect(setServerPublicKey(key)).toBe(false)
      expect(isEncryptionReady()).toBe(false)
    }
  })

  it('round-trips with the server key pair', () => {
    const clientPublic = decodeBase64(generateKeyPair())
    setServerPublicKey(encodeBase64(server.publicKey))

    const sent = decodeBase64(encryptForServer(JSON.stringify({ event: 'e', data: 1 }))!)
    const opened = box.open(sent.slice(box.nonceLength), sent.slice(0, box.nonceLength), clientPublic, server.secretKey)
    expect(JSON.parse(encodeUTF8(opened!))).toEqual({ event: 'e', data: 1 })

    const nonce = randomBytes(box.nonceLength)
    const reply = box(decodeUTF8(JSON.stringify({ event: 'presence:sync', data: [] })), nonce, clientPublic, server.secretKey)
    const full = new Uint8Array(nonce.length + reply.length)
    full.set(nonce)
    full.set(reply, nonce.length)
    expect(decryptFromServer(encodeBase64(full))).toEqual({ event: 'presence:sync', data: [] })
  })

  it('never writes keys to browser storage', () => {
    generateKeyPair()
    setServerPublicKey(encodeBase64(server.publicKey))
    encryptForServer('x')
    expect(localStorage.length).toBe(0)
    expect(sessionStorage.length).toBe(0)
  })
})

describe('createRealtimeSocket', () => {
  it('asks for the token on every connect and does not auto-connect', () => {
    const auth = vi.fn()
    createRealtimeSocket('wss://rt.example', auth)
    expect(io).toHaveBeenCalledWith('wss://rt.example', expect.objectContaining({ autoConnect: false, auth }))
  })
})
