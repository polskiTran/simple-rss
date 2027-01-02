import { ApiError } from './api.js'

export function timezoneFailure(cause: unknown): string {
  if (!(cause instanceof ApiError)) return 'Can’t reach simple. Check your connection and try again.'
  return cause.code === 'unknown_timezone' ? 'Unrecognized timezone.' : 'Couldn’t save timezone. Try again.'
}

export function timezoneOptions(current: string): string[] {
  const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
  return known.includes(current) ? [...known] : [current, ...known]
}
