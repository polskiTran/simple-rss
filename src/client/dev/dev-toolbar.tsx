import {
  Activity,
  ArrowUpRight,
  ChevronDown,
  Database,
  FlaskConical,
  GripVertical,
  Monitor,
  Moon,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import {
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { z } from 'zod'
import { type Appearance, APPEARANCE_OPTIONS, chooseAppearance, storedAppearance } from '../appearance.js'
import { holdsKeys } from '../editable.js'
import { DIGEST_LAYOUT, type DigestLayout, LAYOUT_LABELS } from '../screens/digest-layouts.js'
import { FIREHOSE_TREATMENT, type FirehoseTreatment } from '../screens/firehose.js'
import { useStoredChoice } from '../stored-choice.js'
import {
  chooseReadingTextSize,
  chooseUiTextSize,
  READING_TEXT_SIZE,
  TEXT_SIZE_OPTIONS,
  type TextSize,
  UI_TEXT_SIZE,
} from '../text-size.js'
import {
  activeOverrideCount,
  activeSummaryChips,
  clearRequestLog,
  type DevConfig,
  FAULT_LABELS,
  FAULT_PRESETS,
  getDevSnapshot,
  LATENCY_LABELS,
  LATENCY_PRESETS,
  type RequestEntry,
  resetAllOverrides,
  subscribeDevState,
  updateConfig,
} from './dev-state.js'
import {
  DATASET_INFO,
  DATASETS,
  GATE_STATE_LABELS,
  GATE_STATES,
  isStoriesState,
  STORIES_STATE_LABELS,
  STORIES_STATES,
} from './mock-data.js'

type PanelKind = 'data' | 'network' | 'display'

interface Position {
  readonly x: number
  readonly y: number
}

const POS_KEY = 'simple-rss:dev-pos'
const OPEN_KEY = 'simple-rss:dev-open'
const EDGE_MARGIN = 12
const DRAG_THRESHOLD = 5

const positionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
})

function loadSavedPosition(): Position | null {
  try {
    const raw = localStorage.getItem(POS_KEY)
    if (!raw) return null
    const parsed = positionSchema.safeParse(JSON.parse(raw))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  }
}

function savePosition(position: Position | null): void {
  try {
    if (position === null) localStorage.removeItem(POS_KEY)
    else localStorage.setItem(POS_KEY, JSON.stringify(position))
  } catch {}
}

function loadExpanded(): boolean {
  try {
    return sessionStorage.getItem(OPEN_KEY) === 'open'
  } catch {
    return false
  }
}

function saveExpanded(expanded: boolean): void {
  try {
    if (expanded) sessionStorage.setItem(OPEN_KEY, 'open')
    else sessionStorage.removeItem(OPEN_KEY)
  } catch {}
}

function resolveTheme(): 'light' | 'dark' {
  const explicit = document.documentElement.dataset.appearance
  if (explicit === 'dark' || explicit === 'light') return explicit
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function useDocumentTheme(): 'light' | 'dark' {
  const [theme, setTheme] = useState<'light' | 'dark'>(resolveTheme)
  useEffect(() => {
    const sync = () => setTheme(resolveTheme())
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance'] })
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    media.addEventListener('change', sync)
    return () => {
      observer.disconnect()
      media.removeEventListener('change', sync)
    }
  }, [])
  return theme
}

function useViewport() {
  const [size, setSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  const label = size.width <= 760 ? 'phone' : size.width <= 1024 ? 'tablet' : 'desktop'
  return { ...size, label }
}

function clampPosition(position: Position, width: number, height: number): Position {
  const maxX = Math.max(EDGE_MARGIN, window.innerWidth - width - EDGE_MARGIN)
  const maxY = Math.max(EDGE_MARGIN, window.innerHeight - height - EDGE_MARGIN)
  return {
    x: Math.min(maxX, Math.max(EDGE_MARGIN, Math.round(position.x))),
    y: Math.min(maxY, Math.max(EDGE_MARGIN, Math.round(position.y))),
  }
}

function navigateTo(path: string): void {
  if (window.location.pathname + window.location.search === path) return
  window.history.pushState({}, '', path)
  window.dispatchEvent(new PopStateEvent('popstate'))
}

function currentRoutePath(): string {
  return window.location.pathname
}

const QUICK_SCREENS = [
  { label: 'Digest', path: '/digest' },
  { label: 'Library', path: '/saved' },
  { label: 'Feeds', path: '/feeds' },
  { label: 'Search', path: '/search?q=a' },
  { label: 'Settings', path: '/settings' },
] as const

const SHORT_SIZE_LABELS = {
  small: 'S',
  medium: 'M',
  large: 'L',
} as const satisfies Record<TextSize, string>

interface DevToolbarProps {
  readonly host: HTMLElement
}

export function DevToolbar({ host }: DevToolbarProps) {
  const snapshot = useSyncExternalStore(subscribeDevState, getDevSnapshot)
  const { config, requests } = snapshot
  const theme = useDocumentTheme()
  const viewport = useViewport()
  const [expanded, setExpandedState] = useState(loadExpanded)
  const [panel, setPanel] = useState<PanelKind | null>(null)
  const [position, setPosition] = useState<Position | null>(loadSavedPosition)
  const [dragging, setDragging] = useState(false)
  const [tooltipWarm, setTooltipWarm] = useState(false)
  const [panelPlacement, setPanelPlacement] = useState<{
    readonly vertical: 'above' | 'below'
    readonly horizontal: 'left' | 'right'
  }>({ vertical: 'above', horizontal: 'left' })
  const barRef = useRef<HTMLDivElement>(null)
  const warmTimer = useRef<number | undefined>(undefined)
  const dragState = useRef<{
    readonly pointerId: number
    readonly startX: number
    readonly startY: number
    readonly originX: number
    readonly originY: number
    moved: boolean
  } | null>(null)
  const suppressClick = useRef(false)

  const setExpanded = useCallback((next: boolean) => {
    setExpandedState(next)
    saveExpanded(next)
    if (!next) setPanel(null)
  }, [])

  const measurePlacement = () => {
    const rect = barRef.current?.getBoundingClientRect()
    if (!rect) return
    const vertical = rect.top < 390 ? 'below' : 'above'
    const horizontal = rect.left + 324 > window.innerWidth && rect.right > 324 ? 'right' : 'left'
    setPanelPlacement({ vertical, horizontal })
  }

  const togglePanel = (target: PanelKind) => {
    if (panel === target) {
      setPanel(null)
      return
    }
    measurePlacement()
    setPanel(target)
  }

  useEffect(() => {
    if (!position) return
    const bar = barRef.current
    if (!bar) return
    const rect = bar.getBoundingClientRect()
    const clamped = clampPosition(position, rect.width || 44, rect.height || 44)
    if (clamped.x !== position.x || clamped.y !== position.y) {
      setPosition(clamped)
    }
  }, [viewport.width, viewport.height, expanded, position])

  useEffect(() => {
    if (panel === null) return
    const onPointerDown = (event: PointerEvent) => {
      if (!event.composedPath().includes(host)) setPanel(null)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [panel, host])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.isComposing) return
      if (event.altKey && !event.ctrlKey && !event.metaKey && event.code === 'KeyD' && !holdsKeys(event.target)) {
        event.preventDefault()
        setExpanded(!expanded)
        return
      }
      if (event.key === 'Escape' && panel !== null) {
        event.preventDefault()
        setPanel(null)
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [expanded, panel, setExpanded])

  const beginDrag = (event: ReactPointerEvent<HTMLElement>) => {
    if (event.button !== 0) return
    const bar = barRef.current
    if (!bar) return
    const rect = bar.getBoundingClientRect()
    dragState.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  const moveDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragState.current
    if (!current || current.pointerId !== event.pointerId) return
    const dx = event.clientX - current.startX
    const dy = event.clientY - current.startY
    if (!current.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return
    if (!current.moved) {
      current.moved = true
      setDragging(true)
      setPanel(null)
    }
    const bar = barRef.current
    const width = bar?.offsetWidth ?? 44
    const height = bar?.offsetHeight ?? 44
    setPosition(clampPosition({ x: current.originX + dx, y: current.originY + dy }, width, height))
  }

  const endDrag = (event: ReactPointerEvent<HTMLElement>) => {
    const current = dragState.current
    if (!current || current.pointerId !== event.pointerId) return
    dragState.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    if (current.moved) {
      suppressClick.current = true
      setDragging(false)
      const bar = barRef.current
      if (bar) {
        const rect = bar.getBoundingClientRect()
        const snapped = clampPosition({ x: rect.left, y: rect.top }, rect.width, rect.height)
        setPosition(snapped)
        savePosition(snapped)
      }
      window.setTimeout(() => {
        suppressClick.current = false
      }, 0)
    }
  }

  const resetPosition = () => {
    setPosition(null)
    savePosition(null)
  }

  const overrides = activeOverrideCount(config)
  const chips = activeSummaryChips(config)
  const topTone: 'data' | 'warn' | 'danger' | undefined = chips.some((chip) => chip.tone === 'danger')
    ? 'danger'
    : chips.some((chip) => chip.tone === 'warn')
      ? 'warn'
      : chips.some((chip) => chip.tone === 'data')
        ? 'data'
        : undefined

  const dataTone: 'data' | 'warn' | undefined =
    config.gateState !== 'none' || config.storiesState !== undefined
      ? 'warn'
      : config.dataset !== 'demo'
        ? 'data'
        : undefined

  const networkTone: 'warn' | 'danger' | undefined =
    config.fault !== 'none' ? 'danger' : config.latency !== '0' ? 'warn' : undefined

  const networkTag =
    config.fault !== 'none'
      ? FAULT_LABELS[config.fault]
      : config.latency !== '0'
        ? LATENCY_LABELS[config.latency]
        : undefined

  const tooltipBelow = position !== null && position.y < 90
  const anchorStyle = position ? { left: `${position.x}px`, top: `${position.y}px`, bottom: 'auto' } : undefined

  const onBarEnter = () => {
    window.clearTimeout(warmTimer.current)
    warmTimer.current = window.setTimeout(() => setTooltipWarm(true), 360)
  }

  const onBarLeave = () => {
    window.clearTimeout(warmTimer.current)
    setTooltipWarm(false)
  }

  return (
    <div className="dt-root" data-theme={theme}>
      <div className="dt-anchor" data-dragging={dragging ? 'true' : undefined} style={anchorStyle}>
        {expanded && panel !== null ? (
          <div
            className="dt-panel"
            role="dialog"
            aria-label={
              panel === 'data' ? 'Data and states' : panel === 'network' ? 'Network simulation' : 'Display controls'
            }
            data-vertical={panelPlacement.vertical}
            data-horizontal={panelPlacement.horizontal}
          >
            {panel === 'data' ? <DataPanel config={config} /> : null}
            {panel === 'network' ? <NetworkPanel config={config} requests={requests} /> : null}
            {panel === 'display' ? <DisplayPanel config={config} viewport={viewport} /> : null}
          </div>
        ) : null}

        <div
          ref={barRef}
          className="dt-bar"
          role="toolbar"
          aria-label="Simple RSS dev tools"
          data-collapsed={expanded ? 'false' : 'true'}
          data-tooltip-below={tooltipBelow ? 'true' : 'false'}
          data-tooltips-suppressed={panel !== null || dragging ? 'true' : 'false'}
          data-tooltip-warm={tooltipWarm ? 'true' : 'false'}
          onMouseEnter={onBarEnter}
          onMouseLeave={onBarLeave}
        >
          {!expanded ? (
            <div className="dt-btn-wrap">
              <button
                type="button"
                className="dt-collapsed-trigger"
                data-has-summary={chips.length > 0 ? 'true' : 'false'}
                aria-label="Open Simple RSS dev tools"
                aria-expanded={false}
                onPointerDown={beginDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onClick={() => {
                  if (!suppressClick.current) setExpanded(true)
                }}
              >
                <FlaskConical size={16} strokeWidth={1.75} aria-hidden="true" />
                {chips.length > 0 ? (
                  <span className="dt-collapsed-summary">
                    <span className="dt-collapsed-dot" data-tone={topTone} aria-hidden="true" />
                    <span>{chips.map((chip) => chip.label).join(' · ')}</span>
                  </span>
                ) : (
                  <span className="dt-collapsed-badge" aria-hidden="true" />
                )}
              </button>
              <span className="dt-tooltip" role="tooltip">
                Dev tools <span className="dt-kbd">Alt+D</span>
              </span>
            </div>
          ) : (
            <>
              <button
                type="button"
                className="dt-grip"
                aria-label="Drag to move toolbar, double-click to reset position"
                title="Drag to move · double-click to reset position"
                onPointerDown={beginDrag}
                onPointerMove={moveDrag}
                onPointerUp={endDrag}
                onPointerCancel={endDrag}
                onDoubleClick={resetPosition}
              >
                <GripVertical size={14} strokeWidth={1.75} aria-hidden="true" />
              </button>

              <ToolbarButton
                icon={<Database size={15} strokeWidth={1.75} aria-hidden="true" />}
                label={DATASET_INFO[config.dataset].shortLabel}
                ariaLabel="Data and states"
                tooltip="Data & states"
                open={panel === 'data'}
                tone={dataTone}
                onClick={() => togglePanel('data')}
              />

              <ToolbarButton
                icon={<Activity size={15} strokeWidth={1.75} aria-hidden="true" />}
                tag={networkTag}
                ariaLabel="Network simulation"
                tooltip="Network & requests"
                open={panel === 'network'}
                tone={networkTone}
                onClick={() => togglePanel('network')}
              />

              <ToolbarButton
                icon={<SlidersHorizontal size={15} strokeWidth={1.75} aria-hidden="true" />}
                tag={config.rtl ? 'RTL' : undefined}
                ariaLabel="Display controls"
                tooltip="Display & navigation"
                open={panel === 'display'}
                tone={config.rtl ? 'data' : undefined}
                onClick={() => togglePanel('display')}
              />

              <span className="dt-divider" aria-hidden="true" />

              {overrides > 0 ? (
                <ToolbarButton
                  icon={<RotateCcw size={14} strokeWidth={1.75} aria-hidden="true" />}
                  ariaLabel="Reset all dev overrides"
                  tooltip={`Reset ${overrides} ${overrides === 1 ? 'override' : 'overrides'}`}
                  onClick={resetAllOverrides}
                />
              ) : null}

              <ToolbarButton
                icon={<X size={15} strokeWidth={1.75} aria-hidden="true" />}
                ariaLabel="Collapse dev tools"
                tooltip="Collapse"
                shortcut="Alt+D"
                onClick={() => setExpanded(false)}
              />
            </>
          )}
        </div>
      </div>
    </div>
  )
}

interface ToolbarButtonProps {
  readonly icon: ReactNode
  readonly label?: string | undefined
  readonly tag?: string | undefined
  readonly ariaLabel: string
  readonly tooltip: string
  readonly shortcut?: string | undefined
  readonly open?: boolean | undefined
  readonly tone?: 'data' | 'warn' | 'danger' | undefined
  onClick(): void
}

function ToolbarButton({ icon, label, tag, ariaLabel, tooltip, shortcut, open, tone, onClick }: ToolbarButtonProps) {
  const iconOnly = label === undefined && tag === undefined
  return (
    <div className="dt-btn-wrap">
      <button
        type="button"
        className="dt-btn"
        aria-label={ariaLabel}
        aria-expanded={open}
        data-open={open ? 'true' : undefined}
        data-tone={tone}
        data-icon-only={iconOnly ? 'true' : undefined}
        onClick={onClick}
      >
        {icon}
        {label ? <span className="dt-btn-label">{label}</span> : null}
        {tag ? <span className="dt-btn-tag">{tag}</span> : null}
      </button>
      <span className="dt-tooltip" role="tooltip">
        {tooltip}
        {shortcut ? <span className="dt-kbd">{shortcut}</span> : null}
      </span>
    </div>
  )
}

function DataPanel({ config }: { readonly config: DevConfig }) {
  const info = DATASET_INFO[config.dataset]
  return (
    <>
      <div className="dt-panel-head">
        <span className="dt-panel-title">Data &amp; states</span>
        <span className="dt-panel-meta">{config.dataset === 'demo' ? 'live api' : 'mocked'}</span>
      </div>

      <div className="dt-section">
        <span className="dt-label">Dataset</span>
        <div className="dt-seg-grid" role="group" aria-label="Dataset">
          {DATASETS.map((dataset) => (
            <button
              key={dataset}
              type="button"
              className="dt-seg"
              aria-pressed={config.dataset === dataset}
              data-tone={dataset === 'demo' ? undefined : 'data'}
              onClick={() => updateConfig({ dataset }, { reload: true })}
            >
              {DATASET_INFO[dataset].shortLabel}
            </button>
          ))}
        </div>
        <p className="dt-hint">{info.description}</p>
      </div>

      <div className="dt-section">
        <div className="dt-section-head">
          <label className="dt-label" htmlFor="dt-stories-select">
            Stories state
          </label>
          {config.storiesState ? (
            <button
              type="button"
              className="dt-mini-btn"
              onClick={() => updateConfig({ storiesState: undefined }, { reload: true })}
            >
              Clear
            </button>
          ) : null}
        </div>
        <div className="dt-select-row">
          <div className="dt-select-wrap">
            <select
              id="dt-stories-select"
              className="dt-select"
              value={config.storiesState ?? ''}
              onChange={(event) => {
                const raw = event.target.value
                updateConfig({ storiesState: isStoriesState(raw) ? raw : undefined }, { reload: true })
              }}
            >
              <option value="">Normal</option>
              {STORIES_STATES.map((state) => (
                <option key={state} value={state}>
                  {STORIES_STATE_LABELS[state]}
                </option>
              ))}
            </select>
            <ChevronDown className="dt-select-caret" size={14} strokeWidth={1.75} aria-hidden="true" />
          </div>
          <button
            type="button"
            className="dt-mini-btn"
            data-accent="true"
            onClick={() => {
              DIGEST_LAYOUT.choose('stories')
              navigateTo('/digest')
            }}
          >
            Open
            <ArrowUpRight size={12} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="dt-section">
        <span className="dt-label">Access gate</span>
        <div className="dt-seg-row" role="group" aria-label="Access gate">
          {GATE_STATES.map((gate) => (
            <button
              key={gate}
              type="button"
              className="dt-seg"
              aria-pressed={config.gateState === gate}
              data-tone={gate === 'none' ? undefined : 'warn'}
              onClick={() => updateConfig({ gateState: gate }, { reload: true })}
            >
              {GATE_STATE_LABELS[gate]}
            </button>
          ))}
        </div>
      </div>
    </>
  )
}

function NetworkPanel({
  config,
  requests,
}: {
  readonly config: DevConfig
  readonly requests: readonly RequestEntry[]
}) {
  const pendingCount = requests.filter((entry) => entry.outcome === 'pending' || entry.outcome === 'held').length
  return (
    <>
      <div className="dt-panel-head">
        <span className="dt-panel-title">Network</span>
        <span className="dt-panel-meta">
          {pendingCount > 0 ? <span className="dt-pulse" aria-hidden="true" /> : null}
          {pendingCount > 0 ? `${pendingCount} in flight` : 'idle'}
        </span>
      </div>

      <div className="dt-section">
        <span className="dt-label">Latency</span>
        <div className="dt-seg-row" role="group" aria-label="Network latency">
          {LATENCY_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="dt-seg"
              aria-pressed={config.latency === preset}
              data-tone={preset === '0' ? undefined : 'warn'}
              onClick={() => updateConfig({ latency: preset })}
            >
              {LATENCY_LABELS[preset]}
            </button>
          ))}
        </div>
      </div>

      <div className="dt-section">
        <span className="dt-label">Fault injection</span>
        <div className="dt-seg-row" role="group" aria-label="Fault injection">
          {FAULT_PRESETS.map((preset) => (
            <button
              key={preset}
              type="button"
              className="dt-seg"
              aria-pressed={config.fault === preset}
              data-tone={preset === 'none' ? undefined : 'danger'}
              onClick={() => updateConfig({ fault: preset })}
            >
              {FAULT_LABELS[preset]}
            </button>
          ))}
        </div>
      </div>

      <div className="dt-section">
        <div className="dt-section-head">
          <span className="dt-label">Recent API calls ({requests.length})</span>
          <div className="dt-select-row">
            <button
              type="button"
              className="dt-mini-btn"
              onClick={() => window.location.reload()}
              title="Reload page with current network settings"
            >
              <RefreshCw size={11} strokeWidth={1.75} aria-hidden="true" />
              Reload
            </button>
            {requests.length > 0 ? (
              <button type="button" className="dt-mini-btn" onClick={clearRequestLog} aria-label="Clear request log">
                <Trash2 size={11} strokeWidth={1.75} aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>
        {requests.length === 0 ? (
          <div className="dt-log-empty">No API requests yet</div>
        ) : (
          <div className="dt-log" role="log" aria-label="Recent API requests">
            {requests.map((entry) => (
              <div key={entry.id} className="dt-log-row">
                <span className="dt-log-method">{entry.method}</span>
                <span className="dt-log-path" title={entry.path}>
                  {entry.path.replace(/^\/api/, '')}
                </span>
                <span className="dt-log-pill" data-outcome={entry.outcome}>
                  {outcomeLabel(entry)}
                </span>
                <span className="dt-log-ms">{entry.durationMs === null ? '…' : `${entry.durationMs}ms`}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}

function outcomeLabel(entry: RequestEntry): string {
  switch (entry.outcome) {
    case 'pending':
      return 'wait'
    case 'held':
      return 'hold'
    case 'aborted':
      return 'abort'
    case 'fault':
      return entry.status === null ? 'offline' : String(entry.status)
    case 'mock':
      return 'mock'
    case 'live':
      return entry.status === null ? 'ok' : String(entry.status)
  }
}

function DisplayPanel({
  config,
  viewport,
}: {
  readonly config: DevConfig
  readonly viewport: { readonly width: number; readonly height: number; readonly label: string }
}) {
  const [appearance, setAppearance] = useState<Appearance>(storedAppearance)
  const layout = useStoredChoice(DIGEST_LAYOUT)
  const firehose = useStoredChoice(FIREHOSE_TREATMENT)
  const uiSize = useStoredChoice(UI_TEXT_SIZE)
  const readingSize = useStoredChoice(READING_TEXT_SIZE)
  const routePath = currentRoutePath()

  const pickAppearance = (next: Appearance) => {
    chooseAppearance(next)
    setAppearance(next)
  }

  return (
    <>
      <div className="dt-panel-head">
        <span className="dt-panel-title">Display</span>
        <span className="dt-panel-meta">
          {viewport.width}×{viewport.height} · {viewport.label}
        </span>
      </div>

      <div className="dt-section">
        <div className="dt-inline-pair">
          <div className="dt-field">
            <span className="dt-label">Theme</span>
            <div className="dt-seg-row" role="group" aria-label="Theme">
              {APPEARANCE_OPTIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="dt-seg"
                  aria-label={`Theme ${option}`}
                  aria-pressed={appearance === option}
                  onClick={() => pickAppearance(option)}
                >
                  {option === 'system' ? (
                    <Monitor size={13} strokeWidth={1.75} aria-hidden="true" />
                  ) : option === 'light' ? (
                    <Sun size={13} strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <Moon size={13} strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="dt-field">
            <span className="dt-label">Direction</span>
            <div className="dt-seg-row" role="group" aria-label="Text direction">
              <button
                type="button"
                className="dt-seg"
                aria-pressed={!config.rtl}
                onClick={() => updateConfig({ rtl: false })}
              >
                LTR
              </button>
              <button
                type="button"
                className="dt-seg"
                aria-pressed={config.rtl}
                data-tone="data"
                onClick={() => updateConfig({ rtl: true })}
              >
                RTL
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="dt-section">
        <span className="dt-label">Digest layout</span>
        <div className="dt-seg-row" role="group" aria-label="Digest layout">
          {DIGEST_LAYOUT.options.map((option: DigestLayout) => (
            <button
              key={option}
              type="button"
              className="dt-seg"
              aria-pressed={layout === option}
              onClick={() => DIGEST_LAYOUT.choose(option)}
            >
              {LAYOUT_LABELS[option]}
            </button>
          ))}
        </div>
      </div>

      <div className="dt-section">
        <div className="dt-inline-pair">
          <div className="dt-field">
            <span className="dt-label">UI text</span>
            <div className="dt-seg-row" role="group" aria-label="UI text size">
              {TEXT_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className="dt-seg"
                  aria-pressed={uiSize === size}
                  onClick={() => chooseUiTextSize(size)}
                >
                  {SHORT_SIZE_LABELS[size]}
                </button>
              ))}
            </div>
          </div>

          <div className="dt-field">
            <span className="dt-label">Reader text</span>
            <div className="dt-seg-row" role="group" aria-label="Reading text size">
              {TEXT_SIZE_OPTIONS.map((size) => (
                <button
                  key={size}
                  type="button"
                  className="dt-seg"
                  aria-pressed={readingSize === size}
                  onClick={() => chooseReadingTextSize(size)}
                >
                  {SHORT_SIZE_LABELS[size]}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="dt-section">
        <div className="dt-section-head">
          <span className="dt-label">Firehose</span>
          <div className="dt-seg-row" role="group" aria-label="Firehose treatment">
            {FIREHOSE_TREATMENT.options.map((option: FirehoseTreatment) => (
              <button
                key={option}
                type="button"
                className="dt-seg"
                aria-pressed={firehose === option}
                onClick={() => FIREHOSE_TREATMENT.choose(option)}
              >
                {option === 'fold' ? 'Fold' : 'Lane'}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="dt-section">
        <span className="dt-label">Jump to screen</span>
        <div className="dt-jump-list">
          {QUICK_SCREENS.map((screen) => {
            const active =
              routePath === screen.path ||
              (screen.path === '/digest' && routePath === '/') ||
              (screen.path === '/search?q=a' && routePath === '/search') ||
              (screen.path === '/settings' && routePath.startsWith('/settings'))
            return (
              <button
                key={screen.path}
                type="button"
                className="dt-jump-btn"
                aria-current={active ? 'page' : undefined}
                onClick={() => navigateTo(screen.path)}
              >
                {screen.label}
              </button>
            )
          })}
        </div>
      </div>
    </>
  )
}
