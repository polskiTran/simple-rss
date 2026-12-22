import type { Page } from '@playwright/test'
import {
  claim,
  expect,
  expectNoHorizontalOverflow,
  goTo,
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
    await page.getByRole('button', { name: 'Add a key' }).click()
    const key = page.getByLabel('Key', { exact: true })
    await expect(key).toBeFocused()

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
    await expect(page.getByText('Key ending 4f2a, google/gemini-helium')).toBeVisible()
    await page.reload()
    await expect(page.getByText('Key ending 4f2a, google/gemini-helium')).toBeVisible()
    expect(await page.content()).not.toContain(OPENROUTER_KEY)
  })
})

test.describe('Appearance on reload', () => {
  test.use({ colorScheme: 'light' })

  test('paints the chosen Theme before the app arrives, within the content policy', async ({ page, installation }) => {
    const refused: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && /Content Security Policy/.test(message.text())) refused.push(message.text())
    })
    await claim(page, installation.url)
    await goTo(page, 'Settings')
    await page.getByRole('group', { name: 'Theme' }).getByRole('button', { name: 'Dark' }).click()

    const app = Promise.withResolvers<void>()
    await page.route('**/assets/index-*.js', async (route) => {
      await app.promise
      await route.continue()
    })
    await page.reload({ waitUntil: 'commit' })
    await page.waitForFunction(() => document.body !== null)
    const before = await page.evaluate(() => ({
      appearance: document.documentElement.dataset.appearance,
      rendered: document.getElementById('root')?.childElementCount ?? 0,
      scheme: getComputedStyle(document.documentElement).colorScheme,
    }))
    app.resolve()

    expect(before).toEqual({ appearance: 'dark', rendered: 0, scheme: 'dark' })
    expect(refused).toEqual([])
  })
})
