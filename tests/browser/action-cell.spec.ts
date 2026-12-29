import type { Locator, Page } from '@playwright/test'
import { addFeed, claim, expect, expectOnScreen, goTo, openCell, test, type Installation } from './installation.js'

async function openDigest(page: Page, installation: Installation): Promise<void> {
  await claim(page, installation.url)
  await addFeed(page, installation.feedUrl)
  await goTo(page, 'Digest')
  await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible()
}

const star = (page: Page, name: string) => page.getByRole('button', { name: `${name} options` })
const opened = (page: Page, name: string) => page.getByRole('dialog', { name: `${name} options` })

async function openArticle(page: Page, installation: Installation): Promise<Locator> {
  await openDigest(page, installation)
  await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Field methods' })).toBeAttached()
  const reading = star(page, 'Reader View')
  await expectOnScreen(reading)
  return reading
}

async function scrollInSteps(page: Page, by: number, step = 4): Promise<void> {
  await page.evaluate(
    async ([distance, length]) => {
      for (let moved = 0; moved < Math.abs(distance); moved += length) {
        window.scrollBy(0, Math.sign(distance) * length)
        await new Promise(requestAnimationFrame)
      }
    },
    [by, step] as const,
  )
}

const shown = (reading: Locator) =>
  reading.evaluate((button) => {
    let opacity = 1
    for (let at: Element | null = button; at; at = at.parentElement) opacity *= Number(getComputedStyle(at).opacity)
    return opacity
  })

test.describe('the action cell', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('opens with . from the page, keeps Tab inside, and Escape returns focus to the star', async ({
    page,
    installation,
  }) => {
    await openDigest(page, installation)
    const cell = page.getByRole('dialog', { name: 'Digest options' })

    await page.keyboard.press('.')
    await expect(cell).toHaveCount(1)
    await expect(cell.locator(':focus')).toHaveCount(1)
    for (let step = 0; step < 12; step += 1) {
      await page.keyboard.press('Tab')
      await expect(cell.locator(':focus')).toHaveCount(1)
    }

    await page.keyboard.press('Escape')
    await expect(cell).toHaveCount(0)
    await expect(star(page, 'Digest')).toBeFocused()
  })

  test('closes on a press outside without acting on the page under it', async ({ page, installation }) => {
    await openDigest(page, installation)
    const entry = page.getByRole('main').getByRole('link', { name: 'First light', exact: true })
    const box = await entry.boundingBox()

    await openCell(page, 'Digest')
    await page.mouse.click((box?.x ?? 0) + 4, (box?.y ?? 0) + 4)
    await expect(opened(page, 'Digest')).toHaveCount(0)
    await expect(page).toHaveURL(/\/digest$/)
  })

  test('keeps its star in the corner while an article is read', async ({ page, installation }) => {
    const reading = await openArticle(page, installation)
    await scrollInSteps(page, 400)
    await expect.poll(() => shown(reading)).toBe(1)
    await expectOnScreen(reading)
  })
})

test.describe('the action cell while an article is read on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true })

  test('takes its star away on the way down, and brings it back on the way up and at the end', async ({
    page,
    installation,
  }) => {
    const reading = await openArticle(page, installation)
    const box = await reading.boundingBox()

    await scrollInSteps(page, 200)
    await expect(reading).not.toBeInViewport()
    await expect.poll(() => shown(reading)).toBe(0)
    await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
    await expect(opened(page, 'Reader View')).toHaveCount(0)

    await scrollInSteps(page, -20)
    await expectOnScreen(reading)
    await expect.poll(() => shown(reading)).toBe(1)

    await scrollInSteps(page, 200)
    await expect(reading).not.toBeInViewport()
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expectOnScreen(reading)
    await expect.poll(() => shown(reading)).toBe(1)
  })

  test('brings its star back to keyboard focus, and holds it there while the page moves', async ({
    page,
    installation,
  }) => {
    const reading = await openArticle(page, installation)
    await scrollInSteps(page, 200)
    await expect(reading).not.toBeInViewport()
    const place = await page.evaluate(() => {
      const links = document.querySelectorAll<HTMLElement>('main a[href]')
      links[links.length - 1]?.focus({ preventScroll: true })
      return window.scrollY
    })

    await page.keyboard.press('Tab')
    await expect(reading).toBeFocused()
    await expectOnScreen(reading)
    await expect.poll(() => shown(reading)).toBe(1)
    expect(await page.evaluate(() => window.scrollY)).toBe(place)

    await scrollInSteps(page, 200)
    await expectOnScreen(reading)
  })

  test('brings its star back when opened with ., and keeps it while open', async ({ page, installation }) => {
    const reading = await openArticle(page, installation)
    await scrollInSteps(page, 200)
    await expect(reading).not.toBeInViewport()

    await page.keyboard.press('.')
    await expect(opened(page, 'Reader View')).toHaveCount(1)
    const cell = opened(page, 'Reader View')
    await expectOnScreen(cell.getByRole('button', { name: 'Close' }))
    await scrollInSteps(page, 200)
    await expectOnScreen(cell.getByRole('button', { name: 'Close' }))

    await page.keyboard.press('Escape')
    await expect(cell).toHaveCount(0)
    await expectOnScreen(reading)
    await expect.poll(() => shown(reading)).toBe(1)
  })

  test('fades its star where it is under reduced motion, and takes no tap while it is gone', async ({
    page,
    installation,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const reading = await openArticle(page, installation)
    const box = await reading.boundingBox()

    await scrollInSteps(page, 200)
    await expect.poll(() => shown(reading)).toBe(0)
    expect(await reading.boundingBox()).toEqual(box)
    await page.touchscreen.tap((box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2)
    await expect(opened(page, 'Reader View')).toHaveCount(0)
  })

  test('keeps its star on the other screens', async ({ page, installation }) => {
    await openDigest(page, installation)
    await addFeed(page, installation.longFeedUrl)
    await expect(page.getByRole('link', { name: 'Meadow note 9' })).toBeAttached()
    await scrollInSteps(page, 200)
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(100)
    await expectOnScreen(star(page, 'Feed'))
    await expect.poll(() => shown(star(page, 'Feed'))).toBe(1)
  })
})

test.describe('the action cell on the narrowest phone', () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true })

  test('rests in the corner and opens the Reader View’s arms inside the screen', async ({ page, installation }) => {
    await openDigest(page, installation)
    await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).tap()
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
    await expectOnScreen(star(page, 'Reader View'))

    const cell = await openCell(page, 'Reader View')
    for (const word of ['Save', 'Copy link', 'Copy for agent', 'Large', 'Feed content']) {
      await expectOnScreen(cell.getByRole('button', { name: word, exact: true }))
    }
  })
})
