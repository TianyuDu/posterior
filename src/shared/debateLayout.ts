import { ALL, type DebateStrand } from './debate'

/**
 * Where the graph of a debate (#148) puts its panelists and how it draws its arrows. Geometry only,
 * in the drawing's own units, so that it is tested without a window: no arrow between two
 * panelists may run through the ring that stands for the whole panel, or it would read as two
 * arrows; and no number may be written over another.
 */

/** The drawing's width; it scales to the width it is given, and is as tall as its panelists need. */
export const W = 560
export const CX = W / 2
export const CY = 150
const RX = 124
const RY = 96
/** A panelist's disc, the size of its avatar in the chat. */
export const NODE = 15
/** The whole panel's, in the middle, for the points put to all. */
export const HUB = 13
const HEAD = 7
/** How near the middle an arrow between two panelists passes at most, while the ring is there. */
const CLEAR = HUB + 14

export interface Spot {
  x: number
  y: number
}

export type Side = 'top' | 'right' | 'bottom' | 'left'

/** Where each of n panelists sits: around an oval, the first at the top; two sit side by side. */
export function spots(n: number): (Spot & { side: Side })[] {
  const start = n === 2 ? Math.PI : -Math.PI / 2
  return Array.from({ length: n }, (_, i) => {
    const angle = start + (i * 2 * Math.PI) / n
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)]
    // Its name is written on the side that faces away from the others.
    const side = Math.abs(cos) < 0.35 ? (sin < 0 ? 'top' : 'bottom') : cos > 0 ? 'right' : 'left'
    return { x: CX + RX * cos, y: CY + RY * sin, side }
  })
}

/** The spot at `gap` from `from`, on the way to `to`. */
function toward(from: Spot, to: Spot, gap: number): Spot {
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1
  return { x: from.x + ((to.x - from.x) * gap) / length, y: from.y + ((to.y - from.y) * gap) / length }
}

/** The spot at `t` (0 to 1) along a curve from `from` to `to`, bent toward `control`. */
export function along(from: Spot, control: Spot, to: Spot, t: number): Spot {
  const [a, b, c] = [(1 - t) * (1 - t), 2 * (1 - t) * t, t * t]
  return { x: a * from.x + b * control.x + c * to.x, y: a * from.y + b * control.y + c * to.y }
}

const at = (spot: Spot): string => `${spot.x.toFixed(1)} ${spot.y.toFixed(1)}`

export interface Arrow {
  strand: DebateStrand
  /** What tells it from the other arrows: its first point's number. */
  key: string
  /** Its line: a curve from `from`, bent toward `control`, to `neck`, where its head starts; the head ends at `tip`. */
  from: Spot
  control: Spot
  neck: Spot
  tip: Spot
  /** The line as an SVG path, and the head as a polygon's points. */
  line: string
  head: string
  /** Where its number is written. */
  middle: Spot
  /** What is written on it: its point's number, or how many points it stands for; null where the picture has no room for numbers. */
  chip: string | null
}

/**
 * How far each of `count` arrows from a to b bows to its right. The arrow back bows to its own
 * right, so the two run beside each other and not over each other; arrows the same way fan out.
 * One that bows toward the middle bows less, to keep clear of what is there. While the ring for the
 * whole panel is drawn, an arrow whose bow would take it through the ring stops short of it, or
 * goes round its far side.
 */
function bowsOf(count: number, a: Spot, b: Spot, hub: boolean): number[] {
  const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
  const right = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
  const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
  // The middle of the picture, seen from the straight line from a to b: how far to its right it lies, and how far along it.
  const beside = right.x * (CX - middle.x) + right.y * (CY - middle.y)
  const u = ((CX - a.x) * (b.x - a.x) + (CY - a.y) * (b.y - a.y)) / (length * length)
  // An arrow bowed by `bow` is `bow * share` from the straight line where it passes the middle.
  const share = 2 * u * (1 - u)
  const [first, wide] = beside > 0.5 ? [13, 19] : [22, 26]
  // Up to three side by side keep their distance; more are packed into the same room.
  const step = count <= 3 ? wide : (2 * wide) / (count - 1)
  const bows: number[] = []
  for (let k = 0; k < count; k++) {
    let bow = k === 0 ? first : Math.max(first + k * step, bows[k - 1] + step)
    if (hub && share > 0.18 && Math.abs(bow * share - beside) < CLEAR) {
      const short = (beside - CLEAR) / share
      bow = short >= (k === 0 ? 2 : bows[k - 1] + step * 0.6) ? short : (beside + CLEAR) / share
    }
    bows.push(bow)
  }
  return bows
}

/**
 * An arrow for each strand: from the panelist that raised its points to the one they were put to,
 * or to the ring in the middle for points put to all. `where`: each panelist's spot, by letter.
 * `hub`: the ring is drawn. A strand between panelists with no spot is left out.
 *
 * The numbers are written where they stand clear of each other, of the ring and of the discs, as
 * far as the arrows leave room; past sixteen arrows, only those that stand for several points keep
 * theirs.
 */
export function arrowsOf(strands: DebateStrand[], where: Map<string, Spot>, hub: boolean): Arrow[] {
  const together = new Map<string, DebateStrand[]>()
  for (const strand of strands) together.set(`${strand.from}>${strand.to}`, [...(together.get(`${strand.from}>${strand.to}`) ?? []), strand])
  const bows = new Map<string, number[]>()
  const written: Spot[] = []
  const discs = [...where.values()]
  const free = (spot: Spot): boolean =>
    written.every((other) => Math.abs(other.x - spot.x) >= 25 || Math.abs(other.y - spot.y) >= 15) &&
    (!hub || Math.hypot(spot.x - CX, spot.y - CY) >= HUB + 14) &&
    discs.every((disc) => Math.hypot(spot.x - disc.x, spot.y - disc.y) >= NODE + 13)

  return strands.flatMap((strand): Arrow[] => {
    const toAll = strand.to === ALL
    const a = where.get(strand.from)
    const b = toAll ? { x: CX, y: CY } : where.get(strand.to)
    if (!a || !b) return []
    const pair = `${strand.from}>${strand.to}`
    const group = together.get(pair)!
    const k = group.indexOf(strand)
    // Where it stands among those beside it: 0 for one alone, or for the middle one.
    const place = k - (group.length - 1) / 2
    if (!bows.has(pair)) bows.set(pair, toAll ? group.map((_, i) => (i - (group.length - 1) / 2) * 20) : bowsOf(group.length, a, b, hub))
    const bow = bows.get(pair)![k]
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1
    const right = { x: -(b.y - a.y) / length, y: (b.x - a.x) / length }
    const control = { x: (a.x + b.x) / 2 + right.x * bow, y: (a.y + b.y) / 2 + right.y * bow }
    const from = toward(a, control, NODE + 3)
    const tip = toward(b, control, (toAll ? HUB : NODE) + 3)
    const neck = toward(b, control, (toAll ? HUB : NODE) + 3 + HEAD)
    const across = { x: -(tip.y - neck.y) / HEAD, y: (tip.x - neck.x) / HEAD }
    const head = [tip, { x: neck.x + across.x * 3.6, y: neck.y + across.y * 3.6 }, { x: neck.x - across.x * 3.6, y: neck.y - across.y * 3.6 }]

    const points = strand.edges.length
    const chip = points > 1 ? `×${points}` : strands.length <= 16 && group.length <= 3 ? strand.edges[0].id : null
    // Nearer its own end than the middle, so the number of the arrow back, nearer the other end, stands clear of it;
    // more than three side by side spread theirs along their length.
    const span = group.length <= 3 ? Math.min(0.72, Math.max(0.22, 0.42 + place * 0.16)) : 0.2 + (0.54 * k) / (group.length - 1)
    let middle = along(from, control, neck, span)
    if (chip) {
      // Where it would stand on another number, on the ring or on a disc, it moves along its arrow to the nearest free place.
      const found = [0, -0.1, 0.1, -0.2, 0.2, 0.3, -0.3, 0.4, -0.4]
        .map((shift) => span + shift)
        .filter((t) => t >= 0.14 && t <= 0.86)
        .map((t) => along(from, control, neck, t))
        .find(free)
      middle = found ?? middle
      written.push(middle)
    }
    return [
      {
        strand,
        key: strand.edges[0].id,
        from,
        control,
        neck,
        tip,
        line: `M${at(from)} Q${at(control)} ${at(neck)}`,
        head: head.map((spot) => `${spot.x.toFixed(1)},${spot.y.toFixed(1)}`).join(' '),
        middle,
        chip
      }
    ]
  })
}
