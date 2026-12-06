import { describe, expect, it } from 'vitest'
import { dateKeySchema } from '../../src/shared/api.js'
import { shortDate } from '../../src/client/day-names.js'

describe('short dates', () => {
  it('cuts every month to three letters, where Intl would write September as Sept', () => {
    const today = dateKeySchema.parse('2026-12-06')
    expect(shortDate(dateKeySchema.parse('2026-09-14'), today)).toBe('14 Sep')
    expect(shortDate(dateKeySchema.parse('2025-06-02'), today)).toBe('2 Jun 2025')
  })
})
