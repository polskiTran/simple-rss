import { eq, sql } from 'drizzle-orm'
import type { DrizzleDatabase } from './database.js'
import { installationSettings } from './schema.js'

const SINGLETON_ID = 1

export interface InstallationSettings {
  readonly timezone: string
  readonly createdAt: string
  readonly updatedAt: string
}

export class InstallationSettingsStore {
  readonly #db: DrizzleDatabase

  constructor(db: DrizzleDatabase) {
    this.#db = db
  }

  read(): InstallationSettings | undefined {
    const [row] = this.#db
      .select({
        timezone: installationSettings.timezone,
        createdAt: installationSettings.createdAt,
        updatedAt: installationSettings.updatedAt,
      })
      .from(installationSettings)
      .where(eq(installationSettings.id, SINGLETON_ID))
      .limit(1)
      .all()

    return row
  }

  effectiveTimezone(): string {
    return this.read()?.timezone ?? 'UTC'
  }

  storiesPriorities(): string | null {
    const [row] = this.#db
      .select({ storiesPriorities: installationSettings.storiesPriorities })
      .from(installationSettings)
      .where(eq(installationSettings.id, SINGLETON_ID))
      .limit(1)
      .all()
    return row?.storiesPriorities ?? null
  }

  setTimezone(timezone: string, now: Date): boolean {
    if (!isResolvableTimezone(timezone)) return false
    const at = now.toISOString()

    this.#db
      .insert(installationSettings)
      .values({ id: SINGLETON_ID, timezone, createdAt: at, updatedAt: at })
      .onConflictDoUpdate({
        target: installationSettings.id,
        set: { timezone: sql`excluded.timezone`, updatedAt: sql`excluded.updated_at` },
      })
      .run()
    return true
  }

  setStoriesPriorities(priorities: string | null, now: Date): string | null {
    const at = now.toISOString()
    const timezone = this.effectiveTimezone()

    this.#db
      .insert(installationSettings)
      .values({ id: SINGLETON_ID, timezone, storiesPriorities: priorities, createdAt: at, updatedAt: at })
      .onConflictDoUpdate({
        target: installationSettings.id,
        set: { storiesPriorities: sql`excluded.stories_priorities`, updatedAt: sql`excluded.updated_at` },
      })
      .run()
    return priorities
  }
}

function isResolvableTimezone(timezone: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone })
    return true
  } catch {
    return false
  }
}
