import type { Page } from '@playwright/test'
import {
  addFeed,
  claim,
  expect,
  expectOnScreen,
  goTo,
  openCell,
  saveFromReader,
  test,
  type Installation,
} from './installation.js'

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

  test('leaves . to a field being typed in', async ({ page, installation }) => {
    await openDigest(page, installation)
    const field = page.getByRole('searchbox', { name: 'Search your reading' })

    await field.focus()
    await page.keyboard.press('.')
    await expect(field).toHaveValue('.')
    await expect(opened(page, 'Digest')).toHaveCount(0)
  })

  test('takes an Escape pressed before focus reaches its arms, so the Reader View stays', async ({
    page,
    installation,
  }) => {
    await openDigest(page, installation)
    await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
    const reader = page.url()

    const focusInArms = await star(page, 'Reader View').evaluate(async (element) => {
      if (element instanceof HTMLElement) element.click()
      await new Promise((resolve) => setTimeout(resolve))
      const inArms = document.activeElement?.closest('[role="dialog"]') != null
      document.activeElement?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
      return inArms
    })

    expect(focusInArms).toBe(false)
    await expect(opened(page, 'Reader View')).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'First light' })).toBeVisible()
    expect(page.url()).toBe(reader)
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

  test('lays the Digest out as the Wall chosen in it, and keeps the choice', async ({ page, installation }) => {
    await openDigest(page, installation)
    await expect(page.getByRole('main').getByRole('article')).toHaveCount(0)

    const layout = (await openCell(page, 'Digest')).getByRole('group', { name: 'Layout' })
    await layout.getByRole('button', { name: 'Wall' }).click()
    await expect(layout.getByRole('button', { name: 'Wall' })).toHaveAttribute('aria-pressed', 'true')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('main').getByRole('article').first()).toBeVisible()

    await page.reload()
    await expect(page.getByRole('main').getByRole('article').first()).toBeVisible()
  })

  test('orders the Library by Feed', async ({ page, installation }) => {
    await openDigest(page, installation)
    await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).click()
    await saveFromReader(page)
    await page.keyboard.press('Escape')
    await goTo(page, 'Library')
    await expect(page.getByRole('region', { name: 'Field Notes' })).toHaveCount(0)

    const order = (await openCell(page, 'Library')).getByRole('group', { name: 'Order' })
    await order.getByRole('button', { name: 'By Feed' }).click()
    await page.keyboard.press('Escape')
    await expect(
      page.getByRole('region', { name: 'Field Notes' }).getByRole('link', { name: 'First light' }),
    ).toBeVisible()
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
    for (const word of ['Save', 'Copy link', 'Large', 'Feed content']) {
      await expectOnScreen(cell.getByRole('button', { name: word, exact: true }))
    }
  })
})
