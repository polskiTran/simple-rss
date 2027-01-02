import type { Page } from '@playwright/test'
import { addFeed, claim, expect, openStories, saveFromReader, test } from './installation.js'

const WIDTHS = [
  {
    name: 'desktop',
    viewport: { width: 1280, height: 800 },
    kept: ['.x-overview-band', '.x-overview-band .x-topic-head', '.x-overview-band .x-prose'],
  },
  {
    name: 'phone',
    viewport: { width: 390, height: 844 },
    kept: ['.x-overview-band', '.x-overview-band .x-topic-head', '.x-overview-band .x-prose'],
  },
] as const

async function held(page: Page, pattern: RegExp): Promise<() => void> {
  const release = Promise.withResolvers<void>()
  await page.route(pattern, async (route) => {
    await release.promise
    await route.continue()
  })
  return () => release.resolve()
}

async function topOf(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) throw new Error(`${selector} has no box`)
  return box.y
}

test('draws the top bar and starts the screen’s reads before the access check answers', async ({
  page,
  installation,
}) => {
  await claim(page, installation.url)
  const release = await held(page, /\/api\/auth\/status$/)
  const digestAsked = page.waitForRequest(/\/api\/digest(\?|$)/)

  await page.reload()

  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
  await digestAsked
  release()
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
})

for (const { name, viewport, kept } of WIDTHS) {
  test.describe(`loading on ${name}`, () => {
    test.use({ viewport })

    test('lands each screen’s first row where its skeleton drew it', async ({ page, installation }) => {
      await claim(page, installation.url)
      await addFeed(page, installation.feedUrl)
      const feedPath = new URL(page.url()).pathname
      await page.getByRole('main').getByRole('link', { name: 'First light' }).click()
      const readerPath = new URL(page.url()).pathname
      await saveFromReader(page)

      const rows = { drawn: '.x-skeleton .x-row .x-t', landed: '.x-day:not(.x-skeleton) .x-row .x-t' }
      const screens = [
        { path: '/', api: /\/api\/digest(\?|$)/, ...rows },
        { path: '/saved', api: /\/api\/library(\?|$)/, ...rows },
        { path: '/feeds', api: /\/api\/feeds$/, ...rows },
        { path: '/search?q=light', api: /\/api\/search(\?|$)/, ...rows },
        {
          path: feedPath,
          api: /\/api\/feeds\/\d+$/,
          drawn: '.x-feed-identity .x-skeleton',
          landed: '.x-feed-head h1',
        },
        { path: feedPath, api: /\/api\/feeds\/\d+\/items(\?|$)/, ...rows },
        { path: feedPath, api: /\/api\/feeds\/\d+(\/items)?(\?|$)/, ...rows },
        { path: '/settings', api: /\/api\/settings$/, drawn: '.x-labelled .x-select', landed: '.x-labelled .x-select' },
        {
          path: '/settings/stories',
          api: /\/api\/settings\/model-access$/,
          drawn: '.x-labelled:nth-of-type(2)',
          landed: '.x-labelled:nth-of-type(2)',
        },
        { path: readerPath, api: /\/api\/items\/\d+$/, drawn: '.x-reader-title', landed: 'h1.x-reader-title' },
      ]
      for (const screen of screens) {
        const release = await held(page, screen.api)
        await page.goto(new URL(screen.path, installation.url).href)
        await expect(page.locator(screen.drawn).first()).toBeAttached()
        await page.evaluate(() => document.fonts.ready)
        const drawn = await topOf(page, screen.drawn)
        release()
        await expect(page.locator(screen.landed).first()).toBeVisible()
        await page.waitForFunction(() => document.getAnimations().every((motion) => motion.playState !== 'running'))
        expect(await topOf(page, screen.landed), `${screen.path} ${screen.api}`).toBe(drawn)
        await page.unrouteAll()
      }
    })

    test('lands Stories where its skeleton drew them', async ({ page, installation }) => {
      await openStories(page, installation)
      const release = await held(page, /\/api\/stories$/)
      await page.reload()
      await expect(page.locator('.x-skeleton .x-story').first()).toBeAttached()
      await page.evaluate(() => document.fonts.ready)
      const drawn = await Promise.all(kept.map((selector) => topOf(page, selector)))
      await expect(page.locator('.x-skeleton .x-story').first()).toBeVisible()
      release()
      await expect(page.locator('.x-lands .x-story').first()).toBeVisible()

      expect(await Promise.all(kept.map((selector) => topOf(page, selector)))).toEqual(drawn)
    })

    test('lands Stories where its skeleton drew them when the last sort failed', async ({ page, installation }) => {
      await openStories(page, installation)
      const release = Promise.withResolvers<void>()
      await page.route(/\/api\/stories$/, async (route) => {
        const response = await route.fetch()
        const stories = await response.json()
        await release.promise
        await route.fulfill({ response, json: { ...stories, failure: { reason: 'no-answer', retryAfter: null } } })
      })
      await page.reload()
      await expect(page.locator('.x-skeleton .x-story').first()).toBeVisible()
      await page.evaluate(() => document.fonts.ready)
      const drawn = await Promise.all(kept.map((selector) => topOf(page, selector)))
      release.resolve()
      await expect(page.getByText('Sort failed.')).toBeVisible()

      expect(await Promise.all(kept.map((selector) => topOf(page, selector)))).toEqual(drawn)
    })
  })
}

test('asks for its text font before the app script runs', async ({ page, installation }) => {
  await claim(page, installation.url)
  const app = Promise.withResolvers<void>()
  await page.route('**/assets/index-*.js', async (route) => {
    await app.promise
    await route.continue()
  })
  const font = page.waitForRequest(/geist-latin-wght-normal-[\w-]+\.woff2$/)

  await page.reload({ waitUntil: 'commit' })

  await font
  app.resolve()
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
})

const SHIMMER = [
  { reducedMotion: 'no-preference', name: 'sweeps a glint across the skeleton while a read is held', sweeps: true },
  { reducedMotion: 'reduce', name: 'holds the skeleton still under reduced motion', sweeps: false },
] as const

for (const { reducedMotion, name, sweeps } of SHIMMER) {
  test(name, async ({ page, installation }) => {
    await page.emulateMedia({ reducedMotion })
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    const release = await held(page, /\/api\/digest(\?|$)/)

    await page.goto(installation.url)

    const bone = page.locator('.x-skeleton .x-bone').first()
    await expect(bone).toBeAttached()
    const sweeping = await bone.evaluate((element) =>
      element.getAnimations().some((motion) => motion instanceof CSSAnimation && motion.animationName === 'x-shimmer'),
    )
    expect(sweeping).toBe(sweeps)
    release()
  })
}
