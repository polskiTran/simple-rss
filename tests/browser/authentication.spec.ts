import type { Page } from '@playwright/test'
import { expect, USER_PASSWORD, SETUP_SECRET, test, type Installation } from './installation.js'

const SESSION_COOKIE = 'simple_rss_session'

async function claim(page: Page, installation: Installation, password = USER_PASSWORD): Promise<void> {
  await page.goto(installation.url)
  await page.getByLabel('Setup secret', { exact: true }).fill(SETUP_SECRET)
  await page.getByLabel('Password', { exact: true }).fill(password)
  await page.getByLabel('Confirm password', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Claim installation' }).click()
  await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
}

test.describe('claiming an installation in a browser', () => {
  test('takes the setup secret and lands the User in the reader', async ({ page, installation }) => {
    await page.goto(installation.url)

    await expect(page.getByRole('form', { name: 'Claim this installation' })).toBeVisible()
    await claim(page, installation)

    await expect(page.getByText(/No feeds yet\./)).toBeVisible()
    await expect(page.getByRole('main').getByRole('link', { name: 'Add a feed' })).toBeVisible()
  })
})

test.describe('the session cookie', () => {
  test('survives a full page reload, out of reach of script on the page', async ({ page, installation }) => {
    await claim(page, installation)
    expect(await page.evaluate(() => document.cookie)).not.toContain(SESSION_COOKIE)

    await page.reload()

    await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
  })
})

test.describe('a page on another origin', () => {
  test('cannot change the password with a form post, even with the User signed in', async ({
    page,
    installation,
    foreign,
  }) => {
    await claim(page, installation)
    foreign.serve(`
      <form id="attack" method="POST" action="${installation.url}/api/auth/password"
            enctype="text/plain">
        <input name="currentPassword" value="${USER_PASSWORD}">
      </form>
      <script>document.getElementById('attack').submit()</script>
    `)

    await page.goto(foreign.url)
    await page.waitForURL(`${installation.url}/api/auth/password`)

    await expect(page.locator('body')).toContainText('forbidden_origin')
    await page.goto(installation.url)
    await expect(page.getByRole('navigation', { name: 'Navigation' })).toBeVisible()
  })

  test('cannot read the API with a credentialed fetch', async ({ page, installation, foreign }) => {
    await claim(page, installation)
    foreign.serve(`
      <p id="outcome">running</p>
      <script>
        fetch('${installation.url}/api/meta', { credentials: 'include' })
          .then((response) => { document.getElementById('outcome').textContent = 'reached:' + response.status })
          .catch(() => { document.getElementById('outcome').textContent = 'blocked' })
      </script>
    `)

    await page.goto(foreign.url)

    await expect(page.locator('#outcome')).toHaveText('blocked')
  })
})
