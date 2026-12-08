import { describe, expect, it } from 'vitest'
import { summaryRepeatsFeedContent } from '../../../src/server/ingestion/summary-repeats.js'

const OPENING =
  'I have been collecting apartment listing data across Boston monthly for nearly fourteen years, and recently updated my rent map.'

describe('a summary that repeats the Feed Content', () => {
  it('repeats when it is the whole Feed Content, whatever the Markdown around the words', () => {
    const markdown =
      'I have been collecting [apartment listing data](https://example.com) across *Boston* monthly for nearly fourteen years, and recently updated my rent map.'
    expect(summaryRepeatsFeedContent(OPENING, markdown)).toBe(true)
  })

  it('repeats when it is the opening of a longer Feed Content', () => {
    expect(summaryRepeatsFeedContent(OPENING.slice(0, 50), `${OPENING}\n\n## Rents flattened\n\nThe rest.`)).toBe(true)
  })

  it('repeats when the publisher cut the opening and added a trailer', () => {
    const summary = `${OPENING.slice(0, 90)}… Continue reading →`
    expect(summaryRepeatsFeedContent(summary, `${OPENING}\n\nThe rest.`)).toBe(true)
  })

  it('does not repeat a summary that says something else after the same first words', () => {
    const summary = 'Star Trek: The Motion Picture named a space shuttle after a typeface.'
    const markdown =
      'Star Trek: The Motion Picture, a movie adaptation of the cult sixties series, opens on a Klingon ship.'
    expect(summaryRepeatsFeedContent(summary, markdown)).toBe(false)
  })

  it('does not repeat without Feed Content', () => {
    expect(summaryRepeatsFeedContent(OPENING, null)).toBe(false)
  })
})
