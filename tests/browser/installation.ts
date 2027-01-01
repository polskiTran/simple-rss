import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { DEFAULT_MODEL } from '../../src/shared/api.js'

import { SETUP_SECRET, USER_PASSWORD } from '../support/boot-service.js'
import {
  type Installation,
  OPENROUTER_KEY,
  type RunningInstallation,
  startInstallation,
} from '../support/installation-service.js'

export { SETUP_SECRET, USER_PASSWORD }
export {
  ALMANAC_TITLE,
  type Installation,
  LEDGER_LONG_TITLE,
  OPENROUTER_KEY,
  UNBROKEN_TITLE,
} from '../support/installation-service.js'

export interface ForeignSite {
  readonly url: string
  serve(html: string): void
}

export const test = base.extend<{ installation: Installation; foreign: ForeignSite }>({
  installation: async ({}, use) => {
    const dataDir = await mkdtemp(join(tmpdir(), 'simple-rss-browser-'))
    let running: RunningInstallation | undefined
    try {
      running = await startInstallation({ dataDir, clientDir: process.env.BROWSER_TEST_CLIENT ?? 'dist/client' })
      await use(running)
    } finally {
      await running?.stop()
      await rm(dataDir, { recursive: true, force: true })
    }
  },

  context: async ({ context, installation: _installation }, use) => {
    await use(context)
    await context.close()
  },

  foreign: async ({}, use) => {
    let body = ''
    const server = createServer((_request, response) => {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' })
      response.end(body)
    })

    await listen(server)
    const { port } = server.address() as AddressInfo

    try {
      await use({
        // CONSTRAINT: browsers treat localhost and 127.0.0.1 as different origins, so this needs no second host.
        url: `http://localhost:${port}`,
        serve: (html) => {
          body = html
        },
      })
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()))
    }
  },
})

export { expect } from '@playwright/test'

export async function claim(page: Page, url: string): Promise<void> {
  await page.goto(url)
  await page.getByLabel('Setup secret', { exact: true }).fill(SETUP_SECRET)
  await page.getByLabel('Password', { exact: true }).fill(USER_PASSWORD)
  await page.getByLabel('Confirm password', { exact: true }).fill(USER_PASSWORD)
  await page.getByRole('button', { name: 'Claim installation' }).click()
  await expect(page.getByRole('navigation', { name: 'Places' })).toBeVisible()
}

export async function goTo(page: Page, place: 'Digest' | 'Library' | 'Feeds' | 'Settings'): Promise<void> {
  await page.getByRole('banner').getByRole('link', { name: place, exact: true }).click()
}

export async function settingsPage(page: Page, name: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Settings' }).getByRole('link', { name, exact: true }).click()
  await expect(page.getByRole('heading', { level: 2, name, exact: true })).toBeAttached()
}

export async function expectOnScreen(locator: Locator): Promise<void> {
  await expect(async () => {
    const box = await locator.boundingBox()
    const screen = await locator.page().evaluate(() => ({
      width: document.documentElement.clientWidth,
      height: document.documentElement.clientHeight,
    }))
    expect(box).not.toBeNull()
    if (!box) return
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(screen.width)
    expect(box.y + box.height).toBeLessThanOrEqual(screen.height)
  }).toPass()
}

export type CellName = 'Digest' | 'Library' | 'Feeds' | 'Feed' | 'Reader View' | 'Search' | 'Settings'

export async function openCell(page: Page, name: CellName): Promise<Locator> {
  const cell = page.getByRole('dialog', { name: `${name} options` })
  if ((await cell.count()) === 0) await page.getByRole('button', { name: `${name} options` }).click()
  await expect(cell).toHaveCount(1)
  return cell
}

export async function openFeeds(page: Page): Promise<Locator> {
  await goTo(page, 'Feeds')
  await expect(page.getByText('Loading the Feeds')).toHaveCount(0)
  return openCell(page, 'Feeds')
}

export async function openAddFeed(page: Page): Promise<Locator> {
  await goTo(page, 'Feeds')
  await expect(page.getByText('Loading the Feeds')).toHaveCount(0)
  const field = page.getByRole('textbox', { name: 'Add a Feed' })
  if ((await field.count()) === 0) {
    const cell = await openCell(page, 'Feeds')
    await cell.getByRole('button', { name: 'Add a Feed', exact: true }).click()
  }
  await expect(field).toBeVisible()
  return field
}

export async function saveFromReader(page: Page): Promise<void> {
  const cell = await openCell(page, 'Reader View')
  await cell.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(cell.getByRole('button', { name: 'Saved', exact: true })).toHaveAttribute('aria-pressed', 'true')
}

export async function pressInFeed(page: Page, action: 'Refresh now' | 'Edit' | 'Unsubscribe'): Promise<void> {
  const cell = await openCell(page, 'Feed')
  await cell.getByRole('button', { name: action, exact: true }).click()
}

export async function unsubscribe(page: Page, title: string): Promise<void> {
  await pressInFeed(page, 'Unsubscribe')
  await page.getByRole('button', { name: `Unsubscribe from ${title}` }).click()
}

export async function addFeed(page: Page, url: string): Promise<void> {
  const field = await openAddFeed(page)
  await field.fill(url)
  await page.getByRole('button', { name: /^Subscribe to / }).click()
  await page.waitForURL(/\/feeds\/\d+$/)
}

const both = (at: number) => [`Valley note ${at}`, `Harbour note ${at}`]

const STORIES_ARRANGEMENT = {
  Rivers: [both(1), both(2), ['Valley note 3', 'Valley note 4'], ['Harbour note 3']],
  Ships: [both(5), ['Harbour note 4', 'Harbour note 6'], ['Valley note 6']],
  Bridges: [both(7), both(8)],
  Weather: [both(9), ['Valley note 10']],
  Markets: [['Harbour note 10'], ['Valley note 11'], ['Harbour note 11']],
}

export const STORIES_SENTENCE = 'Both papers report the same day at the water.'
export const STORIES_OVERVIEW =
  'Valley and harbour feeds followed rising water levels alongside bridge repairs and market notes.'
export const STORIES_STANDOUT_NOTE = 'Argues that rivers rise.'

const STORIES_EXTRAS = {
  overview: STORIES_OVERVIEW,
  standouts: [{ title: 'Harbour note 3', note: STORIES_STANDOUT_NOTE }],
  briefings: {
    Rivers:
      'Flood reports tracked the river rise {{Valley note 1}} {{Harbour note 1}} while an essay examined water levels {{Harbour note 3}}.',
    Ships: 'Harbour dispatches followed vessel traffic {{Valley note 5}} {{Harbour note 5}}.',
    Bridges: 'Bridge crews inspected the crossings {{Valley note 7}}.',
    Weather: 'Rain held steady across the coast {{Valley note 9}}.',
    Markets: 'Grain and timber prices stayed calm {{Harbour note 10}}.',
  },
}

export async function openStories(
  page: Page,
  installation: Installation,
  arrangement: Parameters<Installation['sortStories']>[0] = STORIES_ARRANGEMENT,
): Promise<void> {
  await claim(page, installation.url)
  await page.evaluate(
    async ([key, model, ...feeds]) => {
      const send = async (method: string, path: string, body: unknown) => {
        const headers = { 'content-type': 'application/json' }
        const answer = await fetch(path, { method, headers, body: JSON.stringify(body) })
        if (!answer.ok) throw new Error(`${path}: ${await answer.text()}`)
      }
      await send('PUT', '/api/settings/model-access', { key, model })
      for (const url of feeds) await send('POST', '/api/subscriptions', { url })
      localStorage.setItem('digest-layout', 'stories')
    },
    [OPENROUTER_KEY, DEFAULT_MODEL, ...installation.storiesFeedUrls],
  )
  await installation.sortStories(
    arrangement,
    STORIES_SENTENCE,
    arrangement === STORIES_ARRANGEMENT ? STORIES_EXTRAS : {},
  )
  await page.goto(installation.url)
  await expect(page.locator('.x-topic .x-title').first()).toBeVisible()
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.body.clientWidth)
  expect(overflow).toBeLessThanOrEqual(0)
}

export async function expectFieldsClearOfTheirLabels(page: Page): Promise<void> {
  const crowded = await page.evaluate(() => {
    const found: string[] = []
    for (const row of document.querySelectorAll('.x-ledger-row:has(.x-field, .x-select)')) {
      const field = row.querySelector('.x-field, .x-select')?.getBoundingClientRect()
      if (!field) continue
      for (const cell of row.children) {
        const box = cell.getBoundingClientRect()
        if (cell.contains(row.querySelector('.x-field, .x-select')) || box.height === 0) continue
        if (box.right <= field.left || box.left >= field.right) continue
        const clearance = Math.max(field.top - box.bottom, box.top - field.bottom)
        if (clearance < 3) found.push(`${cell.textContent?.trim()}: ${clearance}px`)
      }
    }
    return found
  })
  expect(crowded).toEqual([])
}

export async function expectNoBoxPastTheSideEdge(page: Page): Promise<void> {
  await expectNoHorizontalOverflow(page)
  const wide = await page.evaluate(() => {
    const viewport = document.documentElement.clientWidth
    const sideways = '.x-lane, .x-reader-outline'
    const found: string[] = []
    for (const el of document.body.querySelectorAll('*')) {
      const row = el.closest(sideways)
      if (row !== null && row !== el) continue
      const rect = el.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) continue
      if (rect.right <= viewport + 1 && rect.left >= -1) continue
      const name = el.getAttribute('class')
      const text = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 48)
      found.push(
        `${el.tagName.toLowerCase()}${name ? `.${name.split(/\s+/).join('.')}` : ''} ${rect.left.toFixed(0)}..${rect.right.toFixed(0)} ${text}`,
      )
      if (found.length === 6) break
    }
    return found
  })
  expect(wide).toEqual([])
}

function listen(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => resolve())
  })
}
