import type { SearchScope } from '../shared/api.js'

export const SEARCH_SCOPE_COPY = {
  everywhere: { prompt: 'Search your reading', place: 'your reading', label: 'Everywhere' },
  saved: { prompt: 'Search your saves', place: 'your saves', label: 'Saved' },
  subscriptions: { prompt: 'Search your Feeds', place: 'your Feeds', label: 'Feeds' },
  feed: { prompt: 'Search this Feed', place: 'this Feed', label: 'This Feed' },
} as const satisfies Record<SearchScope['kind'], { prompt: string; place: string; label: string }>
