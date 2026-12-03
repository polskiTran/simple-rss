export const ARMS = ['actions', 'time', 'view'] as const
export type Arm = (typeof ARMS)[number]
type Position = 'near' | 'far' | 'side'

export interface Size {
  readonly w: number
  readonly h: number
}

export interface Rect extends Size {
  readonly x: number
  readonly y: number
}

export interface Shape extends Rect {
  readonly radius: number
  readonly delay: number
  readonly turn: number
}

export const SHAPE_NAMES = ['core', ...ARMS, 'stem-actions', 'stem-time', 'stem-view'] as const
type ShapeName = (typeof SHAPE_NAMES)[number]

export interface CellLayout {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly shapes: Readonly<Record<ShapeName, Shape>>
  readonly rays: readonly Shape[]
  readonly boxes: Readonly<Record<Arm, Rect>>
}

const POINTS = 4
const THICKNESS = 28
const REACH = 66
const STAR_CORE = 56
const CORE = 44
const GAP = 28
const STEM = 46
const CLEAR = 30
const PANEL_RADIUS = 44
const PINNED_ROW = 30
const EDGE = 12
const RESTING_SCALE = 0.5
const BREATH = 8
const SQUISH = 10
const PHONE_WIDTH = 760
const NONE: Rect = { x: 0, y: 0, w: 0, h: 0 }
const DELAY = { actions: 75, time: 110, view: 145 } as const satisfies Record<Arm, number>
const NO_BOXES = { actions: NONE, time: NONE, view: NONE } satisfies Record<Arm, Rect>

export const NO_SIZES = NO_BOXES satisfies Record<Arm, Size>

const shape = (rect: Rect, radius: number, delay = 0, turn = 0): Shape => ({ ...rect, radius, delay, turn })

function rays(reach: number): Shape[] {
  return Array.from({ length: POINTS }, (_, index) =>
    shape({ x: 0, y: -THICKNESS / 2, w: reach, h: THICKNESS }, THICKNESS / 2, 0, -90 + (360 / POINTS) * index),
  )
}

function restingAnchor(viewport: Size) {
  const rest = viewport.w < PHONE_WIDTH ? 44 : 52
  return { x: viewport.w - rest, y: viewport.h - rest - PINNED_ROW }
}

export function restingLayout(viewport: Size, hovered: boolean, pressed: boolean): CellLayout {
  const half = STAR_CORE / 2 - (pressed ? SQUISH / 3 : 0)
  return {
    ...restingAnchor(viewport),
    scale: RESTING_SCALE,
    shapes: {
      core: shape({ x: -half, y: -half, w: half * 2, h: half * 2 }, half),
      actions: shape(NONE, 0),
      time: shape(NONE, 0),
      view: shape(NONE, 0),
      'stem-actions': shape(NONE, 0),
      'stem-time': shape(NONE, 0),
      'stem-view': shape(NONE, 0),
    },
    rays: rays(REACH + (pressed ? -SQUISH : hovered ? BREATH : 0)),
    boxes: NO_BOXES,
  }
}

function placementsOf(present: readonly Arm[], phone: boolean) {
  const stacked = present.filter((arm) => phone || arm !== 'view')
  const placements = new Map(stacked.map((arm, index) => [arm, index === 0 ? 'near' : 'far'] as const))
  return phone || !present.includes('view') ? placements : new Map([...placements, ['view', 'side'] as const])
}

export function openedLayout(
  viewport: Size,
  sizes: Readonly<Record<Arm, Size>>,
  present: readonly Arm[],
  phone: boolean,
): CellLayout {
  const placements = placementsOf(present, phone)
  const sizeAt = (position: Position) => {
    const arm = ARMS.find((candidate) => placements.get(candidate) === position)
    return arm ? sizes[arm] : NONE
  }
  const near = sizeAt('near')
  const far = sizeAt('far')
  const side = sizeAt('side')
  const reach = CORE + GAP
  const sideTop = CORE - side.h
  const crowded = side.w > 0 && near.w > reach + CORE
  const nearBottom = crowded ? Math.min(-reach, sideTop - GAP) : -reach
  const nearBox = near.w > 0 ? { x: CORE - near.w, y: nearBottom - near.h, w: near.w, h: near.h } : NONE
  const farBox = far.w > 0 ? { x: CORE - far.w, y: nearBox.y - GAP - far.h, w: far.w, h: far.h } : NONE
  const sideBox = side.w > 0 ? { x: -reach - side.w, y: sideTop, w: side.w, h: side.h } : NONE
  const boxAt = { near: nearBox, far: farBox, side: sideBox } satisfies Record<Position, Rect>
  const stemAt = {
    near: near.w > 0 ? { x: -STEM / 2, y: nearBottom - CLEAR, w: STEM, h: -nearBottom + CLEAR } : NONE,
    far: far.w > 0 ? { x: -STEM / 2, y: farBox.y + far.h - CLEAR, w: STEM, h: GAP + 2 * CLEAR } : NONE,
    side: side.w > 0 ? { x: -reach - CLEAR, y: -STEM / 2, w: reach + CLEAR, h: STEM } : NONE,
  } satisfies Record<Position, Rect>

  const all = Object.values(boxAt)
  const left = Math.min(-CORE, ...all.map((box) => box.x))
  const top = Math.min(-CORE, ...all.map((box) => box.y))
  const anchor = restingAnchor(viewport)
  const box = (arm: Arm) => {
    const position = placements.get(arm)
    return position ? boxAt[position] : NONE
  }
  const stem = (arm: Arm) => {
    const position = placements.get(arm)
    return position ? stemAt[position] : NONE
  }

  return {
    ...anchor,
    scale: Math.min(1, (anchor.x - EDGE) / -left, (anchor.y - EDGE) / -top),
    shapes: {
      core: shape({ x: -CORE, y: -CORE, w: CORE * 2, h: CORE * 2 }, CORE),
      actions: shape(box('actions'), PANEL_RADIUS, DELAY.actions),
      time: shape(box('time'), PANEL_RADIUS, DELAY.time),
      view: shape(box('view'), PANEL_RADIUS, DELAY.view),
      'stem-actions': shape(stem('actions'), STEM / 2),
      'stem-time': shape(stem('time'), STEM / 2),
      'stem-view': shape(stem('view'), STEM / 2),
    },
    rays: rays(THICKNESS),
    boxes: { actions: box('actions'), time: box('time'), view: box('view') },
  }
}
