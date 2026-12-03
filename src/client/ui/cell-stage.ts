import { type RefObject, useLayoutEffect, useRef, useState } from 'react'
import { createCandy, MOST_SHAPES } from './candy.js'
import { type Arm, type CellLayout, type Rect, SHAPE_NAMES, type Shape, type Size } from './cell-geometry.js'
import { createMotion, EASE, GROW, PRESS, SHRINK, type Timing, TRAVEL } from './cell-motion.js'

export type Phase = 'closed' | 'open' | 'closing'

export interface Scene {
  readonly layout: CellLayout
  readonly phase: Phase
  readonly pressed: boolean
  readonly dark: boolean
  readonly reduced: boolean
  readonly viewport: Size
}

export interface GelFrame {
  readonly x: number
  readonly y: number
  readonly scale: number
  readonly arms: Readonly<Record<Arm, Shape>>
}

export type Reveal = (frame: GelFrame, settled: boolean) => void

export const MOTION = {
  travel: { duration: 560, delay: 0, curve: TRAVEL },
  grow: { duration: 520, delay: 0, curve: GROW },
  shrink: { duration: 380, delay: 0, curve: SHRINK },
  press: { duration: 140, delay: 0, curve: PRESS },
  body: { duration: 320, delay: 0, curve: EASE },
} as const satisfies Record<string, Timing>

const INSTANT: Timing = { duration: 0, delay: 0, curve: EASE }
const BODY = { resting: 0.58, open: 0.84 } as const
const GLOW = 34
const SLACK = 0.06
const FIELD_MARGIN = 40
const NOWHERE: Rect = { x: 0, y: 0, w: 0, h: 0 }

function shapesOf(layout: CellLayout): (readonly [string, Shape])[] {
  return [
    ...SHAPE_NAMES.map((name) => [name, layout.shapes[name]] as const),
    ...layout.rays.map((ray, index) => [`ray ${index}`, ray] as const),
  ]
}

function timingOf(scene: Scene, shape: Shape): Timing {
  if (scene.reduced) return INSTANT
  if (scene.phase === 'closing') return MOTION.shrink
  if (scene.pressed) return MOTION.press
  return { ...MOTION.grow, delay: scene.phase === 'open' ? shape.delay : 0 }
}

function union(first: Rect, second: Rect): Rect {
  if (first.w <= 0 || first.h <= 0) return second
  if (second.w <= 0 || second.h <= 0) return first
  const x = Math.min(first.x, second.x)
  const y = Math.min(first.y, second.y)
  return {
    x,
    y,
    w: Math.max(first.x + first.w, second.x + second.w) - x,
    h: Math.max(first.y + first.h, second.y + second.h) - y,
  }
}

function contains(outer: Rect, inner: Rect) {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

function extentOf(shape: Shape): Rect {
  const angle = (shape.turn * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const centre = { x: shape.x + (cos * shape.w) / 2, y: shape.y + shape.h / 2 + (sin * shape.w) / 2 }
  const reach = {
    x: (Math.abs(cos) * shape.w + Math.abs(sin) * shape.h) / 2,
    y: (Math.abs(sin) * shape.w + Math.abs(cos) * shape.h) / 2,
  }
  return { x: centre.x - reach.x, y: centre.y - reach.y, w: reach.x * 2, h: reach.y * 2 }
}

function onScreen(extent: Rect, anchor: { readonly x: number; readonly y: number }, scale: number): Rect {
  return {
    x: anchor.x + (extent.x - GLOW) * scale,
    y: anchor.y + (extent.y - GLOW) * scale,
    w: (extent.w + GLOW * 2) * scale,
    h: (extent.h + GLOW * 2) * scale,
  }
}

function widened(rect: Rect): Rect {
  const x = rect.w * SLACK
  const y = rect.h * SLACK
  return { x: rect.x - x, y: rect.y - y, w: rect.w + x * 2, h: rect.h + y * 2 }
}

function snapped(rect: Rect, ratio: number, viewport: Size): Rect {
  const x = Math.max(0, Math.floor(rect.x * ratio) / ratio)
  const y = Math.max(0, Math.floor(rect.y * ratio) / ratio)
  const right = Math.min(viewport.w, Math.ceil((rect.x + rect.w) * ratio) / ratio)
  const bottom = Math.min(viewport.h, Math.ceil((rect.y + rect.h) * ratio) / ratio)
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) }
}

function fieldOf(extent: Rect): Rect {
  return {
    x: extent.x - FIELD_MARGIN,
    y: extent.y - FIELD_MARGIN,
    w: extent.w + FIELD_MARGIN * 2,
    h: extent.h + FIELD_MARGIN * 2,
  }
}

function createStage(canvas: HTMLCanvasElement, reveal: Reveal) {
  const motion = createMotion()
  const boxes = new Float32Array(MOST_SHAPES * 4)
  const turns = new Float32Array(MOST_SHAPES * 4)
  let scene: Scene | undefined
  let frame = 0
  let placed = NOWHERE
  let ratio = 0
  function request() {
    if (frame === 0) frame = requestAnimationFrame(paint)
  }
  const candy = createCandy(canvas, request)
  if (!candy) return undefined

  const place = (rect: Rect) => {
    placed = rect
    ratio = window.devicePixelRatio || 1
    canvas.width = Math.round(rect.w * ratio)
    canvas.height = Math.round(rect.h * ratio)
    Object.assign(canvas.style, {
      left: `${rect.x}px`,
      top: `${rect.y}px`,
      width: `${rect.w}px`,
      height: `${rect.h}px`,
    })
  }

  const targetOf = (shown: Scene) =>
    shapesOf(shown.layout).reduce(
      (all, [, shape]) => (shape.w > 0 && shape.h > 0 ? union(all, extentOf(shape)) : all),
      NOWHERE,
    )

  const sample = (name: string, target: Shape, now: number): Shape => {
    const [x = 0, y = 0, turn = 0] = motion.at(`${name} transform`, now)
    const [w = 0] = motion.at(`${name} width`, now)
    const [h = 0] = motion.at(`${name} height`, now)
    const [radius = 0] = motion.at(`${name} radius`, now)
    return { ...target, x, y, w, h, radius, turn }
  }

  const paint = (now: number) => {
    frame = 0
    if (!scene) return
    motion.begin(now)
    const [anchorX = 0, anchorY = 0] = motion.at('anchor', now)
    const [scale = 1] = motion.at('scale', now)
    const [body = BODY.resting] = motion.at('body', now)
    let count = 0
    let extent = NOWHERE
    for (const [name, target] of shapesOf(scene.layout)) {
      const shape = sample(name, target, now)
      const { x, y, w, h, radius, turn } = shape
      if (w < 0.5 || h < 0.5 || count >= MOST_SHAPES) continue
      const angle = (turn * Math.PI) / 180
      boxes.set([x + (Math.cos(angle) * w) / 2, y + h / 2 + (Math.sin(angle) * w) / 2, w / 2, h / 2], count * 4)
      turns.set([Math.cos(angle), Math.sin(angle), radius, 0], count * 4)
      extent = union(extent, extentOf(shape))
      count += 1
    }
    const anchor = { x: anchorX, y: anchorY }
    const pixels = window.devicePixelRatio || 1
    const goal = targetOf(scene)
    const needed = snapped(onScreen(extent, anchor, scale), pixels, scene.viewport)
    const wanted = union(needed, snapped(onScreen(goal, scene.layout, scene.layout.scale), pixels, scene.viewport))
    const settled = motion.settled(now)
    const { shapes } = scene.layout
    reveal(
      {
        x: anchorX,
        y: anchorY,
        scale,
        arms: {
          actions: sample('actions', shapes.actions, now),
          time: sample('time', shapes.time, now),
          view: sample('view', shapes.view, now),
        },
      },
      settled,
    )
    if (ratio !== pixels || !contains(placed, wanted)) place(snapped(widened(wanted), pixels, scene.viewport))
    else if (settled && placed.w * placed.h > needed.w * needed.h * 1.5) place(needed)
    candy.reserve(fieldOf(union(extent, goal)))
    const scissor = [
      Math.max(0, Math.floor((needed.x - placed.x) * ratio)),
      Math.max(0, Math.floor((needed.y - placed.y) * ratio)),
      Math.min(canvas.width, Math.ceil(needed.w * ratio)),
      Math.min(canvas.height, Math.ceil(needed.h * ratio)),
    ] as const
    candy.paint({
      boxes,
      turns,
      count,
      field: fieldOf(extent),
      origin: [(placed.x - anchor.x) / scale, (placed.y - anchor.y) / scale],
      unit: 1 / (ratio * scale),
      scale,
      body,
      dark: scene.dark,
      scissor,
    })
    if (!settled) frame = requestAnimationFrame(paint)
  }

  return {
    show(next: Scene) {
      const now = performance.now()
      const repaint = scene?.dark !== next.dark
      scene = next
      const { layout } = next
      const travel = next.reduced ? INSTANT : MOTION.travel
      motion.aim('anchor', [layout.x, layout.y], travel, now)
      motion.aim('scale', [layout.scale], travel, now)
      motion.aim('body', [next.phase === 'open' ? BODY.open : BODY.resting], next.reduced ? INSTANT : MOTION.body, now)
      for (const [name, shape] of shapesOf(layout)) {
        const timing = timingOf(next, shape)
        motion.aim(`${name} transform`, [shape.x, shape.y, shape.turn], timing, now)
        motion.aim(`${name} width`, [shape.w], timing, now)
        motion.aim(`${name} height`, [shape.h], timing, now)
        motion.aim(`${name} radius`, [shape.radius], timing, now)
      }
      if (repaint || !motion.settled(now)) request()
    },
    stop() {
      cancelAnimationFrame(frame)
      frame = 0
    },
  }
}

export function useCandy(canvas: RefObject<HTMLCanvasElement | null>, scene: Scene, reveal: Reveal): boolean {
  const stage = useRef<ReturnType<typeof createStage>>(undefined)
  const [drawn, setDrawn] = useState(true)
  useLayoutEffect(() => {
    const element = canvas.current
    if (!element) return
    const created = createStage(element, reveal)
    stage.current = created
    setDrawn(created !== undefined)
    return () => {
      created?.stop()
      stage.current = undefined
    }
  }, [canvas, reveal])
  useLayoutEffect(() => {
    stage.current?.show(scene)
  })
  return drawn
}
