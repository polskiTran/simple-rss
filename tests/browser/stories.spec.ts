import type { Locator, Page } from '@playwright/test'
import type { Stories, StoryEntry } from '../../src/shared/api.js'
import { dayBefore, entryDate } from '../../src/client/day-names.js'
import {
  expect,
  goTo,
  type Installation,
  openCell,
  openStories,
  saveFromReader,
  STORIES_OVERVIEW,
  STORIES_SENTENCE,
  STORIES_STANDOUT_NOTE,
  test,
} from './installation.js'

type Arranged = Extract<Stories, { kind: 'arranged' }>

const headings = (page: Page) => page.getByRole('main').getByRole('heading', { level: 2 }).allTextContents()
const titles = (page: Page) => page.locator('.x-topic .x-title').allTextContents()
const scrolled = (page: Page) => page.evaluate(() => window.scrollY)
const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true })
const title = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })

async function openJumpList(page: Page, label: 'Sections' | 'Topics'): Promise<Locator> {
  const cell = await openCell(page, 'Digest')
  return cell.getByRole('navigation', { name: label })
}

async function goToJump(page: Page, label: 'Sections' | 'Topics', name: RegExp): Promise<void> {
  await (await openJumpList(page, label)).getByRole('button', { name }).click()
  await expect(page.getByRole('dialog', { name: 'Digest options' })).toHaveCount(0)
}

async function expectCurrentJump(page: Page, label: 'Sections' | 'Topics', name: string): Promise<void> {
  await expect((await openJumpList(page, label)).locator('[aria-current]')).toContainText(name)
  await page.keyboard.press('Escape')
}

const sectionTop = (page: Page, name: string) =>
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

async function openStoriesWith(
  page: Page,
  installation: Installation,
  change: (entry: StoryEntry, today: Arranged['today']) => Partial<StoryEntry>,
): Promise<void> {
  await page.route('**/api/stories', async (route) => {
    const response = await route.fetch()
    const stories: Stories = await response.json()
    if (stories.kind === 'unconfigured') return route.fulfill({ response })
    const changed = (entries: readonly StoryEntry[]) =>
      entries.map((entry) => ({ ...entry, ...change(entry, stories.today) }))
    await route.fulfill({
      response,
      json: {
        ...stories,
        developing: stories.developing.map((cluster) => ({ ...cluster, entries: changed(cluster.entries) })),
        standouts: stories.standouts.map((pick) => ({ ...pick, entry: changed([pick.entry])[0] ?? pick.entry })),
        notYetSorted: changed(stories.notYetSorted),
        topics: stories.topics.map((topic) => ({
          ...topic,
          stories: topic.stories.map((story) => ({ ...story, entries: changed(story.entries) })),
        })),
      },
    })
  })
  await openStories(page, installation)
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox()
  if (!box) throw new Error('it is not drawn')
  return { ...box, right: box.x + box.width, bottom: box.y + box.height, middle: box.y + box.height / 2 }
}

const rowOf = (page: Page, name: string) => page.locator('.x-row', { has: link(page, name) })
const timeIn = (row: Locator) => row.getByText(/^\d\d [A-Z][a-z]{2}$/)

async function partsOf(row: Locator) {
  const [title, feed, time, note] = await Promise.all([
    boxOf(row.getByRole('link').first()),
    boxOf(row.getByRole('link', { name: 'Herald' })),
    boxOf(timeIn(row)),
    boxOf(row.getByText(STORIES_STANDOUT_NOTE)),
  ])
  return { title, feed, time, note }
}

async function headOf(page: Page) {
  const story = page.locator('.x-story', { has: page.getByRole('heading', { name: STORIES_SENTENCE }) }).first()
  const [sentence, coverage] = await Promise.all([
    boxOf(story.getByText(STORIES_SENTENCE)),
    boxOf(story.getByText('2 publishers, 2 Feed Items')),
  ])
  return { sentence, coverage }
}

function expectOnOneLine(one: { readonly middle: number }, other: { readonly middle: number }): void {
  expect(Math.abs(one.middle - other.middle)).toBeLessThanOrEqual(1)
}

function expectOneUnitAfter(next: { readonly x: number }, before: { readonly right: number }): void {
  expect(next.x - before.right).toBeGreaterThan(9)
  expect(next.x - before.right).toBeLessThan(15)
}

test.describe('Stories', () => {
  test.use({ viewport: { width: 1280, height: 700 } })

  test('holds still while open: every way back finds the same arrangement and place, whatever was sorted meanwhile', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await expect(page.getByText(STORIES_OVERVIEW)).toBeVisible()
    const [arrangedHeadings, arrangedTitles] = [await headings(page), await titles(page)]
    expect(arrangedTitles.length).toBeGreaterThan(10)
    let loads = 0
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === '/api/stories') loads += 1
    })
    const expectSamePage = async (left: number) => {
      await expect(title(page, 'Valley note 1')).toBeAttached()
      expect(await headings(page)).toEqual(arrangedHeadings)
      expect(await titles(page)).toEqual(arrangedTitles)
      await expect.poll(() => scrolled(page)).toBe(left)
      expect(loads).toBe(0)
    }

    const read = await openDeep(page, 'Valley note 9')
    await installation.sortStories({ Resorted: [['Valley note 9'], ['Harbour note 1']] }, '', {
      overview: 'Resorted edition.',
    })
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
    await expect(page.getByText('Resorted edition.')).toBeVisible()
  })

  test('switches inline between Front page and Topics, opens inline citations, and unfolds topic titles', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await expect(page.getByRole('tab', { name: 'Front page' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { level: 2, name: 'Developing' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Standouts' })).toBeVisible()

    await page.getByRole('tab', { name: 'Topics' }).click()
    await expect(page.getByRole('tab', { name: 'Topics' })).toHaveAttribute('aria-selected', 'true')
    const rivers = page.getByRole('region', { name: 'Rivers' })
    await expect(rivers).toBeVisible()
    await expect(rivers).toContainText('Flood reports tracked the river rise')
    await expect(rivers.getByRole('link', { name: 'Valley note 1' })).toHaveCount(0)

    await rivers.getByRole('button', { name: /^Show \d+ Feed Items$/ }).click()
    await expect(rivers.getByRole('link', { name: 'Valley note 1' })).toBeVisible()

    await rivers.locator('.x-cite').first().click()
    await expect(page.getByRole('heading', { level: 1, name: 'Valley note 1' })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('heading', { level: 2, name: 'Rivers' })).toBeVisible()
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
    await page.setViewportSize({ width: 1280, height: 420 })
    await openStories(page, installation)
    await page.getByRole('tab', { name: 'Topics' }).click()
    await expectCurrentJump(page, 'Topics', 'Not yet sorted')

    await page
      .getByRole('heading', { level: 2, name: 'Ships' })
      .evaluate((heading) => window.scrollBy(0, heading.getBoundingClientRect().top - 40))
    await expectCurrentJump(page, 'Topics', 'Ships')

    await page.keyboard.press('.')
    const list = await openJumpList(page, 'Topics')
    await expect(list.getByRole('button', { name: /^Ships/ })).toBeFocused()
    await page.keyboard.press('Shift+Tab')
    await expect(list.getByRole('button', { name: /^Rivers/ })).toBeFocused()
    await page.keyboard.press('Enter')

    await expect(page.getByRole('dialog', { name: 'Digest options' })).toHaveCount(0)
    await expect(page.getByRole('region', { name: 'Rivers' })).toBeFocused()
    expect(await sectionTop(page, 'Rivers')).toBeGreaterThanOrEqual(0)
    expect(await sectionTop(page, 'Rivers')).toBeLessThan(120)
    await page.keyboard.press('Tab')
    await expect(
      page.locator('section', { has: page.getByRole('heading', { name: 'Rivers' }) }).locator(':focus'),
    ).toHaveCount(1)
    await expectCurrentJump(page, 'Topics', 'Rivers')
  })

  test('marks the last Topic when chosen, though the page ends before it reaches the top', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await page.getByRole('tab', { name: 'Topics' }).click()
    await goToJump(page, 'Topics', /^Weather/)
    await expectCurrentJump(page, 'Topics', 'Weather')
    await goToJump(page, 'Topics', /^Markets/)
    await expectCurrentJump(page, 'Topics', 'Markets')
  })

  test('pins a section heading beside its rows while they pass', async ({ page, installation }) => {
    await openStories(page, installation)
    await page
      .getByRole('region', { name: 'Developing' })
      .evaluate((section) => window.scrollBy(0, section.getBoundingClientRect().top + 60))

    const name = await page.getByRole('heading', { level: 2, name: 'Developing' }).boundingBox()
    const row = await page.getByRole('region', { name: 'Developing' }).locator('.x-title').last().boundingBox()
    if (!name || !row) throw new Error('Developing is not drawn')
    expect(name.y).toBeGreaterThanOrEqual(0)
    expect(name.y).toBeLessThan(12)
    expect(name.x + name.width).toBeLessThan(row.x)
  })

  test('sets a Developing sentence nearer its own rows than the next cluster', async ({ page, installation }) => {
    await openStories(page, installation)
    const gaps = await page
      .locator('.x-story:has(h3):not(:last-child)')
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

  test('sets the Feed after the title on its line, over the Standout note, and Save beside the time at the end of the row', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    const row = rowOf(page, 'Harbour note 3')
    const { title, feed, time, note } = await partsOf(row)

    expectOnOneLine(feed, title)
    expectOnOneLine(time, title)
    expectOneUnitAfter(feed, title)
    expect(time.x).toBeGreaterThan(feed.right)
    expect(note.middle).toBeGreaterThan(title.bottom)
    expect(note.x).toBe(title.x)

    const save = await boxOf(row.getByRole('button', { name: 'Save Harbour note 3' }))
    expect(save.right).toBeLessThan(time.x)
    expect(time.right).toBeCloseTo((await boxOf(row)).right, 0)
  })

  test('keeps Overview and Topic briefing at a steady reading measure across every viewport width', async ({
    page,
    installation,
  }) => {
    await page.setViewportSize({ width: 1497, height: 900 })
    await openStories(page, installation)
    const measureAt = async (width: number) => {
      await page.setViewportSize({ width, height: 900 })
      const [overview, rows] = await Promise.all([
        boxOf(page.locator('#overview .x-prose')),
        boxOf(page.locator('.x-topic .x-rows').first()),
      ])
      await page.getByRole('tab', { name: 'Topics' }).click()
      const briefing = await boxOf(page.locator('.x-topic-briefing .x-prose').first())
      await page.getByRole('tab', { name: 'Front page' }).click()
      return { overview, briefing, rows }
    }

    const desktop = await measureAt(1497)
    const measure = desktop.overview.width
    expect(measure).toBeGreaterThanOrEqual(550)
    expect(measure).toBeLessThanOrEqual(700)

    for (const width of [320, 390, 640, 760, 761, 820, 1024, 1025, 1280, 1497, 1920, 2560]) {
      const { overview, briefing, rows } = await measureAt(width)
      expect(Math.abs(overview.x - rows.x), `overview x at ${width}`).toBeLessThanOrEqual(1)
      expect(Math.abs(briefing.x - overview.x), `briefing x at ${width}`).toBeLessThanOrEqual(1)
      expect(Math.abs(briefing.width - overview.width), `briefing width at ${width}`).toBeLessThanOrEqual(1)
      expect(overview.right, `overview right at ${width}`).toBeLessThanOrEqual(rows.right + 1)
      const expected = Math.min(rows.width, measure)
      expect(Math.abs(overview.width - expected), `overview width at ${width}`).toBeLessThanOrEqual(1)
    }
  })

  test('sets how many publishers a Developing cluster covers after its sentence, on its line', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    const { sentence, coverage } = await headOf(page)
    expectOnOneLine(coverage, sentence)
    expectOneUnitAfter(coverage, sentence)
  })

  test('sets the Feed and time after a title written right to left', async ({ page, installation }) => {
    await openStoriesWith(page, installation, () => ({ title: 'الجزء الأول', feedTitle: 'مدونة التصميم' }))
    const row = page.locator('.x-topic .x-row').first()
    const [title, feed, time] = await Promise.all([
      boxOf(row.getByRole('link', { name: 'الجزء الأول' })),
      boxOf(row.getByRole('link', { name: 'مدونة التصميم' })),
      boxOf(timeIn(row)),
    ])
    expectOneUnitAfter(feed, title)
    expect(time.x).toBeGreaterThan(feed.right)
  })

  test('wraps a long Feed name under the title it follows, and never breaks a time', async ({ page, installation }) => {
    await page.setViewportSize({ width: 800, height: 700 })
    const long = 'Field Notes from the Very Long Named Engineering Blog of a Company '.repeat(3).trim()
    let expectedDate = ''
    await openStoriesWith(page, installation, ({ title }, today) => {
      const yesterday = dayBefore(today)
      expectedDate = entryDate(yesterday)
      return {
        title: `${title} ${'about the water '.repeat(Number(title.replace(/\D/g, '')))}`.trim(),
        feedTitle: long,
        date: yesterday,
        displayTime: '18:36',
      }
    })
    const rows = await page.locator('.x-topic .x-row').evaluateAll(
      (all, shownDate) =>
        all.map((row) => {
          const [title, feed] = [...row.querySelectorAll('a')].map((link) => [...link.getClientRects()])
          const walker = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
          const times: number[] = []
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (node.textContent !== shownDate) continue
            const range = document.createRange()
            range.selectNodeContents(node)
            times.push(range.getClientRects().length)
          }
          const start = title?.[0]?.left ?? Number.NaN
          const edge = row.querySelector('button')?.getBoundingClientRect().left ?? Number.NaN
          return {
            times,
            lines: feed?.length ?? 0,
            strays: feed?.filter(({ left, right }, line) => right > edge || (line > 0 && left !== start)).length,
            indent: feed?.[0] && feed[0].top > (title?.at(-1)?.bottom ?? 0) ? feed[0].left - start : 0,
          }
        }),
      expectedDate,
    )
    expect(rows.length).toBeGreaterThan(10)
    for (const { times, lines, strays, indent } of rows) {
      expect(times).toEqual([1])
      expect(lines).toBeGreaterThan(1)
      expect(strays).toBe(0)
      expect(indent).toBe(0)
    }
  })

  test('ends a row where Search ends in a wide window, and at the window’s edge in a narrow one', async ({
    page,
    installation,
  }) => {
    await page.setViewportSize({ width: 2000, height: 900 })
    await openStories(page, installation)
    const row = rowOf(page, 'Valley note 3')
    const ends = async (width: number) => {
      await page.setViewportSize({ width, height: 900 })
      const [search, settings, words, time] = await Promise.all([
        boxOf(page.getByRole('searchbox')),
        boxOf(page.getByRole('link', { name: 'Settings' })),
        boxOf(row),
        boxOf(timeIn(row)),
      ])
      return {
        search: search.right,
        settings: settings.right,
        row: words.right,
        width: words.right - words.x,
        time: time.right,
      }
    }

    for (const width of [1920, 2000, 2560]) {
      const wide = await ends(width)
      expect(Math.abs(wide.row - wide.search), `${width}`).toBeLessThan(8)
      expect(wide.time).toBeCloseTo(wide.row, 0)
    }

    const middle = await ends(1440)
    expect(middle.width).toBeGreaterThanOrEqual(880)
    expect(middle.row).toBeLessThan(middle.settings - 200)

    const narrow = await ends(1025)
    expect(narrow.row).toBeCloseTo(narrow.settings, 0)
  })

  test('keeps Save in one place whatever day a row names', async ({ page, installation }) => {
    await openStories(page, installation)
    await page
      .locator('.x-topic .x-time')
      .first()
      .evaluate((time) => {
        time.textContent = '01 Jan'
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

    await goToJump(page, 'Sections', /^Standouts/)

    const pinned = await failure.evaluate((notice) => notice.getBoundingClientRect().bottom)
    expect(pinned).toBeGreaterThan(0)
    expect(await sectionTop(page, 'Standouts')).toBeGreaterThanOrEqual(pinned)
  })
})

test.describe('the Topics of Stories in a low window', () => {
  test.use({ viewport: { width: 1280, height: 400 } })

  test('stay reachable to the last name, and keep the current one in view', async ({ page, installation }) => {
    await openStories(page, installation)
    await page.getByRole('tab', { name: 'Topics' }).click()
    const inBox = (list: Locator, name: RegExp) =>
      list.getByRole('button', { name }).evaluate((button) => {
        const box = button.closest('ol')?.getBoundingClientRect()
        const { top, bottom } = button.getBoundingClientRect()
        return box !== undefined && top >= box.top - 1 && bottom <= Math.min(box.bottom, window.innerHeight) + 1
      })

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
    const list = await openJumpList(page, 'Topics')
    expect(await list.locator('ol').evaluate((ol) => ol.scrollHeight > ol.clientHeight)).toBe(true)
    await expect(list.locator('[aria-current]')).toContainText('Markets')
    await expect.poll(() => inBox(list, /^Markets/)).toBe(true)
  })
})

test.describe('Stories on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true })

  test('shows the Overview and inline switcher at once, and pins section headings while scrolling', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    await expect(page.getByText(STORIES_OVERVIEW)).toBeInViewport()
    await expect(page.getByRole('tab', { name: 'Front page' })).toBeInViewport()

    await goToJump(page, 'Sections', /^Developing/)
    const head = page.locator('.x-topic-head', { has: page.getByRole('heading', { name: 'Developing' }) })
    await expect(head).toBeInViewport()

    await page.evaluate(() => window.scrollBy(0, 150))
    await expect.poll(() => head.evaluate((pinned) => pinned.getBoundingClientRect().top)).toBeCloseTo(0, 0)
    await expect(head).toBeInViewport()
  })

  test('sets the Feed and time under the Standout note, and how many publishers under the Developing sentence', async ({
    page,
    installation,
  }) => {
    await openStories(page, installation)
    const { title, feed, time, note } = await partsOf(rowOf(page, 'Harbour note 3'))
    expect(note.y).toBeGreaterThanOrEqual(title.bottom)
    expect(feed.y).toBeGreaterThanOrEqual(note.bottom)
    expect(feed.x).toBe(title.x)
    expectOnOneLine(time, feed)
    expect(time.x - feed.right).toBeCloseTo(12, 0)

    const { sentence, coverage } = await headOf(page)
    expect(coverage.y).toBeGreaterThanOrEqual(sentence.bottom)
    expect(coverage.x).toBe(sentence.x)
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

    await goToJump(page, 'Sections', /^Standouts/)

    const pinned = await failure.evaluate((notice) => notice.getBoundingClientRect().bottom)
    expect(pinned).toBeGreaterThan(0)
    expect(await sectionTop(page, 'Standouts')).toBeGreaterThanOrEqual(pinned)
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
