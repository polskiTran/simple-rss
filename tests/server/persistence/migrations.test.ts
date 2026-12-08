import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { MAX_FEED_DESCRIPTION_LENGTH, MAX_FEED_TITLE_LENGTH } from '../../../src/shared/api.js'
import { systemClock } from '../../../src/server/clock.js'
import { openDatabase } from '../../../src/server/persistence/database.js'
import { applyMigrations, appliedVersions, migrations } from '../../../src/server/persistence/migrations.js'
import { ManualClock } from '../../support/manual-clock.js'
import { makeTempDataDir } from '../../support/temp-dir.js'

async function openFreshDatabase() {
  const dataDir = await makeTempDataDir()
  return openDatabase(join(dataDir, 'simple-rss.db'))
}

describe('migrations', () => {
  it('declares strictly increasing, unique versions starting at 1', () => {
    const versions = migrations.map((migration) => migration.version)

    expect(versions).toEqual(versions.map((_, index) => index + 1))
  })

  it('applies every declared migration to a fresh database', async () => {
    const db = await openFreshDatabase()

    const applied = applyMigrations(db)

    expect(applied).toEqual(migrations.map((migration) => migration.version))
    expect(appliedVersions(db)).toEqual(migrations.map((migration) => migration.version))
    db.$client.close()
  })

  it('survives a reopen of the same file, which is what container replacement does', async () => {
    const dataDir = await makeTempDataDir()
    const path = join(dataDir, 'simple-rss.db')
    const first = openDatabase(path)
    applyMigrations(first)
    first.$client.close()

    const second = openDatabase(path)
    const applied = applyMigrations(second)

    expect(applied).toEqual([])
    expect(appliedVersions(second)).toEqual(migrations.map((migration) => migration.version))
    second.$client.close()
  })

  it('records when each migration was applied, from the injected clock', async () => {
    const db = await openFreshDatabase()
    applyMigrations(db, new ManualClock('2026-08-08T09:00:00.000Z'))

    const rows = db.$client
      .prepare('SELECT version, name, applied_at FROM schema_migrations ORDER BY version')
      .all() as Array<{
      version: number
      name: string
      applied_at: string
    }>

    expect(rows).toHaveLength(migrations.length)
    for (const row of rows) {
      expect(row.name).not.toBe('')
      expect(row.applied_at).toBe('2026-08-08T09:00:00.000Z')
    }
    db.$client.close()
  })

  it('rolls the whole migration back when its statements fail', async () => {
    const db = await openFreshDatabase()

    expect(() =>
      applyMigrations(db, systemClock, [
        { version: 1, name: 'creates-then-fails', sql: 'CREATE TABLE half_done (id INTEGER); SELECT bad_function();' },
      ]),
    ).toThrow()

    const table = db.$client.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'half_done'").get()
    expect(table).toBeUndefined()
    expect(appliedVersions(db)).toEqual([])
    db.$client.close()
  })

  it('refuses a second installation_settings row', async () => {
    const db = await openFreshDatabase()
    applyMigrations(db)

    expect(() =>
      db.$client
        .prepare('INSERT INTO installation_settings (id, timezone, created_at, updated_at) VALUES (?, ?, ?, ?)')
        .run(2, 'UTC', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z'),
    ).toThrow()
    db.$client.close()
  })

  it('holds a Feed title and description to the bounds the contract states, and refuses one past them', async () => {
    const db = await openFreshDatabase()
    applyMigrations(db)
    const insertFeed = db.$client.prepare(
      `INSERT INTO feeds (id, entered_url, resolved_url, title, description, domain, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'bounds.example', '2026-01-01', '2026-01-01')`,
    )
    const feed = (id: number, title: string, description: string) =>
      insertFeed.run(id, `https://bounds.example/${id}`, `https://bounds.example/${id}`, title, description)
    const subscribe = db.$client.prepare(
      'INSERT INTO subscriptions (feed_id, custom_title, custom_description, created_at) VALUES (?, ?, ?, ?)',
    )
    const longestTitle = 't'.repeat(MAX_FEED_TITLE_LENGTH)
    const longestDescription = 'd'.repeat(MAX_FEED_DESCRIPTION_LENGTH)

    feed(1, longestTitle, longestDescription)
    subscribe.run(1, longestTitle, longestDescription, '2026-01-01')

    expect(() => feed(2, `${longestTitle}t`, longestDescription)).toThrow(/CHECK constraint/)
    expect(() => feed(3, longestTitle, `${longestDescription}d`)).toThrow(/CHECK constraint/)
    feed(4, longestTitle, longestDescription)
    expect(() => subscribe.run(4, `${longestTitle}t`, null, '2026-01-01')).toThrow(/CHECK constraint/)
    expect(() => subscribe.run(4, null, `${longestDescription}d`, '2026-01-01')).toThrow(/CHECK constraint/)
    db.$client.close()
  })

  it('makes a second User unrepresentable rather than merely refused', async () => {
    const db = await openFreshDatabase()
    applyMigrations(db)
    const insert = db.$client.prepare(
      'INSERT INTO user_auth (id, password_hash, claimed_at, updated_at) VALUES (?, ?, ?, ?)',
    )

    insert.run(1, '$argon2id$first', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')

    expect(() => insert.run(2, '$argon2id$second', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')).toThrow()
    db.$client.close()
  })

  it('leaves a Feed recorded before the home page column ready to fill it in on the next poll', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 8),
    )
    db.$client
      .prepare(`INSERT INTO feeds (entered_url, resolved_url, title, domain, etag, last_modified, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .run(
        'https://journal.example/feed',
        'https://journal.example/feed',
        'Field Notes',
        'journal.example',
        '"v1"',
        'Fri, 08 Aug 2026 07:00:00 GMT',
        '2026-01-01T00:00:00.000Z',
        '2026-01-01T00:00:00.000Z',
      )

    const applied = applyMigrations(db)

    expect(applied).toEqual(migrations.filter((migration) => migration.version >= 8).map(({ version }) => version))
    expect(db.$client.prepare('SELECT domain, home_page_url, etag, last_modified FROM feeds').get()).toEqual({
      domain: 'journal.example',
      home_page_url: null,
      etag: null,
      last_modified: null,
    })
    db.$client.close()
  })

  it('gives every existing Subscription the Original webpage default without inspecting its Feed Content', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 15),
    )
    db.$client
      .prepare(`INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
        VALUES (1, 'https://short.example/feed', 'https://short.example/feed', 'Short', 'short.example', '2026-01-01', '2026-01-01'),
               (2, 'https://image.example/feed', 'https://image.example/feed', 'Image', 'image.example', '2026-01-01', '2026-01-01')`)
      .run()
    db.$client
      .prepare(`INSERT INTO subscriptions (feed_id, created_at) VALUES (1, '2026-01-01'), (2, '2026-01-01')`)
      .run()
    db.$client
      .prepare(`INSERT INTO feed_items
        (feed_id, dedupe_key, identity_kind, feed_content_markdown, feed_content_truncated, first_seen_at, last_observed_at)
        VALUES (1, 'short', 'guid', 'Read more', 1, '2026-01-01', '2026-01-01'),
               (2, 'image', 'guid', '![drawing](https://image.example/drawing.png)', 0, '2026-01-01', '2026-01-01')`)
      .run()

    expect(applyMigrations(db)).toContain(15)
    expect(db.$client.prepare('SELECT reading_source FROM subscriptions ORDER BY feed_id').all()).toEqual([
      { reading_source: 'original-webpage' },
      { reading_source: 'original-webpage' },
    ])
    db.$client.close()
  })

  it('places Feed Items stored before the chronology column by their own first sighting, not the clock', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 16),
    )
    db.$client
      .prepare(`INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
        VALUES (1, 'https://journal.example/feed', 'https://journal.example/feed', 'Field Notes', 'journal.example', '2026-01-01', '2026-01-01')`)
      .run()
    db.$client
      .prepare(`INSERT INTO feed_items (feed_id, dedupe_key, identity_kind, published_at, first_seen_at, last_observed_at)
        VALUES (1, 'drift', 'guid', '2026-08-09T09:00:00.000Z', '2026-08-08T09:00:00.000Z', '2026-08-08T09:00:00.000Z'),
               (1, 'scheduled', 'guid', '2026-08-09T09:00:00.001Z', '2026-08-08T09:00:00.000Z', '2026-08-08T09:00:00.000Z'),
               (1, 'undated', 'guid', NULL, '2026-08-08T09:00:00.000Z', '2026-08-08T09:00:00.000Z')`)
      .run()

    applyMigrations(db)

    expect(db.$client.prepare('SELECT dedupe_key, chronology_at FROM feed_items ORDER BY id').all()).toEqual([
      { dedupe_key: 'drift', chronology_at: '2026-08-09T09:00:00.000Z' },
      { dedupe_key: 'scheduled', chronology_at: '2026-08-08T09:00:00.000Z' },
      { dedupe_key: 'undated', chronology_at: '2026-08-08T09:00:00.000Z' },
    ])
    db.$client.close()
  })

  it('moves stored Feed Items dated only by their day to noon UTC on that day', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 19),
    )
    db.$client
      .prepare(`INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
        VALUES (1, 'https://journal.example/feed', 'https://journal.example/feed', 'Field Notes', 'journal.example', '2026-01-01', '2026-01-01')`)
      .run()
    db.$client
      .prepare(`INSERT INTO feed_items (feed_id, dedupe_key, identity_kind, published_at, first_seen_at, last_observed_at)
        VALUES (1, 'release-date', 'guid', '2026-10-27T00:00:00.000Z', '2026-10-28T00:49:12.918Z', '2026-10-28T00:49:12.918Z'),
               (1, 'timed', 'guid', '2026-10-27T17:08:00.000Z', '2026-10-28T00:49:12.918Z', '2026-10-28T00:49:12.918Z')`)
      .run()

    applyMigrations(db)

    expect(db.$client.prepare('SELECT dedupe_key, chronology_at FROM feed_items ORDER BY id').all()).toEqual([
      { dedupe_key: 'release-date', chronology_at: '2026-10-27T12:00:00.000Z' },
      { dedupe_key: 'timed', chronology_at: '2026-10-27T17:08:00.000Z' },
    ])
    db.$client.close()
  })

  it('refuses Feed Availability that no poll could have recorded', async () => {
    const db = await openFreshDatabase()
    applyMigrations(db)
    db.$client
      .prepare(`INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
        VALUES (1, 'https://journal.example/feed', 'https://journal.example/feed', 'Field Notes', 'journal.example', '2026-01-01', '2026-01-01')`)
      .run()
    const subscribe = db.$client.prepare(
      `INSERT INTO subscriptions (feed_id, created_at, last_polled_at, last_success_at, consecutive_failures, last_failure_category)
       VALUES (1, '2026-01-01', ?, ?, ?, ?)`,
    )

    expect(() => subscribe.run('2026-08-08', null, 3, null)).toThrow(/CHECK constraint/)
    expect(() => subscribe.run(null, null, 3, 'timeout')).toThrow(/CHECK constraint/)
    expect(() => subscribe.run(null, '2026-08-08', 0, null)).toThrow(/CHECK constraint/)
    subscribe.run('2026-08-08', null, 3, 'timeout')
    expect(() =>
      db.$client.prepare('UPDATE subscriptions SET last_failure_category = NULL WHERE feed_id = 1').run(),
    ).toThrow(/CHECK constraint/)
    db.$client.close()
  })

  it('repairs Feed Availability that older releases could store, keeping every Subscription', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 20),
    )
    const feed = db.$client.prepare(
      `INSERT INTO feeds (id, entered_url, resolved_url, title, domain, created_at, updated_at)
       VALUES (?, ?, ?, 'Field Notes', 'journal.example', '2026-01-01', '2026-01-01')`,
    )
    const subscribe = db.$client.prepare(
      `INSERT INTO subscriptions (feed_id, created_at, custom_title, last_polled_at, last_success_at, consecutive_failures, last_failure_category)
       VALUES (?, '2026-01-01', ?, ?, ?, ?, ?)`,
    )
    const rows: Array<[number, string | null, string | null, string | null, number, string | null]> = [
      [1, 'Kept', '2026-08-08', '2026-08-07', 2, 'timeout'],
      [2, null, '2026-08-08', null, 3, null],
      [3, null, null, null, 3, 'http_error'],
      [4, null, null, '2026-08-07', 0, null],
      [5, null, null, '2026-08-07', 4, 'timeout'],
    ]
    for (const [feedId, ...row] of rows) {
      feed.run(feedId, `https://journal.example/${feedId}`, `https://journal.example/${feedId}`)
      subscribe.run(feedId, ...row)
    }

    expect(
      applyMigrations(
        db,
        systemClock,
        migrations.filter((migration) => migration.version <= 20),
      ),
    ).toEqual([20])

    expect(
      db.$client
        .prepare(`SELECT feed_id AS feedId, custom_title AS customTitle, last_polled_at AS lastPolledAt,
          last_success_at AS lastSuccessAt, consecutive_failures AS consecutiveFailures,
          last_failure_category AS category FROM subscriptions ORDER BY feed_id`)
        .all(),
    ).toEqual([
      {
        feedId: 1,
        customTitle: 'Kept',
        lastPolledAt: '2026-08-08',
        lastSuccessAt: '2026-08-07',
        consecutiveFailures: 2,
        category: 'timeout',
      },
      {
        feedId: 2,
        customTitle: null,
        lastPolledAt: '2026-08-08',
        lastSuccessAt: null,
        consecutiveFailures: 0,
        category: null,
      },
      { feedId: 3, customTitle: null, lastPolledAt: null, lastSuccessAt: null, consecutiveFailures: 0, category: null },
      {
        feedId: 4,
        customTitle: null,
        lastPolledAt: '2026-08-07',
        lastSuccessAt: '2026-08-07',
        consecutiveFailures: 0,
        category: null,
      },
      {
        feedId: 5,
        customTitle: null,
        lastPolledAt: '2026-08-07',
        lastSuccessAt: '2026-08-07',
        consecutiveFailures: 4,
        category: 'timeout',
      },
    ])
    db.$client.close()
  })

  it('carries an already-claimed volume through the rename to user_auth', async () => {
    const db = await openFreshDatabase()
    applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version < 7),
    )
    db.$client
      .prepare('INSERT INTO owner_auth (id, password_hash, claimed_at, updated_at) VALUES (?, ?, ?, ?)')
      .run(1, '$argon2id$claimed-before-the-rename', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')

    const applied = applyMigrations(
      db,
      systemClock,
      migrations.filter((migration) => migration.version <= 7),
    )

    expect(applied).toEqual([7])
    const row = db.$client.prepare('SELECT password_hash, claimed_at FROM user_auth').get() as {
      password_hash: string
      claimed_at: string
    }
    expect(row.password_hash).toBe('$argon2id$claimed-before-the-rename')
    expect(row.claimed_at).toBe('2026-01-01T00:00:00.000Z')
    expect(db.$client.pragma('table_list(owner_auth)')).toEqual([])
    db.$client.close()
  })
})
