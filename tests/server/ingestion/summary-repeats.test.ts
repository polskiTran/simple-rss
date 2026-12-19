import { describe, expect, it } from 'vitest'
import { normalizeFeedContent } from '../../../src/server/ingestion/feed-content.js'
import { summaryRepeatsFeedContent, summaryRepeatsPlainText } from '../../../src/server/ingestion/summary-repeats.js'

const OPENING =
  'I have been collecting apartment listing data across Boston monthly for nearly fourteen years, and recently updated my rent map.'

const CONTEXT = { xmlBase: 'https://example.com/feed.xml', linkBase: 'https://example.com/post' }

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
    expect(summaryRepeatsPlainText(OPENING, null)).toBe(false)
  })

  it('judges normalized plainText identically to re-parsed Markdown across formatting constructs', () => {
    const cases = [
      {
        summary: OPENING,
        html: '<p>I have been collecting <a href="/data">apartment listing data</a> across <em>Boston</em> monthly for <strong>nearly fourteen years</strong>, and recently updated my <code>rent map</code>.</p>',
        expected: true,
      },
      {
        summary: 'Opening Heading First paragraph with an image right before it and a list item.',
        html: '<p><img src="https://example.com/hero.jpg" alt="Ignored alt text"></p><h2>Opening Heading</h2><blockquote><p>First paragraph with an image right before it</p></blockquote><ul><li>and a list item.</li></ul>',
        expected: true,
      },
      {
        summary: 'Metric Value Latency 12ms Throughput 900rps',
        html: '<table><thead><tr><th>Metric</th><th>Value</th></tr></thead><tbody><tr><td>Latency</td><td>12ms</td></tr><tr><td>Throughput</td><td>900rps</td></tr></tbody></table>',
        expected: true,
      },
      {
        summary: 'A caption for an image-only post.',
        html: '<p><img src="https://example.com/only.png" alt="A caption for an image-only post."></p>',
        expected: false,
      },
      {
        summary: 'An editorial dek that introduces the piece without quoting it.',
        html: `<p>${OPENING}</p>`,
        expected: false,
      },
    ]

    for (const { summary, html, expected } of cases) {
      const normalized = normalizeFeedContent(html, 'html', CONTEXT)
      expect(normalized).not.toBeNull()
      if (!normalized) continue
      expect(summaryRepeatsPlainText(summary, normalized.plainText)).toBe(expected)
      expect(summaryRepeatsFeedContent(summary, normalized.markdown)).toBe(expected)
    }
  })
})
