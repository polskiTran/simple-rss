import {
  MAX_FEED_SIZE_MIB,
  type ApiErrorCode,
  type FeedAvailability,
  type FeedAvailabilityCategory,
  type PollingIntervalMinutes,
  utcDayKey,
} from '../shared/api.js'
import { hasOwn } from '../shared/record.js'
import { ApiError } from './api.js'
import { shortDate } from './day-names.js'

const AVAILABILITY_COPY = {
  unreachable: 'Unreachable',
  timeout: 'Timed out',
  too_large: `Exceeds ${MAX_FEED_SIZE_MIB} MiB limit`,
  unsupported_content: 'No longer returns a feed',
  http_error: 'Returned an error',
  invalid_feed: 'Invalid XML',
} satisfies Readonly<Record<FeedAvailabilityCategory, string>>

export const NOT_AN_ADDRESS = 'Enter a site or feed URL, like lowtechmagazine.com.'

const SUBSCRIPTION_FAILURE_COPY = {
  duplicate_subscription: 'Already subscribed.',
  invalid_feed_url: NOT_AN_ADDRESS,
  feed_too_large: `Feed exceeds ${MAX_FEED_SIZE_MIB} MiB.`,
  unsupported_feed: 'Not an RSS or Atom feed.',
  malformed_feed: 'Malformed XML.',
  feed_timeout: 'Feed timed out.',
  feed_body_timeout: 'Feed took too long to download.',
  feed_unreachable: 'Feed couldn’t be reached.',
} as const satisfies Partial<Record<ApiErrorCode, string>>

const UNANSWERED_COPY = {
  feed_unreachable: 'couldn’t be reached.',
  feed_timeout: 'timed out.',
  feed_body_timeout: 'took too long to download.',
} as const satisfies Partial<Record<ApiErrorCode, string>>

export function addFailure(cause: unknown, host: string) {
  const timedOut = cause instanceof DOMException && cause.name === 'TimeoutError'
  if (!(cause instanceof ApiError) && !timedOut) {
    return { reason: 'Can’t reach simple.', retry: true }
  }
  const code = cause instanceof ApiError ? cause.code : 'feed_timeout'
  if (code === 'invalid_feed_url' || code === 'duplicate_subscription') {
    return { reason: SUBSCRIPTION_FAILURE_COPY[code], retry: false }
  }
  const reason = hasOwn(UNANSWERED_COPY, code)
    ? `${host} ${UNANSWERED_COPY[code]}`
    : hasOwn(SUBSCRIPTION_FAILURE_COPY, code)
      ? SUBSCRIPTION_FAILURE_COPY[code]
      : 'Couldn’t add that feed.'
  return { reason, retry: true }
}

export function retryFailure(cause: unknown): string {
  if (!(cause instanceof ApiError)) return 'Still unavailable.'
  if (cause.code === 'refresh_rate_limited') return 'Checked a moment ago. Try again shortly.'

  const code = cause.code
  const reason = hasOwn(SUBSCRIPTION_FAILURE_COPY, code) ? SUBSCRIPTION_FAILURE_COPY[code] : undefined
  return reason ? `Still unavailable. ${reason}` : 'Still unavailable.'
}

export function unavailableNote(availability: Extract<FeedAvailability, { state: 'unavailable' }>): string {
  const reason = AVAILABILITY_COPY[availability.category]
  const { lastSuccessDate, lastCheckedAt } = availability
  const lastSuccess = lastSuccessDate
    ? `Last reached ${shortDate(lastSuccessDate, utcDayKey(Date.parse(lastCheckedAt)))}.`
    : 'Never reached.'

  return `${reason}. ${lastSuccess}`
}

export function feedAddressOf(line: string): string | undefined {
  const address = line.trim()
  if (/^https?:\/\/\S+$/i.test(address)) return address
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(address)) return `https://${address}`
  return undefined
}

export const INTERVALS = {
  30: '30 minutes',
  60: '1 hour',
  120: '2 hours',
  360: '6 hours',
  720: '12 hours',
  1440: '1 day',
} as const satisfies Readonly<Record<PollingIntervalMinutes, string>>
