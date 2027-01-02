import type { SearchScope } from '../shared/api.js'

export const SEARCH_SCOPE_COPY = {
  everywhere: { prompt: 'Search', place: undefined },
  saved: { prompt: 'Search Library', place: 'Library' },
  subscriptions: { prompt: 'Search Feeds', place: 'Feeds' },
  feed: { prompt: 'Search this feed', place: 'this feed' },
} as const satisfies Record<SearchScope['kind'], { prompt: string; place: string | undefined }>
