import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createTokenSource } from '../src/core/token'

const LIFETIME = 15 * 60_000
const fetchMock = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('fetch', fetchMock)
  let issued = 0
  fetchMock.mockReset().mockImplementation(async () =>
    Response.json({ token: `t${++issued}`, expiresAt: new Date(Date.now() + LIFETIME).toISOString() })
  )
})
afterEach(() => vi.useRealTimers())

describe('createTokenSource', () => {
  it('reuses the token until a minute before it expires', async () => {
    const tokens = createTokenSource('/token')
    expect(await tokens.get()).toBe('t1')
    vi.advanceTimersByTime(LIFETIME - 61_000)
    expect(await tokens.get()).toBe('t1')
    vi.advanceTimersByTime(1_000)
    expect(await tokens.get()).toBe('t2')
  })

  it('shares one request between simultaneous callers', async () => {
    const tokens = createTokenSource('/token')
    expect(await Promise.all([tokens.get(), tokens.get()])).toEqual(['t1', 't1'])
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('gets a new token after invalidate, and after a failed request', async () => {
    const tokens = createTokenSource('/token')
    await tokens.get()
    tokens.invalidate()
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }))
    await expect(tokens.get()).rejects.toMatchObject({ status: 401 })
    fetchMock.mockRejectedValueOnce(new TypeError('offline'))
    await expect(tokens.get()).rejects.toMatchObject({ status: null })
    expect(await tokens.get()).toBe('t2')
  })

  it('writes nothing to browser storage', async () => {
    await createTokenSource('/token').get()
    expect(localStorage.length + sessionStorage.length).toBe(0)
  })
})
