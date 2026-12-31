import type { Page } from '@playwright/test'
import {
  claim,
  expect,
  expectNoHorizontalOverflow,
  goTo,
  settingsPage,
  OPENROUTER_KEY,
  test,
  type Installation,
} from './installation.js'

async function expectTimezoneInsideThePage(page: Page, installation: Installation): Promise<void> {
  await claim(page, installation.url)
  await goTo(page, 'Settings')
  const select = page.getByLabel('Timezone')
  await expect(select).toBeVisible()

  const edges = await select.evaluate((element) => {
    const page = document.querySelector<HTMLElement>('.x-page')
    const padding = page ? Number.parseFloat(getComputedStyle(page).paddingRight) : 0
    return {
      right: Math.round(element.getBoundingClientRect().right),
      pageRight: Math.round(document.documentElement.clientWidth - padding + 10),
    }
  })
  expect(edges.right).toBeLessThanOrEqual(edges.pageRight)

  await expectNoHorizontalOverflow(page)
}

test.describe('Settings on the narrowest phone', () => {
  test.use({
    viewport: { width: 320, height: 640 },
    isMobile: true,
    hasTouch: true,
    timezoneId: 'America/North_Dakota/New_Salem',
  })

  test('a long timezone stays inside the page', async ({ page, installation }) => {
    await expectTimezoneInsideThePage(page, installation)
  })
})

test.describe('the OpenRouter key and model', () => {
  test('keeps a refusal clear of its field, then saves a masked key that a reload shows only the end of', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await settingsPage(page, 'Stories')
    const key = page.getByLabel('Key', { exact: true })

    await key.fill('sk-or-v1-revoked')
    await expect(key).toHaveCSS('-webkit-text-security', 'disc')
    await page.getByRole('button', { name: 'Check and save' }).click()
    const reason = page.getByText('OpenRouter refused the key.')
    await expect(reason).toBeVisible()
    await expect(key).toHaveValue('sk-or-v1-revoked')
    const field = await key.boundingBox()
    const line = await reason.boundingBox()
    if (!field || !line) throw new Error('the refused key or its reason is not drawn')
    expect(line.y).toBeGreaterThanOrEqual(field.y + field.height)

    await key.fill(OPENROUTER_KEY)
    await page.getByRole('button', { name: 'Check and save' }).click()
    await expect(page.getByText('Checked and saved.')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Leave the key empty to keep the one ending 4f2a.')).toBeVisible()
    expect(await page.content()).not.toContain(OPENROUTER_KEY)
  })

  test('saves Stories priorities and restores them after reload', async ({ page, installation }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await settingsPage(page, 'Stories')

    const priorities = page.getByLabel('Priorities', { exact: true })
    await priorities.fill('Surface long essays from quiet blogs.')
    await page.getByRole('button', { name: 'Save priorities' }).click()
    await expect(page.getByText('Saved. Applied on the next sort.')).toBeVisible()

    await page.reload()
    await expect(page.getByLabel('Priorities', { exact: true })).toHaveValue('Surface long essays from quiet blogs.')
  })
})

for (const { name, viewport } of [
  { name: 'desktop', viewport: { width: 1280, height: 800 } },
  { name: 'a narrow tablet', viewport: { width: 768, height: 800 } },
  { name: 'a phone', viewport: { width: 375, height: 812 } },
]) {
  test.describe(`the Settings pages on ${name}`, () => {
    test.use({ viewport })

    test('hold still while a key is refused, saved and removed, and while pages change', async ({
      page,
      installation,
    }) => {
      await claim(page, installation.url)
      await goTo(page, 'Settings')
      const pages = page.getByRole('navigation', { name: 'Settings' })
      const places = () =>
        pages.getByRole('link').evaluateAll((links) => links.map((link) => link.getBoundingClientRect().x))
      const atRest = await places()
      await settingsPage(page, 'Account')
      expect(await places()).toEqual(atRest)
      await settingsPage(page, 'Stories')

      const key = page.getByLabel('Key', { exact: true })
      const model = page.getByLabel('Model', { exact: true })
      const save = page.getByRole('button', { name: 'Check and save' })
      const drawn = async () => ({ model: await model.boundingBox(), save: await save.boundingBox() })
      await expect(key).toBeVisible()
      const before = await drawn()

      await key.fill('sk-or-v1-revoked')
      await save.click()
      await expect(page.getByText('OpenRouter refused the key.')).toBeVisible()
      expect(await drawn()).toEqual(before)

      await key.fill(OPENROUTER_KEY)
      await save.click()
      await expect(page.getByText('Checked and saved.')).toBeVisible()
      expect(await drawn()).toEqual(before)

      const fields = await model.boundingBox()
      await page.getByRole('button', { name: 'Remove key' }).click()
      await expect(page.getByRole('button', { name: 'Remove the key ending 4f2a' })).toBeFocused()
      expect(await model.boundingBox()).toEqual(fields)
      await page.getByRole('button', { name: 'Cancel' }).click()
      expect(await drawn()).toEqual(before)
    })
  })
}

test('asks nothing the content policy refuses', async ({ page, installation }) => {
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      sessionStorage.setItem('refused', `${event.violatedDirective} ${event.blockedURI}`)
    })
  })
  await claim(page, installation.url)
  await goTo(page, 'Settings')
  await expect(page.getByRole('group', { name: 'Theme' })).toBeVisible()
  expect(await page.evaluate(() => sessionStorage.getItem('refused'))).toBeNull()
})

test.describe('Appearance on reload', () => {
  test.use({ colorScheme: 'light' })

  test('paints the chosen Theme and text sizes before the app arrives, within the content policy', async ({
    page,
    installation,
  }) => {
    const refused: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /Content Security Policy/.test(message.text())) refused.push(message.text())
    })
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click()
    await page.getByRole('group', { name: 'Interface text' }).getByRole('button', { name: 'Large' }).click()
    await page.getByRole('group', { name: 'Reading text' }).getByRole('button', { name: 'Large' }).click()

    const app = Promise.withResolvers<void>()
    await page.route('**/assets/index-*.js', async (route) => {
      await app.promise
      await route.continue()
    })
    await page.reload({ waitUntil: 'commit' })
    await page.waitForFunction(() => document.body !== null)
    const before = await page.evaluate(() => ({
      appearance: document.documentElement.dataset.appearance,
      uiText: document.documentElement.dataset.uiText,
      readingText: document.documentElement.dataset.readingText,
      rendered: document.getElementById('root')?.childElementCount ?? 0,
      scheme: getComputedStyle(document.documentElement).colorScheme,
    }))
    app.resolve()

    expect(before).toEqual({
      appearance: 'dark',
      uiText: 'large',
      readingText: 'large',
      rendered: 0,
      scheme: 'dark',
    })
    expect(refused).toEqual([])
  })

  test('changes the rendered font size on .x when Interface text and Reading text change', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await goTo(page, 'Settings')

    const readSizes = () =>
      page.evaluate(() => {
        const surface = document.querySelector('.x')
        if (!surface) throw new Error('missing .x')
        const style = getComputedStyle(surface)
        return {
          ui: Number.parseFloat(style.fontSize),
          prose: style.getPropertyValue('--x-size-prose').trim(),
        }
      })

    const initial = await readSizes()
    expect(initial).toEqual({ ui: 13, prose: '1rem' })

    await page.getByRole('group', { name: 'Interface text' }).getByRole('button', { name: 'Large' }).click()
    await page.getByRole('group', { name: 'Reading text' }).getByRole('button', { name: 'Large' }).click()
    expect(await readSizes()).toEqual({ ui: 15, prose: '1.125rem' })
  })
})
