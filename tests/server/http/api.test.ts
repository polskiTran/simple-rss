import { describe, expect, it } from 'vitest'
import { apiErrorSchema, digestCalendarSchema, serviceMetaSchema } from '../../../src/shared/api.js'
import { VERSION } from '../../../src/server/version.js'
import { claimedDevice } from '../../support/device.js'
import { startTestService } from '../../support/service-harness.js'

describe('API boundary', () => {
  it('carries a Reader deadline stage on article_deadline_exceeded alone', () => {
    const deadline = { code: 'article_deadline_exceeded', message: 'preparing', stage: 'parsing' }
    expect(apiErrorSchema.safeParse({ error: deadline }).success).toBe(true)
    expect(apiErrorSchema.safeParse({ error: { ...deadline, stage: undefined } }).success).toBe(false)
    expect(
      apiErrorSchema.safeParse({ error: { code: 'not_found', message: 'Not found', stage: 'parsing' } }).success,
    ).toBe(false)
  })

  it('reports which build is running', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const response = await user.get('/api/meta')

    expect(response.status).toBe(200)
    expect(serviceMetaSchema.parse(await response.json())).toEqual({ name: 'simple-rss', version: VERSION })
  })

  it('compresses a JSON answer for a client that accepts it', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const response = await user.get('/api/digest/days')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-encoding')).toBe('gzip')
    expect(digestCalendarSchema.parse(await response.json()).days).toHaveLength(181)
  })

  it('answers an unknown API route with JSON, never the client bundle', async () => {
    const service = await startTestService({ clientDir: 'tests/fixtures/client' })
    const user = await claimedDevice(service)

    const response = await user.get('/api/does-not-exist')

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toMatch(/application\/json/)
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('not_found')
  })

  it('answers an unknown API route the same way for every method', async () => {
    const service = await startTestService({ clientDir: 'tests/fixtures/client' })
    const user = await claimedDevice(service)

    const response = await user.post('/api/does-not-exist', {})

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toMatch(/application\/json/)
  })

  it('keeps an unknown API route out of every cache', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const response = await user.get('/api/does-not-exist')

    expect(response.headers.get('cache-control')).toBe('no-store')
  })

  it('answers an unexpected failure with an uncached JSON 500', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)
    service.database.$client.exec('DROP TABLE subscriptions')

    const response = await user.get('/api/feeds')

    expect(response.status).toBe(500)
    expect(response.headers.get('cache-control')).toBe('no-store')
    expect(apiErrorSchema.parse(await response.json()).error.code).toBe('internal_error')
  })

  it('does not confirm which API routes exist to a caller with no session', async () => {
    const service = await startTestService({ clientDir: 'tests/fixtures/client' })
    await claimedDevice(service)

    const known = await service.fetch('/api/meta')
    const unknown = await service.fetch('/api/does-not-exist')

    expect(known.status).toBe(401)
    expect(unknown.status).toBe(401)
  })

  it('sends the restrictive content security policy on every response', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    const response = await user.get('/api/meta')
    const policy = response.headers.get('content-security-policy') ?? ''

    expect(policy).toContain("default-src 'self'")
    expect(policy).toContain("img-src 'self' data:")
    expect(policy).toContain("frame-ancestors 'none'")
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('referrer-policy')).toBe('no-referrer')
  })

  it('asks for HTTPS even on a plain HTTP request, which is what a proxy forwards', async () => {
    const service = await startTestService()

    expect(service.url).toMatch(/^http:/)
    expect((await service.fetch('/health/live')).headers.get('strict-transport-security')).toContain('max-age=')
  })

  it('logs the path of a completed request without its query string', async () => {
    const service = await startTestService()
    const user = await claimedDevice(service)

    await user.get('/api/meta?q=something-private')

    const record = service.logs.find((entry) => entry.message === 'request.completed' && entry.status === 200)
    expect(record?.path).toBe('/api/meta')
    expect(JSON.stringify(record)).not.toContain('something-private')
  })
})
