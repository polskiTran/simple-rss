import {
  DATASET_INFO,
  type Dataset,
  GATE_STATE_LABELS,
  type GateState,
  isDataset,
  isGateState,
  isStoriesState,
  STORIES_STATE_LABELS,
  type StoriesState,
} from './mock-data.js'

export const LATENCY_PRESETS = ['0', '350', '1500', '4000', 'hold'] as const
export type LatencyPreset = (typeof LATENCY_PRESETS)[number]

export const LATENCY_LABELS = {
  '0': 'Instant',
  '350': '350ms',
  '1500': '1.5s',
  '4000': '4s',
  hold: 'Hold',
} as const satisfies Record<LatencyPreset, string>

export const FAULT_PRESETS = ['none', '503', 'offline', 'writes'] as const
export type FaultPreset = (typeof FAULT_PRESETS)[number]

export const FAULT_LABELS = {
  none: 'Off',
  '503': '503',
  offline: 'Offline',
  writes: 'Writes',
} as const satisfies Record<FaultPreset, string>

export interface DevConfig {
  readonly dataset: Dataset
  readonly storiesState: StoriesState | undefined
  readonly gateState: GateState
  readonly latency: LatencyPreset
  readonly fault: FaultPreset
  readonly rtl: boolean
}

export type RequestOutcome = 'pending' | 'mock' | 'live' | 'fault' | 'aborted' | 'held'

export interface RequestEntry {
  readonly id: number
  readonly method: string
  readonly path: string
  readonly outcome: RequestOutcome
  readonly status: number | null
  readonly durationMs: number | null
}

export interface DevSnapshot {
  readonly config: DevConfig
  readonly requests: readonly RequestEntry[]
}

const DATA_KEY = 'break-ui:data'
const SLOW_KEY = 'break-ui:slow'
const LATENCY_KEY = 'break-ui:latency'
const FAULT_KEY = 'break-ui:fault'
const STORIES_KEY = 'break-ui:stories'
const GATE_KEY = 'break-ui:gate'
const RTL_KEY = 'break-ui:rtl'
const MAX_REQUESTS = 16

function isLatency(value: string | null): value is LatencyPreset {
  return LATENCY_PRESETS.some((preset) => preset === value)
}

function isFault(value: string | null): value is FaultPreset {
  return FAULT_PRESETS.some((preset) => preset === value)
}

function readStorage(key: string): string | null {
  try {
    return sessionStorage.getItem(key)
  } catch {
    return null
  }
}

function writeStorage(key: string, value: string | undefined): void {
  try {
    if (value === undefined) sessionStorage.removeItem(key)
    else sessionStorage.setItem(key, value)
  } catch {}
}

export function readInitialConfig(): DevConfig {
  const params = new URLSearchParams(window.location.search)
  const dataFromUrl = params.get('data')
  if (isDataset(dataFromUrl)) writeStorage(DATA_KEY, dataFromUrl)
  const storedData = readStorage(DATA_KEY)
  const dataset: Dataset = isDataset(storedData) ? storedData : isDataset(dataFromUrl) ? dataFromUrl : 'demo'

  const storiesFromUrl = params.get('stories')
  const storedStories = readStorage(STORIES_KEY)
  const storiesState: StoriesState | undefined = isStoriesState(storiesFromUrl)
    ? storiesFromUrl
    : storiesFromUrl === ''
      ? undefined
      : isStoriesState(storedStories)
        ? storedStories
        : undefined

  const gateFromUrl = params.get('gate')
  if (isGateState(gateFromUrl)) writeStorage(GATE_KEY, gateFromUrl)
  const storedGate = readStorage(GATE_KEY)
  const gateState: GateState = isGateState(storedGate) ? storedGate : 'none'

  const storedLatency = readStorage(LATENCY_KEY)
  const legacySlow = readStorage(SLOW_KEY) === 'on'
  const latency: LatencyPreset = isLatency(storedLatency) ? storedLatency : legacySlow ? '1500' : '0'

  const storedFault = readStorage(FAULT_KEY)
  const fault: FaultPreset = isFault(storedFault) ? storedFault : 'none'

  const rtl = readStorage(RTL_KEY) === 'on'

  return { dataset, storiesState, gateState, latency, fault, rtl }
}

export function applyRtl(rtl: boolean): void {
  if (rtl) document.documentElement.setAttribute('dir', 'rtl')
  else document.documentElement.removeAttribute('dir')
}

export function latencyMsOf(latency: LatencyPreset): number {
  switch (latency) {
    case '0':
      return 0
    case '350':
      return 350
    case '1500':
      return 1500
    case '4000':
      return 4000
    case 'hold':
      return Number.POSITIVE_INFINITY
  }
}

export function activeOverrideCount(config: DevConfig): number {
  let count = 0
  if (config.dataset !== 'demo') count += 1
  if (config.storiesState !== undefined) count += 1
  if (config.gateState !== 'none') count += 1
  if (config.latency !== '0') count += 1
  if (config.fault !== 'none') count += 1
  if (config.rtl) count += 1
  return count
}

export function activeSummaryChips(
  config: DevConfig,
): readonly { readonly label: string; readonly tone: 'data' | 'warn' | 'danger' }[] {
  const chips: { readonly label: string; readonly tone: 'data' | 'warn' | 'danger' }[] = []
  if (config.dataset !== 'demo') chips.push({ label: DATASET_INFO[config.dataset].shortLabel, tone: 'data' })
  if (config.gateState !== 'none') chips.push({ label: GATE_STATE_LABELS[config.gateState], tone: 'warn' })
  if (config.storiesState !== undefined) chips.push({ label: STORIES_STATE_LABELS[config.storiesState], tone: 'warn' })
  if (config.fault !== 'none') chips.push({ label: FAULT_LABELS[config.fault], tone: 'danger' })
  if (config.latency !== '0') chips.push({ label: LATENCY_LABELS[config.latency], tone: 'warn' })
  if (config.rtl) chips.push({ label: 'RTL', tone: 'data' })
  return chips
}

const listeners = new Set<() => void>()
let nextRequestId = 1
let snapshot: DevSnapshot = {
  config: {
    dataset: 'demo',
    storiesState: undefined,
    gateState: 'none',
    latency: '0',
    fault: 'none',
    rtl: false,
  },
  requests: [],
}

function emit(): void {
  for (const listener of listeners) listener()
}

export function subscribeDevState(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getDevSnapshot(): DevSnapshot {
  return snapshot
}

export function initDevState(config: DevConfig): void {
  applyRtl(config.rtl)
  snapshot = { config, requests: [] }
  emit()
}

function persistConfig(config: DevConfig): void {
  writeStorage(DATA_KEY, config.dataset === 'demo' ? 'demo' : config.dataset)
  writeStorage(STORIES_KEY, config.storiesState)
  writeStorage(GATE_KEY, config.gateState === 'none' ? undefined : config.gateState)
  writeStorage(LATENCY_KEY, config.latency === '0' ? undefined : config.latency)
  writeStorage(SLOW_KEY, config.latency === '1500' ? 'on' : undefined)
  writeStorage(FAULT_KEY, config.fault === 'none' ? undefined : config.fault)
  writeStorage(RTL_KEY, config.rtl ? 'on' : undefined)
}

function syncUrlParams(config: DevConfig): URL {
  const url = new URL(window.location.href)
  if (url.searchParams.has('data')) {
    if (config.dataset === 'demo') url.searchParams.delete('data')
    else url.searchParams.set('data', config.dataset)
  }
  if (url.searchParams.has('stories')) {
    if (config.storiesState === undefined) url.searchParams.delete('stories')
    else url.searchParams.set('stories', config.storiesState)
  }
  if (url.searchParams.has('gate')) {
    if (config.gateState === 'none') url.searchParams.delete('gate')
    else url.searchParams.set('gate', config.gateState)
  }
  return url
}

export function updateConfig(patch: Partial<DevConfig>, options: { readonly reload?: boolean } = {}): void {
  const next: DevConfig = { ...snapshot.config, ...patch }
  persistConfig(next)
  applyRtl(next.rtl)
  snapshot = { ...snapshot, config: next }
  emit()
  const nextUrl = syncUrlParams(next)
  if (options.reload) {
    if (nextUrl.href !== window.location.href) window.location.replace(nextUrl)
    else window.location.reload()
  } else if (nextUrl.href !== window.location.href) {
    window.history.replaceState(window.history.state, '', nextUrl)
  }
}

export function resetAllOverrides(): void {
  updateConfig(
    {
      dataset: 'demo',
      storiesState: undefined,
      gateState: 'none',
      latency: '0',
      fault: 'none',
      rtl: false,
    },
    { reload: true },
  )
}

export function recordRequestStart(method: string, path: string, held = false): number {
  const id = nextRequestId++
  const entry: RequestEntry = {
    id,
    method: method.toUpperCase(),
    path,
    outcome: held ? 'held' : 'pending',
    status: null,
    durationMs: null,
  }
  snapshot = {
    ...snapshot,
    requests: [entry, ...snapshot.requests].slice(0, MAX_REQUESTS),
  }
  emit()
  return id
}

export function recordRequestEnd(
  id: number,
  outcome: Exclude<RequestOutcome, 'pending'>,
  status: number | null,
  durationMs: number,
): void {
  const updated = snapshot.requests.map((entry) =>
    entry.id === id ? { ...entry, outcome, status, durationMs: Math.round(durationMs) } : entry,
  )
  snapshot = { ...snapshot, requests: updated }
  emit()
}

export function clearRequestLog(): void {
  snapshot = { ...snapshot, requests: [] }
  emit()
}
