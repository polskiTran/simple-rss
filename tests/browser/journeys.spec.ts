import { mkdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Page } from '@playwright/test'
import {
  addFeed,
  ALMANAC_TITLE,
  type CellName,
  claim,
  expect,
  goTo,
  openAddFeed,
  openCell,
  openFeeds,
  OPENROUTER_KEY,
  pressInFeed,
  saveFromReader,
  settingsPage,
  test,
  unsubscribe,
  USER_PASSWORD,
} from './installation.js'

const NEW_PASSWORD = 'another-calm-password'

const inMain = (page: Page, name: string) => page.getByRole('main').getByRole('link', { name, exact: true })
const row = (page: Page, title: string) =>
  page.locator('.x-row', { has: page.getByRole('link', { name: title, exact: true }) })

function captures() {
  const folder = process.env.JOURNEY_CAPTURES
  let step = 0
  return async (page: Page, name: string) => {
    if (!folder) return
    step += 1
    const feature = test.info().titlePath.at(-2)?.replace('journey of ', '') ?? 'journey'
    await mkdir(join(folder, feature), { recursive: true })
    await page.screenshot({
      path: join(folder, feature, `${String(step).padStart(2, '0')}-${name}.png`),
      animations: 'disabled',
    })
  }
}

async function signIn(page: Page, password: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Sign in' })
  await form.getByLabel('Password', { exact: true }).fill(password)
  await form.getByRole('button', { name: 'Sign in' }).click()
}

async function searchFor(page: Page, words: string): Promise<void> {
  await page.keyboard.press('/')
  await page.keyboard.type(words)
  await page.keyboard.press('Enter')
}

test.use({ viewport: { width: 1280, height: 800 } })
test.describe.configure({ timeout: 90_000 })

test.describe('journey of signing-in', () => {
  test('claims, stays in across a reload, and signs a second device in and out alone', async ({
    page,
    installation,
    browser,
  }) => {
    const capture = captures()
    await page.goto(installation.url)
    await capture(page, 'unclaimed')
    await claim(page, installation.url)
    await page.reload()
    await expect(page.getByText('No Feeds yet.')).toBeVisible()
    await capture(page, 'claimed-and-reloaded')

    const other = await (await browser.newContext()).newPage()
    await other.goto(installation.url)
    await signIn(other, 'not the password')
    await expect(other.getByText('That password isn’t right.')).toBeVisible()
    await capture(other, 'refused')
    await signIn(other, USER_PASSWORD)
    await expect(other.getByText('No Feeds yet.')).toBeVisible()
    expect(installation.stored('SELECT 1 FROM sessions')).toHaveLength(2)

    await goTo(other, 'Settings')
    await settingsPage(other, 'Account')
    await other.getByRole('button', { name: 'Sign out' }).click()
    await expect(other.getByRole('form', { name: 'Sign in' })).toBeVisible()
    expect(installation.stored('SELECT 1 FROM sessions')).toHaveLength(1)
    await other.context().close()

    await page.reload()
    await expect(page.getByText('No Feeds yet.')).toBeVisible()
  })
})

test.describe('journey of feeds-list', () => {
  test('subscribes from a site’s address, imports the rest, and lists them all after a reload', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    const field = await openAddFeed(page)
    await field.fill(installation.siteUrl)
    await expect(page.getByRole('button', { name: 'Subscribe to Field Notes' })).toBeVisible()
    await capture(page, 'preview')
    await page.getByRole('button', { name: 'Subscribe to Field Notes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Field Notes' })).toBeVisible()

    const importing = await openFeeds(page)
    const outlines = [installation.feedUrl, installation.ledgerFeedUrl]
      .map((url) => `<outline type="rss" xmlUrl="${url}"/>`)
      .join('')
    await importing.getByLabel('Import an OPML file').setInputFiles({
      name: 'subscriptions.opml',
      mimeType: 'text/x-opml',
      buffer: Buffer.from(`<opml version="2.0"><body>${outlines}</body></opml>`),
    })
    await expect(page.getByText('Added 1 Feed, 1 already followed.')).toBeVisible()
    await capture(page, 'imported')

    await page.reload()
    await expect(page.locator('.x-row')).toHaveCount(2)
    await expect(inMain(page, 'Field Notes')).toBeVisible()
    await expect((await openCell(page, 'Feeds')).getByText('2 Subscriptions')).toBeVisible()
    await capture(page, 'listed')
    expect(installation.stored('SELECT 1 FROM subscriptions')).toHaveLength(2)
  })
})

test.describe('journey of feed', () => {
  test('renames, retimes and refreshes a Feed, keeps it all across a reload, and unsubscribes without losing a save', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    await expect(inMain(page, 'First light')).toBeVisible()
    await capture(page, 'opened')

    await pressInFeed(page, 'Edit')
    await page.getByRole('textbox', { name: 'Name' }).fill('Morning Notes')
    await page
      .getByRole('group', { name: 'Polling interval' })
      .getByRole('button', { name: '6 hours', exact: true })
      .click()
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Morning Notes' })).toBeVisible()
    const cell = await openCell(page, 'Feed')
    await cell.getByRole('button', { name: 'Refresh now' }).click()
    await expect(page.getByText('Refreshed. The Feed shows 1 Feed Item.')).toBeVisible()
    await capture(page, 'managed')

    await page.reload()
    await expect(page.getByRole('heading', { level: 1, name: 'Morning Notes' })).toBeVisible()
    expect(installation.stored('SELECT custom_title, polling_interval_minutes FROM subscriptions')).toEqual([
      { custom_title: 'Morning Notes', polling_interval_minutes: 360 },
    ])

    await row(page, 'First light').hover()
    await page.getByRole('button', { name: 'Save First light' }).click()
    await expect(page.getByRole('button', { name: 'Saved First light' })).toBeVisible()
    await unsubscribe(page, 'Morning Notes')
    await expect(page.getByText('No Feeds yet.')).toBeVisible()
    await goTo(page, 'Library')
    await expect(inMain(page, 'First light')).toBeVisible()
    await capture(page, 'save-kept')
  })
})

test.describe('journey of digest', () => {
  test('pages back, goes to a day by the calendar, and keeps the Layout chosen across a reload', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.longFeedUrl)
    await goTo(page, 'Digest')
    const days = page.getByRole('main').getByRole('heading', { level: 2 })
    await expect(inMain(page, 'Meadow note 0')).toBeVisible()
    await capture(page, 'index')

    const shown = await days.count()
    await page.getByRole('button', { name: 'Show older days' }).click()
    await expect.poll(() => days.count()).toBeGreaterThan(shown)

    const cell = await openCell(page, 'Digest')
    await cell.getByRole('button', { name: 'Columns' }).click()
    await capture(page, 'columns-chosen')
    await cell.getByRole('group', { name: 'Days' }).getByRole('button', { disabled: false }).first().click()
    await expect(page).toHaveURL(/\/digest\?from=/)
    await expect(inMain(page, 'Meadow note 0')).toHaveCount(0)

    await page.reload()
    await expect(page.locator('.x-card').first()).toBeVisible()
    await expect(inMain(page, 'Meadow note 0')).toHaveCount(0)
    await capture(page, 'an-older-day')
  })
})

test.describe('journey of saving', () => {
  test('saves a row, finds it in the Library after a reload, and unsaves it there', async ({ page, installation }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    await goTo(page, 'Digest')
    await row(page, 'First light').hover()
    await page.getByRole('button', { name: 'Save First light' }).click()
    const saved = page.getByRole('button', { name: 'Saved First light' })
    await expect(saved).toBeVisible()
    await page.mouse.move(0, 0)
    await capture(page, 'saved')
    await expect.poll(() => installation.stored('SELECT feed_item_id FROM library_items')).toHaveLength(1)

    await page.reload()
    await expect(saved).toBeVisible()
    await goTo(page, 'Library')
    await expect(inMain(page, 'First light')).toBeVisible()
    await capture(page, 'library')

    await row(page, 'First light').hover()
    await saved.click()
    await expect(page.getByRole('button', { name: 'Save First light' })).toBeVisible()
    await capture(page, 'unsaved')
    await expect.poll(() => installation.stored('SELECT feed_item_id FROM library_items')).toHaveLength(0)
    await page.reload()
    await expect(page.getByText(/Nothing saved yet/)).toBeVisible()
  })
})

test.describe('journey of reader', () => {
  test('reads the Original webpage, turns to Feed content, and keeps the Text size across a reload', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    await goTo(page, 'Digest')
    await inMain(page, 'First light').click()
    const article = page.locator('.x-reader')
    await expect(article.getByText('Paragraph 0 follows the light')).toBeVisible()
    await expect(article.getByText(/min read/)).toBeVisible()
    await capture(page, 'original-webpage')

    const cell = await openCell(page, 'Reader View')
    await cell.getByRole('button', { name: 'Feed content' }).click()
    await expect(article.getByText('Keep a steady hand')).toBeVisible()
    await expect(article.getByText('Paragraph 0 follows the light')).toHaveCount(0)
    const size = () =>
      article
        .locator('.x-reader-body p')
        .first()
        .evaluate((body) => getComputedStyle(body).fontSize)
    const medium = Number.parseFloat(await size())
    await cell.getByRole('button', { name: 'Large' }).click()
    await page.keyboard.press('Escape')
    await capture(page, 'feed-content-large')

    await page.reload()
    await expect(article.getByText('Paragraph 0 follows the light')).toBeVisible()
    expect(Number.parseFloat(await size())).toBeGreaterThan(medium)
    await page.keyboard.press('Escape')
    await expect(page).toHaveURL(/\/digest$/)
  })
})

test.describe('journey of search-results', () => {
  test('finds a Feed Item, saves it from its result, and narrows to its Feed and back', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    for (const url of [installation.feedUrl, installation.addressFeedUrl]) await addFeed(page, url)
    await goTo(page, 'Digest')
    await searchFor(page, 'light')
    await expect(inMain(page, 'First light')).toBeVisible()
    await expect(inMain(page, 'Harbour light')).toBeVisible()
    await capture(page, 'everywhere')

    await row(page, 'First light').hover()
    await page.getByRole('button', { name: 'Save First light' }).click()
    await expect.poll(() => installation.stored('SELECT feed_item_id FROM library_items')).toHaveLength(1)
    await page.reload()
    await expect(page.getByRole('button', { name: 'Saved First light' })).toBeVisible()

    await page.getByRole('button', { name: 'Search only here' }).first().click()
    await expect(page.locator('.x-row')).toHaveCount(1)
    await capture(page, 'one-feed')
    await (await openCell(page, 'Search')).getByRole('button', { name: 'Everywhere' }).click()
    await expect(page.locator('.x-row')).toHaveCount(2)
  })
})

test.describe('journey of stories', () => {
  test('takes a key, shows a sorting, and keeps its place and a save made while reading', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    for (const url of installation.storiesFeedUrls) await addFeed(page, url)
    await goTo(page, 'Digest')
    await (await openCell(page, 'Digest')).getByRole('button', { name: 'Stories' }).click()
    await page.keyboard.press('Escape')
    await expect(page.getByText('Stories need an OpenRouter key and a model.')).toBeVisible()
    await capture(page, 'no-key')

    await inMain(page, 'Settings').click()
    await page.getByLabel('Key', { exact: true }).fill(OPENROUTER_KEY)
    await page.getByRole('button', { name: 'Check and save' }).click()
    await expect(page.getByText('Checked and saved.')).toBeVisible()
    await installation.sortStories({ Rivers: [['Valley note 1', 'Harbour note 1']] }, 'Both saw the river rise.')

    await goTo(page, 'Digest')
    await expect(page.getByRole('heading', { level: 2, name: 'Developing' })).toBeVisible()
    await expect(page.getByText('Both saw the river rise.')).toBeVisible()
    await capture(page, 'sorted')
    await inMain(page, 'Valley note 1').click()
    await saveFromReader(page)
    await page.goBack()
    await expect(page.getByRole('button', { name: 'Saved Valley note 1' })).toBeVisible()
    await capture(page, 'back-with-the-save')
    await page.getByRole('tab', { name: 'Topics' }).click()
    await expect(page.getByRole('heading', { level: 2, name: 'Rivers' })).toBeVisible()
    expect(installation.stored('SELECT name FROM topics')).toEqual([{ name: 'Rivers' }])
  })
})

test.describe('journey of settings', () => {
  test('retimes the Digest, exports everything, and changes the password on every device', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    await goTo(page, 'Settings')
    await page.getByLabel('Timezone').selectOption('Asia/Tokyo')
    await expect
      .poll(() => installation.stored('SELECT timezone FROM installation_settings'))
      .toEqual([{ timezone: 'Asia/Tokyo' }])
    await capture(page, 'timezone')
    await goTo(page, 'Digest')
    await expect(row(page, 'First light')).toContainText('16:15')

    await goTo(page, 'Settings')
    await settingsPage(page, 'Export')
    const exported = async (name: string) => {
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.getByRole('link', { name, exact: true }).click(),
      ])
      return readFile(await download.path(), 'utf8')
    }
    expect(await exported('Subscriptions as OPML')).toContain(installation.feedUrl)
    expect(await exported('Everything as JSON')).toContain('First light')

    await settingsPage(page, 'Account')
    await page.getByLabel('Current password', { exact: true }).fill(USER_PASSWORD)
    await page.getByLabel('New password', { exact: true }).fill(NEW_PASSWORD)
    await page.getByLabel('Confirm new password', { exact: true }).fill(NEW_PASSWORD)
    await capture(page, 'account')
    await page.getByRole('button', { name: 'Change password' }).click()
    await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible()
    expect(installation.stored('SELECT 1 FROM sessions')).toHaveLength(0)
    await signIn(page, USER_PASSWORD)
    await expect(page.getByText('That password isn’t right.')).toBeVisible()
    await signIn(page, NEW_PASSWORD)
    await expect(page.getByRole('navigation', { name: 'Places' })).toBeVisible()
  })
})

test.describe('journey of top-bar', () => {
  test('goes to every place, holds still, and searches the place it is on', async ({ page, installation }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.almanacFeedUrl)
    const bar = page.getByRole('banner')
    const held = await bar.boundingBox()
    for (const [place, prompt] of [
      ['Digest', 'Search your reading'],
      ['Library', 'Search your saves'],
      ['Feeds', 'Search your Feeds'],
      ['Settings', 'Search your reading'],
    ] as const) {
      await goTo(page, place)
      await expect(bar.getByRole('link', { name: place, exact: true })).toHaveAttribute('aria-current', 'page')
      await expect(page.getByRole('searchbox', { name: prompt })).toBeVisible()
      expect(await bar.boundingBox()).toEqual(held)
      await capture(page, place.toLowerCase())
    }

    await goTo(page, 'Feeds')
    await searchFor(page, 'almanac')
    await expect(inMain(page, ALMANAC_TITLE)).toBeVisible()
    await expect(bar.getByRole('link', { name: 'Feeds', exact: true })).toHaveAttribute('aria-current', 'page')
    await capture(page, 'searched-feeds')
  })
})

test.describe('journey of action-cell', () => {
  test('opens by key on every screen that has one, returns focus to the star, and keeps the option chosen', async ({
    page,
    installation,
  }) => {
    const capture = captures()
    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    const opensAndCloses = async (name: CellName) => {
      await expect(page.getByRole('button', { name: `${name} options` })).toBeVisible()
      await page.keyboard.press('.')
      const cell = page.getByRole('dialog', { name: `${name} options` })
      await expect(cell.locator(':focus')).toHaveCount(1)
      await capture(page, name.toLowerCase().replaceAll(' ', '-'))
      await page.keyboard.press('Escape')
      await expect(page.getByRole('button', { name: `${name} options` })).toBeFocused()
    }
    await opensAndCloses('Feed')
    for (const place of ['Digest', 'Library', 'Feeds'] as const) {
      await goTo(page, place)
      await opensAndCloses(place)
    }
    await goTo(page, 'Digest')
    await inMain(page, 'First light').click()
    await opensAndCloses('Reader View')
    await searchFor(page, 'light')
    await opensAndCloses('Search')

    await (await openCell(page, 'Search')).getByRole('button', { name: 'Newest' }).click()
    await expect(page).toHaveURL(/sort=newest/)
    await page.reload()
    await expect((await openCell(page, 'Search')).getByRole('button', { name: 'Newest' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    await page.keyboard.press('Escape')
    await goTo(page, 'Settings')
    await page.keyboard.press('.')
    const settingsCell = page.getByRole('dialog', { name: 'Settings options' })
    await expect(settingsCell.getByText('Made with intention by')).toBeVisible()
    await expect(settingsCell.getByRole('link', { name: 'Source on GitHub' })).toBeVisible()
    await page.keyboard.press('Escape')
  })
})
