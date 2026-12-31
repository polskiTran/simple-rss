import { sql } from 'drizzle-orm'
import { systemClock, type Clock } from '../clock.js'
import type { DrizzleDatabase } from './database.js'

export interface Migration {
  readonly version: number
  readonly name: string
  readonly sql: string
}

export const migrations: readonly Migration[] = [
  {
    version: 1,
    name: 'installation-foundation',
    sql: `
      CREATE TABLE installation_settings (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        timezone   TEXT    NOT NULL,
        created_at TEXT    NOT NULL,
        updated_at TEXT    NOT NULL
      );

      CREATE TABLE write_probe (
        id         INTEGER PRIMARY KEY CHECK (id = 1),
        checked_at TEXT    NOT NULL
      );
    `,
  },
  {
    version: 2,
    name: 'owner-authentication',
    sql: `
      CREATE TABLE owner_auth (
        id            INTEGER PRIMARY KEY CHECK (id = 1),
        password_hash TEXT    NOT NULL,
        claimed_at    TEXT    NOT NULL,
        updated_at    TEXT    NOT NULL
      );

      CREATE TABLE sessions (
        token_hash   TEXT PRIMARY KEY,
        created_at   TEXT NOT NULL,
        last_seen_at TEXT NOT NULL,
        expires_at   TEXT NOT NULL
      );

      CREATE INDEX sessions_expires_at ON sessions (expires_at);
    `,
  },
  {
    version: 3,
    name: 'feeds-subscriptions-and-items',
    sql: `
      CREATE TABLE feeds (
        id           INTEGER PRIMARY KEY,
        entered_url  TEXT NOT NULL UNIQUE,
        resolved_url TEXT NOT NULL UNIQUE,
        title        TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 512),
        domain       TEXT NOT NULL,
        created_at   TEXT NOT NULL,
        updated_at   TEXT NOT NULL
      );

      CREATE TABLE feed_url_aliases (
        url     TEXT PRIMARY KEY,
        feed_id INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE
      );
      CREATE INDEX feed_url_aliases_feed_id ON feed_url_aliases (feed_id);

      CREATE TABLE subscriptions (
        feed_id                  INTEGER PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,
        polling_interval_minutes INTEGER NOT NULL DEFAULT 120
          CHECK (polling_interval_minutes IN (30, 60, 120, 360, 720, 1440)),
        created_at               TEXT NOT NULL
      );

      CREATE TABLE feed_items (
        id               INTEGER PRIMARY KEY,
        feed_id          INTEGER NOT NULL REFERENCES feeds(id) ON DELETE CASCADE,
        dedupe_key       TEXT NOT NULL,
        identity_kind    TEXT NOT NULL CHECK (identity_kind IN ('guid', 'link', 'content')),
        title            TEXT,
        link             TEXT,
        published_at     TEXT,
        image_url        TEXT,
        summary          TEXT,
        first_seen_at    TEXT NOT NULL,
        last_observed_at TEXT NOT NULL,
        UNIQUE (feed_id, dedupe_key)
      );

      CREATE INDEX feed_items_chronology
        ON feed_items (published_at DESC, first_seen_at DESC);
      CREATE INDEX feed_items_last_observed
        ON feed_items (last_observed_at);

      CREATE TABLE library_items (
        feed_item_id INTEGER PRIMARY KEY REFERENCES feed_items(id) ON DELETE CASCADE,
        saved_at     TEXT NOT NULL
      );
    `,
  },
  {
    version: 4,
    name: 'polling-schedule',
    sql: `
      ALTER TABLE feeds ADD COLUMN etag TEXT;
      ALTER TABLE feeds ADD COLUMN last_modified TEXT;

      ALTER TABLE subscriptions ADD COLUMN next_poll_at TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z';
      ALTER TABLE subscriptions ADD COLUMN last_polled_at TEXT;
      UPDATE subscriptions SET next_poll_at = created_at;

      CREATE INDEX subscriptions_next_poll_at ON subscriptions (next_poll_at);
    `,
  },
  {
    version: 5,
    name: 'feed-availability',
    sql: `
      ALTER TABLE subscriptions ADD COLUMN last_success_at TEXT;
      ALTER TABLE subscriptions ADD COLUMN last_failure_at TEXT;
      ALTER TABLE subscriptions ADD COLUMN consecutive_failures INTEGER NOT NULL DEFAULT 0
        CHECK (consecutive_failures >= 0);

      ALTER TABLE subscriptions ADD COLUMN last_failure_category TEXT
        CHECK (last_failure_category IN
          ('unreachable', 'timeout', 'too_large', 'unsupported_content', 'http_error', 'invalid_feed'));
    `,
  },
  {
    version: 6,
    name: 'feed-item-search',
    sql: `
      CREATE VIRTUAL TABLE feed_item_search USING fts5(
        item_title,
        summary,
        feed_title,
        tokenize = 'unicode61 remove_diacritics 2'
      );

      CREATE TRIGGER feed_item_search_after_insert AFTER INSERT ON feed_items BEGIN
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, (SELECT title FROM feeds WHERE id = new.feed_id));
      END;

      CREATE TRIGGER feed_item_search_after_update AFTER UPDATE ON feed_items
      WHEN old.title IS NOT new.title OR old.summary IS NOT new.summary BEGIN
        DELETE FROM feed_item_search WHERE rowid = old.id;
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, (SELECT title FROM feeds WHERE id = new.feed_id));
      END;

      CREATE TRIGGER feed_item_search_after_delete AFTER DELETE ON feed_items BEGIN
        DELETE FROM feed_item_search WHERE rowid = old.id;
      END;

      CREATE TRIGGER feed_item_search_after_feed_rename AFTER UPDATE OF title ON feeds
      WHEN old.title IS NOT new.title BEGIN
        UPDATE feed_item_search SET feed_title = new.title
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = new.id);
      END;

      INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
      SELECT feed_items.id, feed_items.title, feed_items.summary, feeds.title
      FROM feed_items JOIN feeds ON feeds.id = feed_items.feed_id;
    `,
  },
  {
    version: 7,
    name: 'user-auth-rename',
    sql: `
      ALTER TABLE owner_auth RENAME TO user_auth;
    `,
  },
  {
    version: 8,
    name: 'feed-home-page-url',
    sql: `
      ALTER TABLE feeds ADD COLUMN home_page_url TEXT;
    `,
  },
  {
    version: 9,
    name: 'refetch-feeds-for-home-page',
    sql: `
      UPDATE feeds SET etag = NULL, last_modified = NULL;
    `,
  },
  {
    version: 10,
    name: 'subscription-custom-title',
    sql: `
      ALTER TABLE subscriptions ADD COLUMN custom_title TEXT
        CHECK (custom_title IS NULL OR length(custom_title) BETWEEN 1 AND 512);
    `,
  },
  {
    version: 11,
    name: 'feed-description',
    sql: `
      ALTER TABLE feeds ADD COLUMN description TEXT
        CHECK (description IS NULL OR length(description) BETWEEN 1 AND 1024);

      -- Dropping the validators makes the next poll unconditional, so existing
      -- Feeds report their description without waiting for the document to change.
      UPDATE feeds SET etag = NULL, last_modified = NULL;
    `,
  },
  {
    version: 12,
    name: 'search-follows-custom-title',
    sql: `
      -- The index stores the effective title per Feed Item: every write path
      -- resolves coalesce(custom_title, feeds.title) at write time.
      DROP TRIGGER feed_item_search_after_insert;
      CREATE TRIGGER feed_item_search_after_insert AFTER INSERT ON feed_items BEGIN
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, coalesce(
          (SELECT custom_title FROM subscriptions WHERE feed_id = new.feed_id),
          (SELECT title FROM feeds WHERE id = new.feed_id)));
      END;

      DROP TRIGGER feed_item_search_after_update;
      CREATE TRIGGER feed_item_search_after_update AFTER UPDATE ON feed_items
      WHEN old.title IS NOT new.title OR old.summary IS NOT new.summary BEGIN
        DELETE FROM feed_item_search WHERE rowid = old.id;
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, coalesce(
          (SELECT custom_title FROM subscriptions WHERE feed_id = new.feed_id),
          (SELECT title FROM feeds WHERE id = new.feed_id)));
      END;

      -- A publisher rename reaches the index only while no Custom Title covers it.
      DROP TRIGGER feed_item_search_after_feed_rename;
      CREATE TRIGGER feed_item_search_after_feed_rename AFTER UPDATE OF title ON feeds
      WHEN old.title IS NOT new.title AND NOT EXISTS (
        SELECT 1 FROM subscriptions WHERE feed_id = new.id AND custom_title IS NOT NULL
      ) BEGIN
        UPDATE feed_item_search SET feed_title = new.title
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = new.id);
      END;

      CREATE TRIGGER feed_item_search_after_custom_title_change
      AFTER UPDATE OF custom_title ON subscriptions
      WHEN old.custom_title IS NOT new.custom_title BEGIN
        UPDATE feed_item_search
        SET feed_title = coalesce(new.custom_title, (SELECT title FROM feeds WHERE id = new.feed_id))
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = new.feed_id);
      END;

      -- Unsubscribing takes the Custom Title with it; retained Library items
      -- fall back to matching on the reported title.
      CREATE TRIGGER feed_item_search_after_unsubscribe AFTER DELETE ON subscriptions
      WHEN old.custom_title IS NOT NULL BEGIN
        UPDATE feed_item_search
        SET feed_title = (SELECT title FROM feeds WHERE id = old.feed_id)
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = old.feed_id);
      END;

      UPDATE feed_item_search
      SET feed_title = (
        SELECT subscriptions.custom_title
        FROM feed_items JOIN subscriptions ON subscriptions.feed_id = feed_items.feed_id
        WHERE feed_items.id = feed_item_search.rowid
      )
      WHERE rowid IN (
        SELECT feed_items.id
        FROM feed_items JOIN subscriptions ON subscriptions.feed_id = feed_items.feed_id
        WHERE subscriptions.custom_title IS NOT NULL
      );
    `,
  },
  {
    version: 13,
    name: 'subscription-custom-description',
    sql: `
      ALTER TABLE subscriptions ADD COLUMN custom_description TEXT
        CHECK (custom_description IS NULL OR length(custom_description) BETWEEN 1 AND 1024);
    `,
  },
  {
    version: 14,
    name: 'feed-content',
    sql: `
      ALTER TABLE feed_items ADD COLUMN feed_content_markdown TEXT;
      ALTER TABLE feed_items ADD COLUMN feed_content_truncated INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 15,
    name: 'subscription-reading-source',
    sql: `
      ALTER TABLE subscriptions ADD COLUMN reading_source TEXT NOT NULL DEFAULT 'original-webpage'
        CHECK (reading_source IN ('original-webpage', 'feed-content'));
    `,
  },
  {
    version: 16,
    name: 'stored-chronology',
    sql: `
      -- The chronology as a fact about the Feed Item: its publication time, unless
      -- missing or more than a day past its first sighting, then first-seen.
      -- Nothing in it reads the clock, so it is indexed and never moves.
      ALTER TABLE feed_items ADD COLUMN chronology_at TEXT NOT NULL GENERATED ALWAYS AS (
        CASE
          WHEN published_at IS NOT NULL
            AND published_at <= strftime('%Y-%m-%dT%H:%M:%fZ', first_seen_at, '+1 day')
          THEN published_at
          ELSE first_seen_at
        END
      ) VIRTUAL;
      DROP INDEX feed_items_chronology;
      CREATE INDEX feed_items_chronology ON feed_items (chronology_at DESC, id DESC);
      CREATE INDEX feed_items_feed_chronology ON feed_items (feed_id, chronology_at DESC, id DESC);
    `,
  },
  {
    version: 17,
    name: 'drop-subscription-last-failure-at',
    sql: `
      -- Written on every failure and never read: Feed Availability is the
      -- failure run and its category, and lastCheckedAt already dates a failure.
      ALTER TABLE subscriptions DROP COLUMN last_failure_at;
    `,
  },
  {
    version: 18,
    name: 'feed-item-discussion',
    sql: `
      -- The page a Feed declares the item is discussed on; filled by the next poll.
      ALTER TABLE feed_items ADD COLUMN discussion_url TEXT;
    `,
  },
  {
    version: 19,
    name: 'release-date-chronology',
    sql: `
      -- A publication time of exactly midnight UTC is a Release Date: the Feed
      -- named only the day. Placing it at noon UTC keeps it on that day in any
      -- installation timezone within eleven hours of UTC.
      DROP INDEX feed_items_chronology;
      DROP INDEX feed_items_feed_chronology;
      ALTER TABLE feed_items DROP COLUMN chronology_at;
      ALTER TABLE feed_items ADD COLUMN chronology_at TEXT NOT NULL GENERATED ALWAYS AS (
        CASE
          WHEN published_at IS NULL THEN first_seen_at
          WHEN substr(published_at, 11) = 'T00:00:00.000Z' THEN
            CASE
              WHEN substr(published_at, 1, 10) || 'T12:00:00.000Z' <= strftime('%Y-%m-%dT%H:%M:%fZ', first_seen_at, '+1 day')
              THEN substr(published_at, 1, 10) || 'T12:00:00.000Z'
              ELSE first_seen_at
            END
          WHEN published_at <= strftime('%Y-%m-%dT%H:%M:%fZ', first_seen_at, '+1 day') THEN published_at
          ELSE first_seen_at
        END
      ) VIRTUAL;
      CREATE INDEX feed_items_chronology ON feed_items (chronology_at DESC, id DESC);
      CREATE INDEX feed_items_feed_chronology ON feed_items (feed_id, chronology_at DESC, id DESC);
    `,
  },
  {
    version: 20,
    name: 'subscription-availability-checks',
    sql: `
      CREATE TABLE subscriptions_checked (
        feed_id                  INTEGER PRIMARY KEY REFERENCES feeds(id) ON DELETE CASCADE,
        polling_interval_minutes INTEGER NOT NULL DEFAULT 120
          CHECK (polling_interval_minutes IN (30, 60, 120, 360, 720, 1440)),
        created_at               TEXT NOT NULL,
        next_poll_at             TEXT NOT NULL DEFAULT '1970-01-01T00:00:00.000Z',
        last_polled_at           TEXT,
        last_success_at          TEXT,
        consecutive_failures     INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
        last_failure_category    TEXT
          CHECK (last_failure_category IN
            ('unreachable', 'timeout', 'too_large', 'unsupported_content', 'http_error', 'invalid_feed')),
        custom_title             TEXT
          CHECK (custom_title IS NULL OR length(custom_title) BETWEEN 1 AND 512),
        custom_description       TEXT
          CHECK (custom_description IS NULL OR length(custom_description) BETWEEN 1 AND 1024),
        reading_source           TEXT NOT NULL DEFAULT 'original-webpage'
          CHECK (reading_source IN ('original-webpage', 'feed-content')),
        CHECK (consecutive_failures = 0 OR (last_failure_category IS NOT NULL AND last_polled_at IS NOT NULL)),
        CHECK (last_success_at IS NULL OR last_polled_at IS NOT NULL)
      );

      INSERT INTO subscriptions_checked (
        feed_id, polling_interval_minutes, created_at, next_poll_at, last_polled_at, last_success_at,
        consecutive_failures, last_failure_category, custom_title, custom_description, reading_source
      )
      SELECT
        feed_id, polling_interval_minutes, created_at, next_poll_at, polled_at, last_success_at,
        CASE WHEN run_is_complete THEN consecutive_failures ELSE 0 END,
        CASE WHEN run_is_complete THEN last_failure_category END,
        custom_title, custom_description, reading_source
      FROM (
        SELECT *,
          coalesce(last_polled_at, last_success_at) AS polled_at,
          consecutive_failures = 0
            OR (last_failure_category IS NOT NULL AND coalesce(last_polled_at, last_success_at) IS NOT NULL)
            AS run_is_complete
        FROM subscriptions
      );

      DROP TRIGGER feed_item_search_after_insert;
      DROP TRIGGER feed_item_search_after_update;
      DROP TRIGGER feed_item_search_after_feed_rename;
      DROP TABLE subscriptions;
      ALTER TABLE subscriptions_checked RENAME TO subscriptions;
      CREATE INDEX subscriptions_next_poll_at ON subscriptions (next_poll_at);

      CREATE TRIGGER feed_item_search_after_insert AFTER INSERT ON feed_items BEGIN
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, coalesce(
          (SELECT custom_title FROM subscriptions WHERE feed_id = new.feed_id),
          (SELECT title FROM feeds WHERE id = new.feed_id)));
      END;

      CREATE TRIGGER feed_item_search_after_update AFTER UPDATE ON feed_items
      WHEN old.title IS NOT new.title OR old.summary IS NOT new.summary BEGIN
        DELETE FROM feed_item_search WHERE rowid = old.id;
        INSERT INTO feed_item_search (rowid, item_title, summary, feed_title)
        VALUES (new.id, new.title, new.summary, coalesce(
          (SELECT custom_title FROM subscriptions WHERE feed_id = new.feed_id),
          (SELECT title FROM feeds WHERE id = new.feed_id)));
      END;

      CREATE TRIGGER feed_item_search_after_feed_rename AFTER UPDATE OF title ON feeds
      WHEN old.title IS NOT new.title AND NOT EXISTS (
        SELECT 1 FROM subscriptions WHERE feed_id = new.id AND custom_title IS NOT NULL
      ) BEGIN
        UPDATE feed_item_search SET feed_title = new.title
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = new.id);
      END;

      CREATE TRIGGER feed_item_search_after_custom_title_change
      AFTER UPDATE OF custom_title ON subscriptions
      WHEN old.custom_title IS NOT new.custom_title BEGIN
        UPDATE feed_item_search
        SET feed_title = coalesce(new.custom_title, (SELECT title FROM feeds WHERE id = new.feed_id))
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = new.feed_id);
      END;

      CREATE TRIGGER feed_item_search_after_unsubscribe AFTER DELETE ON subscriptions
      WHEN old.custom_title IS NOT NULL BEGIN
        UPDATE feed_item_search
        SET feed_title = (SELECT title FROM feeds WHERE id = old.feed_id)
        WHERE rowid IN (SELECT id FROM feed_items WHERE feed_id = old.feed_id);
      END;
    `,
  },
  {
    version: 21,
    name: 'summary-repeats-feed-content',
    sql: `
      ALTER TABLE feed_items ADD COLUMN summary_repeats_feed_content INTEGER
        CHECK (summary_repeats_feed_content IN (0, 1));
    `,
  },
  {
    version: 22,
    name: 'unjudged-summary-index',
    sql: `
      CREATE INDEX feed_items_unjudged_summary
        ON feed_items (id)
        WHERE summary_repeats_feed_content IS NULL;
    `,
  },
  {
    version: 23,
    name: 'model-access',
    sql: `
      CREATE TABLE model_access (
        id             INTEGER PRIMARY KEY CHECK (id = 1),
        key            TEXT NOT NULL,
        model          TEXT NOT NULL,
        gist_effort    TEXT,
        sorting_effort TEXT
      );
    `,
  },
  {
    version: 24,
    name: 'gists',
    sql: `
      CREATE TABLE gists (
        feed_item_id INTEGER PRIMARY KEY REFERENCES feed_items (id) ON DELETE CASCADE,
        outcome      TEXT NOT NULL CHECK (outcome IN ('written', 'none', 'failed')),
        text         TEXT,
        attempted_at TEXT NOT NULL,
        CHECK ((outcome = 'written') = (text IS NOT NULL))
      );
    `,
  },
  {
    version: 25,
    name: 'stories',
    sql: `
      CREATE TABLE topics (
        id   INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL COLLATE NOCASE UNIQUE CHECK (name <> '')
      );

      CREATE TABLE stories (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        topic_id INTEGER NOT NULL REFERENCES topics (id) ON DELETE CASCADE,
        sentence TEXT
      );

      CREATE INDEX stories_topic_id ON stories (topic_id);

      CREATE TABLE story_placements (
        feed_item_id INTEGER PRIMARY KEY REFERENCES feed_items (id) ON DELETE CASCADE,
        story_id     INTEGER NOT NULL REFERENCES stories (id) ON DELETE CASCADE
      );

      CREATE INDEX story_placements_story_id ON story_placements (story_id);

      CREATE TABLE story_sorting (
        id                 INTEGER PRIMARY KEY CHECK (id = 1),
        opened_at          TEXT,
        sent_at            TEXT,
        arranged_at        TEXT,
        held_until         TEXT,
        sort_failure       TEXT CHECK (sort_failure IN ('no-answer', 'unusable-answer')),
        account_failure    TEXT
          CHECK (account_failure IN ('key-refused', 'out-of-credits', 'model-unavailable')),
        account_held_until TEXT,
        CHECK ((sent_at IS NULL) = (arranged_at IS NULL)),
        CHECK ((account_failure IS NULL) = (account_held_until IS NULL))
      );
    `,
  },
  {
    version: 26,
    name: 'unified-stories',
    sql: `
      ALTER TABLE topics ADD COLUMN briefing TEXT;

      ALTER TABLE story_sorting ADD COLUMN overview TEXT;

      ALTER TABLE installation_settings ADD COLUMN stories_priorities TEXT
        CHECK (stories_priorities IS NULL OR length(stories_priorities) BETWEEN 1 AND 1000);

      CREATE TABLE developing_stories (
        id       INTEGER PRIMARY KEY AUTOINCREMENT,
        position INTEGER NOT NULL,
        sentence TEXT    NOT NULL CHECK (sentence <> '')
      );

      CREATE TABLE developing_story_items (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        developing_story_id INTEGER NOT NULL REFERENCES developing_stories (id) ON DELETE CASCADE,
        feed_item_id        INTEGER NOT NULL REFERENCES feed_items (id) ON DELETE CASCADE,
        UNIQUE (developing_story_id, feed_item_id)
      );

      CREATE INDEX developing_story_items_feed_item_id ON developing_story_items (feed_item_id);

      CREATE TABLE story_standouts (
        feed_item_id INTEGER PRIMARY KEY REFERENCES feed_items (id) ON DELETE CASCADE,
        position     INTEGER NOT NULL,
        note         TEXT    NOT NULL CHECK (note <> '')
      );

      UPDATE model_access
      SET sorting_effort = 'max'
      WHERE model = 'deepseek/deepseek-v4.1-flash-1214' AND sorting_effort = 'low';
    `,
  },
]

const MIGRATION_TABLE = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    applied_at TEXT    NOT NULL
  );
`

export function appliedVersions(db: DrizzleDatabase): number[] {
  db.run(sql.raw(MIGRATION_TABLE))
  const rows = db.all<{ version: number }>(sql`SELECT version FROM schema_migrations ORDER BY version`)
  return rows.map((row) => row.version)
}

export function applyMigrations(
  db: DrizzleDatabase,
  clock: Clock = systemClock,
  pending: readonly Migration[] = migrations,
): number[] {
  const recorded = appliedVersions(db)
  const newest = recorded.at(-1) ?? 0
  const known = pending.at(-1)?.version ?? 0
  if (newest > known) {
    throw new Error(
      `database is at schema version ${newest}, newer than this release's ${known}; run the release that migrated it or restore a backup`,
    )
  }

  const already = new Set(recorded)
  const applied: number[] = []
  const driver = db.$client
  const record = driver.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)')
  const apply = driver.transaction((migration: Migration) => {
    driver.exec(migration.sql)
    record.run(migration.version, migration.name, clock.now().toISOString())
  })

  for (const migration of pending) {
    if (already.has(migration.version)) continue
    apply(migration)
    applied.push(migration.version)
  }

  return applied
}
