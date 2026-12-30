import {
  addFeed,
  claim,
  expect,
  expectFieldsClearOfTheirLabels,
  goTo,
  settingsPage,
  pressInFeed,
  test,
  unsubscribe,
  USER_PASSWORD,
} from './installation.js'

test.describe('the screens and the top bar', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('signing out leads to its own sign-in screen, which refuses a wrong password', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)

    await goTo(page, 'Settings')
    await settingsPage(page, 'Account')
    await page.getByRole('button', { name: 'Sign out' }).click()
    const form = page.getByRole('form', { name: 'Sign in' })
    await expect(form.getByLabel('Password', { exact: true })).toBeFocused()
    await page.keyboard.insertText('not the password')
    await form.getByRole('button', { name: 'Sign in' }).click()
    await expect(form.getByText('That password isn’t right. Passwords are case-sensitive.')).toBeVisible()

    const field = form.getByLabel('Password', { exact: true })
    const settled = () =>
      form.evaluate((element) =>
        Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
      )
    await settled()
    const width = (await field.boundingBox())?.width
    await form.getByRole('button', { name: 'Show password' }).click()
    await expect(form.getByRole('button', { name: 'Hide password' })).toBeVisible()
    await settled()
    expect((await field.boundingBox())?.width).toBeCloseTo(width ?? 0, 2)

    await form.getByLabel('Password', { exact: true }).fill(USER_PASSWORD)
    await form.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('navigation', { name: 'Places' })).toBeVisible()
  })

  test('the empty Digest leads to Add a Feed, and the Feed screen renames and unsubscribes it', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await page.getByRole('navigation', { name: 'Places' }).getByRole('link', { name: 'Digest' }).click()

    await page.getByRole('main').getByRole('link', { name: 'Add a Feed' }).click()
    await expect(page.getByRole('textbox', { name: 'Add a Feed' })).toBeFocused()
    await page.keyboard.insertText(installation.feedUrl)
    await page.getByRole('button', { name: 'Subscribe to Field Notes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Field Notes' })).toBeVisible()

    await pressInFeed(page, 'Edit')
    await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused()
    await page.keyboard.insertText('Morning Notes')
    await page.getByRole('button', { name: 'Save changes' }).click()
    await expect(page.getByRole('heading', { level: 1, name: 'Morning Notes' })).toBeVisible()

    await unsubscribe(page, 'Morning Notes')
    await expect(page.getByText('No Feeds yet.')).toBeVisible()
  })
})

test.describe('the screens on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })

  test('fields stack clear of their labels, with Save changes after the Description', async ({
    page,
    installation,
  }) => {
    await claim(page, installation.url)
    await goTo(page, 'Feeds')
    await expectFieldsClearOfTheirLabels(page)
    await page.keyboard.press('Escape')

    await addFeed(page, installation.feedUrl)
    await pressInFeed(page, 'Edit')
    await expect(page.getByRole('textbox', { name: 'Name' })).toBeFocused()
    await expectFieldsClearOfTheirLabels(page)
    const description = await page.getByRole('textbox', { name: 'Description' }).boundingBox()
    const save = await page.getByRole('button', { name: 'Save changes' }).boundingBox()
    expect(save?.y).toBeGreaterThanOrEqual((description?.y ?? 0) + (description?.height ?? 0))
  })
})
