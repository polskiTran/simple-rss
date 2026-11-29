import { createContext, use } from 'react'
import type { SubscriptionSummary } from '../../shared/api.js'
import type { Rhythm } from '../../shared/rhythm.js'

interface Subscriptions {
  readonly list: readonly SubscriptionSummary[] | undefined
  readonly rhythms: ReadonlyMap<number, Rhythm> | undefined
}

export const SubscriptionsContext = createContext<Subscriptions>({ list: undefined, rhythms: undefined })

export function useRhythmOf() {
  const { rhythms } = use(SubscriptionsContext)
  return (feedId: number): Rhythm => rhythms?.get(feedId) ?? 'inactive'
}
