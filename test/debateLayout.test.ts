import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { ALL, strandsOf, type DebateEdge, type DebateStrand } from '../src/shared/debate'
import { along, arrowsOf, spots, CX, CY, HUB, NODE, W, type Arrow, type Spot } from '../src/shared/debateLayout'

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F']
const far = (a: Spot, b: Spot): number => Math.hypot(a.x - b.x, a.y - b.y)
const MIDDLE = { x: CX, y: CY }

/** A panel of n, each at its spot. */
function panel(n: number): Map<string, Spot> {
  const placed = spots(n)
  return new Map(LETTERS.slice(0, n).map((label, i) => [label, placed[i]]))
}

/** One point from every panelist to every other and, with `toAll`, one to the whole panel. */
function everyPair(n: number, toAll: boolean): DebateStrand[] {
  const edges: DebateEdge[] = []
  for (const from of LETTERS.slice(0, n)) {
    let raised = 0
    for (const to of [...LETTERS.slice(0, n).filter((label) => label !== from), ...(toAll ? [ALL] : [])]) edges.push({ id: `${from}${++raised}`, from, to, turn: 1, state: 'open' })
  }
  return strandsOf(edges)
}

/** An arrow's line and head, as spots along them. */
function traced(arrow: Arrow): Spot[] {
  return [...Array.from({ length: 41 }, (_, i) => along(arrow.from, arrow.control, arrow.neck, i / 40)), arrow.tip]
}

describe('where the graph of a debate puts its panelists (#148)', () => {
  test('around an oval inside the picture, the first at the top, and two side by side', () => {
    for (let n = 1; n <= 6; n++) {
      const placed = spots(n)
      assert.equal(placed.length, n)
      for (const spot of placed) assert.ok(spot.x > NODE && spot.x < W - NODE && spot.y > NODE, `${n}: inside the picture`)
      // No two discs touch.
      for (const a of placed) for (const b of placed) if (a !== b) assert.ok(far(a, b) > 2 * NODE + 20, `${n}: apart`)
    }
    assert.deepEqual([Math.round(spots(3)[0].x), spots(3)[0].side], [CX, 'top'])
    const [left, right] = spots(2)
    assert.equal(Math.round(left.y), Math.round(right.y))
    assert.deepEqual([left.side, right.side], ['left', 'right'])
    assert.ok(left.x < right.x)
  })
})

describe('how the graph of a debate draws its arrows (#148)', () => {
  test('an arrow runs from its author’s disc to its addressee’s, or to the ring for a point put to all', () => {
    for (let n = 2; n <= 6; n++) {
      const where = panel(n)
      const arrows = arrowsOf(everyPair(n, true), where, true)
      assert.equal(arrows.length, n * n)
      for (const arrow of arrows) {
        const { from, to } = arrow.strand
        assert.ok(Math.abs(far(arrow.from, where.get(from)!) - (NODE + 3)) < 0.01, `${n} ${arrow.key}: leaves its author's disc`)
        const end = to === ALL ? MIDDLE : where.get(to)!
        assert.ok(Math.abs(far(arrow.tip, end) - ((to === ALL ? HUB : NODE) + 3)) < 0.01, `${n} ${arrow.key}: ends at its addressee`)
      }
    }
  })

  test('no arrow between two panelists runs through the ring, which would read as two arrows', () => {
    for (let n = 2; n <= 6; n++) {
      for (const arrow of arrowsOf(everyPair(n, true), panel(n), true)) {
        if (arrow.strand.to === ALL) continue
        const nearest = Math.min(...traced(arrow).map((spot) => far(spot, MIDDLE)))
        assert.ok(nearest >= HUB + 7, `${n} panelists, ${arrow.strand.from} to ${arrow.strand.to}: ${nearest.toFixed(1)} from the middle`)
      }
    }
    // Several arrows the same way, on the lines that pass nearest the middle.
    for (const n of [4, 5, 6]) {
      const edges: DebateEdge[] = ['A1', 'A2', 'A3'].map((id) => ({ id, from: 'A', to: LETTERS[Math.floor(n / 2)], turn: 1, state: 'open' as const }))
      const back: DebateEdge[] = ['X1', 'X2'].map((id) => ({ id, from: LETTERS[Math.floor(n / 2)], to: 'A', turn: 1, state: 'open' as const }))
      for (const arrow of arrowsOf(strandsOf([...edges, ...back]), panel(n), true)) {
        const nearest = Math.min(...traced(arrow).map((spot) => far(spot, MIDDLE)))
        assert.ok(nearest >= HUB + 7, `${n} panelists, ${arrow.key}: ${nearest.toFixed(1)} from the middle`)
      }
    }
  })

  test('no arrow runs through the disc of a third panelist', () => {
    for (let n = 3; n <= 6; n++) {
      const where = panel(n)
      for (const hub of [true, false]) {
        for (const arrow of arrowsOf(everyPair(n, hub), where, hub)) {
          for (const [label, disc] of where) {
            if (label === arrow.strand.from || label === arrow.strand.to) continue
            const nearest = Math.min(...traced(arrow).map((spot) => far(spot, disc)))
            assert.ok(nearest >= NODE + 4, `${n} panelists, ${arrow.strand.from} to ${arrow.strand.to} past ${label}: ${nearest.toFixed(1)}`)
          }
        }
      }
    }
  })

  test('an arrow and the arrow back run beside each other, and arrows the same way fan out', () => {
    for (let n = 2; n <= 6; n++) {
      for (const hub of [true, false]) {
        const arrows = arrowsOf(everyPair(n, hub), panel(n), hub)
        for (const arrow of arrows) {
          const back = arrows.find((other) => other.strand.from === arrow.strand.to && other.strand.to === arrow.strand.from)
          if (!back) continue
          const apart = far(along(arrow.from, arrow.control, arrow.neck, 0.5), along(back.from, back.control, back.neck, 0.5))
          assert.ok(apart >= 12, `${n} panelists, ${arrow.strand.from} and ${arrow.strand.to}: ${apart.toFixed(1)} apart`)
        }
      }
    }
    const three: DebateEdge[] = ['A1', 'A2', 'A3'].map((id) => ({ id, from: 'A', to: 'B', turn: 1, state: 'open' as const }))
    const fan = arrowsOf(strandsOf(three), panel(3), false).map((arrow) => along(arrow.from, arrow.control, arrow.neck, 0.5))
    assert.ok(far(fan[0], fan[1]) >= 8 && far(fan[1], fan[2]) >= 8)
  })

  test('each arrow wears its point’s number, clear of the other numbers, the ring and the discs', () => {
    // Every pair of three and of four panelists, each with a point put to all: 9 and 16 arrows.
    for (const n of [2, 3, 4]) {
      const where = panel(n)
      const arrows = arrowsOf(everyPair(n, true), where, true)
      assert.deepEqual(arrows.map((arrow) => arrow.chip), arrows.map((arrow) => arrow.strand.edges[0].id))
      for (const arrow of arrows) {
        for (const other of arrows) {
          if (other === arrow) continue
          assert.ok(Math.abs(arrow.middle.x - other.middle.x) >= 25 || Math.abs(arrow.middle.y - other.middle.y) >= 15, `${n}: ${arrow.chip} on ${other.chip}`)
        }
        assert.ok(far(arrow.middle, MIDDLE) >= HUB + 14, `${n}: ${arrow.chip} on the ring`)
        for (const disc of where.values()) assert.ok(far(arrow.middle, disc) >= NODE + 13, `${n}: ${arrow.chip} on a disc`)
      }
    }
  })

  test('past sixteen arrows only those that stand for several points keep a number, and it says how many', () => {
    const crowded = arrowsOf(everyPair(5, true), panel(5), true)
    assert.equal(crowded.length, 25)
    assert.ok(crowded.every((arrow) => arrow.chip === null))
    const edges: DebateEdge[] = ['A1', 'A2', 'A3', 'A4', 'A5'].map((id, i) => ({ id, from: 'A', to: 'B', turn: 1, state: i < 3 ? ('accepted' as const) : ('rejected' as const) }))
    const shared = arrowsOf(strandsOf(edges), panel(3), false)
    assert.deepEqual(shared.map((arrow) => [arrow.key, arrow.chip]), [['A1', '×3'], ['A4', '×2']])
  })

  test('a point between panelists with no spot is left out, and no arrows make no picture', () => {
    const stray: DebateEdge = { id: 'D1', from: 'D', to: 'A', turn: 1, state: 'open' }
    assert.deepEqual(arrowsOf(strandsOf([stray]), panel(3), false), [])
    assert.deepEqual(arrowsOf([], panel(3), true), [])
  })
})
