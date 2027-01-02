import { randomBytes } from 'node:crypto'
import type { BriefingPart, Stories, StoryEntry } from '../../shared/api.js'
import type { Clock } from '../clock.js'
import { IMAGE_URL_KEY_BYTES } from '../images/image-url-signature.js'
import type { Logger } from '../logger.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import { InstallationSettingsStore } from '../persistence/installation-settings.js'
import { ReaderExtractor } from '../reader/reader-extractor.js'
import type { Retrieval } from '../upstream/retrieval.js'
import { chargedFor } from './openrouter.js'
import { createStories } from './stories.js'

export interface StoriesTrialOptions {
  readonly disposableCopy: DrizzleDatabase
  readonly clock: Clock
  readonly logger: Logger
  readonly retrieval: Retrieval
}

export interface StoriesTrial {
  readonly succeeded: boolean
  readonly report: string
}

type Arranged = Extract<Stories, { kind: 'arranged' }>

export async function tryStories(options: StoriesTrialOptions): Promise<StoriesTrial> {
  const { disposableCopy: db, clock, logger } = options
  const charges = new Charges(options.retrieval)
  const extractor = new ReaderExtractor({ clock, imageSigningKey: randomBytes(IMAGE_URL_KEY_BYTES), logger })
  try {
    const { modelAccess, stories, storiesLoop } = createStories({
      db,
      clock,
      settings: new InstallationSettingsStore(db),
      retrieval: charges.retrieval,
      extractor,
      logger,
      nudges: false,
    })
    if (!modelAccess.held()) return { succeeded: false, report: 'No OpenRouter key is set. Add one in Settings first.' }

    storiesLoop.modelAccessSaved()
    const outcome = await storiesLoop.sortNow()
    const cost = `Cost: $${charges.total.toFixed(4)} for ${charges.requests} requests`
    if (outcome === 'nothing-to-sort') return { succeeded: true, report: `Nothing in the last 36 hours.\n${cost}` }

    const arranged = stories.read()
    if (outcome !== 'sorted' || arranged.kind !== 'arranged') {
      const failure = arranged.kind === 'arranged' ? arranged.failure?.reason : undefined
      return { succeeded: false, report: `Nothing was sorted: ${failure ?? outcome}.\n${cost}` }
    }
    return { succeeded: true, report: `${printed(arranged)}\n\n${cost}` }
  } finally {
    await extractor.close()
  }
}

class Charges {
  readonly retrieval: Retrieval
  total = 0
  requests = 0

  constructor(retrieval: Retrieval) {
    this.retrieval = {
      retrieve: (request) => retrieval.retrieve(request),
      retrieveBytes: async (request) => {
        const answer = await retrieval.retrieveBytes(request)
        if (request.operation === 'model') {
          this.requests += 1
          if (answer.ok) this.total += chargedFor(answer.bytes)
        }
        return answer
      },
    }
  }
}

function printed({ model, overview, developing, standouts, topics, notYetSorted }: Arranged): string {
  const sections: (readonly string[])[] = [[`Sorted by ${model}`]]
  if (overview !== null) sections.push(['Overview', `  ${overview}`])
  if (developing.length > 0) {
    sections.push([
      `Developing (${developing.length})`,
      ...developing.flatMap(({ sentence, entries }) => [
        `  "${sentence}"`,
        ...entries.map(({ title, feedTitle }) => `    - ${title} [${feedTitle}]`),
      ]),
    ])
  }
  if (standouts.length > 0) {
    sections.push([
      `Standouts (${standouts.length})`,
      ...standouts.flatMap(({ entry: { title, feedTitle }, note }) => [`  - ${title} [${feedTitle}]`, `      ${note}`]),
    ])
  }
  for (const { name, briefing, stories } of topics) {
    const count = stories.reduce((sum, { entries }) => sum + entries.length, 0)
    const lines = stories.flatMap(({ sentence, entries }) => [
      ...(entries.length > 1 ? [`  Story: ${entries.length} entries`] : []),
      ...(sentence === null ? [] : [`  "${sentence}"`]),
      ...entries.flatMap(printedEntry),
    ])
    sections.push([`${name} (${count})`, ...(briefing.length > 0 ? [`  ${renderedBriefing(briefing)}`] : []), ...lines])
  }
  if (notYetSorted.length > 0) {
    sections.push([`Not yet sorted (${notYetSorted.length})`, ...notYetSorted.flatMap(printedEntry)])
  }
  return sections.map((lines) => lines.map(withoutControlCharacters).join('\n')).join('\n\n')
}

function renderedBriefing(parts: readonly BriefingPart[]): string {
  return parts.map((part) => (part.kind === 'text' ? part.text : `[${part.feedTitle}]`)).join('')
}

function printedEntry({ title, feedTitle, gist }: StoryEntry): string[] {
  return [`  - ${title} [${feedTitle}]`, ...(gist === null ? [] : [`      ${gist}`])]
}

function withoutControlCharacters(line: string): string {
  return line.replace(/\p{Cc}+/gu, ' ')
}
