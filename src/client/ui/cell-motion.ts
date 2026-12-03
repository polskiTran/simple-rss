export type Ease = (progress: number) => number

export interface Curve {
  readonly css: string
  readonly ease: Ease
}

export interface Timing {
  readonly duration: number
  readonly delay: number
  readonly curve: Curve
}

function cubicBezier(x1: number, y1: number, x2: number, y2: number): Curve {
  const cx = 3 * x1
  const bx = 3 * (x2 - x1) - cx
  const ax = 1 - cx - bx
  const cy = 3 * y1
  const by = 3 * (y2 - y1) - cy
  const ay = 1 - cy - by
  const xAt = (t: number) => ((ax * t + bx) * t + cx) * t
  const yAt = (t: number) => ((ay * t + by) * t + cy) * t
  const slopeAt = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const solve = (x: number) => {
    let t = x
    for (let step = 0; step < 8; step++) {
      const error = xAt(t) - x
      if (Math.abs(error) < 1e-6) return t
      const slope = slopeAt(t)
      if (Math.abs(slope) < 1e-6) break
      t -= error / slope
    }
    let low = 0
    let high = 1
    t = x
    while (high - low > 1e-6) {
      if (xAt(t) < x) low = t
      else high = t
      t = (low + high) / 2
    }
    return t
  }
  return {
    css: `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`,
    ease: (progress) => (progress <= 0 ? 0 : progress >= 1 ? 1 : yAt(solve(progress))),
  }
}

export const TRAVEL = cubicBezier(0.32, 1.18, 0.42, 1)
export const GROW = cubicBezier(0.3, 1.25, 0.4, 1)
export const SHRINK = cubicBezier(0.5, 0, 0.2, 1)
export const PRESS = cubicBezier(0.23, 1, 0.32, 1)
export const EASE = cubicBezier(0.25, 0.1, 0.25, 1)

interface Track {
  readonly from: readonly number[]
  readonly to: readonly number[]
  readonly timing: Timing
  start: number
}

function sampled(track: Track, now: number): readonly number[] {
  const start = Number.isNaN(track.start) ? now : track.start
  const { duration, delay, curve } = track.timing
  const eased = duration <= 0 ? 1 : curve.ease((now - start - delay) / duration)
  return track.to.map((end, index) => {
    const begin = track.from[index] ?? end
    return begin + (end - begin) * eased
  })
}

export function createMotion() {
  const tracks = new Map<string, Track>()
  return {
    aim(key: string, to: readonly number[], timing: Timing, now: number) {
      const current = tracks.get(key)
      if (current?.to.every((value, index) => value === to[index])) return
      tracks.set(
        key,
        current
          ? { from: sampled(current, now), to, timing, start: Number.NaN }
          : { from: to, to, timing: { ...timing, duration: 0, delay: 0 }, start: Number.NaN },
      )
    },
    at(key: string, now: number): readonly number[] {
      const track = tracks.get(key)
      return track ? sampled(track, now) : []
    },
    begin(now: number) {
      for (const track of tracks.values()) if (Number.isNaN(track.start)) track.start = now
    },
    settled(now: number) {
      return [...tracks.values()].every(
        (track) => !Number.isNaN(track.start) && now >= track.start + track.timing.delay + track.timing.duration,
      )
    },
  }
}

export type Motion = ReturnType<typeof createMotion>
