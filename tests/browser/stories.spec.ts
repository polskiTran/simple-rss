import type { Page } from '@playwright/test'
import { expect, goTo, openCell, openStories, saveFromReader, STORIES_SENTENCE, test } from './installation.js'

const topics = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
const titles = (page: Page) => page.locator('.x-story .x-t a').allTextContents()
const scrolled = (page: Page) => page.evaluate(() => window.scrollY)
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const title = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })
const contents = (page: Page) => page.getByRole('navigation', { name: 'Contents' })
const topicTop = (page: Page, name: string) =>
  page
    .getByRole('heading', { level: 2, name, exact: true })
    .evaluate((heading) => heading.closest('section')?.getBoundingClientRect().top ?? Number.NaN)

async function openDeep(page: Page, name: string): Promise<number> {
  await title(page, name).evaluate((link) => link.scrollIntoView({ block: 'center' }))
  const left = await scrolled(page)
  expect(left).toBeGreaterThan(0)
  await title(page, name).click()
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible()
  return left
}

test.describe('Stories', () => {
  test.use({ viewport: { width: 1280, height: 700 } })

  test('holds still while open: every way back finds the same arrangement and place, whatever was sorted meanwhile', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    const [arrangedTopics, arrangedTitles] = [await topics(page), await titles(page)]
    expect(arrangedTitles).toHaveLength(24)
    expect(new Set(arrangedTitles).size).toBe(24)
    let loads = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/stories') loads += 1
    })
    const expectSamePage = async (left: number) => {
      await expect(contents(page)).toBeVisible()
      expect(await topics(page)).toEqual(arrangedTopics)
      expect(await titles(page)).toEqual(arrangedTitles)
      await expect.poll(() => scrolled(page)).toBe(left)
      expect(loads).toBe(0)
    }

    const read = await openDeep(page, 'Valley note 9')
    await installation.sortStories({ Resorted: [['Valley note 9'], ['Harbour note 1']] })
    await saveFromReader(page)
    await page.keyboard.press('Escape')
    if (new URL(page.url()).pathname !== '/') await page.keyboard.press('Escape')
    await expectSamePage(read)
    await expect(page.getByRole('button', { name: 'Saved Valley note 9' })).toBeVisible()

    const again = await openDeep(page, 'Harbour note 10')
    await page.goBack()
    await expectSamePage(again)

    const row = page.locator('.x-row', { has: link(page, 'Valley note 11') })
    await row.evaluate((element) => element.scrollIntoView({ block: 'center' }))
    const opened = await scrolled(page)
    await row.getByRole('link', { name: 'Valley Herald' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Valley Herald' })).toBeVisible()
    await page.getByRole('link', { name: 'Back', exact: true }).click()
    await expectSamePage(opened)

    await goTo(page, 'Library')
    await goTo(page, 'Digest')
    await expect(page.getByRole('heading', { level: 2, name: 'Resorted' })).toBeVisible()
  })

  test('steps through the Reader in the order on screen', async ({ page, installation }) => {
    await openStories(page, installation)
    const order = await titles(page)
    const [first = '', second = '', third = ''] = order
    await title(page, first).click()
    await expect(page.getByRole('heading', { level: 1, name: first })).toBeVisible()
    for (const next of [second, third]) {
      await expect(page.getByRole('main')).toContainText(`Next${next}`)
      await page.keyboard.press('j')
      await expect(page.getByRole('heading', { level: 1, name: next })).toBeVisible()
    }
  })

  test('marks the Topic in view, and goes by keyboard to the one chosen', async ({ page, installation }) => {
    await openStories(page, installation)
    const current = contents(page).locator('[aria-current]')
    await expect(current).toContainText('Not yet sorted')

    await page
      .getByRole('heading', { level: 2, name: 'Ships' })
      .evaluate((heading) => window.scrollBy(0, heading.getBoundingClientRect().top - 40))
    await expect(current).toContainText('Ships')

    await contents(page)
      .getByRole('button', { name: /^Not yet sorted/ })
      .focus()
    await page.keyboard.press('Tab')
    await expect(contents(page).getByRole('button', { name: /^Rivers/ })).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(current).toContainText('Rivers')
    expect(await topicTop(page, 'Rivers')).toBeGreaterThanOrEqual(0)
    expect(await topicTop(page, 'Rivers')).toBeLessThan(120)
    await page.keyboard.press('Tab')
    await expect(
      page.locator('section', { has: page.getByRole('heading', { name: 'Rivers' }) }).locator(':focus'),
    ).toHaveCount(1)
  })

  test('marks the last Topic when chosen, though the page ends before it reaches the top', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await contents(page)
      .getByRole('button', { name: /^Weather/ })
      .click()
    await expect(contents(page).locator('[aria-current]')).toContainText('Weather')
    await contents(page)
      .getByRole('button', { name: /^Markets/ })
      .click()
    await expect(contents(page).locator('[aria-current]')).toContainText('Markets')
  })

  test('lands a chosen heading clear of a pinned save failure', async ({ page, installation }) => {
    await openStories(page, installation)
    await page.route(/\/api\/library\/\d+$/, (route) => route.fulfill({ status: 503 }))
    await page.locator('.x-row', { has: link(page, 'Valley note 1') }).hover()
    await page.getByRole('button', { name: 'Save Valley note 1', exact: true }).click()
    const failure = page.locator('.x-save-failure')
    await expect(failure).toBeVisible()

    await contents(page)
      .getByRole('button', { name: /^Ships/ })
      .click()

    const pinned = await failure.evaluate((notice) => notice.getBoundingClientRect().bottom)
    expect(pinned).toBeGreaterThan(0)
    expect(await topicTop(page, 'Ships')).toBeGreaterThanOrEqual(pinned)
  })
})

test.describe('the contents of Stories in a low window', () => {
  test.use({ viewport: { width: 1280, height: 120 } })

  test('stay reachable to the last name, and keep the current one in view', async ({ page, installation }) => {
    await openStories(page, installation)
    const box = contents(page)
    expect(await box.evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true)
    const inBox = (name: RegExp) =>
      box.getByRole('button', { name }).evaluate((button) => {
        const list = button.closest('nav')?.getBoundingClientRect()
        const { top, bottom } = button.getBoundingClientRect()
        return list !== undefined && top >= list.top - 1 && bottom <= Math.min(list.bottom, window.innerHeight) + 1
      })

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    await expect(box.locator('[aria-current]')).toContainText('Markets')
    await expect.poll(() => inBox(/^Markets/)).toBe(true)

    await page.evaluate(() => window.scrollTo(0, 0))
    await expect(box.locator('[aria-current]')).toContainText('Not yet sorted')
    await expect.poll(() => inBox(/^Not yet sorted/)).toBe(true)
  })
})

test.describe('Stories on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true })

  test('puts the contents above the Topics and pins each heading while its Topic passes', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    const list = await contents(page).boundingBox()
    const topic = await page.locator('.x-topic').first().boundingBox()
    if (!list || !topic) throw new Error('the contents or the first Topic is not drawn')
    expect(list.y + list.height).toBeLessThanOrEqual(topic.y)
    expect(list.width).toBeGreaterThan(300)

    await contents(page)
      .getByRole('button', { name: /^Ships/ })
      .tap()
    const head = page.locator('.x-topic-head', { has: page.getByRole('heading', { name: 'Ships' }) })
    await expect(head).toBeInViewport()
    const sentence = page
      .locator('section', { has: page.getByRole('heading', { name: 'Ships' }) })
      .getByText(STORIES_SENTENCE)
    expect((await sentence.boundingBox())?.y).toBeGreaterThanOrEqual(
      await head.evaluate((pinned) => pinned.getBoundingClientRect().bottom),
    )

    await page.evaluate(() => window.scrollBy(0, 150))
    await expect.poll(() => head.evaluate((pinned) => pinned.getBoundingClientRect().top)).toBeCloseTo(0, 0)
    await expect(head).toBeInViewport()
  })

  test('lands a chosen heading clear of a pinned save failure', async ({ page, installation }) => {
    await openStories(page, installation)
    await page.route(/\/api\/library\/\d+$/, (route) => route.fulfill({ status: 503 }))
    await title(page, 'Harbour note 3').tap()
    const cell = await openCell(page, 'Reader View')
    await cell.getByRole('button', { name: 'Save', exact: true }).click()
    const failure = page.locator('.x-save-failure')
    await expect(failure).toContainText('Dismiss')
    await page.goBack()

    await contents(page)
      .getByRole('button', { name: /^Ships/ })
      .tap()

    const pinned = await failure.evaluate((notice) => notice.getBoundingClientRect().bottom)
    expect(pinned).toBeGreaterThan(0)
    expect(await topicTop(page, 'Ships')).toBeGreaterThanOrEqual(pinned)
  })

  test('shows a save made in the Reader on its row', async ({ page, installation }) => {
    await openStories(page, installation)
    await expect(page.locator('.x-save').filter({ visible: true })).toHaveCount(0)
    await title(page, 'Harbour note 3').tap()
    await expect(page.getByRole('heading', { level: 1, name: 'Harbour note 3' })).toBeVisible()
    await saveFromReader(page)
    await page.goBack()
    await expect(page.locator('.x-save').filter({ visible: true })).toHaveText('Saved')
  })
})
