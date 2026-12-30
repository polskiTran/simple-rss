import type { Page } from '@playwright/test'
import {
  addFeed,
  claim,
  expect,
  expectNoHorizontalOverflow,
  goTo,
  openCell,
  test,
  type Installation,
} from './installation.js'

async function subscribe(page: Page, installation: Installation, feedUrl = installation.feedUrl): Promise<void> {
  await claim(page, installation.url)
  await addFeed(page, feedUrl)
}

function section(page: Page, name: 'Digest' | 'Feeds' | 'Library') {
  return { click: () => goTo(page, name) }
}

const title = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })
const label = (page: Page) => page.locator('.x-reader-label')
const back = (page: Page) => page.locator('.x-back')
const mainTop = (page: Page) => page.locator('.x-reader-main').evaluate((main) => main.getBoundingClientRect().top)

const LONG_FEED_NAME = 'Field Notes from the Very Long Named Engineering Blog of a Company'

const rendererChunk = /article-renderer|article-markdown/

const next = (page: Page) => page.getByRole('link', { name: /^Next/ })

async function openWithNext(page: Page, installation: Installation, nextTitle = 'Dry again'): Promise<void> {
  await page.route(/\/api\/digest\?/, async (route) => {
    const response = await route.fetch()
    const body = (await response.text()).replaceAll('"Dry again"', JSON.stringify(nextTitle))
    await route.fulfill({ response, body })
  })
  await subscribe(page, installation)
  await addFeed(page, installation.ledgerFeedUrl)
  await section(page, 'Digest').click()
  await title(page, 'First light').click()
  await expect(page.getByRole('heading', { name: 'Field methods' })).toBeAttached()
  await expect(next(page)).toContainText(nextTitle)
}

test.describe('Reader View', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('opens from the Digest, reads clean structured content, and returns', async ({ page, installation }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    const held = Promise.withResolvers<void>()
    await page.route('**/api/items/*/reader', async (route) => {
      await held.promise
      await route.continue()
    })

    await page.evaluate(() => {
      new MutationObserver(() => {
        if (document.querySelector('.x-reader-excerpt')) document.body.dataset.excerptSeen = ''
      }).observe(document.body, { childList: true, subtree: true })
    })

    try {
      await title(page, 'First light').click()
      await expect(page).toHaveURL(/\/reader\/\d+$/)

      await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
      await expect(page.getByText('Reading the Original webpage')).toBeVisible()
      await expect(page.getByText('A clear morning.')).toHaveCount(0)
    } finally {
      held.resolve()
    }
    const meta = label(page)
    await expect(meta).toContainText('Field Notes')
    await expect(meta).toContainText(/\d+ min read/)
    const original = (await openCell(page, 'Reader View')).getByRole('link', { name: 'Open the Original webpage' })
    await expect(original).toHaveAttribute('href', 'https://publisher.example/first-light')
    await expect(original).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(original).toHaveAttribute('target', '_blank')
    await page.keyboard.press('Escape')

    await expect(page.getByRole('heading', { name: 'Field methods' })).toBeVisible()
    await expect(page.getByText('arrive before the light')).toBeVisible()
    await expect(page.locator('body')).not.toHaveAttribute('data-excerpt-seen')
    await expect(page.locator('.article-body pre code')).toContainText('def observe()')

    const codeLines = page.locator('.article-body pre code > span')
    await expect(codeLines).toHaveCount(4)
    await expect
      .poll(
        () =>
          codeLines.evaluateAll(
            (lines) => (lines.at(-1)?.getBoundingClientRect().y ?? 0) - (lines[0]?.getBoundingClientRect().y ?? 0),
          ),
        { message: 'code block wraps, read in one pass across highlighting' },
      )
      .toBeGreaterThan(0)
    await expect(page.locator('.article-body pre code span[style*="--shiki-dark"]').first()).toBeVisible()

    await expect(page.locator('.article-body .katex')).toHaveCount(2)

    const equation = page.locator('.article-body .katex-display')
    const equationLayout = await equation.evaluate((element) => {
      const bases = [...element.querySelectorAll('.katex-html > .katex-base')]
      return {
        scrolls: element.scrollWidth > element.clientWidth,
        clear: element.querySelector('.katex-tag')!.getBoundingClientRect().left,
        formulaEnds: Math.max(...bases.map((base) => base.getBoundingClientRect().right)),
      }
    })
    expect(equationLayout.scrolls).toBe(true)
    expect(equationLayout.clear).toBeGreaterThan(equationLayout.formulaEnds)
    await expectNoHorizontalOverflow(page)

    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
    expect(await page.locator('.article-body iframe, .article-body form, .article-body script').count()).toBe(0)
    await expect(page.getByText('Subscribe now')).toHaveCount(0)

    const noteLink = page.getByRole('link', { name: /the notebook/ })
    await expect(noteLink).toHaveAttribute('href', 'https://publisher.example/notes')
    await expect(noteLink).toHaveAttribute('rel', 'noopener noreferrer')
    await expect(noteLink).toHaveCSS('text-decoration-line', 'underline')

    const figureImage = page.locator('.article-body img.article-image')
    await expect(figureImage).toHaveAttribute('src', /^\/api\/reader\/image\?/)
    await expect(figureImage).toHaveAttribute('alt', 'the valley at dawn')
    await expect(figureImage).toHaveJSProperty('naturalWidth', 1)
    await expect(page.locator('.article-body')).not.toContainText('fl_progressive')

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()

    await back(page).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible()
  })

  test('sets Next after the article, out of view until the end of it', async ({ page, installation }) => {
    await openWithNext(page, installation)
    await expect(next(page)).not.toBeInViewport()

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(next(page)).toBeInViewport()
    const [article, following] = await Promise.all([
      page.locator('.article-body').boundingBox(),
      next(page).boundingBox(),
    ])
    expect(following?.y).toBeGreaterThan((article?.y ?? Number.NaN) + (article?.height ?? Number.NaN))
  })

  test('brings its Markdown renderer down with the first article, not with the app', async ({ page, installation }) => {
    const renderer: string[] = []
    page.on('request', (request) => {
      if (rendererChunk.test(request.url())) renderer.push(request.url())
    })

    await subscribe(page, installation)
    await section(page, 'Digest').click()
    await expect(title(page, 'First light')).toBeVisible()
    expect(renderer).toHaveLength(0)

    await title(page, 'First light').click()
    await expect(page.locator('.article-body')).toBeVisible()
    expect(renderer.length).toBeGreaterThan(0)
    expect(new Set(renderer).size).toBe(renderer.length)
  })

  for (const intent of ['hover', 'focus'] as const) {
    test(`starts the renderer download on ${intent}, before the article opens`, async ({ page, installation }) => {
      await subscribe(page, installation)
      await section(page, 'Digest').click()
      await expect(title(page, 'First light')).toBeVisible()

      const requested = page.waitForRequest(rendererChunk)
      await title(page, 'First light')[intent]()
      await requested
    })
  }

  test('keeps fonts out of its stylesheets, where the content policy refuses them', async ({ page, installation }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    await title(page, 'First light').click()
    await expect(page.locator('.article-body .katex')).toHaveCount(2)

    const fonts = await page.evaluate(() =>
      [...document.styleSheets]
        .flatMap((sheet) => [...sheet.cssRules])
        .filter((rule) => rule instanceof CSSFontFaceRule)
        .map((rule) => rule.cssText),
    )
    expect(fonts.filter((font) => font.includes('KaTeX')).length).toBeGreaterThan(0)
    expect(fonts.filter((font) => font.includes('data:'))).toEqual([])
  })

  test('starts the renderer download before the Reader response settles', async ({ page, installation }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    await expect(title(page, 'First light')).toBeVisible()

    const rendererRequested = page.waitForRequest(rendererChunk)
    const held = Promise.withResolvers<void>()
    await page.route('**/reader', async (route) => {
      await rendererRequested
      await held.promise
      await route.continue()
    })

    try {
      await title(page, 'First light').click()
      await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
      await expect(page.getByText('Reading the Original webpage')).toBeVisible()
    } finally {
      held.resolve()
    }

    await expect(page.getByRole('heading', { name: 'Field methods' })).toBeVisible()
  })
})

test.describe('Reader View in a window wider than its text', () => {
  test.use({ viewport: { width: 1920, height: 1000 } })

  for (const size of ['Small', 'Medium', 'Large']) {
    test(`sets a larger title over the text on the same edges, level with Back, in ${size}`, async ({
      page,
      installation,
    }) => {
      await subscribe(page, installation)
      await section(page, 'Digest').click()
      await title(page, 'First light').click()
      const cell = await openCell(page, 'Reader View')
      await cell.getByRole('button', { name: size, exact: true }).click()
      await page.evaluate(() => document.fonts.ready)

      const { heading, text, column, back } = await page.locator('.x-reader').evaluate((reader) => {
        const boxOf = (selector: string) => {
          const element = reader.querySelector(selector)
          if (!element) throw new Error(`${selector} is not drawn`)
          const { left, right } = element.getBoundingClientRect()
          const words = document.createTreeWalker(element, NodeFilter.SHOW_TEXT).nextNode()?.parentElement ?? element
          const mark = document.createElement('span')
          mark.style.display = 'inline-block'
          words.prepend(mark)
          const baseline = mark.getBoundingClientRect().bottom
          mark.remove()
          return { left, right, baseline, size: Number.parseFloat(getComputedStyle(words).fontSize) }
        }
        return {
          heading: boxOf('h1'),
          text: boxOf('.article-body'),
          column: boxOf('.x-reader-main'),
          back: boxOf('.x-back'),
        }
      })
      expect(text.right).toBeLessThan(column.right)
      expect(heading.left).toBe(text.left)
      expect(Math.abs(heading.right - text.right)).toBeLessThan(0.5)
      expect(heading.size / text.size).toBeCloseTo(1.4)
      expect(Math.abs(heading.baseline - back.baseline)).toBeLessThanOrEqual(1)
    })
  }
})

for (const width of [1280, 390]) {
  test.describe(`the end of the Reader View at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('keeps Next at the bottom of the window under a short article', async ({ page, installation }) => {
      await page.route('**/api/items/*/reader', async (route) => {
        const response = await route.fetch()
        await route.fulfill({ response, json: { ...(await response.json()), markdown: '## Field methods' } })
      })
      await openWithNext(page, installation)
      expect(await page.evaluate(() => window.scrollY)).toBe(0)
      const box = await next(page).boundingBox()
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBe(800)
    })

    for (const [kind, nextTitle] of [
      ['long', 'The morning the valley flooded and every one of us walked the ridge path home '.repeat(3).trim()],
      ['unbroken', 'Antidisestablish'.repeat(12)],
    ] as const) {
      test(`shows the whole of ${kind} next title`, async ({ page, installation }) => {
        await openWithNext(page, installation, nextTitle)
        const { lines, edges, box } = await next(page).evaluate((link, words) => {
          const walker = document.createTreeWalker(link, NodeFilter.SHOW_TEXT)
          while (walker.nextNode()) if (walker.currentNode.textContent === words) break
          const range = document.createRange()
          range.selectNodeContents(walker.currentNode)
          const drawn = [...range.getClientRects()]
          const { left, right, top, bottom } = link.getBoundingClientRect()
          return {
            lines: new Set(drawn.map((line) => line.top)).size,
            edges: {
              left: Math.min(...drawn.map((line) => line.left)),
              right: Math.max(...drawn.map((line) => line.right)),
              top: Math.min(...drawn.map((line) => line.top)),
              bottom: Math.max(...drawn.map((line) => line.bottom)),
            },
            box: { left, right, top, bottom },
          }
        }, nextTitle)
        expect(lines).toBeGreaterThan(1)
        expect(edges.left).toBeGreaterThanOrEqual(box.left)
        expect(edges.right).toBeLessThanOrEqual(box.right)
        expect(edges.top).toBeGreaterThanOrEqual(box.top)
        expect(edges.bottom).toBeLessThanOrEqual(box.bottom)
        await expectNoHorizontalOverflow(page)
      })
    }
  })
}

test.describe('Reader View at phone width', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('keeps a shortened Feed Content fallback safe and readable after failure', async ({ page, installation }) => {
    const publisherRequests: string[] = []
    page.on('request', (request) => {
      if (!request.url().startsWith(installation.url)) publisherRequests.push(request.url())
    })
    await subscribe(page, installation, installation.brokenArticleFeedUrl)
    await section(page, 'Digest').click()
    await title(page, 'Slow water').click()
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Coastal notes' })).toBeVisible()
    await expect(label(page)).toContainText('shortened')
    await expect(label(page)).toContainText('Feed content')
    await expect(page.getByRole('link', { name: 'the coastal notebook' })).toHaveAttribute(
      'href',
      'https://publisher.example/coastal-notes',
    )
    await expect(page.getByText('unsafe link text')).toBeVisible()
    await expect(page.getByRole('link', { name: 'unsafe link text' })).toHaveCount(0)
    await expect(page.locator('.article-body pre code')).toContainText('measure(tide)')
    await expect(page.locator('.article-body table')).toBeVisible()
    const illustration = page.getByRole('img', { name: 'Low tide on the coast' })
    await expect(illustration).toHaveAttribute('src', /^\/api\/reader\/image\?url=.+&exp=\d+&sig=[\w-]+$/)
    await expect(illustration).toHaveJSProperty('naturalWidth', 1)
    await expect(page.getByText('A study of the shore.')).toBeVisible()
    await expect(page.locator('.article-image-fallback')).toHaveText('Unavailable tide chart')
    await expect(page.locator('.article-body img')).toHaveCount(1)
    await expect(page.locator('.article-body script, .article-body iframe')).toHaveCount(0)
    await expect(page.getByText('Beyond the application limit.')).toHaveCount(0)
    await expectNoHorizontalOverflow(page)
    expect(publisherRequests).toEqual([])
  })

  test('makes an image-only fallback useful, including alternative text when the image fails', async ({
    page,
    installation,
  }) => {
    const publisherRequests: string[] = []
    page.on('request', (request) => {
      if (!request.url().startsWith(installation.url)) publisherRequests.push(request.url())
    })
    await subscribe(page, installation, installation.imageOnlyFeedUrl)
    await section(page, 'Digest').click()
    await title(page, 'Moonrise').click()
    await expect(page.getByRole('button', { name: 'Retry' })).toBeVisible()
    await expect(label(page)).toContainText('Feed content')
    const image = page.getByRole('img', { name: 'The moon rises over a sleeping valley' })
    await expect(image).toBeVisible()
    await expect(image).toHaveAttribute('src', /^\/api\/reader\/image\?url=.+&exp=\d+&sig=[\w-]+$/)
    await expect(image).toHaveAttribute('loading', 'lazy')
    await expect(image).toHaveJSProperty('naturalWidth', 1)
    await expectNoHorizontalOverflow(page)

    await page.route('**/api/reader/image?*', (route) => route.fulfill({ status: 404 }))
    await page.reload()
    await expect(page.locator('.article-image-fallback')).toHaveText('The moon rises over a sleeping valley')
    await expect(page.getByRole('heading', { name: 'Moonrise' })).toBeVisible()
    await expect(label(page)).toContainText('Feed content')
    await expectNoHorizontalOverflow(page)
    expect(publisherRequests).toEqual([])
  })

  test('holds the article still while the Original webpage is read', async ({ page, installation }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    const deadline = Promise.withResolvers<void>()
    const article = Promise.withResolvers<void>()
    let requests = 0
    await page.route('**/api/items/*/reader', async (route) => {
      requests += 1
      if (requests > 1) {
        await article.promise
        return route.continue()
      }
      await deadline.promise
      await route.fulfill({
        status: 504,
        json: { error: { code: 'article_deadline_exceeded', message: 'still parsing', stage: 'parsing' } },
      })
    })

    await title(page, 'First light').click()
    await expect(page.getByText('Reading the Original webpage', { exact: true })).toBeVisible()
    const top = await mainTop(page)

    deadline.resolve()
    await expect(page.getByText('Still reading the Original webpage', { exact: true })).toBeVisible()
    expect(await mainTop(page)).toBe(top)

    article.resolve()
    await expect(page.getByRole('heading', { name: 'Field methods' })).toBeVisible()
    await expect(label(page)).toContainText(/\d+ min read/)
    expect(await mainTop(page)).toBe(top)
  })

  test('holds the article still and names a rate-limited Original webpage above the body', async ({
    page,
    installation,
  }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    const failure = Promise.withResolvers<void>()
    await page.route('**/api/items/*/reader', async (route) => {
      await failure.promise
      await route.fulfill({
        status: 429,
        headers: { 'retry-after': '30' },
        json: { error: { code: 'reader_retry_rate_limited', message: 'cooling down' } },
      })
    })

    await title(page, 'First light').click()
    await expect(page.getByText('Reading the Original webpage', { exact: true })).toBeVisible()
    const top = await mainTop(page)

    failure.resolve()
    const body = page.getByRole('heading', { name: 'From the field' })
    await expect(body).toBeVisible()
    expect(await mainTop(page)).toBe(top)
    await expect(label(page)).toContainText('Feed content for now, 1 min read')
    await expect(page.getByText('Wait 30 seconds, then retry.')).toBeVisible()
    const retry = page.getByRole('button', { name: 'Retry' })
    expect((await retry.boundingBox())?.y).toBeLessThan((await body.boundingBox())?.y ?? 0)
    await expectNoHorizontalOverflow(page)
  })

  test('lands the article where its placeholder held it, whatever the Feed is called', async ({
    page,
    installation,
  }) => {
    await subscribe(page, installation)
    await section(page, 'Digest').click()
    const address = await title(page, 'First light').getAttribute('href')
    const item = Promise.withResolvers<void>()
    await page.route('**/api/items/*', async (route) => {
      await item.promise
      const response = await route.fetch()
      await route.fulfill({ response, json: { ...(await response.json()), feedTitle: LONG_FEED_NAME } })
    })

    await page.goto(`${installation.url}${address}`)
    await expect(page.getByText('Opening the Feed Item')).toBeAttached()
    const top = await mainTop(page)

    item.resolve()
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
    await expect(label(page)).toContainText(LONG_FEED_NAME)
    expect(await mainTop(page)).toBe(top)
    await expectNoHorizontalOverflow(page)
  })
})
