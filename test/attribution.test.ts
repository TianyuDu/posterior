import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { attribute, wholePercents } from '../src/shared/attribution'
import type { ConsensusPoint } from '../src/shared/types'
import { between, labels, seeded } from './helpers'

/** The Shapley value from its definition: the weight each panelist adds, over every order of joining. */
function bruteShapley(points: ConsensusPoint[], panelists: string[]): Map<string, number> {
  const value = (group: Set<string>) =>
    points.reduce((sum, p) => sum + (p.raised_by.some((label) => group.has(label)) ? Math.max(0, p.weight) : 0), 0)
  const shares = new Map(panelists.map((label) => [label, 0]))
  let orders = 0
  const permute = (rest: string[], before: string[]) => {
    if (rest.length === 0) {
      orders++
      const group = new Set<string>()
      for (const label of before) {
        const without = value(group)
        group.add(label)
        shares.set(label, shares.get(label)! + value(group) - without)
      }
      return
    }
    rest.forEach((label, i) => permute([...rest.slice(0, i), ...rest.slice(i + 1)], [...before, label]))
  }
  permute(panelists, [])
  for (const [label, share] of shares) shares.set(label, share / orders)
  return shares
}

function randomPanel(random: () => number): { points: ConsensusPoint[]; panelists: string[] } {
  const panelists = labels(between(random, 1, 6))
  const points = Array.from({ length: between(random, 1, 8) }, (_, i) => ({
    point: `point ${i}`,
    weight: between(random, 1, 3),
    raised_by: panelists.filter(() => random() < 0.4),
  }))
  return { points, panelists }
}

describe('attribute', () => {
  test('matches the Shapley value worked out over every order, on 300 random panels', () => {
    const random = seeded(119)
    for (let n = 0; n < 300; n++) {
      const { points, panelists } = randomPanel(random)
      const result = attribute(points, panelists)
      assert.ok(result, `panel ${n}`)
      const brute = bruteShapley(points, panelists)
      for (const credit of result.credits) {
        assert.ok(Math.abs(credit.share * result.total - brute.get(credit.panelist)!) < 1e-9, `panel ${n}, ${credit.panelist}`)
      }
      // Efficiency: the shares and the untraced part make up the whole.
      const sum = result.credits.reduce((s, c) => s + c.share, 0)
      assert.ok(Math.abs(sum + result.untraced - 1) < 1e-9, `panel ${n} adds up`)
    }
  })

  test('splits a point equally among those who raised it, and counts what only one raised', () => {
    const points: ConsensusPoint[] = [
      { point: 'bottom line', weight: 3, raised_by: ['A', 'B', 'C'] },
      { point: 'supporting', weight: 2, raised_by: ['A'] },
      { point: 'caveat', weight: 1, raised_by: ['B', 'B', 'Z'] }, // a repeat and an unknown label count once and not at all
    ]
    const result = attribute(points, ['A', 'B', 'C'])!
    assert.equal(result.total, 6)
    assert.equal(result.untraced, 0)
    const [a, b, c] = result.credits
    assert.deepEqual([a.panelist, b.panelist, c.panelist], ['A', 'B', 'C'])
    assert.ok(Math.abs(a.share - 3 / 6) < 1e-12)
    assert.ok(Math.abs(b.share - 2 / 6) < 1e-12)
    assert.ok(Math.abs(c.share - 1 / 6) < 1e-12)
    assert.deepEqual([a.raised, a.only, a.alone], [2, 1, 2 / 6])
    assert.deepEqual([b.raised, b.only, b.alone], [2, 1, 1 / 6])
    assert.deepEqual([c.raised, c.only, c.alone], [1, 0, 0])
  })

  test('a point nobody on the panel raised is untraced', () => {
    const result = attribute(
      [
        { point: 'ours', weight: 1, raised_by: ['A'] },
        { point: "the administrator's", weight: 3, raised_by: [] },
      ],
      ['A', 'B'],
    )!
    assert.equal(result.untraced, 0.75)
    assert.equal(result.credits[0].share, 0.25)
    assert.equal(result.credits[1].share, 0)
  })

  test('after a discussion, who took a point up from whom', () => {
    const result = attribute([{ point: 'p', weight: 2, raised_by: ['A'], round: 0, held_by: ['A', 'B', 'C'] }], ['A', 'B', 'C'])!
    const [a, b, c] = result.credits
    assert.equal(a.taken, 1)
    assert.equal(b.tookUp, 1)
    assert.equal(c.tookUp, 1)
    // Taking a point up earns no share.
    assert.equal(b.share, 0)
  })

  test('no points, or no weight: null; a negative weight counts as none', () => {
    assert.equal(attribute(undefined, ['A']), null)
    assert.equal(attribute([], ['A']), null)
    assert.equal(attribute([{ point: 'p', weight: 0, raised_by: ['A'] }], ['A']), null)
    const result = attribute(
      [
        { point: 'p', weight: -5, raised_by: ['A'] },
        { point: 'q', weight: 1, raised_by: ['B'] },
      ],
      ['A', 'B'],
    )!
    assert.deepEqual(
      result.credits.map((c) => c.share),
      [0, 1],
    )
  })
})

describe('wholePercents', () => {
  test('always adds up to what the shares cover, on 1000 random splits', () => {
    const random = seeded(7)
    for (let n = 0; n < 1000; n++) {
      const raw = Array.from({ length: between(random, 1, 9) }, () => random())
      const untraced = random() < 0.3 ? Math.round(random() * 40) / 100 : 0
      const sum = raw.reduce((a, b) => a + b, 0)
      const shares = raw.map((r) => (r / sum) * (1 - untraced))
      const percents = wholePercents(shares, untraced)
      assert.equal(
        percents.reduce((a, b) => a + b, 0),
        Math.round((1 - untraced) * 100),
        `split ${n}`,
      )
      percents.forEach((p, i) => assert.ok(Math.abs(p - shares[i] * 100) < 1, `split ${n}, share ${i} within a point`))
    }
  })

  test('gives the leftover points to the largest remainders, the earlier one on a tie', () => {
    assert.deepEqual(wholePercents([1 / 3, 1 / 3, 1 / 3]), [34, 33, 33])
    assert.deepEqual(wholePercents([0.125, 0.875]), [13, 87])
    assert.deepEqual(wholePercents([0.5, 0.5]), [50, 50])
    assert.deepEqual(wholePercents([0.2, 0.3], 0.5), [20, 30])
    assert.deepEqual(wholePercents([1, 0]), [100, 0])
  })
})
