import type { Clock } from '../clock.js'
import type { Logger } from '../logger.js'
import type { DrizzleDatabase } from '../persistence/database.js'
import type { InstallationSettingsStore } from '../persistence/installation-settings.js'
import type { ReaderExtractor } from '../reader/reader-extractor.js'
import type { Retrieval } from '../upstream/retrieval.js'
import { GistMaterials } from './gist-material.js'
import { Gists } from './gists.js'
import { ModelAccessService } from './model-access.js'
import { Sorting } from './sorting.js'
import { SortingState } from './sorting-state.js'
import { StoriesLoop, type StoriesLoopLimits } from './stories-loop.js'
import { StoriesService } from './stories-service.js'

export interface StoriesOptions extends StoriesLoopLimits {
  readonly db: DrizzleDatabase
  readonly clock: Clock
  readonly settings: InstallationSettingsStore
  readonly retrieval: Retrieval
  readonly extractor: Pick<ReaderExtractor, 'extract'>
  readonly logger: Logger
}

export function createStories({ db, clock, settings, retrieval, extractor, logger, ...limits }: StoriesOptions) {
  const modelAccess = new ModelAccessService({ db, retrieval })
  const state = new SortingState(db)
  const materials = new GistMaterials({ retrieval, extractor })
  const gists = new Gists({ db, clock, retrieval, modelAccess, materials, logger })
  const sorting = new Sorting({ db, clock, settings, retrieval, modelAccess, state, logger })
  return {
    modelAccess,
    stories: new StoriesService({ db, clock, settings, modelAccess, state }),
    storiesLoop: new StoriesLoop({ gists, sorting, state, modelAccess, clock, logger, ...limits }),
  }
}
