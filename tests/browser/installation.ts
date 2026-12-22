import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { DEFAULT_MODEL } from '../../src/shared/api.js'
import { createLogger } from '../../src/server/logger.js'
import { bootService, type BootedService } from '../support/boot-service.js'
import { arranging, FakeOpenRouter } from '../support/fake-openrouter.js'
import { UpstreamFixtures } from '../support/upstream-fixtures.js'

import { SETUP_SECRET, USER_PASSWORD } from '../support/boot-service.js'

export { SETUP_SECRET, USER_PASSWORD }

export const OPENROUTER_KEY = 'sk-or-v1-browser-key-4f2a'

export interface Installation {
  readonly url: string
  readonly siteUrl: string
  readonly feedUrl: string
  readonly brokenArticleFeedUrl: string
  readonly longFeedUrl: string
  readonly imageOnlyFeedUrl: string
  readonly ledgerFeedUrl: string
  readonly addressFeedUrl: string
  readonly storiesFeedUrls: readonly string[]
  sortStories(...arrangement: Parameters<typeof arranging>): Promise<void>
}

export const LEDGER_LONG_TITLE =
  'The morning the valley flooded, the road washed out and every one of us walked the ridge path home in the rain before the light came back'

export const UNBROKEN_TITLE =
  'https://publisher.example/archive/2026/the-long-unbroken-address-that-cannot-wrap-22a60ecb-ebf1'

const FIGURE_IMAGE_URL = 'https://cdn.publisher.example/image/fetch/$s_!9LbW!,w_424,c_limit,f_webp/valley.png'
const FIGURE_FULL_SIZE_URL =
  'https://cdn.publisher.example/image/fetch/$s_!9LbW!,f_auto,q_auto:good,fl_progressive:steep/https%3A%2F%2Fpost-media.publisher.example%2Fpublic%2Fimages%2F22a60ecb-ebf1-4dad-b91f-6d2c864d8fe7_996x477.png'

const QUOTED_LONG_URL =
  'https://cdn.publisher.example/archive/2026/08/09/the-long-unbroken-address-a-publisher-quotes-in-running-prose-22a60ecb-ebf1-4dad-b91f-6d2c864d8fe7.html'

const PUBLISHED_MATH =
  '<span class="katex"><span class="katex-mathml"><math xmlns="http://www.w3.org/1998/Math/MathML"><semantics><mrow>' +
  '<msup><mi>e</mi><mrow><mi>i</mi><mi>π</mi></mrow></msup><mo>=</mo><mo>−</mo><mn>1</mn></mrow>' +
  '<annotation encoding="application/x-tex">e^{i\\pi} = -1</annotation></semantics></math></span>' +
  '<span class="katex-html" aria-hidden="true">e</span></span>'

const PUBLISHED_DISPLAY_MATH =
  '<span class="katex-display"><span class="katex"><span class="katex-mathml">' +
  '<math xmlns="http://www.w3.org/1998/Math/MathML" display="block"><semantics><mrow><mi>L</mi></mrow>' +
  '<annotation encoding="application/x-tex">' +
  "L'(N_{\\backslash E}, C_{\\backslash E}) = -\\alpha A(N_{\\backslash E} + \\omega N_{\\backslash E}^{1/3})^{-\\alpha-1}" +
  '(1 + \\frac{\\omega}{3} N_{\\backslash E}^{-2/3}) + \\beta B\\left(\\frac{C_{\\backslash E}}{6}\\right)^{-\\beta} ' +
  'N_{\\backslash E}^{\\beta-1} = 0 \\tag{18}' +
  '</annotation></semantics></math></span><span class="katex-html" aria-hidden="true">L</span></span></span>'

const PNG_PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
)

const ARTICLE_HTML = `<!doctype html>
  <html lang="en">
    <head><meta charset="utf-8"><title>First light</title></head>
    <body>
      <nav><a href="/">Home</a><a href="/archive">Archive</a></nav>
      <main><article>
        <h1>First light</h1>
        ${Array.from(
          { length: 24 },
          (_, index) =>
            `<p>Paragraph ${index} follows the light across the valley floor with a steady sentence, long enough to be honest reading rather than filler.</p>`,
        ).join('\n')}
        <h2>Field methods</h2>
        <ul><li>arrive before the light</li><li>write down what is actually there</li></ul>
        <p>Run <code>observe()</code> before the light, and read <code>exposure</code> back.</p>
        <pre><code class="language-python">def observe():\n    # before the light\n\n    return light</code></pre>
        <table>
          <thead><tr><th>Hour</th><th>Reading</th></tr></thead>
          <tbody><tr><td>05:40</td><td>grey</td></tr><tr><td>06:10</td><td>gold</td></tr></tbody>
        </table>
        <blockquote><p>The light does not wait for the camera.</p></blockquote>
        <p>The exposure holds at ${PUBLISHED_MATH} from there.</p>
        ${PUBLISHED_DISPLAY_MATH}
        <p>The full notes live in <a href="/notes">the notebook</a>.</p>
        <figure><a href="${FIGURE_FULL_SIZE_URL}"><img src="${FIGURE_IMAGE_URL}" alt="the valley at dawn"></a><figcaption>Dawn from the ridge.</figcaption></figure>
        <p>The plate above was filed at ${QUOTED_LONG_URL} on the morning it was made.</p>
        <script>document.body.innerHTML = 'a hostile page took over'</script>
        <iframe src="https://tracker.example/pixel"></iframe>
        <form action="/subscribe"><button>Subscribe now</button></form>
        <p onmouseover="alert(1)">A final calm paragraph.</p>
      </article></main>
    </body>
  </html>`

const STORIES_FEEDS = ['Valley', 'Harbour'] as const

const recentFeed = (name: (typeof STORIES_FEEDS)[number], now: number) => ({
  headers: { 'content-type': 'application/rss+xml' },
  body: `<?xml version="1.0"?><rss version="2.0"><channel><title>${name} Herald</title>${Array.from(
    { length: 12 },
    (_, at) => `<item><guid>${name}-${at + 1}</guid><title>${name} note ${at + 1}</title>
      <description>What the ${name} Herald saw at the water today.</description>
      <pubDate>${new Date(now - (at + 1) * 60_000).toUTCString()}</pubDate></item>`,
  ).join('')}</channel></rss>`,
})

export interface ForeignSite {
  readonly url: string
  serve(html: string): void
}

export const test = base.extend<{ installation: Installation; foreign: ForeignSite }>({
  installation: async ({}, use) => {
    const dataDir = await mkdtemp(join(tmpdir(), 'simple-rss-browser-'))
    const siteUrl = 'https://publisher.example/'
    const feedUrl = 'https://publisher.example/feed.xml'
    const brokenArticleFeedUrl = 'https://publisher.example/coast.xml'
    const longFeedUrl = 'https://publisher.example/meadow.xml'
    const imageOnlyFeedUrl = 'https://publisher.example/comic.xml'
    const ledgerFeedUrl = 'https://publisher.example/ledger.xml'
    const addressFeedUrl = 'https://publisher.example/address.xml'
    const publishedAt = new Date()
    publishedAt.setUTCHours(7, 15, 0, 0)
    const publishedEarlier = new Date(publishedAt.getTime() - 24 * 60 * 60 * 1_000)
    const upstream = new UpstreamFixtures()
      .stub(siteUrl, {
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: `<!doctype html><html><head><title>Publisher</title>
          <link rel="alternate" type="application/rss+xml" title="Field Notes" href="/feed.xml">
          <link rel="alternate" type="application/rss+xml" title="Long Meadow" href="/meadow.xml">
          </head><body><p>Welcome.</p></body></html>`,
      })
      .stub(feedUrl, {
        headers: { 'content-type': 'application/rss+xml' },
        body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>Field Notes</title>
            <description>Notes from the field.</description>
            <item><guid>one</guid><title>First light</title>
              <link>https://publisher.example/first-light</link>
              <pubDate>${publishedAt.toUTCString()}</pubDate>
              <description>A clear morning.</description>
              <content:encoded><![CDATA[<p>A clear morning.</p><h2>From the field</h2><p>Observe <em>carefully</em> and read <a href="/feed-notes">the feed notebook</a>.</p><ul><li>Keep a steady hand</li></ul><figure><img src="${FIGURE_IMAGE_URL}" alt="The valley in the Feed"/><figcaption>The first light from the Feed.</figcaption></figure>]]></content:encoded>
            </item>
          </channel></rss>`,
      })
      .stub('https://publisher.example/first-light', {
        headers: { 'content-type': 'text/html; charset=utf-8' },
        body: ARTICLE_HTML,
        delayMs: 500,
      })
      .stub(FIGURE_IMAGE_URL, {
        headers: { 'content-type': 'image/png' },
        body: PNG_PIXEL,
      })
      .stub(brokenArticleFeedUrl, {
        headers: { 'content-type': 'application/rss+xml' },
        body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>The Quiet Coast</title>
            <item><guid>tide</guid><title>Slow water</title>
              <link>https://publisher.example/slow-water</link>
              <pubDate>${publishedEarlier.toUTCString()}</pubDate>
              <description>Tide notes from the shore.</description>
              <content:encoded><![CDATA[<h2>Coastal notes</h2><p>Tide notes from the shore.</p><p>Read <a href="/coastal-notes">the coastal notebook</a> and <a href="javascript:alert(1)">unsafe link text</a>.</p><blockquote><p>The water moves slowly.</p></blockquote><pre><code>measure(tide)</code></pre><table><tr><th>Time</th><th>Tide</th></tr><tr><td>Morning</td><td>Low</td></tr></table><figure><img src="/coast.png" alt="Low tide on the coast"/><figcaption>A study of the shore.</figcaption></figure><img src="/missing.png" alt="Unavailable tide chart"/><img src="data:image/svg+xml,bad"/><script>document.body.innerHTML = 'hostile'</script><iframe src="https://tracker.example/frame"></iframe><p>Quoted address: ${QUOTED_LONG_URL}</p>${'<!-- padding -->'.repeat(40_000)}<p>Beyond the application limit.</p>]]></content:encoded>
            </item>
          </channel></rss>`,
      })
      .stub('https://publisher.example/slow-water', {
        status: 500,
        headers: { 'content-type': 'text/html' },
        body: 'the shore is closed',
      })
      .stub('https://publisher.example/coast.png', {
        headers: { 'content-type': 'image/png' },
        body: PNG_PIXEL,
      })
      .stub('https://publisher.example/missing.png', { status: 404 })
      .stub(imageOnlyFeedUrl, {
        headers: { 'content-type': 'application/atom+xml' },
        body: `<feed xmlns="http://www.w3.org/2005/Atom"><title>Night drawings</title><entry><id>moon</id><title>Moonrise</title><link href="https://publisher.example/moonrise"/><content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml"><img src="/moon.png" alt="The moon rises over a sleeping valley"/></div></content><summary>A separate preview, not the drawing.</summary></entry></feed>`,
      })
      .stub('https://publisher.example/moonrise', { status: 500 })
      .stub('https://publisher.example/moon.png', {
        headers: { 'content-type': 'image/png' },
        body: PNG_PIXEL,
      })
      .stub(ledgerFeedUrl, {
        headers: { 'content-type': 'application/rss+xml' },
        body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>Valley Ledger</title>
            <item><guid>flood</guid><title>${LEDGER_LONG_TITLE}</title>
              <pubDate>${publishedAt.toUTCString()}</pubDate>
              <description>The water rose overnight.</description>
            </item>
            <item><guid>dry</guid><title>Dry again</title>
              <pubDate>${new Date(publishedAt.getTime() - 60 * 60 * 1_000).toUTCString()}</pubDate>
              <description>The road reopened.</description>
            </item>
          </channel></rss>`,
      })
      .stub(addressFeedUrl, {
        headers: { 'content-type': 'application/rss+xml' },
        body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>Address Ledger</title>
            <item><guid>address</guid><title>${UNBROKEN_TITLE}</title>
              <pubDate>${publishedAt.toUTCString()}</pubDate>
              <description>The address is the whole title.</description>
            </item>
            <item><guid>harbour</guid><title>Harbour light</title>
              <pubDate>${new Date(publishedAt.getTime() - 60 * 60 * 1_000).toUTCString()}</pubDate>
              <description>The light stayed on.</description>
            </item>
          </channel></rss>`,
      })
      .stub(longFeedUrl, {
        headers: { 'content-type': 'application/rss+xml' },
        body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>Long Meadow</title>
            ${Array.from(
              { length: 55 },
              (_, index) => `<item><guid>meadow-${index}</guid><title>Meadow note ${index}</title>
                <link>https://publisher.example/meadow-${index}</link>
                <pubDate>${new Date(publishedAt.getTime() - 60_000 - index * 86_400_000).toUTCString()}</pubDate>
              </item>`,
            ).join('\n')}
          </channel></rss>`,
      })
    const storiesFeedUrls = STORIES_FEEDS.map((name) => {
      const url = `https://${name.toLowerCase()}.example/feed.xml`
      upstream.stub(url, recentFeed(name, Date.now()))
      return url
    })
    const openRouter = new FakeOpenRouter(upstream).issue(OPENROUTER_KEY).offer(DEFAULT_MODEL)
    let service: BootedService | undefined

    try {
      service = await bootService({
        dataDir,
        env: { CLIENT_DIR: 'dist/client' },
        upstream,
        stories: { nudges: false },
        logger: createLogger({ level: 'warn' }),
      })
      await use({
        url: service.url,
        siteUrl,
        feedUrl,
        brokenArticleFeedUrl,
        longFeedUrl,
        imageOnlyFeedUrl,
        ledgerFeedUrl,
        addressFeedUrl,
        storiesFeedUrls,
        sortStories: async (...arrangement) => {
          openRouter.sorts(arranging(...arrangement))
          const outcome = await service?.services?.storiesLoop.sortNow()
          if (outcome !== 'sorted') throw new Error(`the sorting ended as ${outcome}`)
        },
      })
    } finally {
      await service?.stop()
      await rm(dataDir, { recursive: true, force: true })
    }
  },

  context: async ({ context, installation: _installation }, use) => {
    await use(context)
    await context.close()
  },

  foreign: async ({}, use) => {
    let body = ''
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(body)
    })

    await listen(server)
    const { port } = server.address() as AddressInfo

    try {
      await use({
        url: `http://localhost:${port}`,
        serve: (html) => {
          body = html
        },
      })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  },
})

export { expect } from '@playwright/test'

export async function claim(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await page.getByLabel('Setup secret').fill(SETUP_SECRET)
  await page.getByLabel('Password', { exact: true }).fill(USER_PASSWORD)
  await page.getByLabel('Confirm password').fill(USER_PASSWORD)
  await page.getByRole('button', { name: 'Claim installation' }).click()
  await expect(page.getByRole('navigation', { name: 'Places' })).toBeVisible()
}

export async function goTo(page: Page, place: 'Digest' | 'Library' | 'Feeds' | 'Settings'): Promise<void> {
  await page.getByRole('banner').getByRole('link', { name: place, exact: true }).click()
}

export async function settingsPage(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeAttached()
}

export async function expectOnScreen(locator: Locator): Promise<void> {
  await expect(async () => {
    const box = await locator.boundingBox()
    const screen = await locator.page().evaluate(() => ({
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
    }))
    expect(box).not.toBeNull()
    if (!box) return
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width)
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height)
  }).toPass()
}

export type CellName = 'Digest' | 'Library' | 'Feeds' | 'Feed' | 'Reader View' | 'Search'

export async function openCell(page: Page, name: CellName): Promise<Locator> {
  const cell = page.getByRole('dialog', { name: `${name} options` })
  if ((await cell.count()) === 0) await page.getByRole('button', { name: `${name} options` }).click()
  await expect(cell).toHaveCount(1)
  return cell
}

export async function openFeeds(page: Page): Promise<Locator> {
  await goTo(page, 'Feeds')
  await expect(page.getByText('Loading the Feeds')).toHaveCount(0)
  return openCell(page, 'Feeds')
}

export async function saveFromReader(page: Page): Promise<void> {
  const cell = await openCell(page, 'Reader View')
  await cell.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(cell.getByRole('button', { name: 'Saved', exact: true })).toHaveAttribute('aria-pressed', 'true')
}

export async function pressInFeed(page: Page, action: 'Refresh now' | 'Edit' | 'Unsubscribe'): Promise<void> {
  const cell = await openCell(page, 'Feed')
  await cell.getByRole('button', { name: action, exact: true }).click()
}

export async function unsubscribe(page: Page, title: string): Promise<void> {
  await pressInFeed(page, 'Unsubscribe')
  await page.getByRole('button', { name: `Unsubscribe from ${title}` }).click()
}

export async function addFeed(page: Page, url: string): Promise<void> {
  const cell = await openFeeds(page)
  await cell.getByRole('textbox', { name: 'Add a Feed' }).fill(url)
  await page.getByRole('button', { name: /^Subscribe to / }).click()
  await page.waitForURL(/\/feeds\/\d+$/)
}

const both = (at: number) => [`Valley note ${at}`, `Harbour note ${at}`]

const STORIES_ARRANGEMENT = {
  Rivers: [both(1), both(2), ['Valley note 3', 'Valley note 4'], ['Harbour note 3']],
  Ships: [both(5), ['Harbour note 4', 'Harbour note 6'], ['Valley note 6']],
  Bridges: [both(7), both(8)],
  Weather: [both(9), ['Valley note 10']],
  Markets: [['Harbour note 10'], ['Valley note 11'], ['Harbour note 11']],
}

export const STORIES_SENTENCE = 'Both papers report the same day at the water.'

export async function openStories(
  page: Page,
  installation: Installation,
  arrangement: Parameters<Installation['sortStories']>[0] = STORIES_ARRANGEMENT,
): Promise<void> {
  await claim(page, installation.url)
  await page.evaluate(
    async ([key, model, ...feeds]) => {
      const send = async (method: string, path: string, body: unknown) => {
        const headers = { 'content-type': 'application/json' }
        const answer = await fetch(path, { method, headers, body: JSON.stringify(body) })
        if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`)
      }
      await send('PUT', '/api/settings/model-access', { key, model })
      for (const url of feeds) await send('POST', '/api/subscriptions', { url })
      localStorage.setItem('digest-layout', 'stories')
    },
    [OPENROUTER_KEY, DEFAULT_MODEL, ...installation.storiesFeedUrls],
  )
  await installation.sortStories(arrangement, STORIES_SENTENCE)
  await page.goto(installation.url)
  await expect(page.locator('.x-topic .x-title').first()).toBeVisible()
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.body.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

export async function expectFieldsClearOfTheirLabels(page: Page): Promise<void> {
  const crowded = await page.evaluate(() => {
    const found: string[] = []
    for (const row of document.querySelectorAll('.x-ledger-row:has(.x-field, .x-select)')) {
      const field = row.querySelector('.x-field, .x-select')?.getBoundingClientRect()
      if (!field) continue
      for (const cell of row.children) {
        const box = cell.getBoundingClientRect()
        if (cell.contains(row.querySelector('.x-field, .x-select')) || box.height === 0) continue
        if (box.right <= field.left || box.left >= field.right) continue
        const clearance = Math.max(field.top - box.bottom, box.top - field.bottom)
        if (clearance < 3) found.push(`${cell.textContent?.trim()}: ${clearance}px`)
      }
    }
    return found
  })
  expect(crowded).toEqual([])
}

export async function expectNoBoxPastTheSideEdge(page: Page): Promise<void> {
  await expectNoHorizontalOverflow(page)
  const wide = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    const sideways = '.x-lane, .x-reader-outline'
    const found: string[] = []
    for (const el of document.body.querySelectorAll('*')) {
      const row = el.closest(sideways)
      if (row !== null && row !== el) continue
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) continue
      if (rect.right <= viewport + 1 && rect.left >= -1) continue
      const name = el.getAttribute('class')
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48)
      found.push(
        `${el.tagName.toLowerCase()}${name ? `.${name.split(/\s+/).join('.')}` : ''} ${rect.left.toFixed(0)}..${rect.right.toFixed(0)} ${text}`,
      )
      if (found.length === 6) break
    }
    return found
  })
  expect(wide).toEqual([])
}

function listen(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
}
