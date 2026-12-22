import { describe, expect, it } from 'vitest'
import { dateKeySchema } from '../../src/shared/api.js'
import { entryTime, shortDate, sortedWhen } from '../../src/client/day-names.js'

const today = dateKeySchema.parse('2026-12-22')
const daysAgo = (days: number) => dateKeySchema.parse(`2026-12-${22 - days}`)

describe('the time of an entry in Stories', () => {
  it('names the day only before today', () => {
    expect(entryTime(daysAgo(0), '16:50', today)).toBe('16:50')
    expect(entryTime(daysAgo(1), '18:56', today)).toBe('Yesterday 18:56')
    expect(entryTime(daysAgo(2), '20:00', today)).toBe('Sun 20:00')
  })

  it('is the day alone, or nothing, without a time', () => {
    expect(entryTime(daysAgo(1), null, today)).toBe('Yesterday')
    expect(entryTime(daysAgo(0), null, today)).toBeNull()
  })
})

describe('when Stories were sorted', () => {
  it('names the day only before today', () => {
    expect(sortedWhen(daysAgo(0), '16:50', today)).toBe('at 16:50')
    expect(sortedWhen(daysAgo(1), '16:50', today)).toBe('yesterday at 16:50')
    expect(sortedWhen(daysAgo(2), '16:50', today)).toBe('on 20 December at 16:50')
  })
})

describe('short dates', () => {
  it('cuts every month to three letters, where Intl would write September as Sept', () => {
    const today = dateKeySchema.parse('2026-12-06')
    expect(shortDate(dateKeySchema.parse('2026-09-14'), today)).toBe('14 Sep')
    expect(shortDate(dateKeySchema.parse('2025-06-02'), today)).toBe('2 Jun 2025')
  })
})
