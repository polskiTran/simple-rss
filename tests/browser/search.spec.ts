import type { Page } from '@playwright/test'
import { addFeed, claim, expect, goTo, openFeeds, test, type Installation } from './installation.js'

async function openDigest(page: Page, installation: Installation): Promise<void> {
  await claim(page, installation.url)
  await addFeed(page, installation.feedUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'Field Notes' })).toBeVisible()
  await addFeed(page, installation.brokenArticleFeedUrl)
  await expect(page.getByRole('heading', { level: 1, name: 'The Quiet Coast' })).toBeVisible()
  await goTo(page, 'Digest')
  await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible()
}

async function search(page: Page, words: string, prompt = 'Search your reading'): Promise<void> {
  const field = page.getByRole('searchbox', { name: prompt })
  await field.fill(words)
  await field.press('Enter')
}

const results = (page: Page) => page.getByRole('region', { name: 'Search results' })

test.describe('the search line', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('takes slash focus but yields while the User is typing in another field', async ({ page, installation }) => {
    await openDigest(page, installation)
    const field = page.getByRole('searchbox', { name: 'Search your reading' })

    await goTo(page, 'Settings')
    await page.keyboard.press('/')
    await expect(field).toBeFocused()

    const address = (await openFeeds(page)).getByRole('textbox', { name: 'Add a Feed' })
    await address.focus()
    await page.keyboard.press('/')
    await expect(address).toBeFocused()
    await expect(address).toHaveValue('/')
  })

  test('marks the words the index matched in the snippet, and gives no snippet when the title matched', async ({
    page,
    installation,
  }) => {
    await openDigest(page, installation)

    await search(page, 'clear morn')
    await expect(results(page).getByRole('link', { name: 'First light' })).toBeVisible()
    const snippet = results(page).locator('.x-search-snippet')
    await expect(snippet).toHaveText('A clear morning.')
    await expect(snippet.locator('mark')).toHaveText(['clear', 'morning'])

    await search(page, 'first light')
    await expect(results(page).getByRole('link', { name: 'First light' })).toBeVisible()
    await expect(results(page).locator('.x-search-snippet')).toHaveCount(0)
  })
})
