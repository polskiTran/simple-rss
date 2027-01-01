import type { Page } from '@playwright/test'
import {
  addFeed,
  ALMANAC_TITLE,
  claim,
  expect,
  expectNoBoxPastTheSideEdge,
  expectOnScreen,
  goTo,
  openCell,
  openStories,
  pressInFeed,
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

async function expectActionsMarked(page: Page): Promise<string[]> {
  const actions = await page.locator('main .x-action').evaluateAll((all) =>
    all.map((action) => {
      const words = action.querySelector('.x-either > :not([aria-hidden])') ?? action
      const marked = action.matches('.x-underlined')
        ? getComputedStyle(words).textDecorationLine === 'underline'
        : action.matches('.x-filled, .x-tonal') && getComputedStyle(action).backgroundColor !== 'rgba(0, 0, 0, 0)'
      return { words: words.textContent ?? '', marked }
    }),
  )
  expect(actions.filter(({ marked }) => !marked)).toEqual([])
  return actions.map(({ words }) => words)
}

async function expectOneFilledActionPerForm(page: Page): Promise<void> {
  const filled = await page
    .locator('main form')
    .evaluateAll((forms) => forms.map((form) => form.querySelectorAll('.x-filled').length))
  for (const count of filled) expect(count).toBeLessThanOrEqual(1)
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

  test('keeps every control in Settings on the same two edges, with one filled action at most in each form', async ({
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
      await expectOneFilledActionPerForm(page)
      await assertNoStraySurfacesOrOverflow(page)
    }
    expect([...edges]).toHaveLength(1)
  })

  test('draws every action in Settings underlined, tonal or filled at rest, so none reads as plain text', async ({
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
      seen.push(...(await expectActionsMarked(page)))
    }
    expect(seen).toEqual(
      expect.arrayContaining(['Check and save', 'Save priorities', 'Subscriptions as OPML', 'Sign out']),
    )
  })

  test('marks every action at the gate and on a Feed the same way', async ({ page, installation }) => {
    await page.goto(installation.url)
    await expect(page.getByRole('form', { name: 'Claim this installation' })).toBeVisible()
    expect(await expectActionsMarked(page)).toEqual(['Claim installation'])

    await claim(page, installation.url)
    await addFeed(page, installation.feedUrl)
    await expect(page.getByRole('heading', { level: 1, name: 'Field Notes' })).toBeVisible()
    await pressInFeed(page, 'Edit')
    await expect(page.getByRole('button', { name: 'Save changes' })).toBeVisible()
    await expectOneFilledActionPerForm(page)
    expect(await expectActionsMarked(page)).toEqual(['Save changes', 'Cancel'])
    await page.getByRole('button', { name: 'Cancel' }).click()
    await pressInFeed(page, 'Unsubscribe')
    await expect(page.getByRole('button', { name: 'Cancel' })).toBeVisible()
    expect(await expectActionsMarked(page)).toEqual(['Unsubscribe from Field Notes', 'Cancel'])

    await goTo(page, 'Settings')
    await settingsPage(page, 'Account')
    await page.getByRole('button', { name: 'Sign out' }).click()
    await expect(page.getByRole('form', { name: 'Sign in' })).toBeVisible()
    expect(await expectActionsMarked(page)).toEqual(['Sign in'])
  })

  test('draws Reveal within the height of its field in Settings and at the gate', async ({ page, installation }) => {
    const expectRevealInsideFields = async () => {
      const fields = await page.locator('main :is(.x-control, .x-column-field):has(.x-reveal)').evaluateAll((all) =>
        all.map((field) => {
          const line = Number.parseFloat(getComputedStyle(field).lineHeight)
          const padding = Number.parseFloat(getComputedStyle(document.body).getPropertyValue('--x-unit'))
          const reveal = field.querySelector('.x-reveal')?.getBoundingClientRect()
          const box = field.getBoundingClientRect()
          return {
            grown: box.height - line - padding,
            endGap: box.right - (reveal?.right ?? 0),
            target: Math.min(reveal?.width ?? 0, reveal?.height ?? 0),
          }
        }),
      )
      expect(fields.length).toBeGreaterThan(0)
      for (const { grown, endGap, target } of fields) {
        expect(grown).toBeCloseTo(0, 1)
        expect(endGap).toBeCloseTo(0, 1)
        expect(target).toBeGreaterThanOrEqual(24)
      }
    }
    await page.goto(installation.url)
    await expect(page.getByRole('button', { name: 'Show setup secret' })).toBeVisible()
    await expectRevealInsideFields()
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await settingsPage(page, 'Stories')
    await expect(page.getByRole('button', { name: 'Show key' })).toBeVisible()
    await expectRevealInsideFields()
  })

  test('outlines every field, choice, filled and tonal action in Settings when colours are forced', async ({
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
        .locator('main :is(.x-control, .x-select, .x-segments, .x-filled, .x-tonal)')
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
      await assertNoStraySurfacesOrOverflow(page)
      await expectNoBoxPastTheSideEdge(page)

      await page.getByRole('tab', { name: 'Topics' }).click()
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
          .locator(':is(.x-cell-opt, .x-cell-pad, .x-cell-seg)')
          .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))
        return Math.min(...heights)
      })
      .toBeGreaterThanOrEqual(24)
  })
})

async function expectTimesInsideTheirColumn(page: Page): Promise<void> {
  const overflowing = await page
    .locator('.x-row .x-d')
    .evaluateAll((cells) => cells.filter((cell) => cell.scrollWidth > cell.clientWidth).map((cell) => cell.textContent))
  expect(overflowing).toEqual([])
}

const edgesOf = (page: Page, selector: string) =>
  page
    .locator(selector)
    .first()
    .evaluate((element) => {
      const { left, right } = element.getBoundingClientRect()
      return [Math.round(left), Math.round(right)]
    })

for (const width of [1280, 1279, 1025, 1024, 820, 761, 375, 320]) {
  test.describe(`a search inside a Feed with a long name at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('keeps a result from another year, and the name in the action cell, inside the page', async ({
      page,
      installation,
    }) => {
      await claim(page, installation.url)
      await addFeed(page, installation.almanacFeedUrl)
      await expect(page.getByRole('heading', { level: 1, name: ALMANAC_TITLE })).toBeVisible()
      await expect(() => expectNoBoxPastTheSideEdge(page)).toPass()
      await page.getByRole('searchbox', { name: 'Search this Feed' }).fill('tide')
      await page.keyboard.press('Enter')
      const result = page.getByRole('link', { name: 'The last tide of the year' })
      await expect(result).toBeVisible()
      if (width > 760) {
        await result.hover()
        await page.getByRole('button', { name: 'Save The last tide of the year' }).click()
        await expect(page.getByRole('button', { name: 'Saved The last tide of the year' })).toBeVisible()
        await expectTimesInsideTheirColumn(page)
        for (const direction of ['ltr', 'rtl']) {
          await page.evaluate((dir) => document.documentElement.setAttribute('dir', dir), direction)
          expect(await edgesOf(page, '.x-row .x-d')).toEqual(await edgesOf(page, '.x-legend-time'))
        }
        await page.evaluate(() => document.documentElement.removeAttribute('dir'))
      }
      await expect(() => expectNoBoxPastTheSideEdge(page)).toPass()

      const cell = await openCell(page, 'Search')
      await expectOnScreen(cell.getByRole('button', { name: ALMANAC_TITLE }))
      const spill = await cell
        .locator('.x-cell-arm')
        .evaluateAll((arms) => arms.map((arm) => arm.scrollWidth - arm.clientWidth))
      expect(Math.max(...spill)).toBeLessThanOrEqual(0)
    })
  })
}

for (const width of [1280, 1279, 1025, 1024, 820, 761]) {
  test.describe(`the Lane at ${width}px`, () => {
    test.use({ viewport: { width, height: 800 } })

    test('starts clear of the time of every row beside it', async ({ page, installation }) => {
      await page.addInitScript(() => localStorage.setItem('firehose', 'lane'))
      await claim(page, installation.url)
      await addFeed(page, installation.longFeedUrl)
      await page.route('**/api/feeds', async (route) => {
        const answer = await route.fetch()
        const body = await answer.json()
        for (const feed of body.subscriptions) if (feed.title === 'Long Meadow') feed.cadence.fill(40)
        await route.fulfill({ response: answer, json: body })
      })
      await addFeed(page, installation.ledgerFeedUrl)
      await page.goto(installation.url)

      const lane = page.getByRole('complementary', { name: /^Firehose/ }).first()
      await expect(lane).toBeVisible()
      await page.getByRole('link', { name: 'Dry again' }).hover()
      await page.getByRole('button', { name: 'Save Dry again' }).click()
      await expect(page.getByRole('button', { name: 'Saved Dry again' })).toBeVisible()
      await expectTimesInsideTheirColumn(page)
      expect(await edgesOf(page, '.x-row .x-d')).toEqual(await edgesOf(page, '.x-legend-time'))
      const times = await page.locator('.x-day[data-lane]').first().locator('.x-rows .x-time').all()
      expect(times.length).toBeGreaterThan(0)
      const laneLeft = (await lane.boundingBox())?.x ?? 0
      for (const time of times) {
        const box = await time.boundingBox()
        expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(laneLeft)
      }
    })
  })
}

for (const colorScheme of ['light', 'dark'] as const) {
  test.describe(`a code block in ${colorScheme}`, () => {
    test.use({ colorScheme })

    test('keeps every token readable on its ground', async ({ page, installation }) => {
      await seedInstallation(page, installation)
      await page.getByRole('main').getByRole('link', { name: 'First light', exact: true }).click()
      const block = page.locator("[data-streamdown='code-block']")
      await expect(block.locator('span[style*="--shiki-dark:"]').first()).toBeVisible()
      const contrasts = await block.evaluate((element) => {
        const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true })
        const luminance = (...colors: string[]) => {
          if (!pen) throw new Error('This browser draws no canvas')
          pen.clearRect(0, 0, 1, 1)
          for (const color of colors) {
            pen.fillStyle = color
            pen.fillRect(0, 0, 1, 1)
          }
          const [red = 0, green = 0, blue = 0] = [...pen.getImageData(0, 0, 1, 1).data].map((channel) => {
            const share = channel / 255
            return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
          })
          return 0.2126 * red + 0.7152 * green + 0.0722 * blue
        }
        const groundOf = (at: Element): string => {
          const color = getComputedStyle(at).backgroundColor
          return color === 'rgba(0, 0, 0, 0)' && at.parentElement ? groundOf(at.parentElement) : color
        }
        const paper = groundOf(element)
        const ground = luminance(paper)
        return [...element.querySelectorAll('span[style*="--shiki-dark:"]')].map((token) => {
          const ink = luminance(paper, getComputedStyle(token).color)
          return (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05)
        })
      })
      expect(Math.min(...contrasts)).toBeGreaterThanOrEqual(4.5)
    })
  })
}
