import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_MODEL } from '../../../../src/shared/api.js'
import { SETUP_SECRET, USER_PASSWORD } from '../../../../tests/support/boot-service.js'
import { OPENROUTER_KEY, startInstallation } from '../../../../tests/support/installation-service.js'

const [folder, port, start] = process.argv.slice(2)
if (!folder || !port) throw new Error('usage: live-service.ts <folder> <port> [fresh]')

const dataDir = join(folder, 'data')
mkdirSync(dataDir, { recursive: true })
const {
  stop,
  sortStories,
  stored: _stored,
  ...addresses
} = await startInstallation({
  dataDir,
  clientDir: join(folder, 'client'),
  port: Number(port),
})
for (const signal of ['SIGTERM', 'SIGINT'] as const) process.once(signal, () => void stop().then(() => process.exit(0)))

if (start !== 'fresh') {
  let cookie = ''
  const send = async (method: string, path: string, body: unknown) => {
    const answer = await fetch(`${addresses.url}${path}`, {
      method,
      headers: { 'content-type': 'application/json', origin: addresses.url, cookie },
      body: JSON.stringify(body),
    })
    if (!answer.ok) throw new Error(`${method} ${path}: ${answer.status} ${await answer.text()}`)
    return answer
  }
  const claimed = await send('POST', '/api/auth/setup', { setupSecret: SETUP_SECRET, password: USER_PASSWORD })
  cookie = claimed.headers
    .getSetCookie()
    .map((set) => set.split(';')[0])
    .join('; ')
  await send('PUT', '/api/settings/model-access', { key: OPENROUTER_KEY, model: DEFAULT_MODEL })
  const { feedUrl, brokenArticleFeedUrl, longFeedUrl, ledgerFeedUrl, almanacFeedUrl, storiesFeedUrls } = addresses
  for (const url of [feedUrl, brokenArticleFeedUrl, longFeedUrl, ledgerFeedUrl, almanacFeedUrl, ...storiesFeedUrls])
    await send('POST', '/api/subscriptions', { url })
  await sortStories({ Rivers: [['Valley note 1', 'Harbour note 1'], ['Valley note 2']], Ships: [['Harbour note 2']] })
}

writeFileSync(
  join(folder, 'installation.json'),
  JSON.stringify(
    { ...addresses, password: USER_PASSWORD, setupSecret: SETUP_SECRET, openRouterKey: OPENROUTER_KEY },
    null,
    2,
  ),
)
