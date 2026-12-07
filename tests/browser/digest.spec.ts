import type { Page } from '@playwright/test'
import {
  addFeed,
  claim,
  expect,
  expectNoBoxPastTheSideEdge,
  goTo,
  test,
  UNBROKEN_TITLE,
  type Installation,
} from './installation.js'

async function claimAndSubscribe(page: Page, installation: Installation, feedUrl: string, title: string) {
  await claim(page, installation.url)
  await addFeed(page, feedUrl)
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible()
}

async function openDigest(page: Page, installation: Installation): Promise<void> {
  await claimAndSubscribe(page, installation, installation.feedUrl, 'Field Notes')
  await goTo(page, 'Digest')
}

async function openLongDigest(page: Page, installation: Installation): Promise<void> {
  await claimAndSubscribe(page, installation, installation.longFeedUrl, 'Long Meadow')
  await goTo(page, 'Digest')
}

function groundColour(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.body).backgroundColor)
}

const today = (page: Page) => page.getByRole('heading', { level: 2, name: 'Today' })
const title = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })
const scrolled = (page: Page) => page.evaluate(() => window.scrollY)

declare global {
  interface Window {
    readerOffsets?: number[]
  }
}

test.describe('the Digest', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('lets the User pin dark on a light device, surviving a reload, and follows the device when unpinned', async ({
    page,
    installation,
  }) => {
    await page.emulateMedia({ colorScheme: 'light' })
    await openDigest(page, installation)
    const light = await groundColour(page)

    await goTo(page, 'Settings')
    await page.getByRole('button', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    await expect(page.locator('html')).toHaveCSS('color-scheme', 'dark')
    const dark = await groundColour(page)
    expect(dark).not.toBe(light)

    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    expect(await groundColour(page)).toBe(dark)

    await page.getByRole('button', { name: 'System' }).click()
    await expect(page.locator('html')).not.toHaveAttribute('data-appearance', /.*/)
    expect(await groundColour(page)).toBe(light)

    await page.emulateMedia({ colorScheme: 'dark' })
    await expect.poll(() => groundColour(page)).toBe(dark)
  })

  test('never lets Tab hide a focused control under the legend', async ({ page, installation }) => {
    await openLongDigest(page, installation)
    await page.setViewportSize({ width: 1280, height: 400 })
    await today(page).click()

    for (let stop = 0; stop < 30; stop++) {
      await page.keyboard.press('Tab')
      const hidden = await page.evaluate(() => {
        const focused = document.activeElement?.getBoundingClientRect()
        const legend = document.querySelector('.x-legend')?.getBoundingClientRect()
        return focused !== undefined && legend !== undefined && focused.top >= legend.top
      })
      expect(hidden, `stop ${stop}`).toBe(false)
    }
  })

  test('comes back from a Feed Item to the same entry and place, announced', async ({ page, installation }) => {
    await openLongDigest(page, installation)
    const deep = title(page, 'Meadow note 30')
    await deep.evaluate((link) => link.scrollIntoView({ block: 'center' }))
    const left = await scrolled(page)
    expect(left).toBeGreaterThan(0)

    await page.route('**/api/digest/days', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 600))
      await route.continue()
    })
    await deep.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Meadow note 30' })).toBeFocused()
    await expect(page).toHaveTitle('Meadow note 30 — simple')
    const entries = await page.evaluate(() => history.length)
    await page.locator('.x-back').click()

    await expect(page).toHaveURL(/\/digest$/)
    await expect(page).toHaveTitle('Digest — simple')
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await page.waitForResponse('**/api/digest/days')
    await expect.poll(() => scrolled(page)).toBe(left)
    expect(await page.evaluate(() => history.length)).toBe(entries)

    await page.goBack()
    await expect(page).not.toHaveURL(/\/reader\//)
  })

  test('paints a Feed Item at the top from its first frame, while its article is still on the way', async ({
    page,
    installation,
  }) => {
    await openLongDigest(page, installation)
    const deep = title(page, 'Meadow note 30')
    await deep.evaluate((link) => link.scrollIntoView({ block: 'center' }))
    expect(await scrolled(page)).toBeGreaterThan(0)
    await page.evaluate(() => {
      const offsets: number[] = []
      window.readerOffsets = offsets
      const watch = () => {
        if (document.querySelector('.x-reader-title')) offsets.push(window.scrollY)
        requestAnimationFrame(watch)
      }
      requestAnimationFrame(watch)
    })
    const release = Promise.withResolvers<void>()
    await page.route(/\/api\/items\/\d+$/, async (route) => {
      await release.promise
      await route.continue()
    })

    await deep.click()
    await expect(page.locator('.x-reader-title').first()).toBeVisible()
    await expect.poll(() => page.evaluate(() => window.readerOffsets?.length ?? 0)).toBeGreaterThan(2)
    release.resolve()
    await expect(page.getByRole('heading', { level: 1, name: 'Meadow note 30' })).toBeFocused()

    expect(new Set(await page.evaluate(() => window.readerOffsets))).toEqual(new Set([0]))
  })

  test('comes back to a Feed Item older days brought, past every Next, to the place it left', async ({
    page,
    installation,
  }) => {
    await openLongDigest(page, installation)
    await page.getByRole('button', { name: 'Show older days' }).click()
    const older = title(page, 'Meadow note 52')
    await older.evaluate((link) => link.scrollIntoView({ block: 'center' }))
    const left = await scrolled(page)

    await older.click()
    await expect(page.getByRole('heading', { level: 1, name: 'Meadow note 52' })).toBeFocused()
    const entries = await page.evaluate(() => history.length)
    await page.locator('.x-reader-next').click()
    await expect(page.getByRole('heading', { level: 1, name: 'Meadow note 53' })).toBeVisible()
    await expect.poll(() => scrolled(page)).toBe(0)
    expect(await page.evaluate(() => history.length)).toBe(entries)
    await page.locator('.x-back').click()

    await expect(page.locator('main .x-day')).toHaveCount(55)
    await expect.poll(() => scrolled(page)).toBe(left)
    await expect(older).toBeInViewport()
    expect(await page.evaluate(() => history.length)).toBe(entries)
  })
})

async function asFirehose(page: Page, plain?: string): Promise<void> {
  await page.route(
    (url) => url.pathname === '/api/feeds',
    async (route) => {
      const response = await route.fetch()
      if (!response.ok()) return route.fulfill({ response })
      const list = await response.json()
      for (const feed of list.subscriptions) feed.cadence = feed.cadence.map(() => 5)
      await route.fulfill({ response, json: list })
    },
  )
  await page.route(
    (url) => url.pathname === '/api/digest',
    async (route) => {
      const response = await route.fetch()
      if (!response.ok()) return route.fulfill({ response })
      const digest = await response.json()
      const [group] = digest.groups
      const [item] = group?.items ?? []
      if (group && item) {
        group.items = Array.from({ length: 40 }, (_, index) => ({
          ...item,
          feedItemId: item.feedItemId + index,
          title: `Ledger entry ${index + 1}`,
        }))
        if (plain)
          group.items.push({
            ...item,
            feedId: item.feedId + 1000,
            feedItemId: item.feedItemId + 1000,
            title: plain,
            saved: true,
          })
      }
      await route.fulfill({ response, json: digest })
    },
  )
}

test.describe('a Firehose Feed’s day', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('folds into one row, unfolds, and comes back from a Feed Item still unfolded', async ({
    page,
    installation,
  }) => {
    await asFirehose(page)
    await openDigest(page, installation)

    const fold = page.getByRole('button', { name: '40 Feed Items from Field Notes' })
    await expect(title(page, 'Ledger entry 2')).toHaveCount(0)
    await fold.click()
    await expect(title(page, 'Ledger entry 40')).toBeVisible()

    await title(page, 'Ledger entry 1').click()
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeFocused()
    await page.locator('.x-back').click()

    await expect(page.getByRole('button', { name: 'Fold 40 Feed Items from Field Notes' })).toBeVisible()
    await expect(title(page, 'Ledger entry 40')).toBeVisible()
  })

  test('sweeps the saved wash across an unfolded row the same way as a plain row', async ({ page, installation }) => {
    await asFirehose(page)
    await openDigest(page, installation)

    await page.getByRole('button', { name: '40 Feed Items from Field Notes' }).click()
    const row = page.locator('.x-fold-body .x-row').first()
    await expect(row).toBeVisible()
    await row.evaluate(async () => {
      await Promise.all(document.getAnimations().map((animation) => animation.finished))
    })

    await row.hover()
    await row.locator('.x-save').click()
    await expect(row).toHaveAttribute('data-saved', '')
    const running = await row.evaluate((element) =>
      element
        .getAnimations({ subtree: true })
        .some(
          (animation) => animation.effect instanceof KeyframeEffect && animation.effect.pseudoElement === '::after',
        ),
    )
    expect(running).toBe(true)
  })

  test('unfolds and folds without moving its head or the rows past it', async ({ page, installation }) => {
    await asFirehose(page)
    await openDigest(page, installation)
    const fold = page.locator('.x-fold')
    const place = () =>
      fold.evaluate(async (box) => {
        await Promise.all(document.getAnimations().map((animation) => animation.finished))
        const head = box.firstElementChild?.getBoundingClientRect()
        return { head: head?.top, headHeight: head?.height, next: box.nextElementSibling?.getBoundingClientRect().top }
      })

    const folded = await place()
    await page.getByRole('button', { name: '40 Feed Items from Field Notes' }).click()
    const unfolded = await place()
    await page.getByRole('button', { name: 'Fold 40 Feed Items from Field Notes' }).click()
    await expect(title(page, 'Ledger entry 40')).toHaveCount(0)

    expect({ head: unfolded.head, headHeight: unfolded.headHeight }).toEqual({
      head: folded.head,
      headHeight: folded.headHeight,
    })
    expect(await place()).toEqual(folded)
  })

  test('underlines a title in an unfolded card when it takes keyboard focus', async ({ page, installation }) => {
    await page.addInitScript(() => localStorage.setItem('digest-layout', 'columns'))
    await asFirehose(page)
    await openDigest(page, installation)
    await page.getByRole('button', { name: '40 Feed Items from Field Notes' }).click()

    const entry = title(page, 'Ledger entry 2')
    await title(page, 'Ledger entry 1').focus()
    await page.keyboard.press('Tab')

    await expect(entry).toBeFocused()
    await expect(entry).toHaveCSS('text-decoration-line', 'underline')
  })

  for (const layout of ['columns', 'wall']) {
    test(`unfolds and folds a ${layout} card in place, frame by frame`, async ({ page, installation }) => {
      await page.addInitScript((chosen) => localStorage.setItem('digest-layout', chosen), layout)
      await asFirehose(page)
      await openDigest(page, installation)
      const toggle = page.getByRole('button', { name: /40 Feed Items from Field Notes/ })
      const card = page.locator('.x-card', { has: toggle })
      const toggleAt = (progress: number) =>
        card.evaluate(async (box, at) => {
          box.querySelector('button')?.click()
          const playing = document.getAnimations()
          for (const animation of playing) {
            animation.pause()
            animation.currentTime = Number(animation.effect?.getTiming().duration) * at
          }
          const { left, top, height } = box.getBoundingClientRect()
          for (const animation of playing) animation.play()
          await Promise.all(playing.map((animation) => animation.finished))
          return { left, top, height }
        }, progress)
      const folded = await card.evaluate((box) => {
        const { left, top, height } = box.getBoundingClientRect()
        return { left, top, height }
      })

      const unfolding = await toggleAt(0.5)
      await expect(page.getByRole('button', { name: 'Fold 40 Feed Items from Field Notes' })).toBeVisible()
      const folding = await toggleAt(0.999)
      await expect(title(page, 'Ledger entry 40')).toHaveCount(0)

      expect({ left: unfolding.left, top: unfolding.top }).toEqual({ left: folded.left, top: folded.top })
      expect(folding.height).toBeCloseTo(folded.height, 0)
    })
  }
})

test.describe('the Digest on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true })

  test('focuses the search line at a size iOS does not zoom', async ({ page, installation }) => {
    await openDigest(page, installation)

    const search = page.getByRole('searchbox', { name: 'Search your reading' })
    await search.tap()
    await expect(search).toBeFocused()
    expect(
      await search.evaluate((input) => Number.parseFloat(getComputedStyle(input).fontSize)),
    ).toBeGreaterThanOrEqual(16)
  })

  test('gives a saved row beside the Lane the whole width', async ({ page, installation }) => {
    await page.addInitScript(() => localStorage.setItem('firehose', 'lane'))
    await asFirehose(page, 'A plain row')
    await openDigest(page, installation)

    const row = page.locator('.x-rows .x-row', { has: page.getByRole('link', { name: 'A plain row', exact: true }) })
    await expect(row).toBeVisible()
    await expect(page.getByRole('complementary', { name: /^Firehose/ })).toBeVisible()
    const [rowBox, titleBox] = await Promise.all([row.boundingBox(), row.locator('.x-t').boundingBox()])
    expect(titleBox?.width).toBe(rowBox?.width)
  })
})

test.describe('an unbroken title on the narrowest phone', () => {
  test.use({ viewport: { width: 320, height: 700 } })

  test('wraps inside the screen on the Digest and the Feed', async ({ page, installation }) => {
    await claimAndSubscribe(page, installation, installation.addressFeedUrl, 'Address Ledger')
    await goTo(page, 'Digest')

    await expect(title(page, UNBROKEN_TITLE)).toBeVisible()
    await expectNoBoxPastTheSideEdge(page)

    await page.getByRole('main').getByRole('link', { name: 'Address Ledger' }).first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Address Ledger' })).toBeVisible()
    await expect(title(page, UNBROKEN_TITLE)).toBeVisible()
    await expectNoBoxPastTheSideEdge(page)
  })
})
