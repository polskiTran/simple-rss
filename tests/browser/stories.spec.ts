import type { Locator, Page } from '@playwright/test'
import { expect, goTo, openCell, openStories, saveFromReader, STORIES_SENTENCE, test } from './installation.js'

const topics = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
const titles = (page: Page) => page.locator('.x-story .x-t a').allTextContents()
const scrolled = (page: Page) => page.evaluate(() => window.scrollY)
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const title = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })
async function openTopics(page: Page): Promise<Locator> {
  const cell = await openCell(page, 'Digest')
  return cell.getByRole('navigation', { name: 'Topics' })
}

async function goToTopic(page: Page, name: RegExp): Promise<void> {
  await (await openTopics(page)).getByRole('button', { name }).click()
  await expect(page.getByRole('dialog', { name: 'Digest options' })).toHaveCount(0)
}

async function expectCurrentTopic(page: Page, name: string): Promise<void> {
  await expect((await openTopics(page)).locator('[aria-current]')).toContainText(name)
  await page.keyboard.press('Escape')
}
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
      await expect(title(page, 'Valley note 1')).toBeAttached()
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
    await expectCurrentTopic(page, 'Not yet sorted')

    await page
      .getByRole('heading', { level: 2, name: 'Ships' })
      .evaluate((heading) => window.scrollBy(0, heading.getBoundingClientRect().top - 40))
    await expectCurrentTopic(page, 'Ships')

    await page.keyboard.press('.')
    const list = await openTopics(page)
    await expect(list.getByRole('button', { name: /^Ships/ })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(list.getByRole('button', { name: /^Rivers/ })).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(page.getByRole('dialog', { name: 'Digest options' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Rivers' })).toBeFocused()
    expect(await topicTop(page, 'Rivers')).toBeGreaterThanOrEqual(0)
    expect(await topicTop(page, 'Rivers')).toBeLessThan(120)
    await page.keyboard.press('Tab')
    await expect(
      page.locator('section', { has: page.getByRole('heading', { name: 'Rivers' }) }).locator(':focus'),
    ).toHaveCount(1)
    await expectCurrentTopic(page, 'Rivers')
  })

  test('marks the last Topic when chosen, though the page ends before it reaches the top', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await goToTopic(page, /^Weather/)
    await expectCurrentTopic(page, 'Weather')
    await goToTopic(page, /^Markets/)
    await expectCurrentTopic(page, 'Markets')
  })

  test('pins a Topic’s name beside its rows while they pass', async ({ page, installation }) => {
    await openStories(page, installation)
    await page
      .getByRole('region', { name: 'Ships' })
      .evaluate((topic) => window.scrollBy(0, topic.getBoundingClientRect().top + 60))

    const name = await page.getByRole('heading', { level: 2, name: 'Ships' }).boundingBox()
    const row = await page.getByRole('region', { name: 'Ships' }).locator('.x-title').last().boundingBox()
    if (!name || !row) throw new Error('Ships is not drawn')
    expect(name.y).toBeGreaterThanOrEqual(0)
    expect(name.y).toBeLessThan(12)
    expect(name.x + name.width).toBeLessThan(row.x)
  })

  test('sets a Story’s sentence nearer its own rows than the next Story', async ({ page, installation }) => {
    await openStories(page, installation)
    const gaps = await page
      .locator('.x-story:has(> h3):not(:last-child)')
      .first()
      .evaluate((story) => {
        const top = (element: Element | null | undefined) => element?.getBoundingClientRect().top ?? Number.NaN
        const titles = [...story.querySelectorAll('.x-title')]
        return {
          inside: top(titles[0]) - top(story.querySelector('h3 bdi')),
          after: top(story.nextElementSibling?.querySelector('.x-title')) - top(titles.at(-1)),
        }
      })
    expect(gaps.inside).toBe(24)
    expect(gaps.after).toBeGreaterThanOrEqual(gaps.inside * 1.5)
  })

  test('keeps Save in one place whatever day a row names', async ({ page, installation }) => {
    await openStories(page, installation)
    await page
      .locator('.x-topic .x-time')
      .first()
      .evaluate((time) => {
        time.textContent = 'Yesterday 20:00'
      })
    const edges = await page
      .locator('.x-topic .x-save')
      .evaluateAll((saves) => [...new Set(saves.map((save) => Math.round(save.getBoundingClientRect().right)))])
    expect(edges).toHaveLength(1)
  })

  test('lands a chosen heading clear of a pinned save failure', async ({ page, installation }) => {
    await openStories(page, installation)
    await page.route(/\/api\/library\/\d+$/, (route) => route.fulfill({ status: 503 }))
    await page.locator('.x-row', { has: link(page, 'Valley note 1') }).hover()
    await page.getByRole('button', { name: 'Save Valley note 1', exact: true }).click()
    const failure = page.locator('.x-save-failure')
    await expect(failure).toBeVisible()

    await goToTopic(page, /^Ships/)

    const pinned = await failure.evaluate((notice) => notice.getBoundingClientRect().bottom)
    expect(pinned).toBeGreaterThan(0)
    expect(await topicTop(page, 'Ships')).toBeGreaterThanOrEqual(pinned)
  })
})

test.describe('the Topics of Stories in a low window', () => {
  test.use({ viewport: { width: 1280, height: 400 } })

  test('stay reachable to the last name, and keep the current one in view', async ({ page, installation }) => {
    await openStories(page, installation)
    const inBox = (list: Locator, name: RegExp) =>
      list.getByRole('button', { name }).evaluate((button) => {
        const box = button.closest('ol')?.getBoundingClientRect()
        const { top, bottom } = button.getBoundingClientRect()
        return box !== undefined && top >= box.top - 1 && bottom <= Math.min(box.bottom, window.innerHeight) + 1
      })

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const list = await openTopics(page)
    expect(await list.locator('ol').evaluate((ol) => ol.scrollHeight > ol.clientHeight)).toBe(true)
    await expect(list.locator('[aria-current]')).toContainText('Markets')
    await expect.poll(() => inBox(list, /^Markets/)).toBe(true)
  })
})

test.describe('Stories on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true })

  test('shows the first Feed Item at once, and pins each heading while its Topic passes', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await expect(page.locator('.x-topic .x-title').first()).toBeInViewport()

    await goToTopic(page, /^Ships/)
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

    await goToTopic(page, /^Ships/)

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
