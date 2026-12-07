import type { Page } from '@playwright/test'
import { addFeed, claim, expect, expectOnScreen, goTo, openCell, test, type Installation } from './installation.js'

async function openDigest(page: Page, installation: Installation): Promise<void> {
  await claim(page, installation.url)
  await addFeed(page, installation.feedUrl)
  await goTo(page, 'Digest')
  await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible()
}

const star = (page: Page, name: string) => page.getByRole('button', { name: `${name} options` })
const opened = (page: Page, name: string) => page.getByRole('dialog', { name: `${name} options` })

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
