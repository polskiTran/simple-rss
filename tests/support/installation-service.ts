import SQLite from 'better-sqlite3'
import { DEFAULT_MODEL } from '../../src/shared/api.js'
import { createLogger } from '../../src/server/logger.js'
import { bootService } from './boot-service.js'
import { arranging, FakeOpenRouter } from './fake-openrouter.js'
import { UpstreamFixtures } from './upstream-fixtures.js'

export const OPENROUTER_KEY = 'sk-or-v1-browser-key-4f2a'

export interface Installation {
  readonly databasePath: string
  readonly url: string
  readonly siteUrl: string
  readonly feedUrl: string
  readonly brokenArticleFeedUrl: string
  readonly longFeedUrl: string
  readonly imageOnlyFeedUrl: string
  readonly ledgerFeedUrl: string
  readonly addressFeedUrl: string
  readonly almanacFeedUrl: string
  readonly storiesFeedUrls: readonly string[]
  sortStories(...arrangement: Parameters<typeof arranging>): Promise<void>
  stored(query: string): unknown[]
}

export const LEDGER_LONG_TITLE =
  'The morning the valley flooded, the road washed out and every one of us walked the ridge path home in the rain before the light came back'

export const ALMANAC_TITLE =
  'An almanac of tides, moonrises and small weather, https://harbour.example/almanacoftidesmoonrisesandsmallweatherkeptbyhandattheharbourwallsincebeforethebridge'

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

export interface RunningInstallation extends Installation {
  stop(): Promise<void>
}

export async function startInstallation({
  dataDir,
  clientDir,
  port,
}: {
  readonly dataDir: string
  readonly clientDir: string
  readonly port?: number
}): Promise<RunningInstallation> {
  const siteUrl = 'https://publisher.example/'
  const feedUrl = 'https://publisher.example/feed.xml'
  const brokenArticleFeedUrl = 'https://publisher.example/coast.xml'
  const longFeedUrl = 'https://publisher.example/meadow.xml'
  const imageOnlyFeedUrl = 'https://publisher.example/comic.xml'
  const ledgerFeedUrl = 'https://publisher.example/ledger.xml'
  const addressFeedUrl = 'https://publisher.example/address.xml'
  const almanacFeedUrl = 'https://publisher.example/almanac.xml'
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
    .stub(almanacFeedUrl, {
      headers: { 'content-type': 'application/rss+xml' },
      body: `<?xml version="1.0"?>
          <rss version="2.0"><channel><title>${ALMANAC_TITLE}</title>
            <item><guid>eve</guid><title>The last tide of the year</title>
              <pubDate>${new Date(Date.UTC(publishedAt.getUTCFullYear() - 2, 11, 31, 12)).toUTCString()}</pubDate>
              <description>High water at noon.</description>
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
  const service = await bootService({
    dataDir,
    env: { CLIENT_DIR: clientDir },
    upstream,
    stories: { nudges: false },
    logger: createLogger({ level: 'warn' }),
    ...(port === undefined ? {} : { port }),
  })
  return {
    url: service.url,
    databasePath: service.config.databasePath,
    siteUrl,
    feedUrl,
    brokenArticleFeedUrl,
    longFeedUrl,
    imageOnlyFeedUrl,
    ledgerFeedUrl,
    addressFeedUrl,
    almanacFeedUrl,
    storiesFeedUrls,
    sortStories: async (...arrangement) => {
      openRouter.sorts(arranging(...arrangement))
      const outcome = await service.services?.storiesLoop.sortNow()
      if (outcome !== 'sorted') throw new Error(`the sorting ended as ${outcome}`)
    },
    stored: (query) => {
      const database = new SQLite(service.config.databasePath, { readonly: true })
      try {
        return database.prepare(query).all()
      } finally {
        database.close()
      }
    },
    stop: () => service.stop(),
  }
}
