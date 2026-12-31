import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { runCli } from '../../../src/server/cli.js'
import { createLogger, type LogRecord } from '../../../src/server/logger.js'
import { arranging, completion, openRouterError } from '../../support/fake-openrouter.js'
import { databasePathOf, type TestService } from '../../support/service-harness.js'
import { MODEL_ACCESS_PATH, startStories, STORIES_KEY, titled } from '../../support/stories.js'
import type { FixtureResponse } from '../../support/upstream-fixtures.js'

async function tryIt(service: TestService) {
  const lines: string[] = []
  const logs: LogRecord[] = []
  const code = await runCli(['stories:try'], {
    config: service.config,
    clock: service.clock,
    retrieval: service.retrieval,
    out: (line) => void lines.push(line),
    logger: createLogger({ level: 'debug', sink: (record) => void logs.push(record) }),
  })
  return { code, printed: lines.join('\n'), logs }
}

function everyRow(service: TestService) {
  const tables = service.database.$client
    .prepare<[], { name: string }>(`SELECT name FROM sqlite_schema WHERE type = 'table' ORDER BY name`)
    .all()
  return tables.map(({ name }) => [name, service.database.$client.prepare(`SELECT * FROM "${name}"`).all()])
}

function charged(answer: FixtureResponse, usage: unknown): FixtureResponse {
  return { ...answer, body: JSON.stringify({ ...JSON.parse(String(answer.body)), usage }) }
}

describe('stories:try', () => {
  it('prints the arrangement and its cost beside a running server, and changes no row', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', titled(['Report', 'Alone', 'Left\u001b[31m out']))
    await subscribe('gazette', titled(['Reply']))
    const arrange = arranging({ Rivers: [['Report', 'Reply']], Maths: [['Alone']] }, 'Both cover the flood.', {
      overview: 'Flooding led the day.',
      standouts: [{ title: 'Alone', note: 'A thorough solo note.' }],
    })
    openRouter
      .answers(charged(completion('{"gist":"Argues."}'), { cost: 0.001 }))
      .sorts((asked) => charged(arrange(asked), { cost: 0.01, cost_details: { upstream_inference_cost: 0.05 } }))
    const before = everyRow(service)

    const { code, printed } = await tryIt(service)

    expect(code).toBe(0)
    for (const line of [
      'Overview\n  Flooding led the day.',
      'Developing (1)\n  "Both cover the flood."',
      'Standouts (1)\n  - Alone [journal]\n      A thorough solo note.',
      'Rivers (2)',
      '"Both cover the flood."',
      '- Reply [gazette]',
      'Argues.',
      'Maths (1)',
    ]) {
      expect(printed).toContain(line)
    }
    expect(printed).toContain('Not yet sorted (1)\n  - Left')
    expect(printed).not.toContain('\u001b')
    expect(printed).toContain('Cost: $0.0640 for 5 requests')
    expect(everyRow(service)).toEqual(before)
  })

  it('leaves a closed database byte for byte the same', async () => {
    const { service, subscribe } = await startStories()
    await subscribe('journal', titled(['Report']))
    await service.stop()
    const before = readFileSync(databasePathOf(service))

    expect((await tryIt(service)).code).toBe(0)

    expect(readFileSync(databasePathOf(service)).equals(before)).toBe(true)
  })

  it('sorts whatever the timing rule, the pause or an earlier failure says', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', titled(['Report']))
    await service.wakeStories()
    openRouter.sorts(openRouterError(402, 'No credits'))
    expect((await tryIt(service)).code).toBe(1)
    service.database.$client.exec(
      `UPDATE story_sorting SET opened_at = NULL, account_failure = 'out-of-credits', account_held_until = '2099'`,
    )
    openRouter.sorts(arranging({ Maths: [['Report']] }))

    const { code, printed } = await tryIt(service)

    expect(code).toBe(0)
    expect(printed).toContain('Maths (1)')
  })

  it.each([
    ['no-answer', openRouterError(500, 'Down'), '$0.0000'],
    ['out-of-credits', openRouterError(402, 'No credits'), '$0.0000'],
    ['unusable-answer', charged(completion('{', 'length'), { cost: 0.02 }), '$0.0200'],
  ])('says when sorting failed with %s, and what that cost', async (failure, answer, cost) => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', titled(['Report']))
    openRouter.sorts(answer)

    const { code, printed } = await tryIt(service)

    expect(code).toBe(1)
    expect(printed).toBe(`Nothing was sorted: ${failure}.\nCost: ${cost} for 2 requests`)
  })

  it('says when there is nothing to sort', async () => {
    const { service } = await startStories()
    expect(await tryIt(service)).toMatchObject({
      code: 0,
      printed: 'Nothing in the last 36 hours.\nCost: $0.0000 for 0 requests',
    })
  })

  it('refuses without a key, and sends nothing', async () => {
    const { service, user, subscribe } = await startStories()
    await subscribe('journal', titled(['Report']))
    await user.delete(MODEL_ACCESS_PATH)
    const sent = service.upstream.requests.length

    expect(await tryIt(service)).toMatchObject({
      code: 1,
      printed: 'No OpenRouter key is set. Add one in Settings first.',
    })
    expect(service.upstream.requests).toHaveLength(sent)
  })

  it.each([
    ['older', 'DELETE FROM schema_migrations WHERE version = 26', 25],
    ['newer', `INSERT INTO schema_migrations VALUES (999, 'later', '')`, 999],
  ])('refuses a database at an %s schema version, and migrates nothing', async (_, change, version) => {
    const { service } = await startStories()
    service.database.$client.exec(change)
    const before = everyRow(service)

    const { code, printed } = await tryIt(service)

    expect(code).toBe(1)
    expect(printed).toBe(`The database is at schema version ${version}, and stories:try needs this release's 26`)
    expect(everyRow(service)).toEqual(before)
  })

  it('refuses where there is no database, and creates none', async () => {
    const { service } = await startStories()
    const config = { ...service.config, databasePath: `${service.dataDir}/missing.db` }
    const lines: string[] = []

    const code = await runCli(['stories:try'], { config, clock: service.clock, out: (line) => void lines.push(line) })

    expect(code).toBe(1)
    expect(lines).toEqual([`The database could not be read: there is no database at ${config.databasePath}`])
    expect(existsSync(config.databasePath)).toBe(false)
  })

  it('logs no title, Topic name or key', async () => {
    const { service, openRouter, subscribe } = await startStories()
    await subscribe('journal', titled(['Secret-title']))
    openRouter.sorts(arranging({ 'Secret-topic': [['Secret-title']] }))

    const { logs } = await tryIt(service)

    expect(JSON.stringify(logs)).toContain('stories.sorted')
    for (const secret of ['Secret-title', 'Secret-topic', STORIES_KEY])
      expect(JSON.stringify(logs)).not.toContain(secret)
  })
})
