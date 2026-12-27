import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '../../../..')
const EVIDENCE = join(ROOT, '.temp/verify')
export const LIVE = join(EVIDENCE, '.run/live')
export const SIGNED_IN = join(LIVE, 'signed-in.json')

const require = createRequire(join(ROOT, 'package.json'))

export function installation() {
  const file = join(LIVE, 'installation.json')
  if (!existsSync(file)) throw new Error('no live installation. Run: verify.mjs live')
  return JSON.parse(readFileSync(file, 'utf8'))
}

export function stored(query) {
  const SQLite = require('better-sqlite3')
  const database = new SQLite(installation().databasePath, { readonly: true })
  try {
    return database.prepare(query).all()
  } finally {
    database.close()
  }
}

export async function openLive({ tag = 'live', engine = 'chromium', ...context } = {}) {
  const running = installation()
  const browser = await require('@playwright/test')[engine].launch()
  try {
    return await signedIn(browser, { running, tag, context })
  } catch (error) {
    await browser.close()
    throw error
  }
}

async function signedIn(browser, { running, tag, context }) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
    timezoneId: 'UTC',
    ...(existsSync(SIGNED_IN) ? { storageState: SIGNED_IN } : {}),
    ...context,
  })
  page.on('pageerror', (error) => console.error(`page error: ${error.message}`))
  await page.goto(running.url)
  let step = 0
  return {
    page,
    installation: running,
    stored,
    capture: async (name) => {
      step += 1
      const path = join(EVIDENCE, tag, `${String(step).padStart(2, '0')}-${name}.png`)
      mkdirSync(join(EVIDENCE, tag), { recursive: true })
      await page.screenshot({ path, animations: 'disabled' })
      return path
    },
    close: () => browser.close(),
  }
}
