import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRealtimeTokenHandler, type RealtimeTokenHandlerOptions } from '../src/nextjs/server'

const fetchMock = vi.fn()
const logged = vi.fn()

const handler = (options: Partial<RealtimeTokenHandlerOptions> = {}) =>
  createRealtimeTokenHandler({
    serverUrl: 'https://rt.example',
    appSecret: 'app-secret',
    getIdentity: async () => ({ status: 'allowed', userId: 'u1' }),
    ...options,
  })

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', fetchMock)
  vi.spyOn(console, 'error').mockImplementation(logged)
})

describe('createRealtimeTokenHandler', () => {
  it('returns only the token and its expiry, uncached', async () => {
    fetchMock.mockResolvedValue(Response.json({ token: 't', expiresAt: 'e', extra: 'app-secret' }))
    const response = await handler()()
    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({ token: 't', expiresAt: 'e' })
  })

  it.each([
    ['sends a profile as it is', { name: 'Ann', avatar: 'https://a.example/1.png' }, { name: 'Ann', avatar: 'https://a.example/1.png' }],
    ['shortens a long name', { name: 'n'.repeat(201) }, { name: 'n'.repeat(200) }],
    ['leaves out a long avatar', { name: 'Ann', avatar: `https://${'a'.repeat(2_048)}` }, { name: 'Ann' }],
    ['sends no profile when there is none', undefined, undefined],
  ])('%s', async (_name, profile, sent) => {
    fetchMock.mockResolvedValue(Response.json({ token: 't', expiresAt: 'e' }))
    const response = await handler({ getIdentity: async () => ({ status: 'allowed', userId: 'u1', profile }) })()
    expect(response.status).toBe(200)
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).profile).toEqual(sent)
  })

  it.each([
    [400, 502],
    [401, 502],
    [413, 502],
    [429, 503],
    [503, 503],
  ])('maps %i from the realtime server to %i', async (upstream, expected) => {
    fetchMock.mockResolvedValue(new Response('details', { status: upstream }))
    const response = await handler()()
    expect(response.status).toBe(expected)
    expect(await response.text()).not.toContain('details')
  })

  it('answers 503 when the server is unreachable or sends something else, and logs no secret', async () => {
    fetchMock.mockRejectedValueOnce(new Error('app-secret'))
    expect((await handler()()).status).toBe(503)
    fetchMock.mockResolvedValueOnce(Response.json({}))
    expect((await handler()()).status).toBe(503)
    expect(JSON.stringify(logged.mock.calls)).not.toContain('app-secret')
  })

  it('answers 500 when it is not configured', async () => {
    expect((await handler({ appSecret: undefined })()).status).toBe(500)
    expect((await handler({ serverUrl: undefined })()).status).toBe(500)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
