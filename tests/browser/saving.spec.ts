import type { Page } from '@playwright/test'
import { addFeed, claim, expect, goTo, openCell, test, type Installation } from './installation.js'

async function openPost(page: Page, installation: Installation) {
  await claim(page, installation.url)
  await addFeed(page, installation.feedUrl)
  await goTo(page, 'Digest')
  await page.getByRole('main').getByRole('link', { name: 'First light' }).first().click()
  await expect(page.getByRole('heading', { name: 'First light', level: 1 })).toBeVisible()
}

async function pressSave(page: Page) {
  const cell = await openCell(page, 'Reader View')
  await cell.getByRole('button', { name: 'Save', exact: true }).click()
  await page.keyboard.press('Escape')
}

const saveIn = async (page: Page, word: 'Save' | 'Saved') =>
  (await openCell(page, 'Reader View')).getByRole('button', { name: word, exact: true })

const failedLine = (page: Page) => page.getByRole('status').filter({ hasText: 'couldn’t be saved' })

test.describe('saving on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 } })

  test('puts Save back and keeps the failure in view, even scrolled, until it is dismissed', async ({
    page,
    installation,
  }) => {
    await openPost(page, installation)
    await page.setViewportSize({ width: 390, height: 300 })
    await page.route('**/api/library/*', (route) => route.fulfill({ status: 503, json: {} }))
    await pressSave(page)

    await expect(failedLine(page)).toBeVisible()
    const box = await failedLine(page).boundingBox()
    expect(box?.height).toBeGreaterThan(10)
    await expect(await saveIn(page, 'Save')).toHaveAttribute('aria-pressed', 'false')
    await page.keyboard.press('Escape')

    await page.evaluate(() => window.scrollTo({ top: 400 }))
    await expect(failedLine(page)).toBeInViewport()

    await page.getByRole('button', { name: 'Dismiss' }).click()
    await expect(failedLine(page)).toBeHidden()
  })
})
