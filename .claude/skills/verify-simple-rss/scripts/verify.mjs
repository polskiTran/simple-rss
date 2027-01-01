#!/usr/bin/env node
import { spawn, execFile, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, openSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { createServer } from 'node:net'
import { availableParallelism, freemem } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { installation, LIVE, openLive, SIGNED_IN, stored } from './live.mjs'

const SCRIPTS = import.meta.dirname
const ROOT = resolve(SCRIPTS, '../../../..')
const EVIDENCE = join(ROOT, '.temp/verify')
const RUN = join(EVIDENCE, '.run')
const PID_FILE = join(RUN, 'vite.pid')
const PORT_FILE = join(RUN, 'vite.port')
const LOG_FILE = join(RUN, 'vite.log')
const PREFERRED_PORT = 5199
const PREFERRED_LIVE_PORT = 5198
const LIVE_PID_FILE = join(LIVE, 'service.pid')
const LIVE_LOG = join(LIVE, 'service.log')
const DEV_STORE_KEY = 'break-ui:data'
const TALLEST_FULL_PX = 8000
const ACCESS_PARAM = 'verify-access'
const READS_PARAM = 'verify-reads'
const READS = ['held', 'failed']
const MIN_FREE_MB = 1024
const SCRIPT_PAGE = '/main.tsx'

const playwright = createRequire(join(ROOT, 'package.json'))('@playwright/test')

const TARGETS = {
  d1440: { width: 1440, height: 900, scheme: 'light' },
  d1180: { width: 1180, height: 900, scheme: 'light' },
  d1025: { width: 1025, height: 800, scheme: 'dark' },
  t1024: { width: 1024, height: 1366, scheme: 'dark', phone: true },
  t820: { width: 820, height: 1180, scheme: 'light', phone: true },
  p390: { width: 390, height: 844, scheme: 'light', phone: true },
  p320: { width: 320, height: 640, scheme: 'dark', phone: true },
  z200: { width: 640, height: 450, scheme: 'light', scale: 2 },
}

const SCREENS = {
  digest: { path: '/', ready: '.x-day:not(.x-skeleton)' },
  columns: { path: '/', stored: { 'digest-layout': 'columns' }, ready: '.x-card' },
  lane: { path: '/', stored: { firehose: 'lane' }, ready: '.x-day:not(.x-skeleton)' },
  stories: { path: '/', stored: { 'digest-layout': 'stories' }, ready: '.x-topic:not(.x-skeleton .x-topic)' },
  feeds: { path: '/feeds', ready: '.x-day:not(.x-skeleton)' },
  saved: { path: '/saved', ready: '.x-day:not(.x-skeleton)' },
  feed: { path: '/feeds/1', ready: '.x-day:not(.x-skeleton)', needsData: true },
  settings: { path: '/settings', ready: '.x-select:not(.x-skeleton)' },
  'settings-stories': { path: '/settings/stories', ready: '.x-control' },
  'settings-export': { path: '/settings/export', ready: '.x-tonal' },
  'settings-account': { path: '/settings/account', ready: '.x-control' },
  search: { path: '/search?q=hi', ready: '.x-day:not(.x-skeleton)' },
  'search-feed': { path: '/search?q=hi&feed=1', ready: '.x-search-query + [role=status]:not(:empty)', needsData: true },
  reader: { path: '/', open: 'a[href^="/reader/"]', ready: '.x-reader-body p', needsData: true },
  setup: { path: `/?${ACCESS_PARAM}=unclaimed`, ready: '.x-gate-body' },
  'sign-in': { path: `/?${ACCESS_PARAM}=locked`, ready: '.x-gate-body' },
  unanswered: { path: `/?${ACCESS_PARAM}=unreachable`, ready: '.x-gate-body' },
}

const SAME_BAR = [
  'digest',
  'columns',
  'lane',
  'stories',
  'feeds',
  'saved',
  'feed',
  'settings',
  'settings-stories',
  'settings-export',
  'settings-account',
  'search',
  'search-feed',
  'reader',
]

function settledAt(data, screen, params) {
  if (screen === 'stories' && params.includes('stories=loading')) return '.x-skeleton'
  return data === 'empty' || (screen === 'stories' && params.length > 0) ? 'main h1' : undefined
}

function answerInstead([accessParam, readsParam]) {
  const address = new URLSearchParams(window.location.search)
  const access = address.get(accessParam)
  const reads = address.get(readsParam)
  if (!access && !reads) return
  let inner = window.fetch
  const answering = async (input, init) => {
    const { pathname } = new URL(input instanceof Request ? input.url : String(input), window.location.href)
    if (pathname !== '/api/auth/status' && pathname.startsWith('/api/')) {
      if (reads === 'held') return new Promise(() => {})
      if (reads === 'failed') return new Response(null, { status: 503 })
    }
    if (pathname !== '/api/auth/status' || !access) return inner(input, init)
    if (access === 'unreachable') throw new TypeError('Failed to fetch')
    return Response.json({ claimed: access === 'locked', authenticated: false })
  }
  Object.defineProperty(window, 'fetch', {
    configurable: true,
    get: () => answering,
    set: (next) => {
      inner = next
    },
  })
}

function options(args) {
  const parsed = { params: [] }
  for (let index = 0; index < args.length; index += 2) {
    const key = args[index].replace(/^--/, '')
    if (key === 'param') parsed.params.push(args[index + 1])
    else parsed[key] = args[index + 1]
  }
  return parsed
}

function ownProcess(pidFile, script) {
  if (!existsSync(pidFile)) return undefined
  const pid = Number(readFileSync(pidFile, 'utf8'))
  try {
    return readFileSync(`/proc/${pid}/cmdline`, 'utf8').includes(script) ? pid : undefined
  } catch {
    return undefined
  }
}

const ownVite = () => ownProcess(PID_FILE, join(SCRIPTS, 'vite.verify.config.mjs'))
const ownLive = () => ownProcess(LIVE_PID_FILE, join(SCRIPTS, 'live-service.ts'))

async function stop(own) {
  const pid = own()
  if (!pid) return
  process.kill(-pid, 'SIGTERM')
  for (let wait = 0; wait < 100 && own(); wait += 1) await new Promise((done) => setTimeout(done, 100))
  if (own()) throw new Error(`pid ${pid} has not stopped`)
}

function tryListen(port) {
  return new Promise((done, fail) => {
    const server = createServer()
    server.unref()
    server.once('error', fail)
    server.listen(port, '127.0.0.1', () => {
      const assigned = server.address().port
      server.close(() => done(assigned))
    })
  })
}

async function pickPort(preferred) {
  try {
    return await tryListen(preferred)
  } catch (error) {
    if (error?.code !== 'EADDRINUSE') throw error
    return tryListen(0)
  }
}

function viteOrigin() {
  const port = existsSync(PORT_FILE) ? Number(readFileSync(PORT_FILE, 'utf8').trim()) : PREFERRED_PORT
  return `http://127.0.0.1:${port}`
}

async function up(args = []) {
  const running = ownVite()
  if (running) return console.log(`already up, pid ${running}, ${viteOrigin()}`)
  const { port: requested } = options(args)
  const port = requested ? Number(requested) : await pickPort(PREFERRED_PORT)
  const origin = `http://127.0.0.1:${port}`
  mkdirSync(RUN, { recursive: true })
  const log = openSync(LOG_FILE, 'a')
  const vite = spawn(
    process.execPath,
    [join(ROOT, 'node_modules/vite/bin/vite.js'), '--config', join(SCRIPTS, 'vite.verify.config.mjs')],
    {
      cwd: ROOT,
      detached: true,
      stdio: ['ignore', log, log],
      env: { ...process.env, VERIFY_VITE_CACHE: join(RUN, 'vite-cache'), VERIFY_PORT: String(port) },
    },
  )
  vite.unref()
  writeFileSync(PID_FILE, String(vite.pid))
  writeFileSync(PORT_FILE, String(port))

  for (let wait = 0; wait < 300 && ownVite(); wait += 1) {
    if (await fetch(`${origin}/`).catch(() => undefined)) break
    await new Promise((done) => setTimeout(done, 100))
  }

  const browser = await playwright.chromium.launch()
  try {
    const page = await browser.newPage()
    await page.addInitScript(([key]) => sessionStorage.setItem(key, 'worst'), [DEV_STORE_KEY])
    await page.goto(`${origin}/`, { timeout: 60_000 })
    await page.waitForSelector(SCREENS.digest.ready, { timeout: 60_000 })
  } catch (error) {
    console.error(`not ready: ${error.message.split('\n')[0]}`)
    console.error(readFileSync(LOG_FILE, 'utf8').slice(-2000))
    await browser.close()
    await down()
    process.exit(1)
  }
  await browser.close()
  console.log(`ready, pid ${vite.pid}, ${origin}`)
}

async function down() {
  await Promise.all([ownVite, ownLive].map(stop))
  rmSync(RUN, { recursive: true, force: true })
  console.log(`down. evidence kept in ${EVIDENCE}`)
}

async function live(args) {
  const { fresh, port: requested } = options(args)
  await stop(ownLive)
  rmSync(LIVE, { recursive: true, force: true })
  mkdirSync(LIVE, { recursive: true })
  const log = openSync(LIVE_LOG, 'a')
  const inRoot = { cwd: ROOT, stdio: ['ignore', log, log] }
  try {
    const livePort = requested
      ? Number(requested)
      : await tryListen(PREFERRED_LIVE_PORT).then(
          () => PREFERRED_LIVE_PORT,
          (error) => {
            if (error?.code === 'EADDRINUSE') return 0
            throw error
          },
        )
    execFileSync(
      process.execPath,
      [join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', join(LIVE, 'client')],
      inRoot,
    )
    const service = spawn(
      process.execPath,
      [
        '--import=tsx',
        join(SCRIPTS, 'live-service.ts'),
        LIVE,
        String(livePort),
        fresh === 'true' ? 'fresh' : 'signed-in',
      ],
      { ...inRoot, detached: true },
    )
    service.unref()
    writeFileSync(LIVE_PID_FILE, String(service.pid))
    for (let wait = 0; wait < 600 && ownLive() && !existsSync(join(LIVE, 'installation.json')); wait += 1)
      await new Promise((done) => setTimeout(done, 100))
    if (!ownLive()) throw new Error('the service stopped')
    if (!existsSync(join(LIVE, 'installation.json'))) throw new Error('the service did not finish seeding in 60s')

    const { page, close, installation: running } = await openLive()
    try {
      if (fresh === 'true') await page.getByLabel('Setup secret', { exact: true }).waitFor()
      else {
        await page.getByLabel('Password', { exact: true }).fill(running.password)
        await page.getByRole('button', { name: 'Sign in' }).click()
        await page.waitForSelector(SCREENS.digest.ready)
        await page.context().storageState({ path: SIGNED_IN })
      }
    } finally {
      await close()
    }
  } catch (error) {
    console.error(`not ready: ${error.message.split('\n')[0]}`)
    console.error(readFileSync(LIVE_LOG, 'utf8').slice(-2000))
    await stop(ownLive)
    process.exit(1)
  }
  console.log(`ready, pid ${ownLive()}, ${fresh === 'true' ? 'unclaimed' : 'signed in'}`)
  console.log(JSON.stringify(installation(), null, 2))
}

function rows([query]) {
  if (!query) throw new Error('usage: verify.mjs rows "SELECT ..."')
  if (!ownLive()) throw new Error('no live installation of ours. Run: verify.mjs live')
  console.log(JSON.stringify(stored(query), null, 2))
}

async function journey(args) {
  const { feature, tag = 'journeys' } = options(args)
  const run = (command, given, env) =>
    new Promise((done) => {
      const child = spawn(command, given, { cwd: ROOT, stdio: 'inherit', env: { ...process.env, ...env } })
      child.on('close', done)
    })
  const client = join(RUN, 'journey-client')
  if ((await run('pnpm', ['exec', 'vite', 'build', '--outDir', client])) !== 0)
    throw new Error('the client does not build')
  const captures = join(EVIDENCE, tag)
  const only = feature ? ['-g', `journey of (${feature.replaceAll(',', '|')}) `] : []
  process.exitCode = await run(
    'pnpm',
    [
      'exec',
      'playwright',
      'test',
      'tests/browser/journeys.spec.ts',
      '--workers',
      String(Math.min(3, AT_ONCE)),
      ...only,
    ],
    { JOURNEY_CAPTURES: captures, BROWSER_TEST_CLIENT: client },
  )
  console.log(`captures: ${captures}`)
}

async function starts(engine) {
  try {
    const browser = await playwright[engine].launch()
    await browser.close()
    return true
  } catch {
    return false
  }
}

async function doctor() {
  const checks = []
  const check = (name, ok, detail) => checks.push({ name, ok, detail })
  const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim()

  if (existsSync(PID_FILE) || !existsSync(LIVE)) {
    const pid = ownVite()
    const origin = viteOrigin()
    check('instance is ours', Boolean(pid), pid ? `pid ${pid}` : 'run: verify.mjs up')
    const entry = await fetch(`${origin}/main.tsx`).catch(() => undefined)
    check('serves this checkout', entry?.ok === true, origin)
    const api = await fetch(`${origin}/api/meta`).catch(() => undefined)
    const json = api?.headers.get('content-type')?.includes('json')
    check('cannot reach a real server', api !== undefined && !json, 'no proxy, so /api answers without JSON')
  }
  const memory = readFileSync('/proc/meminfo', 'utf8').match(/MemAvailable:\s+(\d+)/)
  const freeMb = memory ? Math.round(Number(memory[1]) / 1024) : 0
  check('memory for a browser', freeMb >= MIN_FREE_MB, `${freeMb}MB available`)

  if (existsSync(LIVE)) {
    const liveUrl = existsSync(join(LIVE, 'installation.json')) ? installation().url : undefined
    const answer = liveUrl ? await fetch(`${liveUrl}/api/auth/status`).catch(() => undefined) : undefined
    check('live installation is ours and answers', Boolean(ownLive()) && answer?.ok === true, liveUrl ?? 'not started')
  }

  const [chromium, webkit] = await Promise.all(['chromium', 'webkit'].map(starts))
  check('chromium starts', chromium, 'if not: pnpm exec playwright install --with-deps chromium')
  const dirty = git('status', '--short').split('\n').filter(Boolean).length
  console.log(
    `build   ${git('branch', '--show-current')} ${git('rev-parse', '--short', 'HEAD')}, ${dirty} changed files`,
  )
  if (!webkit) console.log('note    webkit does not start, so --browser webkit is unavailable')
  for (const { name, ok, detail } of checks) console.log(`${ok ? 'ok  ' : 'FAIL'}    ${name}: ${detail}`)
  if (checks.some(({ ok }) => !ok)) process.exit(1)
}

function probe() {
  const edge = document.documentElement.clientWidth
  const clipped = (element) => {
    for (let parent = element.parentElement; parent; parent = parent.parentElement) {
      const { overflowX } = getComputedStyle(parent)
      if (overflowX !== 'visible') return true
    }
    return false
  }
  const pastEdge = [...document.querySelectorAll('.x-page *')]
    .filter((element) => element.getBoundingClientRect().right > edge + 0.5 && !clipped(element))
    .filter((element) => !element.closest('.visually-hidden, .x-cell[data-phase="open"]'))
    .map((element) => `${element.tagName.toLowerCase()}.${element.getAttribute('class') ?? ''}`)

  const brokenWords = []
  const read =
    '.x-top, .x-ledger-row, .x-day-label, .x-t, .x-f, .x-card, .x-reader-title, .x-stories-note, .x-topic-head, .x-story-sentence, .x-story-coverage, .x-gate-column'
  for (const block of document.querySelectorAll(read)) {
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT)
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      for (const token of node.textContent.matchAll(/\S+/g)) {
        if (/[/.:@?=]/.test(token[0])) continue
        for (const word of token[0].matchAll(/[\p{Script=Latin}\d’']+/gu)) {
          if (word[0].length < 3 || word[0].length > 24) continue
          const start = token.index + word.index
          const range = document.createRange()
          range.setStart(node, start)
          range.setEnd(node, start + word[0].length)
          const lines = new Set([...range.getClientRects()].filter(({ width }) => width > 0).map(({ top }) => top))
          if (lines.size > 1) brokenWords.push(word[0])
        }
      }
    }
  }

  const top = document.querySelector('.x-top')
  let bar = null
  if (top) {
    const { left, width, height } = top.getBoundingClientRect()
    const search = top.querySelector('input')?.getBoundingClientRect()
    bar = { left, width, height, search: search ? [search.left, search.top, search.width] : null }
  }
  return {
    star: document.querySelector('.x-cell-gel')?.getBoundingClientRect().toJSON() ?? null,
    pageHeight: document.documentElement.scrollHeight,
    overflow: document.documentElement.scrollWidth - edge,
    pastEdge: [...new Set(pastEdge)].slice(0, 6),
    brokenWords: [...new Set(brokenWords)].slice(0, 6),
    cutOff: [...document.querySelectorAll('.x-attribution-feeds:has(> .x-also-in)')]
      .filter((feeds) => feeds.scrollWidth > feeds.clientWidth)
      .map((feeds) => feeds.textContent),
    bar,
  }
}

function textProbe() {
  const canvas = document.createElement('canvas')
  canvas.width = 1
  canvas.height = 1
  const pen = canvas.getContext('2d', { willReadFrequently: true })
  const rgba = (color) => {
    pen.clearRect(0, 0, 1, 1)
    pen.fillStyle = color
    pen.fillRect(0, 0, 1, 1)
    const [red, green, blue, alpha] = pen.getImageData(0, 0, 1, 1).data
    return [red, green, blue, alpha / 255]
  }
  const over = (top, under) => [...[0, 1, 2].map((at) => top[at] * top[3] + under[at] * (1 - top[3])), 1]
  const luminance = (color) => {
    const [red, green, blue] = color.slice(0, 3).map((channel) => {
      const share = channel / 255
      return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4
    })
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue
  }
  const lineage = (element) => {
    const found = []
    for (let at = element; at; at = at.parentElement) found.push(at)
    return found
  }
  const name = (element) => `${element.tagName.toLowerCase()}.${element.classList[0]?.slice(0, 24) ?? ''}`
  const dimmed = document.querySelector('.x-cell[data-phase="open"]') !== null
  const faint = new Map()
  const cut = new Set()
  const lines = []

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const words = node.textContent.trim()
    const element = node.parentElement
    if (
      !words ||
      element.closest('script, style, option, .visually-hidden, .sr-only, .x-cell, [aria-label="Dev data"]')
    )
      continue
    const parents = lineage(element)
    const styles = parents.map((parent) => getComputedStyle(parent))
    const opacity = styles.reduce((product, style) => product * Number(style.opacity), 1)
    if (styles[0].visibility !== 'visible' || opacity < 0.05) continue
    const range = document.createRange()
    range.selectNodeContents(node)
    const rects = [...range.getClientRects()].filter(({ width, height }) => width > 0 && height > 0)
    if (rects.length === 0) continue

    let ground = rgba('Canvas')
    for (const style of styles.toReversed()) ground = over(rgba(style.backgroundColor), ground)
    const ink = rgba(styles[0].color)
    const seen = over([ink[0], ink[1], ink[2], ink[3] * opacity], ground)
    const [light, dark] = [luminance(seen), luminance(ground)].sort((a, b) => b - a)
    const ratio = (light + 0.05) / (dark + 0.05)
    const size = Number.parseFloat(styles[0].fontSize)
    const large = size >= 24 || (size >= 18.66 && Number(styles[0].fontWeight) >= 700)
    if (!dimmed && ratio < (large ? 3 : 4.5) && !element.closest(':disabled, [aria-disabled="true"]')) {
      const where = name(element.closest('pre') ?? element)
      if (ratio < (faint.get(where)?.ratio ?? 21)) faint.set(where, { ratio, words: words.slice(0, 30) })
    }

    const clips = parents.filter((_, at) => /hidden|clip/.test(styles[at].overflowX + styles[at].overflowY))
    for (const clip of clips) {
      const style = getComputedStyle(clip)
      const box = clip.getBoundingClientRect()
      const signalled = style.textOverflow === 'ellipsis' || style.webkitLineClamp !== 'none'
      if (!signalled && rects.some(({ right, left }) => right > box.right + 1 || left < box.left - 1))
        cut.add(`${name(element)} "${words.slice(0, 30)}"`)
    }
    if (styles.some(({ position }) => position === 'fixed' || position === 'sticky')) continue
    const scrolls = parents.filter((_, at) =>
      /hidden|clip|auto|scroll/.test(styles[at].overflowX + styles[at].overflowY),
    )
    for (const rect of rects) {
      const inset = rect.height * 0.25
      const shown = { left: rect.left + 1, right: rect.right - 1, top: rect.top + inset, bottom: rect.bottom - inset }
      for (const box of scrolls.map((scroll) => scroll.getBoundingClientRect())) {
        shown.left = Math.max(shown.left, box.left)
        shown.right = Math.min(shown.right, box.right)
        shown.top = Math.max(shown.top, box.top)
        shown.bottom = Math.min(shown.bottom, box.bottom)
      }
      if (shown.right > shown.left && shown.bottom > shown.top) lines.push({ ...shown, node, words })
    }
  }

  const overlaps = new Set()
  lines.sort((a, b) => a.top - b.top)
  for (const [at, line] of lines.entries()) {
    for (let next = at + 1; next < lines.length && lines[next].top < line.bottom; next += 1) {
      const other = lines[next]
      if (other.node !== line.node && other.left < line.right && line.left < other.right)
        overlaps.add(`"${line.words.slice(0, 30)}" and "${other.words.slice(0, 30)}"`)
    }
  }
  return {
    faint: [...faint].map(([where, { ratio, words }]) => `${ratio.toFixed(2)}:1 on ${where} "${words}"`).slice(0, 6),
    cut: [...cut].slice(0, 6),
    overlaps: [...overlaps].slice(0, 6),
  }
}

function cellProbe() {
  const edge = { w: document.documentElement.clientWidth, h: window.innerHeight }
  const frosts = [...document.querySelectorAll('.x-cell-frost')]
  return [...document.querySelectorAll('.x-cell-arm')].flatMap((arm, index) => {
    const box = arm.getBoundingClientRect()
    const frost = frosts[index]?.getBoundingClientRect()
    const name = arm.getAttribute('aria-label')
    const found = []
    if (box.left < -0.5 || box.top < -0.5 || box.right > edge.w + 0.5 || box.bottom > edge.h + 0.5)
      found.push(`${name} past the screen edge`)
    if (arm.scrollWidth > arm.clientWidth || arm.scrollHeight > arm.clientHeight)
      found.push(`${name} overflows its arm`)
    const contentRight =
      box.right - Number.parseFloat(getComputedStyle(arm).paddingRight) * (box.width / arm.offsetWidth)
    for (const part of arm.querySelectorAll('*')) {
      const { right } = part.getBoundingClientRect()
      if (right > contentRight + 0.5) {
        found.push(`${name} spills past its arm: ${part.className}`)
        break
      }
    }
    if (
      frost &&
      (box.left < frost.left - 0.5 ||
        box.top < frost.top - 0.5 ||
        box.right > frost.right + 0.5 ||
        box.bottom > frost.bottom + 0.5)
    )
      found.push(`${name} off its gel`)
    return found
  })
}

function findingsOf(metrics, targetName, screen) {
  const found = []
  const at = `${targetName}/${screen}`
  if (metrics.overflow > 0) found.push(`${at}: scrolls sideways by ${metrics.overflow}px`)
  for (const element of metrics.pastEdge) found.push(`${at}: past the screen edge: ${element}`)
  for (const feeds of metrics.cutOff) found.push(`${at}: Feeds cut off: ${feeds}`)
  for (const word of metrics.brokenWords) found.push(`${at}: word broken across lines: ${word}`)
  if (metrics.stuck) found.push(`${at}: still loading after its reads failed`)
  for (const text of metrics.faint) found.push(`${at}: contrast ${text}`)
  for (const text of metrics.cut) found.push(`${at}: text cut off without an ellipsis: ${text}`)
  for (const pair of metrics.overlaps) found.push(`${at}: text overlaps: ${pair}`)
  for (const error of metrics.errors) found.push(`${at}: page error: ${error}`)
  for (const call of metrics.unanswered) found.push(`${at}: no answer for ${call}`)
  for (const arm of metrics.cell ?? []) found.push(`${at}: ${arm}`)
  return found
}

function barFindings(results, targetName) {
  const bars = SAME_BAR.filter((screen) => results[screen]?.bar).map((screen) => [screen, results[screen].bar])
  const [first] = bars
  if (!first) return []
  return bars
    .slice(1)
    .filter(([, bar]) => JSON.stringify(bar) !== JSON.stringify(first[1]))
    .map(
      ([screen, bar]) =>
        `${targetName}: top bar moves, ${first[0]} ${JSON.stringify(first[1])} against ${screen} ${JSON.stringify(bar)}`,
    )
}

const AT_ONCE = Math.max(1, Math.min(6, Math.floor(availableParallelism() / 2), Math.floor(freemem() / 2 ** 30)))
const waiting = []
let running = 0

async function inTurn(work) {
  if (running >= AT_ONCE) await new Promise((start) => waiting.push(start))
  else running += 1
  try {
    return await work()
  } finally {
    const next = waiting.shift()
    if (next) next()
    else running -= 1
  }
}

const SOFTWARE_WEBGL = ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
const CELL_SETTLES_MS = 1200
const READS_SETTLE_MS = 800

async function sweep(args) {
  const {
    tag = 'run',
    data = 'worst',
    screens,
    targets,
    browser: engine = 'chromium',
    rtl,
    cell,
    reads,
    hover,
    focus,
    css,
    params,
  } = options(args)
  if (reads && !READS.includes(reads)) throw new Error(`--reads takes ${READS.join(' or ')}`)
  if (reads) params.push(`${READS_PARAM}=${reads}`)
  if (!ownVite()) throw new Error('no instance of ours. Run: verify.mjs up')
  const origin = viteOrigin()
  const out = join(EVIDENCE, tag)
  const browser = await playwright[engine].launch(engine === 'chromium' ? { args: SOFTWARE_WEBGL } : {})
  const metrics = {}
  const byTarget = {}
  const query = params.length > 0 ? params.join('&') : ''

  const names = targets?.split(',') ?? Object.keys(TARGETS)
  const sweepTarget = async (targetName) => {
    const findings = []
    byTarget[targetName] = findings
    const target = TARGETS[targetName]
    const context = await browser.newContext({
      viewport: { width: target.width, height: target.height },
      deviceScaleFactor: target.scale ?? 1,
      colorScheme: target.scheme,
      hasTouch: target.phone ?? false,
      isMobile: target.phone ?? false,
      timezoneId: 'UTC',
    })
    await context.addInitScript(([key, chosen]) => sessionStorage.setItem(key, chosen), [DEV_STORE_KEY, data])
    await context.addInitScript(answerInstead, [ACCESS_PARAM, READS_PARAM])
    const page = await context.newPage()
    const errors = []
    const unanswered = []
    page.on('pageerror', (error) => errors.push(error.message))
    await page.route('**/api/**', (route) => {
      const url = new URL(route.request().url())
      unanswered.push(`${route.request().method()} ${url.pathname}`)
      return route.abort()
    })
    await page.route('**/api/items/0/image', (route) => route.fulfill({ status: 404 }))

    mkdirSync(join(out, targetName), { recursive: true })
    metrics[targetName] = {}
    for (const screen of screens?.split(',') ?? Object.keys(SCREENS)) {
      errors.length = 0
      unanswered.length = 0
      const { path, stored = {}, open, ready, needsData } = SCREENS[screen]
      if (needsData && data === 'empty') continue
      const joined = query ? `${path}${path.includes('?') ? '&' : '?'}${query}` : path
      await page.goto(`${origin}${SCRIPT_PAGE}`)
      await page.evaluate((choices) => {
        localStorage.clear()
        for (const [key, chosen] of Object.entries(choices)) localStorage.setItem(key, chosen)
      }, stored)
      await page.goto(`${origin}${open ? path : joined}`)
      if (open) {
        const href = await page.locator(open).first().getAttribute('href')
        await page.goto(`${origin}${href}${query ? `${href.includes('?') ? '&' : '?'}${query}` : ''}`)
      }
      if (reads) {
        await page.waitForSelector('main')
        await page.waitForTimeout(READS_SETTLE_MS)
      } else await page.waitForSelector(settledAt(data, screen, params) ?? ready)
      if (css) await page.addStyleTag({ content: css })
      await page.addStyleTag({ content: '[aria-label="Dev data"] { display: none !important; }' })
      if (rtl === 'true') await page.evaluate(() => document.documentElement.setAttribute('dir', 'rtl'))
      await page.evaluate(() => document.fonts.ready)
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((animation) => animation.timeline instanceof DocumentTimeline)
            .filter((animation) => animation.effect?.getTiming().iterations !== Number.POSITIVE_INFINITY)
            .map((animation) => animation.finished),
        ),
      )
      for (const [act, selector] of Object.entries({ hover, focus })) {
        const target = page
          .locator(selector ?? 'none')
          .filter({ visible: true })
          .first()
        if (selector && (await target.count()) > 0) await target[act]()
      }
      const opened = cell === 'open' && (await page.locator('.x-cell-star').count()) > 0
      if (opened) {
        await page.locator('.x-cell-star').click()
        await page.waitForSelector('.x-cell[data-phase="open"]')
        await page.waitForTimeout(CELL_SETTLES_MS)
      }
      await page.screenshot({ path: join(out, targetName, `${screen}.png`), animations: 'disabled' })
      const measured = {
        ...(await page.evaluate(probe)),
        ...(await page.evaluate(textProbe)),
        cell: opened ? await page.evaluate(cellProbe) : [],
        stuck: reads === 'failed' && (await page.locator('main .x-skeleton:visible').count()) > 0,
        errors: [...errors],
        unanswered: [...new Set(unanswered)],
      }
      const { pageHeight } = measured
      if (pageHeight > target.height && !opened)
        await page.screenshot({
          path: join(out, targetName, `${screen}.full.png`),
          fullPage: true,
          animations: 'disabled',
          clip: { x: 0, y: 0, width: target.width, height: Math.min(pageHeight, TALLEST_FULL_PX) },
        })
      metrics[targetName][screen] = measured
      findings.push(...findingsOf(measured, targetName, screen))
    }
    findings.push(...barFindings(metrics[targetName], targetName))
    await context.close()
  }
  await Promise.all(names.map((name) => inTurn(() => sweepTarget(name))))
  await browser.close()
  const findings = names.flatMap((name) => byTarget[name])
  writeFileSync(
    join(out, 'metrics.json'),
    JSON.stringify({ data, engine, query, rtl, cell, reads, hover, focus, css, metrics, findings }, null, 2),
  )
  console.log(`${tag}: ${names.length} targets, ${findings.length} findings. evidence: ${out}`)
  for (const finding of findings) console.log(`  ${finding}`)
  if (findings.length > 0) process.exitCode = 1
}

const STRAY_PIXELS = 20
const FEWER = ['--targets', 'd1440,d1025,p320']
const PASSES = {
  worst: [],
  typical: ['--data', 'typical', ...FEWER],
  empty: ['--data', 'empty', ...FEWER],
  loading: ['--reads', 'held', ...FEWER],
  failed: ['--reads', 'failed', ...FEWER],
  cell: ['--cell', 'open', ...FEWER],
}

async function pass(args) {
  const { tag = 'pass' } = options(args)
  await Promise.all(Object.entries(PASSES).map(([name, extra]) => sweep([...extra, ...args, '--tag', join(tag, name)])))
}

function pixelsApart([before, after, star, scale]) {
  const load = (source) =>
    new Promise((done, fail) => {
      const image = new Image()
      image.onload = () => done(image)
      image.onerror = fail
      image.src = source
    })
  return Promise.all([load(before), load(after)]).then((images) => {
    const width = Math.max(...images.map((image) => image.width))
    const height = Math.max(...images.map((image) => image.height))
    const [one, two] = images.map((image) => {
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const pen = canvas.getContext('2d', { willReadFrequently: true })
      pen.drawImage(image, 0, 0)
      return pen.getImageData(0, 0, width, height).data
    })
    let count = 0
    let [left, top, right, bottom] = [width, height, 0, 0]
    for (let at = 0; at < one.length; at += 4) {
      const apart = Math.max(...[0, 1, 2, 3].map((channel) => Math.abs(one[at + channel] - two[at + channel])))
      if (apart <= 8) continue
      const x = (at / 4) % width
      const y = Math.floor(at / 4 / width)
      const [cssX, cssY] = [x / scale, y / scale]
      if (star && cssX >= star.left && cssX <= star.right && cssY >= star.top && cssY <= star.bottom) continue
      count += 1
      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
    return { count, share: count / (width * height), box: [left, top, right, bottom] }
  })
}

async function compare(args) {
  const { tags } = options(args)
  const [before, after] = tags.split(',')
  const shots = (tag) =>
    readdirSync(join(EVIDENCE, tag), { recursive: true })
      .filter((file) => file.endsWith('.png'))
      .sort()
  const [old, now] = [shots(before), shots(after)]
  const data = (tag, file) => `data:image/png;base64,${readFileSync(join(EVIDENCE, tag, file), 'base64')}`
  const browser = await playwright.chromium.launch()
  const page = await browser.newPage()
  const findings = (tag) =>
    readdirSync(join(EVIDENCE, tag), { recursive: true })
      .filter((file) => file.endsWith('metrics.json'))
      .flatMap((file) =>
        JSON.parse(readFileSync(join(EVIDENCE, tag, file), 'utf8')).findings.map((found) => join(file, '..', found)),
      )
  const starIn = (file) => {
    const [screen, targetName, ...sweptIn] = file.split('/').toReversed()
    if (screen.endsWith('.full.png')) return null
    const run = JSON.parse(readFileSync(join(EVIDENCE, before, ...sweptIn.toReversed(), 'metrics.json'), 'utf8'))
    return run.cell ? null : run.metrics[targetName][screen.replace('.png', '')].star
  }
  const known = findings(before)
  const fresh = findings(after).filter((found) => !known.includes(found))
  const changed = []
  const shared = old.filter((file) => now.includes(file))
  for (const file of shared) {
    const pair = [data(before, file), data(after, file)]
    if (pair[0] === pair[1]) continue
    const scale = TARGETS[file.split('/').at(-2)].scale ?? 1
    const { count, share, box } = await page.evaluate(pixelsApart, [...pair, starIn(file), scale])
    if (count > STRAY_PIXELS) changed.push(`${file}: ${(share * 100).toFixed(2)}% of pixels, inside ${box.join(',')}`)
  }
  await browser.close()
  console.log(`${shared.length} captures in both, ${changed.length} changed`)
  for (const change of changed) console.log(`  ${change}`)
  console.log(`${fresh.length} findings in ${after} that ${before} does not have`)
  for (const found of fresh) console.log(`  ${found}`)
  if (fresh.length > 0) process.exitCode = 1
  for (const file of old.filter((shot) => !now.includes(shot))) console.log(`  only in ${before}: ${file}`)
  for (const file of now.filter((shot) => !old.includes(shot))) console.log(`  only in ${after}: ${file}`)
}

async function sheet(args) {
  const { tags, target = 'd1180', screens = 'digest,feeds,saved' } = options(args)
  const rows = tags.split(',')
  const columns = screens.split(',')
  const png = (tag, screen) => join(EVIDENCE, tag, target, `${screen}.png`)
  const digest = (file) => createHash('sha256').update(readFileSync(file)).digest('hex')
  for (const screen of columns)
    for (const tag of rows.slice(1))
      if (digest(png(rows[0], screen)) === digest(png(tag, screen)))
        console.log(
          `identical: ${rows[0]} and ${tag} on ${screen}. The change is not live, or does not reach this screen.`,
        )

  const html = join(EVIDENCE, 'sheet.html')
  const cell = (file) => `<img src="${pathToFileURL(file)}" style="width:100%;display:block">`
  const grid = rows
    .map(
      (tag) =>
        `<h2>${tag}</h2><div class="row">${columns.map((screen) => `<div>${cell(png(tag, screen))}</div>`).join('')}</div>`,
    )
    .join('')
  writeFileSync(
    html,
    `<!doctype html><style>body{margin:12px;font:600 16px sans-serif;background:#ddd}h2{margin:12px 0 6px;font-size:16px}
    .row{display:grid;grid-template-columns:repeat(${columns.length},1fr);gap:12px}</style>${grid}`,
  )
  const browser = await playwright.chromium.launch()
  const page = await browser.newPage({ viewport: { width: 640 * columns.length, height: 600 } })
  await page.goto(pathToFileURL(html).href)
  const file = join(EVIDENCE, `sheet-${rows.join('-')}-${target}.png`)
  await page.screenshot({ path: file, fullPage: true })
  await browser.close()
  rmSync(html)
  console.log(file)
}

async function titlesOf(...command) {
  const { stdout } = await promisify(execFile)('pnpm', ['exec', ...command], { cwd: ROOT, maxBuffer: 1 << 24 })
  return stdout.split('\n').map((line) => line.trim().replace(/ [›>] /g, ' '))
}

async function recipes() {
  const features = join(SCRIPTS, '../features')
  const [spec, unit] = await Promise.all([
    titlesOf('playwright', 'test', '--list'),
    titlesOf('vitest', 'list', '--project', 'client'),
  ])
  const suites = { spec, unit }
  let checked = 0
  const dead = []
  for (const file of readdirSync(features)) {
    const feature = file.replace('.md', '')
    if (
      feature !== 'README' &&
      !spec.some((title) => title.includes('journeys.spec.ts') && title.includes(` journey of ${feature} `))
    )
      dead.push(`${file}: tests/browser/journeys.spec.ts has no journey of ${feature}`)
    for (const [recipe, suite, rest] of readFileSync(join(features, file), 'utf8').matchAll(
      /`(spec|unit) (tests\/[^`]*)`/g,
    )) {
      checked += 1
      const [, paths, pattern = ''] = rest.match(/^(.*?)(?: -[gt] "(.*)")?$/)
      const named = paths.split(' ').map((path) => path.split('/').at(-1))
      for (const name of named)
        if (!suites[suite].some((title) => title.includes(name))) dead.push(`${file}: no tests in ${name}: ${recipe}`)
      const pool = suites[suite].filter((title) => named.some((name) => title.includes(name)))
      for (const part of pool.length > 0 ? pattern.split('|') : [])
        if (!pool.some((title) => new RegExp(part).test(title))) dead.push(`${file}: no test matches "${part}"`)
    }
  }
  console.log(`${checked} recipes, ${dead.length} findings`)
  for (const finding of dead) console.log(`  ${finding}`)
  if (checked === 0 || dead.length > 0) process.exitCode = 1
}

const [command, ...args] = process.argv.slice(2)
const commands = { up, live, rows, journey, down, doctor, sweep, pass, sheet, compare, recipes }
if (!commands[command]) {
  console.error(
    'usage: verify.mjs up | live | rows | journey | doctor | sweep | pass | sheet | compare | recipes | down',
  )
  process.exit(2)
}
await commands[command](args)
