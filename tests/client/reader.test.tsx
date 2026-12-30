import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { App } from '../../src/client/app.js'
import type { ReaderArticle } from '../../src/shared/api.js'
import {
  digest,
  digestGroup,
  digestItem,
  feedDetail,
  feedItems,
  library,
  readerArticle,
  readerItem,
  searchResult,
} from './fixtures.js'
import { stubApi, type StubbedApi } from './stub-api.js'
import { chooseInCell, openCell } from './cell.js'

const ITEM = readerItem({
  nextInDigest: { feedItemId: 4, title: 'Evening notes', feedTitle: 'Field Notes', displayTime: '09:31' },
})

const ARTICLE = readerArticle({
  markdown: '## Dawn\n\nThe valley turns from grey to *gold* in about twenty minutes.',
  readingTimeMinutes: 4,
})

function reading(): StubbedApi {
  const api = stubApi().on('GET /api/items/3', { body: ITEM }).on('GET /api/items/3/reader', { body: ARTICLE })
  window.history.replaceState(null, '', '/reader/3')
  return api
}

beforeAll(async () => {
  await import('../../src/client/components/article-markdown.js')
})

afterEach(() => {
  vi.unstubAllGlobals()
})

const FEED_METHODS = {
  markdown: '## Feed methods\n\nRead [the notes](https://journal.example/notes).',
  truncated: true,
  readingTimeMinutes: 2,
}

describe('Reader View', () => {
  it('leaves out a summary that repeats the Feed Content it opens', async () => {
    reading().on('GET /api/items/3', {
      body: { ...ITEM, readingSource: 'feed-content', feedContent: FEED_METHODS, summaryRepeatsFeedContent: true },
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Feed methods' })).toBeDefined()
    expect(screen.queryByText('A clear morning over the valley.')).toBeNull()
  })

  it('falls back to Feed Content when the original fails, then replaces it with the original on retry', async () => {
    const pending = Promise.withResolvers<void>()
    let healed = false
    const api = reading()
      .on('GET /api/items/3', { body: { ...ITEM, feedContent: FEED_METHODS } })
      .on('GET /api/items/3/reader', async () => {
        await pending.promise
        return healed
          ? { body: ARTICLE }
          : { status: 502, body: { error: { code: 'article_unreachable', message: 'not today' } } }
      })
    render(<App />)
    const user = userEvent.setup()
    expect(await screen.findByText('Reading the Original webpage')).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Feed methods' })).toBeNull()
    pending.resolve()
    await screen.findByRole('button', { name: 'Retry' })
    expect(await screen.findByRole('heading', { name: 'Feed methods' })).toBeDefined()
    expect(screen.getByText('Feed content for now, 2 min read, shortened')).toBeDefined()
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(1)

    healed = true
    await user.click(screen.getByRole('button', { name: 'Retry' }))
    await screen.findByRole('heading', { name: 'Dawn' })
    expect(screen.getByText('4 min read')).toBeDefined()
    expect(screen.queryByText(/for now/)).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Feed methods' })).toBeNull()

    await chooseInCell(user, 'Reader View', 'Feed content')
    expect(screen.getByRole('heading', { name: 'Feed methods' })).toBeDefined()
    expect(screen.queryByRole('heading', { name: 'Dawn' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Feed content', hidden: true }).getAttribute('aria-pressed')).toBe('true')
  })

  it('uses the Subscription preference without requesting the original and ignores a held old source', async () => {
    const original = Promise.withResolvers<{ body: ReaderArticle }>()
    const feedContent = {
      markdown: '## Feed methods\n\nA short body from the Feed.',
      truncated: true,
      readingTimeMinutes: 1,
    }
    const api = reading()
      .on('GET /api/items/3', { body: { ...ITEM, readingSource: 'feed-content', feedContent } })
      .on('GET /api/items/3/reader', async () => original.promise)
    render(<App />)
    const user = userEvent.setup()

    expect(await screen.findByRole('heading', { name: 'Feed methods' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Feed content', hidden: true }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByText('1 min read, shortened')).toBeDefined()
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(0)

    await chooseInCell(user, 'Reader View', 'Original webpage')
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(1)
    expect(screen.getByText('Reading the Original webpage')).toBeDefined()
    await chooseInCell(user, 'Reader View', 'Feed content')
    original.resolve({ body: ARTICLE })

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Feed methods' })).toBeDefined())
    expect(screen.queryByRole('heading', { name: 'Dawn' })).toBeNull()
    expect(screen.queryByText(/for now/)).toBeNull()
  })

  it('uses the Original webpage when Feed Content is preferred but unavailable', async () => {
    const api = reading().on('GET /api/items/3', { body: { ...ITEM, readingSource: 'feed-content' } })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Dawn' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Original webpage', hidden: true }).getAttribute('aria-pressed')).toBe(
      'true',
    )
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(1)
  })

  it('links the Discussion in a new tab when the Feed declares one, and leaves it out when not', async () => {
    reading().on('GET /api/items/3', { body: { ...ITEM, discussionUrl: 'https://news.ycombinator.com/item?id=1' } })
    const { unmount } = render(<App />)

    const discussion = await screen.findByRole('link', { name: 'Discussion', hidden: true })
    expect(discussion.getAttribute('href')).toBe('https://news.ycombinator.com/item?id=1')
    expect(discussion.getAttribute('target')).toBe('_blank')
    expect(discussion.getAttribute('rel')).toBe('noopener noreferrer')
    unmount()

    reading()
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: 'First light' })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Discussion', hidden: true })).toBeNull()
  })

  it('reads Feed Content without claiming a failure when the Original webpage has no link', async () => {
    const feedContent = {
      markdown: '## Feed methods\n\nA body from the Feed.',
      truncated: false,
      readingTimeMinutes: 1,
    }
    const api = reading().on('GET /api/items/3', { body: { ...ITEM, link: null, feedContent } })
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Feed methods' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Feed content', hidden: true }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByText(/couldn’t be read/)).toBeNull()
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(0)
  })

  it('presents title, Feed, day, reading time, Save, the Original webpage and the article, then Next', async () => {
    reading()
    render(<App />)

    expect(await screen.findByRole('heading', { level: 1, name: 'First light' })).toBeDefined()
    expect(screen.getByRole('link', { name: 'Field Notes' }).getAttribute('href')).toBe('/feeds/1')
    expect(screen.getByText('Today, 07:15')).toBeDefined()
    await screen.findByText('4 min read')

    const original = screen.getByRole('link', { name: 'Open the Original webpage', hidden: true })
    expect(original.getAttribute('href')).toBe('https://journal.example/first-light')
    expect(original.getAttribute('target')).toBe('_blank')
    expect(original.getAttribute('rel')).toBe('noopener noreferrer')

    expect(await screen.findByRole('heading', { name: 'Dawn' })).toBeDefined()
    expect(screen.getByText(/turns from grey to/)).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save', hidden: true }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('link', { name: /Evening notes/ }).getAttribute('href')).toBe('/reader/4')
  })

  it('outlines the article from its own top two heading levels, however deep they start', async () => {
    reading().on('GET /api/items/3/reader', {
      body: readerArticle({
        markdown: '### Pause\n\n#### Why\n\n##### Aside\n\n### No safe play\n\n### What next',
      }),
    })
    render(<App />)

    const contents = await screen.findByRole('navigation', { name: 'Contents', hidden: true })
    const entries = within(contents).getAllByRole('button', { hidden: true })
    expect(entries.map((entry) => [entry.textContent, entry.hasAttribute('data-sub')])).toEqual([
      ['Pause', false],
      ['Why', true],
      ['No safe play', false],
      ['What next', false],
    ])
  })

  it('copies for an agent only once the article is shown, as Markdown under its title and Original webpage', async () => {
    const original = Promise.withResolvers<{ body: ReaderArticle }>()
    const proxied = `/api/reader/image?url=${encodeURIComponent('https://journal.example/ridge_(dawn).jpg')}&exp=1&sig=s`
    reading().on('GET /api/items/3/reader', async () => original.promise)
    render(<App />)
    const user = userEvent.setup()

    await screen.findByText('Reading the Original webpage')
    const cell = await openCell(user, 'Reader View')
    expect(within(cell).getByRole('button', { name: 'Copy for agent' }).getAttribute('aria-busy')).toBe('true')
    await user.keyboard('{Escape}')

    original.resolve({
      body: { ...ARTICLE, markdown: `${ARTICLE.markdown}\n\n![The ridge](${proxied.replaceAll(/[()&]/g, '\\$&')})` },
    })
    await screen.findByRole('heading', { name: 'Dawn' })
    await chooseInCell(user, 'Reader View', 'Copy for agent')

    expect(await navigator.clipboard.readText()).toBe(
      [
        '# First light',
        'Original webpage: https://journal.example/first-light',
        ARTICLE.markdown,
        '![The ridge](https://journal.example/ridge_\\(dawn\\).jpg)',
      ].join('\n\n'),
    )
    expect(screen.getByText('Article copied as Markdown.')).toBeDefined()
  })

  it('tells the agent when the Feed shortened the copied Feed Content', async () => {
    reading().on('GET /api/items/3', { body: { ...ITEM, readingSource: 'feed-content', feedContent: FEED_METHODS } })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('heading', { name: 'Feed methods' })
    await chooseInCell(user, 'Reader View', 'Copy for agent')

    expect(await navigator.clipboard.readText()).toBe(
      [
        '# First light',
        'Original webpage: https://journal.example/first-light',
        'The Feed shortened this article. The full article is at the Original webpage.',
        FEED_METHODS.markdown,
      ].join('\n\n'),
    )
  })

  it('copies the summary for an agent when neither Reading Source could be read', async () => {
    reading().on('GET /api/items/3/reader', {
      status: 502,
      body: { error: { code: 'article_unreachable', message: 'not today' } },
    })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('button', { name: 'Retry' })
    await chooseInCell(user, 'Reader View', 'Copy for agent')

    expect(await navigator.clipboard.readText()).toBe(
      [
        '# First light',
        'Original webpage: https://journal.example/first-light',
        'Only the summary could be read. The full article is at the Original webpage.',
        'A clear morning over the valley.',
      ].join('\n\n'),
    )
  })

  it('saves and unsaves from the Reader through the Library contract', async () => {
    const api = reading().on('PUT /api/library/3', {
      body: { feedItemId: 3, saved: true, savedAt: '2026-08-08T09:05:00.000Z' },
    })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('heading', { level: 1, name: 'First light' })
    const toggle = within(await openCell(user, 'Reader View')).getByRole('button', { name: 'Save' })
    await user.click(toggle)

    await waitFor(() => expect(toggle.getAttribute('aria-pressed')).toBe('true'))
    expect(toggle.textContent).toBe('Saved')
    expect(api.requestsTo('PUT /api/library/3')).toHaveLength(1)
  })

  it('says so when saving fails, leaving the Feed Item unsaved', async () => {
    reading().on('PUT /api/library/3', {
      status: 503,
      body: { error: { code: 'unavailable', message: 'Unavailable' } },
    })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('heading', { level: 1, name: 'First light' })
    const toggle = within(await openCell(user, 'Reader View')).getByRole('button', { name: 'Save' })
    await user.click(toggle)

    expect(await screen.findByText('“First light” couldn’t be saved. Try once more.')).toBeDefined()
    expect(toggle.getAttribute('aria-pressed')).toBe('false')
  })

  it('turns Save to Saved at the press, before the server answers', async () => {
    const answer = Promise.withResolvers<void>()
    reading().on('PUT /api/library/3', async () => {
      await answer.promise
      return { body: { feedItemId: 3, saved: true, savedAt: '2026-08-08T09:05:00.000Z' } }
    })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('heading', { level: 1, name: 'First light' })
    const toggle = within(await openCell(user, 'Reader View')).getByRole('button', { name: 'Save' })
    await user.click(toggle)

    expect(toggle.getAttribute('aria-pressed')).toBe('true')
    expect(toggle.textContent).toBe('Saved')
    answer.resolve()
  })

  it('says a save failed when the answer lands after the Reader was left', async () => {
    const answer = Promise.withResolvers<void>()
    reading()
      .on('GET /api/digest', { body: digest({ groups: [] }) })
      .on('PUT /api/library/3', async () => {
        await answer.promise
        return { status: 503, body: { error: { code: 'unavailable', message: 'Unavailable' } } }
      })
    render(<App />)
    const user = userEvent.setup()

    await screen.findByRole('heading', { level: 1, name: 'First light' })
    await user.click(within(await openCell(user, 'Reader View')).getByRole('button', { name: 'Save' }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('link', { name: 'Back' }))
    expect(window.location.pathname).toBe('/digest')

    answer.resolve()
    expect(await screen.findByText('“First light” couldn’t be saved. Try once more.')).toBeDefined()
  })

  it('falls back to the stored summary, names the failure in the label, and a retry opens the article', async () => {
    let healed = false
    reading().on('GET /api/items/3/reader', () =>
      healed
        ? { body: ARTICLE }
        : { status: 502, body: { error: { code: 'article_unreachable', message: 'not today' } } },
    )
    render(<App />)
    const user = userEvent.setup()

    expect(await screen.findByText('A clear morning over the valley.')).toBeDefined()
    const retry = await screen.findByRole('button', { name: 'Retry' })
    expect(retry.closest('.x-reader-label')).not.toBeNull()
    expect(screen.queryByRole('link', { name: 'Open the Original webpage' })).toBeNull()

    healed = true
    await user.click(retry)
    // CONSTRAINT: the first article loads the Markdown renderer, which can take over a second in a busy suite.
    expect(await screen.findByRole('heading', { name: 'Dawn' }, { timeout: 5_000 })).toBeDefined()
  })

  it('keeps the summary as the excerpt through a deadline and refetches the article in under it', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      const api = reading().on('GET /api/items/3/reader', () => {
        calls += 1
        return calls === 1
          ? {
              status: 504,
              body: { error: { code: 'article_deadline_exceeded', message: 'preparing', stage: 'publisher' } },
            }
          : { body: ARTICLE }
      })
      render(<App />)

      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(screen.getByText('A clear morning over the valley.')).toBeDefined()
      expect(screen.getByText('Waiting on the publisher')).toBeDefined()
      expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()

      await act(() => vi.advanceTimersByTimeAsync(2_000))
      expect(screen.getByRole('heading', { name: 'Dawn' })).toBeDefined()
      expect(screen.getByText('A clear morning over the valley.')).toBeDefined()
      expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(2)
    } finally {
      vi.useRealTimers()
    }
  })

  it.each([
    ['publisher', 'Waiting on the publisher', 'The publisher didn’t answer in time.'],
    ['parsing', 'Still reading the Original webpage', 'Reading the Original webpage took too long.'],
  ] as const)(
    'names the %s stage while waiting and once the quiet refetches are spent',
    async (stage, waiting, spent) => {
      vi.useFakeTimers()
      try {
        const api = stubApi()
          .on('GET /api/items/3', { body: { ...ITEM, summary: null } })
          .on('GET /api/items/3/reader', {
            status: 504,
            body: { error: { code: 'article_deadline_exceeded', message: 'preparing', stage } },
          })
        window.history.replaceState(null, '', '/reader/3')
        render(<App />)

        await act(() => vi.advanceTimersByTimeAsync(0))
        expect(screen.getByText(waiting)).toBeDefined()

        await act(() => vi.advanceTimersByTimeAsync(2_000))
        await act(() => vi.advanceTimersByTimeAsync(2_000))
        expect(screen.getByText(new RegExp(spent))).toBeDefined()
        expect(screen.getByRole('button', { name: 'Retry' })).toBeDefined()
        expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(3)
      } finally {
        vi.useRealTimers()
      }
    },
  )

  it('drops a deadline stage with its load, so a retry starts from plain reading', async () => {
    vi.useFakeTimers()
    try {
      let calls = 0
      stubApi()
        .on('GET /api/items/3', { body: { ...ITEM, summary: null } })
        .on('GET /api/items/3/reader', () => {
          calls += 1
          return calls <= 3
            ? {
                status: 504,
                body: { error: { code: 'article_deadline_exceeded', message: 'preparing', stage: 'parsing' } },
              }
            : new Promise<never>(() => {})
        })
      window.history.replaceState(null, '', '/reader/3')
      render(<App />)

      await act(() => vi.advanceTimersByTimeAsync(0))
      await act(() => vi.advanceTimersByTimeAsync(2_000))
      await act(() => vi.advanceTimersByTimeAsync(2_000))
      expect(screen.getByText(/Reading the Original webpage took too long\./)).toBeDefined()

      fireEvent.click(screen.getByRole('button', { name: 'Retry' }))
      await act(() => vi.advanceTimersByTimeAsync(0))
      expect(screen.getByText('Reading the Original webpage')).toBeDefined()
      expect(screen.queryByText('Still reading the Original webpage')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the Feed Item usable without either Reading Source and does not loop', async () => {
    const api = reading().on('GET /api/items/3', { body: { ...ITEM, link: null, feedContent: null } })
    render(<App />)

    expect(await screen.findByText('A clear morning over the valley.')).toBeDefined()
    expect(screen.getByRole('heading', { level: 1, name: 'First light' })).toBeDefined()
    expect(screen.getByRole('button', { name: 'Save', hidden: true })).toBeDefined()
    expect(screen.queryByRole('link', { name: 'Open the Original webpage', hidden: true })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull()
    expect(api.requestsTo('GET /api/items/3/reader')).toHaveLength(0)
  })

  it('says how long to wait when retrying is rate-limited', async () => {
    reading().on('GET /api/items/3/reader', {
      status: 429,
      headers: { 'retry-after': '21' },
      body: { error: { code: 'reader_retry_rate_limited', message: 'wait' } },
    })
    render(<App />)

    expect(await screen.findByText(/Wait 21 seconds, then retry\./)).toBeDefined()
  })

  it('goes back to where it was opened from', async () => {
    reading()
    render(<App />)
    const user = userEvent.setup()
    await screen.findByRole('heading', { level: 1, name: 'First light' })

    await user.click(screen.getByRole('link', { name: 'Back' }))

    expect(window.location.pathname).toBe('/digest')
    expect(screen.queryByRole('heading', { level: 1, name: 'First light' })).toBeNull()
  })

  it('opens from a Digest title and walks on via Next', async () => {
    reading()
      .on('GET /api/digest', {
        body: digest({ groups: [digestGroup({ items: [digestItem({ summary: ITEM.summary })] })] }),
      })
      .on('GET /api/items/4', { body: { ...ITEM, feedItemId: 4, title: 'Evening notes', nextInDigest: null } })
      .on('GET /api/items/4/reader', { body: { ...ARTICLE, feedItemId: 4 } })
    window.history.replaceState(null, '', '/digest')
    render(<App />)
    const user = userEvent.setup()

    const title = await screen.findByRole('link', { name: 'First light' })
    expect(title.getAttribute('href')).toBe('/reader/3')
    await user.click(title)

    expect(await screen.findByRole('heading', { level: 1, name: 'First light' })).toBeDefined()
    expect(window.location.pathname).toBe('/reader/3')

    await user.click(await screen.findByRole('link', { name: /Evening notes/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Evening notes' })).toBeDefined()
    expect(window.location.pathname).toBe('/reader/4')
    expect(screen.queryByText('Next')).toBeNull()
  })

  it.each([
    [
      'the Digest',
      '/digest',
      (api: StubbedApi) =>
        api.on('GET /api/digest', {
          body: digest({ groups: [digestGroup({ items: [digestItem({ summary: ITEM.summary })] })] }),
        }),
    ],
    ['the Library', '/saved', (api: StubbedApi) => api.on('GET /api/library', { body: library() })],
    [
      'a Feed',
      '/feeds/1',
      (api: StubbedApi) =>
        api
          .on('GET /api/feeds/1', { body: feedDetail({ cadence: [{ date: ITEM.date, count: 1 }] }) })
          .on('GET /api/feeds/1/items', { body: feedItems() }),
    ],
    [
      'Search',
      '/search?q=light',
      (api: StubbedApi) =>
        api.on('GET /api/search?q=light', {
          body: { scope: 'everywhere', today: ITEM.today, subscriptions: [], results: [searchResult()] },
        }),
    ],
  ])(
    'opens from %s on the row it was chosen from, then fades in only what the Feed Item adds',
    async (_, path, list) => {
      const answer = Promise.withResolvers<void>()
      list(reading()).on('GET /api/items/3', async () => {
        await answer.promise
        return { body: ITEM }
      })
      window.history.replaceState(null, '', path)
      render(<App />)
      const user = userEvent.setup()

      await user.click(await screen.findByRole('link', { name: 'First light' }))

      const glimpsed = screen.getByRole('heading', { level: 1, name: 'First light' }).closest('article')
      expect(glimpsed?.getAttribute('aria-busy')).toBe('true')
      expect(glimpsed?.dataset.entering).toBe('whole')
      expect(within(glimpsed ?? document.body).getByText('Today, 07:15')).toBeDefined()
      expect(within(glimpsed ?? document.body).getByText(ITEM.summary ?? '')).toBeDefined()
      expect(screen.queryByText('Opening the Feed Item')).toBeNull()

      answer.resolve()
      await screen.findByRole('link', { name: /Evening notes/ })
      const landed = screen.getByRole('heading', { level: 1, name: 'First light' }).closest('article')
      expect(landed?.getAttribute('aria-busy')).toBe('false')
      expect(landed?.dataset.entering).toBe('body')
    },
  )

  it('fades the opened Feed Item in, and keeps it on screen, marked busy, until a step answers', async () => {
    const answer = Promise.withResolvers<void>()
    reading()
      .on('GET /api/items/4', async () => {
        await answer.promise
        return { body: { ...ITEM, feedItemId: 4, title: 'Evening notes', nextInDigest: null } }
      })
      .on('GET /api/items/4/reader', { body: { ...ARTICLE, feedItemId: 4 } })
    render(<App />)
    const user = userEvent.setup()

    const opened = await screen.findByRole('heading', { level: 1, name: 'First light' })
    expect(opened.closest('article')?.hasAttribute('data-entering')).toBe(true)

    await user.click(await screen.findByRole('link', { name: /Evening notes/ }))
    const shown = screen.getByRole('heading', { level: 1, name: 'First light' })
    expect(shown.closest('article')?.getAttribute('aria-busy')).toBe('true')
    expect(screen.queryByText('Opening the Feed Item')).toBeNull()

    answer.resolve()
    const next = await screen.findByRole('heading', { level: 1, name: 'Evening notes' })
    expect(next.closest('article')?.getAttribute('aria-busy')).toBe('false')
    expect(next.closest('article')?.hasAttribute('data-entering')).toBe(false)
  })
})
