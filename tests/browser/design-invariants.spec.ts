import type { Page } from '@playwright/test'
import {
  addFeed,
  claim,
  expect,
  expectNoBoxPastTheSideEdge,
  expectOnScreen,
  goTo,
  openCell,
  openStories,
  saveFromReader,
  settingsPage,
  test,
  type Installation,
} from './installation.js'

async function seedInstallation(page: Page, installation: Installation) {
  await claim(page, installation.url)
  await addFeed(page, installation.feedUrl)
  await goTo(page, 'Digest')
  await expect(page.getByRole('heading', { level: 2, name: 'Today' })).toBeVisible()
}

async function assertNoStraySurfacesOrOverflow(page: Page) {
  const report = await page.evaluate(() => {
    const overflow = document.documentElement.scrollWidth - document.documentElement.clientWidth
    const strayRadii: string[] = []
    const strayShadows: string[] = []
    for (const element of document.querySelectorAll('*')) {
      if (element.closest('.x-cell')) continue
      const style = getComputedStyle(element)
      if (style.display === 'none' || style.visibility === 'hidden') continue
      if (style.borderRadius && style.borderRadius !== '0px') {
        strayRadii.push(`${element.tagName}.${element.className}:${style.borderRadius}`)
      }
      if (style.boxShadow && style.boxShadow !== 'none' && !style.boxShadow.includes('inset')) {
        strayShadows.push(`${element.tagName}.${element.className}:${style.boxShadow}`)
      }
    }
    return { overflow, strayRadii, strayShadows }
  })
  expect(report.overflow).toBeLessThanOrEqual(0)
  expect(report.strayRadii).toEqual([])
  expect(report.strayShadows).toEqual([])
}

test.describe('design invariants on desktop', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('keeps zero overflow, zero stray radii, and zero drop shadows across screens in light and dark', async ({
    page,
    installation,
  }) => {
    await seedInstallation(page, installation)
    for (const place of ['Digest', 'Library', 'Feeds', 'Settings'] as const) {
      await goTo(page, place)
      await assertNoStraySurfacesOrOverflow(page)
    }

    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click()
    await expect(page.locator('html')).toHaveAttribute('data-appearance', 'dark')
    for (const place of ['Digest', 'Feeds', 'Settings'] as const) {
      await goTo(page, place)
      await assertNoStraySurfacesOrOverflow(page)
    }
  })

  test('keeps a select on the line grid whichever font draws it', async ({ page, installation }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    const select = page.getByRole('combobox', { name: 'Timezone' })
    await expect(select).toBeVisible()
    await page.evaluate(() => document.fonts.ready)
    const { height, line } = await select.evaluate((element) => {
      const style = getComputedStyle(element)
      const label = element.closest('.x-labelled')?.querySelector('label')
      if (!label) throw new Error('the select has no label')
      return {
        height: element.getBoundingClientRect().height,
        line:
          Number.parseFloat(getComputedStyle(label).lineHeight) +
          Number.parseFloat(style.paddingTop) +
          Number.parseFloat(style.paddingBottom),
      }
    })
    expect(height).toBe(line)
  })

  test('keeps every control in Settings on the same two edges, under one filled action at most', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    const edges = new Set<string>()
    for (const name of ['Reading', 'Stories', 'Export', 'Account']) {
      await settingsPage(page, name)
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0)
      const controls = await page.locator('main :is(.x-control, .x-select, .x-segments)').all()
      for (const control of controls) {
        const box = await control.boundingBox()
        edges.add(`${box?.x} to ${(box?.x ?? 0) + (box?.width ?? 0)}`)
      }
      expect(await page.locator('main .x-filled').count(), name).toBeLessThanOrEqual(1)
      await assertNoStraySurfacesOrOverflow(page)
    }
    expect([...edges]).toHaveLength(1)
  })

  test('draws every action in Settings underlined or filled at rest, so none reads as plain text', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await settingsPage(page, 'Reading')
    const seen: string[] = []
    for (const name of ['Stories', 'Export', 'Account']) {
      await settingsPage(page, name)
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0)
      const actions = await page.locator('main .x-action').evaluateAll((all) =>
        all.map((action) => {
          const words = action.querySelector('.x-either > :not([aria-hidden])') ?? action
          const underlined = getComputedStyle(words).textDecorationLine === 'underline'
          const filled = getComputedStyle(action).backgroundColor !== 'rgba(0, 0, 0, 0)'
          return { words: words.textContent ?? '', marked: underlined || filled }
        }),
      )
      expect(actions.filter(({ marked }) => !marked)).toEqual([])
      seen.push(...actions.map(({ words }) => words))
    }
    expect(seen).toEqual(expect.arrayContaining(['Check and save', 'Show', 'Subscriptions as OPML', 'Sign out']))
  })

  test('outlines every field, choice and filled action in Settings when colours are forced', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await page.emulateMedia({ forcedColors: 'active' })
    await goTo(page, 'Settings')
    for (const name of ['Reading', 'Stories', 'Account']) {
      await settingsPage(page, name)
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0)
      const outlines = await page
        .locator('main :is(.x-control, .x-select, .x-segments, .x-filled)')
        .evaluateAll((drawn) => drawn.map((element) => getComputedStyle(element).outlineStyle))
      expect(outlines.length, name).toBeGreaterThan(0)
      for (const outline of outlines) expect(outline, name).toBe('solid')
    }
  })

  test('opens the action cell instantaneously under reduced motion', async ({ page, installation }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await seedInstallation(page, installation)
    await page.keyboard.press('.')
    const dialog = page.getByRole('dialog', { name: 'Digest options' })
    await expect(dialog).toHaveCount(1)
    const arm = page.locator('.x-cell-arm').first()
    await expect(arm).toBeVisible()
    const transitionDuration = await arm.evaluate((el) => getComputedStyle(el).transitionDuration)
    expect(transitionDuration).toBe('0s')
  })
})

for (const width of [1280, 820, 375, 320]) {
  test.describe(`design invariants of Stories at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('keeps the longest unbroken words of a model inside the page', async ({ page, installation }) => {
      const unbroken = 'Antidisestablish'.repeat(5)
      await openStories(page, installation, {
        [unbroken]: [['Valley note 1', 'Harbour note 1'], ['Valley note 2']],
        Rivers: [['Valley note 3', 'Valley note 4']],
      })
      await expect(page.getByRole('heading', { level: 2, name: unbroken })).toBeVisible()

      await assertNoStraySurfacesOrOverflow(page)
      await expectNoBoxPastTheSideEdge(page)
    })
  })
}

test.describe('design invariants on mobile 375px', () => {
  test.use({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true })

  test('holds zero overflow, hidden legend/Save, and minimum touch targets across screens', async ({
    page,
    installation,
  }) => {
    await seedInstallation(page, installation)
    await addFeed(page, installation.longFeedUrl)
    await expect(page.getByRole('heading', { level: 1, name: 'Long Meadow' })).toBeVisible()
    await assertNoStraySurfacesOrOverflow(page)
    const settings = await page.getByRole('banner').getByRole('link', { name: 'Settings', exact: true }).boundingBox()
    expect(settings?.y).toBeLessThan(60)

    await goTo(page, 'Digest')
    await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Field methods' })).toBeVisible()
    await expect(page.locator('.x-reader-outline')).toBeHidden()
    await expect(page.locator('.x-back')).toBeHidden()
    await expect(page.getByText(/the-long-unbroken-address/)).toBeVisible()
    await expectOnScreen(page.getByRole('button', { name: 'Reader View options' }))
    await assertNoStraySurfacesOrOverflow(page)
    await saveFromReader(page)
    await page.keyboard.press('Escape')

    for (const place of ['Digest', 'Library', 'Feeds', 'Settings'] as const) {
      await goTo(page, place)
      await expect(
        page.getByRole('main').getByRole('link').or(page.getByRole('main').getByRole('group')).first(),
      ).toBeVisible()
      await assertNoStraySurfacesOrOverflow(page)
    }

    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10)
    await page.goto(`${installation.url}/digest?from=${yesterday}`)
    await expect(
      page
        .getByRole('main')
        .getByRole('link', { name: /^Meadow note/ })
        .first(),
    ).toBeVisible()
    await assertNoStraySurfacesOrOverflow(page)

    await page.getByRole('searchbox', { name: 'Search your reading' }).fill('notes')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('region', { name: 'Search results' }).getByRole('link').first()).toBeVisible()
    await assertNoStraySurfacesOrOverflow(page)

    await goTo(page, 'Digest')
    await expect(page.locator('.x-legend')).toBeHidden()
    await expect(page.locator(".x-save:not([aria-pressed='true'])").filter({ visible: true })).toHaveCount(0)

    const starBox = await page.getByRole('button', { name: 'Digest options' }).boundingBox()
    expect(starBox?.width ?? 0).toBeGreaterThanOrEqual(64)
    expect(starBox?.height ?? 0).toBeGreaterThanOrEqual(64)

    const placeBoxes = await page
      .locator('.x-place')
      .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
    for (const height of placeBoxes) expect(height).toBeGreaterThanOrEqual(24)

    const cell = await openCell(page, 'Digest')
    await expect
      .poll(async () => {
        const heights = await cell
          .locator('.x-cell-opt')
          .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
        return Math.min(...heights)
      })
      .toBeGreaterThanOrEqual(24)
  })
})
