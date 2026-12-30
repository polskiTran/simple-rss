import { Button } from '@base-ui/react/button'
import { Dialog } from '@base-ui/react/dialog'
import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import {
  type CSSProperties,
  type ReactNode,
  useEffect,
  useEffectEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { editable } from '../editable.js'
import {
  ARMS,
  type Arm,
  type CellLayout,
  NO_SIZES,
  openedLayout,
  type Rect,
  restingLayout,
  type Shape,
  type Size,
} from './cell-geometry.js'
import { CellIcon, type CellIconName, MorphCellIcon } from './cell-icons.js'
import { MOTION, type Phase, type Reveal, useCandy } from './cell-stage.js'
import { useMediaQuery, usePhone } from './media.js'

interface CellOption<Value extends string> {
  readonly value: Value
  readonly label: string
  readonly shortLabel?: string
  readonly icon?: CellIconName
  readonly scaleOnly?: boolean
  readonly disabled?: boolean
}

export interface CellChoice {
  readonly label: string
  readonly options: readonly CellOption<string>[]
  readonly value: string
  onChange(value: string): void
}

type CellButtonAction =
  | {
      readonly kind: 'action'
      readonly label: string
      readonly shortLabel?: string
      readonly icon: CellIconName
      readonly activeIcon?: CellIconName
      readonly pressed: boolean
      readonly busy?: boolean
      readonly closes?: never
      readonly destructive?: boolean
      onPress(): void
    }
  | {
      readonly kind: 'action'
      readonly label: string
      readonly shortLabel?: string
      readonly icon: CellIconName
      readonly doneIcon?: CellIconName
      readonly done?: boolean
      readonly pressed?: never
      readonly busy?: boolean
      readonly closes?: boolean
      readonly destructive?: boolean
      onPress(): void
    }

export type CellAction =
  | CellButtonAction
  | {
      readonly kind: 'link'
      readonly label: string
      readonly shortLabel?: string
      readonly icon: CellIconName
      readonly href: string
    }
  | {
      readonly kind: 'file'
      readonly label: string
      readonly shortLabel?: string
      readonly icon: CellIconName
      readonly accept: string
      readonly busy?: boolean
      readonly closes?: boolean
      onFile(file: File): void
    }

export interface CellTime {
  readonly label: string
  readonly summary: string
  readonly quickReturn?: { readonly label: string; onPress(): void } | undefined
  readonly node: ReactNode
}

export interface CellColophon {
  readonly byline: string
  readonly author: string
  readonly sourceLabel: string
  readonly sourceHref: string
}

type NonEmpty<T> = readonly [T, ...T[]]

interface CellBase {
  readonly name: string
  readonly note?: string | undefined
  readonly revision?: string | undefined
  readonly opens?: boolean
  readonly leavesWhileReading?: boolean
}

type CellArms =
  | {
      readonly actions: NonEmpty<CellAction>
      readonly view?: NonEmpty<CellChoice>
      readonly time?: CellTime | undefined
      readonly colophon?: never
    }
  | {
      readonly actions?: NonEmpty<CellAction>
      readonly view: NonEmpty<CellChoice>
      readonly time?: CellTime | undefined
      readonly colophon?: never
    }
  | {
      readonly actions?: NonEmpty<CellAction>
      readonly view?: NonEmpty<CellChoice>
      readonly time: CellTime
      readonly colophon?: never
    }
  | {
      readonly actions?: never
      readonly view?: never
      readonly time?: never
      readonly colophon: CellColophon
    }

export type Cell = CellBase & CellArms

export function cellChoice<const Value extends string>(
  label: string,
  options: readonly CellOption<Value>[],
  value: NoInfer<Value>,
  onChange: (value: Value) => void,
): CellChoice {
  return {
    label,
    options,
    value,
    onChange: (picked) => {
      const next = options.find((option) => option.value === picked)
      if (next) onChange(next.value)
    },
  }
}

let published: Cell | undefined
const listeners = new Set<() => void>()

function publish(next: Cell | undefined) {
  published = next
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function ActionCell(cell: Cell) {
  useLayoutEffect(() => publish(cell))
  useLayoutEffect(() => () => publish(undefined), [])
  return null
}

export function ActionCellHost() {
  const cell = useSyncExternalStore(subscribe, () => published)
  return cell ? <Bloom cell={cell} /> : null
}

function armName(arm: Arm, cell: Cell): string {
  switch (arm) {
    case 'actions':
      return cell.colophon ? 'About' : 'Actions'
    case 'time':
      return cell.time?.label ?? 'Time'
    case 'view':
      return 'View'
  }
}

const REDUCED = '(prefers-reduced-motion: reduce)'
const DARK = '(prefers-color-scheme: dark)'

function useAppearance(): string | undefined {
  return useSyncExternalStore(
    (change) => {
      const observer = new MutationObserver(change)
      observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-appearance'] })
      return () => observer.disconnect()
    },
    () => document.documentElement.dataset.appearance,
  )
}

function useDark(): boolean {
  const appearance = useAppearance()
  const schemeDark = useMediaQuery(DARK)
  return appearance === 'dark' || (appearance !== 'light' && schemeDark)
}

function useViewport(element: HTMLElement | null): Size {
  const [viewport, setViewport] = useState<Size>(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useLayoutEffect(() => {
    if (!element) return
    const measure = () =>
      setViewport((current) =>
        current.w === element.clientWidth && current.h === element.clientHeight
          ? current
          : { w: element.clientWidth, h: element.clientHeight },
      )
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [element])
  return viewport
}

function useArmSizes() {
  const [sizes, setSizes] = useState<Readonly<Record<Arm, Size>>>(NO_SIZES)
  const [measure] = useState(() => {
    const record = (arm: Arm, size: Size) =>
      setSizes((current) =>
        current[arm].w === size.w && current[arm].h === size.h ? current : { ...current, [arm]: size },
      )
    const watch = (arm: Arm) => (element: HTMLElement | null) => {
      if (!element) return
      const measureArm = () => record(arm, { w: element.offsetWidth, h: element.offsetHeight })
      measureArm()
      const observer = new ResizeObserver(measureArm)
      observer.observe(element)
      return () => {
        observer.disconnect()
        record(arm, NO_SIZES[arm])
      }
    }
    return { actions: watch('actions'), time: watch('time'), view: watch('view') }
  })
  return { sizes, measure }
}

const UNDER_RIM = 12

function clipTo(element: HTMLElement, gel: Shape, margin: number): string {
  const left = element.offsetLeft
  const top = element.offsetTop
  const right = left + element.offsetWidth
  const bottom = top + element.offsetHeight
  const inset = [gel.y - top, right - (gel.x + gel.w), bottom - (gel.y + gel.h), gel.x - left].map(
    (side) => `${Math.max(0, side + margin)}px`,
  )
  return `inset(${inset.join(' ')} round ${Math.max(0, gel.radius - margin)}px)`
}

function useGelReveal() {
  const [gel] = useState(() => {
    const layers = new Set<HTMLElement>()
    const clipped = { actions: new Set<HTMLElement>(), time: new Set<HTMLElement>(), view: new Set<HTMLElement>() }
    const frosts = { actions: new Set<HTMLElement>(), time: new Set<HTMLElement>(), view: new Set<HTMLElement>() }
    const reveal: Reveal = (frame, settled) => {
      const transform = `translate(${frame.x}px, ${frame.y}px) scale(${frame.scale})`
      for (const layer of layers) layer.style.transform = transform
      for (const arm of ARMS) {
        for (const element of clipped[arm])
          element.style.clipPath = settled ? '' : clipTo(element, frame.arms[arm], UNDER_RIM)
        for (const element of frosts[arm]) element.style.clipPath = settled ? '' : clipTo(element, frame.arms[arm], 0)
      }
    }
    const track = (set: Set<HTMLElement>) => (element: HTMLElement | null) => {
      if (!element) return
      set.add(element)
      return () => {
        set.delete(element)
      }
    }
    return {
      reveal,
      layer: track(layers),
      follow: (arm: Arm) => track(clipped[arm]),
      frost: (arm: Arm) => track(frosts[arm]),
    }
  })
  return gel
}

function useOpening(key: string, opens: boolean, closingFor: number) {
  const [phase, setPhase] = useState<Phase>(opens ? 'open' : 'closed')
  const [shownFor, setShownFor] = useState(key)
  if (shownFor !== key) {
    setShownFor(key)
    setPhase(opens ? 'open' : 'closed')
  }
  const setOpen = (open: boolean) => setPhase((current) => (open ? 'open' : current === 'open' ? 'closing' : current))

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== '.' || event.altKey || event.ctrlKey || event.metaKey || editable(event.target)) return
    event.preventDefault()
    setOpen(phase !== 'open')
  })
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => shortcut(event)
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (phase !== 'closing') return
    const timer = window.setTimeout(
      () => setPhase((current) => (current === 'closing' ? 'closed' : current)),
      closingFor,
    )
    return () => window.clearTimeout(timer)
  }, [phase, closingFor])

  return { phase, open: phase === 'open', setOpen }
}

const TURN = 6
const NEAR_TOP = 8
const NEAR_END = 180

function useReadingDown(watched: boolean): boolean {
  const [down, setDown] = useState(false)
  useEffect(() => {
    if (!watched) return
    let anchor = window.scrollY
    const follow = () => {
      const at = window.scrollY
      const left = document.documentElement.scrollHeight - window.innerHeight - at
      const nearEdge = at < NEAR_TOP || left < NEAR_END
      const travel = at - anchor
      if (!nearEdge && Math.abs(travel) <= TURN) return
      anchor = at
      setDown(!nearEdge && travel > 0)
    }
    window.addEventListener('scroll', follow, { passive: true })
    return () => {
      window.removeEventListener('scroll', follow)
      setDown(false)
    }
  }, [watched])
  return watched && down
}

function placed(layout: CellLayout, glides: boolean): CSSProperties {
  return {
    transform: `translate(${layout.x}px, ${layout.y}px) scale(${layout.scale})`,
    transition: glides ? `transform ${MOTION.travel.duration}ms ${MOTION.travel.curve.css}` : 'none',
  }
}

function boxed(box: Rect): CSSProperties {
  return { left: box.x, top: box.y, width: box.w, height: box.h }
}

function Bloom({ cell }: { readonly cell: Cell }) {
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const star = useRef<HTMLButtonElement>(null)
  const triggerId = useId()
  const phone = usePhone()
  const reduced = useMediaQuery(REDUCED)
  const dark = useDark()
  const viewport = useViewport(host)
  const { phase, open, setOpen } = useOpening(
    `${cell.name} ${cell.revision ?? ''}`,
    cell.opens ?? false,
    reduced ? 0 : MOTION.travel.duration,
  )
  const away = useReadingDown((cell.leavesWhileReading ?? false) && phone && phase === 'closed')
  const [hovered, setHovered] = useState(false)
  const [pressed, setPressed] = useState(false)

  const hasActions = (cell.actions?.length ?? 0) > 0 || cell.colophon !== undefined
  const hasTime = cell.time !== undefined
  const hasView = (cell.view?.length ?? 0) > 0
  const present = useMemo(
    () => ARMS.filter((arm) => ({ actions: hasActions, time: hasTime, view: hasView })[arm]),
    [hasActions, hasTime, hasView],
  )
  const { sizes, measure } = useArmSizes()
  const { reveal, layer, follow, frost } = useGelReveal()
  const [armRefs] = useState(() => {
    const both = (arm: Arm) => (element: HTMLElement | null) => {
      const unmeasure = measure[arm](element)
      const unfollow = follow(arm)(element)
      return () => {
        unmeasure?.()
        unfollow?.()
      }
    }
    return { actions: both('actions'), time: both('time'), view: both('view') }
  })
  const opened = openedLayout(viewport, sizes, present, phone)
  const layout = open ? opened : restingLayout(viewport, hovered, pressed)
  const drawn = useCandy(canvas, { layout, phase, pressed, dark, reduced, viewport }, reveal)
  const label = `${cell.name} options`
  const place = placed(layout, !drawn && !reduced)

  return (
    <div
      ref={setHost}
      className="x-cell"
      data-phase={phase}
      data-material={drawn ? 'candy' : 'flat'}
      data-away={away ? '' : undefined}
    >
      <div ref={layer} className="x-cell-layer" aria-hidden="true" style={place}>
        {present.map((arm) => (
          <div key={arm} ref={frost(arm)} className="x-cell-frost" style={boxed(opened.boxes[arm])} />
        ))}
      </div>
      <canvas ref={canvas} className="x-cell-gel" />
      <Dialog.Root open={open} onOpenChange={setOpen} modal="trap-focus" triggerId={triggerId}>
        <div ref={layer} className="x-cell-layer" style={place}>
          <Dialog.Trigger
            ref={star}
            id={triggerId}
            className="x-cell-star"
            aria-label={label}
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => {
              setHovered(false)
              setPressed(false)
            }}
            onPointerDown={() => setPressed(!open)}
            onPointerUp={() => setPressed(false)}
            onPointerCancel={() => setPressed(false)}
          >
            {drawn ? null : <FlatStar />}
          </Dialog.Trigger>
        </div>
        {host ? (
          <Dialog.Portal keepMounted container={host}>
            <Dialog.Backdrop className="x-cell-scrim" />
            <Dialog.Popup
              ref={layer}
              className="x-cell-layer x-cell-arms"
              style={place}
              hidden={false}
              inert={!open}
              aria-hidden={open ? undefined : true}
              aria-label={label}
              initialFocus={(openedBy) =>
                openedBy === 'touch' || (host?.querySelector<HTMLElement>('.x-topic-list [aria-current]') ?? true)
              }
              finalFocus={() => {
                const focused = document.activeElement
                const leftInCell = focused === null || focused === document.body || host?.contains(focused) === true
                return leftInCell ? star.current : false
              }}
            >
              {present.map((arm) => (
                <section
                  key={arm}
                  ref={armRefs[arm]}
                  className="x-cell-arm"
                  aria-label={`${cell.name}, ${armName(arm, cell)}`}
                  style={{ left: opened.boxes[arm].x, top: opened.boxes[arm].y }}
                >
                  {cell.note && arm === present[0] ? (
                    <p className="x-cell-heading">
                      <span>{cell.note}</span>
                    </p>
                  ) : null}
                  <ArmContent arm={arm} cell={cell} onClose={() => setOpen(false)} />
                </section>
              ))}
              <Dialog.Close className="x-cell-close" aria-label="Close" />
            </Dialog.Popup>
          </Dialog.Portal>
        ) : null}
      </Dialog.Root>
    </div>
  )
}

function FlatStar() {
  return (
    <svg className="x-cell-flat" viewBox="-64 -64 128 128" aria-hidden="true">
      <circle r="28" />
      {[-90, 0, 90, 180].map((turn) => (
        <rect key={turn} x="0" y="-14" width="66" height="28" rx="14" transform={`rotate(${turn})`} />
      ))}
    </svg>
  )
}

function ArmContent({ arm, cell, onClose }: { readonly arm: Arm; readonly cell: Cell; onClose(): void }): ReactNode {
  switch (arm) {
    case 'view':
      return (
        <div className="x-cell-choices">
          {cell.view?.map((choice) => (
            <ChoiceRow key={choice.label} choice={choice} />
          ))}
        </div>
      )
    case 'time':
      return cell.time ? (
        <div className="x-cell-time">
          <div className="x-cell-heading">
            <span>{cell.time.label}</span>
            {cell.time.quickReturn ? (
              <Button
                className="x-cell-opt x-cell-return"
                onClick={() => {
                  cell.time?.quickReturn?.onPress()
                  onClose()
                }}
              >
                <CellIcon name="return-today" size={13} />
                <span>{cell.time.quickReturn.label}</span>
              </Button>
            ) : (
              <span>{cell.time.summary}</span>
            )}
          </div>
          {cell.time.node}
        </div>
      ) : null
    case 'actions':
      if (cell.colophon) return <ColophonView colophon={cell.colophon} />
      return (
        <div className="x-cell-pads" data-count={cell.actions?.length ?? 0}>
          {cell.actions?.map((action, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: an action's label changes with its state (Save to Saved), and a new key would drop the focus the press left on it.
            <ActionPad key={index} action={action} onClose={onClose} />
          ))}
        </div>
      )
  }
}

function ColophonView({ colophon }: { readonly colophon: CellColophon }) {
  return (
    <div className="x-cell-colophon">
      <p className="x-cell-colophon-line">
        <span className="x-cell-colophon-by">{colophon.byline}</span>{' '}
        <span className="x-cell-colophon-author">{colophon.author}</span>
      </p>
      <div className="x-cell-colophon-foot">
        <a
          className="x-cell-opt x-cell-colophon-link"
          href={colophon.sourceHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          <CellIcon name="code" size={14} />
          <span className="x-cell-colophon-label">
            <span>{colophon.sourceLabel}</span>
            <span className="x-cell-colophon-arrow">
              <CellIcon name="arrow-up-right" size={13} />
            </span>
          </span>
        </a>
      </div>
    </div>
  )
}

function ChoiceRow({ choice }: { readonly choice: CellChoice }) {
  const id = useId()
  return (
    <div className="x-cell-row">
      <span id={id} className="x-cell-label">
        {choice.label}
      </span>
      <ToggleGroup
        className="x-cell-track"
        aria-labelledby={id}
        value={[choice.value]}
        onValueChange={([picked]) => {
          if (picked !== undefined && picked !== choice.value) choice.onChange(picked)
        }}
      >
        {choice.options.map((option) => (
          <Toggle
            key={option.value}
            className="x-cell-seg"
            data-scale={option.scaleOnly ? '' : undefined}
            value={option.value}
            aria-label={option.label}
            disabled={option.disabled ?? false}
            aria-disabled={option.disabled ? true : undefined}
          >
            {option.icon ? <CellIcon name={option.icon} size={15} /> : null}
            {option.scaleOnly ? null : (
              <span className="x-cell-seg-cap" aria-hidden="true">
                {option.shortLabel ?? option.label}
              </span>
            )}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  )
}

function ActionPadGlyph({ action }: { readonly action: CellAction }) {
  if (action.kind === 'action' && action.pressed === undefined && action.doneIcon) {
    return <MorphCellIcon done={Boolean(action.done)} idle={action.icon} finished={action.doneIcon} size={19} />
  }
  const name = action.kind === 'action' && action.pressed && action.activeIcon ? action.activeIcon : action.icon
  const spin =
    action.kind === 'action' && Boolean(action.busy) && (action.icon === 'refresh' || action.icon === 'retry')
  return <CellIcon name={name} size={19} spin={spin} />
}

function ActionPad({ action, onClose }: { readonly action: CellAction; onClose(): void }) {
  const caption = action.shortLabel ?? action.label
  switch (action.kind) {
    case 'action':
      return (
        <Button
          className="x-cell-pad"
          data-destructive={action.destructive ? '' : undefined}
          data-done={action.pressed === undefined && action.done ? '' : undefined}
          aria-label={action.label}
          aria-pressed={action.pressed}
          aria-busy={action.busy || undefined}
          disabled={action.busy ?? false}
          focusableWhenDisabled
          onClick={() => {
            action.onPress()
            if (action.closes) onClose()
          }}
        >
          <span className="x-cell-pad-glyph">
            <ActionPadGlyph action={action} />
          </span>
          <span className="x-cell-pad-cap" aria-hidden="true">
            {caption}
          </span>
        </Button>
      )
    case 'link':
      return (
        <a
          className="x-cell-pad"
          href={action.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={action.label}
        >
          <span className="x-cell-pad-corner" aria-hidden="true">
            <CellIcon name="arrow-up-right" size={10} />
          </span>
          <span className="x-cell-pad-glyph">
            <ActionPadGlyph action={action} />
          </span>
          <span className="x-cell-pad-cap" aria-hidden="true">
            {caption}
          </span>
        </a>
      )
    case 'file':
      return (
        <label className="x-cell-pad" aria-busy={action.busy || undefined}>
          <span className="x-cell-pad-glyph">
            <ActionPadGlyph action={action} />
          </span>
          <span className="x-cell-pad-cap" aria-hidden="true">
            {caption}
          </span>
          <input
            className="visually-hidden"
            type="file"
            aria-label={action.label}
            accept={action.accept}
            disabled={action.busy ?? false}
            onChange={(event) => {
              const [file] = event.target.files ?? []
              event.target.value = ''
              if (file) {
                action.onFile(file)
                if (action.closes) onClose()
              }
            }}
          />
        </label>
      )
  }
}
