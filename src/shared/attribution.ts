// Each panelist's share of the consensus (#119), worked out by the app from the points the
// administrator traced to the panelists, with no model call.
//
// The share is a Shapley value. Take the consensus to be its points, each with its weight
// (AdminReport.points), and let a group of panelists "have" a point when at least one of them
// raised it. The value of a group is the weight of the points it has. A panelist's Shapley value
// is the weight it adds to the group before it, averaged over every order in which the panelists
// could join. A panelist adds a point only when it comes before all the others who raised it,
// which happens in one order out of k for a point k panelists raised. So each point's weight is
// split equally among the panelists who raised it, and the shares add up to the whole consensus.
//
// Beside it, `alone` is the weight of the points only that panelist raised: what the consensus
// would lose without it (leave one out). Pure functions, so offline scripts can check them.

import type { ConsensusPoint } from './types'

export interface Credit {
  /** Anonymous label ("A"). */
  panelist: string
  /** Its Shapley value, as a part of the points' whole weight (0 to 1). */
  share: number
  /** The weight of the points only it raised, as a part of the whole (0 to 1). */
  alone: number
  /** Points it raised, alone or with others. */
  raised: number
  /** Points only it raised. */
  only: number
  /** After a discussion: points it raised that another panelist took up. */
  taken: number
  /** After a discussion: points it took up, raised by others. */
  tookUp: number
}

export interface Attribution {
  /** One per panelist, in the order given. */
  credits: Credit[]
  /** The points' whole weight. */
  total: number
  /** The part of the whole weight that no panelist raised (0 to 1). */
  untraced: number
}

/** The panelists among `labels` that are on the panel, each once. */
function known(labels: string[] | undefined, panel: Set<string>): string[] {
  return [...new Set((labels ?? []).filter((label) => panel.has(label)))]
}

/**
 * Shares as whole percents that add up to what they cover (100, less any weight traced to no one),
 * by largest remainder: each gets its share rounded down, then the points left over go to the largest
 * remainders, the earlier one first on a tie. So the figures shown always add up.
 */
export function wholePercents(shares: number[], untraced = 0): number[] {
  const exact = shares.map((share) => share * 100)
  const floors = exact.map(Math.floor)
  let left = Math.round((1 - untraced) * 100) - floors.reduce((a, b) => a + b, 0)
  const order = exact.map((value, i) => ({ i, rest: value - floors[i] })).sort((a, b) => b.rest - a.rest || a.i - b.i)
  for (const { i, rest } of order) {
    if (left <= 0) break
    if (rest <= 0) continue
    floors[i]++
    left--
  }
  return floors
}

/** Each panelist's share of the consensus. null: no points, or none with any weight. */
export function attribute(points: ConsensusPoint[] | undefined, panelists: string[]): Attribution | null {
  const panel = new Set(panelists)
  const total = (points ?? []).reduce((sum, p) => sum + Math.max(0, p.weight), 0)
  if (!points || total <= 0) return null
  const credit = new Map(
    panelists.map((panelist) => [panelist, { panelist, share: 0, alone: 0, raised: 0, only: 0, taken: 0, tookUp: 0 } as Credit])
  )
  let untraced = 0
  for (const point of points) {
    const weight = Math.max(0, point.weight)
    const raisers = known(point.raised_by, panel)
    if (raisers.length === 0) {
      untraced += weight
      continue
    }
    // Who holds it in the end without having raised it took it up from the others.
    const takers = known(point.held_by, panel).filter((label) => !raisers.includes(label))
    for (const label of raisers) {
      const c = credit.get(label)!
      c.share += weight / raisers.length
      c.raised++
      if (raisers.length === 1) {
        c.alone += weight
        c.only++
      }
      if (takers.length > 0) c.taken++
    }
    for (const label of takers) credit.get(label)!.tookUp++
  }
  const credits = [...credit.values()].map((c) => ({ ...c, share: c.share / total, alone: c.alone / total }))
  return { credits, total, untraced: untraced / total }
}
