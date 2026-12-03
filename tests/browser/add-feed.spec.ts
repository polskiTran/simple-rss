import { claim, expect, openFeeds, test } from './installation.js'

test('looks up a bare host typed into Add a Feed when Enter is pressed', async ({ page, installation }) => {
  await page.clock.install()
  await claim(page, installation.url)
  const cell = await openFeeds(page)
  await page.clock.pauseAt(Date.now() + 60_000)
  await page.route('**/api/subscriptions/preview', () => {})

  const address = cell.getByRole('textbox', { name: 'Add a Feed' })
  await address.pressSequentially('lowtechmagazine.com')
  await address.press('Enter')

  await expect(page.getByText('Reading lowtechmagazine.com')).toBeVisible()
})
