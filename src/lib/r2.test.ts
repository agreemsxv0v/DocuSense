import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isR2Configured, objectUrl, signedUploadUrl } from './r2'

describe('R2', () => {
  beforeEach(() => {
    vi.stubEnv('R2_ACCOUNT_ID', 'acc123')
    vi.stubEnv('R2_ACCESS_KEY_ID', 'AKID')
    vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret')
    vi.stubEnv('R2_BUCKET', 'docusense')
  })
  afterEach(() => vi.unstubAllEnvs())

  it('is used only when all four settings are there', () => {
    expect(isR2Configured()).toBe(true)
    vi.stubEnv('R2_BUCKET', '')
    expect(isR2Configured()).toBe(false)
  })

  it('addresses an object in the bucket', () => {
    expect(objectUrl('docs/kp_1/abc')).toBe('https://acc123.r2.cloudflarestorage.com/docusense/docs/kp_1/abc')
  })

  it('signs an upload address that works for ten minutes, and holds no secret', async () => {
    const url = new URL(await signedUploadUrl('docs/kp_1/abc'))
    expect(url.origin + url.pathname).toBe('https://acc123.r2.cloudflarestorage.com/docusense/docs/kp_1/abc')
    expect(url.searchParams.get('X-Amz-Expires')).toBe('600')
    expect(url.searchParams.get('X-Amz-Signature')).toMatch(/^[0-9a-f]{64}$/)
    expect(url.searchParams.get('X-Amz-Credential')).toMatch(/^AKID\/\d{8}\/auto\/s3\/aws4_request$/)
    expect(url.toString()).not.toContain('secret')
  })
})
