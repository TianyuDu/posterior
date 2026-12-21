import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { consensusLevel, CONSENSUS_LEVELS, panelFacts } from '../src/shared/consensus'
import { axisFor, axisPosition, formatValue, pooledFormat, poolQuantity, poolRanges, rangeOf, rangeText, type Range } from '../src/shared/estimates'
import type { MatrixFactor } from '../src/shared/types'
import { between, seeded } from './helpers'

const close = (actual: number, expected: number, tolerance: number, what = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${what} ${actual} is not within ${tolerance} of ${expected}`)

const position = (panelist: string, low: number | null, likely: number | null, high: number | null) => ({ panelist, low, likely, high, note: '' })

describe('rangeOf', () => {
  test('puts an estimate in order and completes it', () => {
    assert.deepEqual(rangeOf({ low: 1, likely: 2, high: 3 }), { low: 1, likely: 2, high: 3 })
    assert.deepEqual(rangeOf({ low: 3, likely: 2, high: 1 }), { low: 1, likely: 2, high: 3 })
    assert.deepEqual(rangeOf({ low: null, likely: 5, high: null }), { low: 5, likely: 5, high: 5 })
    assert.deepEqual(rangeOf({ low: 1, likely: null, high: 3 }), { low: 1, likely: null, high: 3 })
    assert.deepEqual(rangeOf({ low: 2, likely: null, high: null }), { low: 2, likely: null, high: 2 })
  })

  test('a likely value outside the range widens it', () => {
    assert.deepEqual(rangeOf({ low: 1, likely: 9, high: 3 }), { low: 1, likely: 9, high: 9 })
    assert.deepEqual(rangeOf({ low: 4, likely: 0.5, high: 6 }), { low: 0.5, likely: 0.5, high: 6 })
  })

  test('no number, or none that is finite: no estimate', () => {
    assert.equal(rangeOf({ low: null, likely: null, high: null }), null)
    assert.equal(rangeOf({ low: NaN, likely: Infinity, high: null }), null)
  })
})

describe('poolRanges', () => {
  test("one panelist's low, likely and high come back as the 10th, 50th and 90th percentiles", () => {
    for (const r of [
      { low: 10, likely: 20, high: 50 }, // all positive: log scale, lopsided
      { low: -5, likely: 0, high: 15 }, // linear, lopsided
      { low: 100, likely: null, high: 400 },
    ]) {
      const pool = poolRanges([r])!
      close(pool.low, r.low, 1e-4 * Math.abs(r.high - r.low), 'low')
      close(pool.median, r.likely ?? Math.sqrt(r.low * r.high), 1e-4 * Math.abs(r.high - r.low), 'median')
      close(pool.high, r.high, 1e-4 * Math.abs(r.high - r.low), 'high')
      assert.equal(pool.count, 1)
      assert.equal(pool.overlap, null)
      assert.deepEqual(pool.span, [r.low, r.high])
    }
  })

  test('pools on a log scale only when every value is positive', () => {
    assert.equal(poolRanges([{ low: 1, likely: 2, high: 3 }])!.log, true)
    assert.equal(poolRanges([{ low: 0, likely: 2, high: 3 }])!.log, false)
    assert.equal(poolRanges([{ low: 1, likely: 2, high: 3 }, { low: -1, likely: 0, high: 1 }])!.log, false)
  })

  test('two mirror-image ranges pool to a median halfway between them', () => {
    const pool = poolRanges([
      { low: -10, likely: -5, high: 0 },
      { low: 0, likely: 5, high: 10 },
    ])!
    close(pool.median, 0, 1e-6, 'median')
    close(pool.low, -pool.high, 1e-6, 'symmetric ends')
    assert.deepEqual(pool.overlap, [0, 0])
  })

  test('the values inside every range, or none', () => {
    const ranges: Range[] = [
      { low: 1, likely: 2, high: 4 },
      { low: 3, likely: 5, high: 8 },
    ]
    assert.deepEqual(poolRanges(ranges)!.overlap, [3, 4])
    assert.equal(poolRanges([...ranges, { low: 6, likely: 7, high: 9 }])!.overlap, null)
  })

  test('on 300 random panels the pooled range is in order and inside the span', () => {
    const random = seeded(25)
    for (let n = 0; n < 300; n++) {
      const ranges = Array.from({ length: between(random, 1, 7) }, () => {
        const values = [random(), random(), random()].map((v) => (random() < 0.2 ? v * 200 - 100 : v * 1000 + 1)).sort((a, b) => a - b)
        return { low: values[0], likely: random() < 0.2 ? null : values[1], high: values[2] }
      })
      const pool = poolRanges(ranges)!
      const slack = 1e-9 * Math.max(1, Math.abs(pool.span[0]), Math.abs(pool.span[1]))
      assert.ok(pool.span[0] - slack <= pool.low && pool.low <= pool.median + slack, `panel ${n}: low ≤ median`)
      assert.ok(pool.median <= pool.high + slack && pool.high <= pool.span[1] + slack, `panel ${n}: median ≤ high`)
    }
  })

  test('nothing to pool: null', () => {
    assert.equal(poolRanges([]), null)
  })
})

describe('poolQuantity', () => {
  test('pools the panelists that gave a number and leaves out the rest', () => {
    const pool = poolQuantity({
      name: 'Startup cost',
      unit: 'USD',
      positions: [position('A', 100, 150, 200), position('B', null, null, null), position('C', 120, 160, 250)],
    })!
    assert.equal(pool.count, 2)
    assert.deepEqual(pool.overlap, [120, 200])
  })

  test('nobody gave a number: null', () => {
    assert.equal(poolQuantity({ name: 'x', unit: '', positions: [position('A', null, null, null)] }), null)
  })
})

describe('axisFor and axisPosition', () => {
  test('covers every value with ticks in order inside the axis, on 300 random sets', () => {
    const random = seeded(3)
    for (let n = 0; n < 300; n++) {
      const scale = 10 ** between(random, -3, 6)
      const values = Array.from({ length: between(random, 1, 8) }, () => (random() - (random() < 0.2 ? 0.5 : 0)) * scale)
      const axis = axisFor(values)
      for (const v of values) assert.ok(axis.min <= v && v <= axis.max, `set ${n}: ${v} on [${axis.min}, ${axis.max}]`)
      assert.ok(axis.ticks.length > 0, `set ${n} has ticks`)
      axis.ticks.forEach((t, i) => {
        const slack = 1e-9 * Math.max(Math.abs(axis.min), Math.abs(axis.max)) + 1e-12
        assert.ok(axis.min - slack <= t && t <= axis.max + slack, `set ${n}: tick ${t} inside`)
        if (i > 0) assert.ok(t > axis.ticks[i - 1], `set ${n}: ticks rise`)
      })
      for (const v of values) {
        const at = axisPosition(axis, v)
        assert.ok(at >= 0 && at <= 100, `set ${n}: ${v} at ${at}%`)
      }
    }
  })

  test('a log axis for positive values ten times apart or more, from zero when they come close to it', () => {
    assert.equal(axisFor([2, 20]).log, true)
    assert.equal(axisFor([2, 19]).log, false)
    assert.equal(axisFor([1, 9]).min, 0)
    assert.equal(axisFor([5, 9]).min > 0, true)
    assert.equal(axisFor([-1, 10]).log, false)
  })

  test('nothing to show, or one value', () => {
    assert.deepEqual(axisFor([]), { min: 0, max: 1, log: false, ticks: [0, 0.5, 1] })
    const one = axisFor([5])
    assert.ok(one.min < 5 && 5 < one.max)
  })

  test('positions run from 0 to 100 and stay on the axis', () => {
    const axis = { min: 0, max: 200, log: false, ticks: [] }
    assert.equal(axisPosition(axis, 0), 0)
    assert.equal(axisPosition(axis, 50), 25)
    assert.equal(axisPosition(axis, 300), 100)
    assert.equal(axisPosition(axis, -10), 0)
    const log = { min: 1, max: 100, log: true, ticks: [] }
    close(axisPosition(log, 10), 50, 1e-9)
    assert.equal(axisPosition(log, 0), 0)
    assert.equal(axisPosition({ min: 3, max: 3, log: false, ticks: [] }, 3), 0)
  })
})

describe('formatting', () => {
  test('pooled numbers keep enough digits to tell the median and the ends apart', () => {
    const random = seeded(11)
    for (let n = 0; n < 200; n++) {
      const base = 10 ** between(random, -2, 5)
      const ranges = Array.from({ length: between(random, 2, 5) }, () => {
        const mid = base * (1 + random())
        const spread = base * random() * (random() < 0.5 ? 0.01 : 1)
        return { low: mid - spread, likely: mid, high: mid + spread }
      })
      const pool = poolRanges(ranges)!
      const f = pooledFormat(pool)
      if (pool.low !== pool.high && pool.median - pool.low > pool.median * 1e-3 && pool.high - pool.median > pool.median * 1e-3) {
        assert.notEqual(f(pool.low), f(pool.median), `panel ${n}`)
        assert.notEqual(f(pool.median), f(pool.high), `panel ${n}`)
      }
    }
  })

  test('a range reads as likely (low–high), low–high, or one number', () => {
    assert.equal(rangeText({ low: 0.55, likely: 0.65, high: 0.75 }), `${formatValue(0.65)} (${formatValue(0.55)}–${formatValue(0.75)})`)
    assert.equal(rangeText({ low: 0.55, likely: null, high: 0.75 }), `${formatValue(0.55)}–${formatValue(0.75)}`)
    assert.equal(rangeText({ low: 3, likely: 3, high: 3 }), formatValue(3))
  })
})

describe('the consensus scale', () => {
  test('its bands cover 0 to 100 without gaps or overlaps, strongest first', () => {
    for (let i = 0; i < CONSENSUS_LEVELS.length; i++) {
      const level = CONSENSUS_LEVELS[i]
      assert.ok(level.min <= level.max, level.label)
      if (i === 0) assert.equal(level.max, 100)
      else assert.equal(level.max, CONSENSUS_LEVELS[i - 1].min - 1, `${level.label} meets the band above`)
    }
    assert.equal(CONSENSUS_LEVELS[CONSENSUS_LEVELS.length - 1].min, 0)
  })

  test('every score falls in its band; a score off the scale goes to the nearest end', () => {
    for (let score = 0; score <= 100; score++) {
      const level = consensusLevel(score)
      assert.ok(level.min <= score && score <= level.max, `${score} in ${level.label}`)
    }
    assert.equal(consensusLevel(120).label, CONSENSUS_LEVELS[0].label)
    assert.equal(consensusLevel(-3).label, CONSENSUS_LEVELS[CONSENSUS_LEVELS.length - 1].label)
  })
})

describe('panelFacts', () => {
  const factor = (name: string, ranks: Record<string, number | null>): MatrixFactor => ({
    name,
    description: '',
    positions: Object.entries(ranks).map(([panelist, rank]) => ({ panelist, rank, note: '' })),
  })

  test('counts what every panelist raised, what only one did, and the factor most put first', () => {
    const facts = panelFacts(
      {
        factors: [
          factor('Location', { A: 1, B: 2, C: 1 }),
          factor('Price', { A: 2, B: 1, C: 2 }),
          factor('Menu', { A: 3, B: null, C: null }),
          factor('Hours', { A: null, B: 3, C: 3, Z: 1 }), // Z is not on the panel
        ],
        estimates: [
          { name: 'Cost', unit: 'USD', positions: [position('A', 100, 150, 200), position('B', 150, 180, 300)] },
          { name: 'Revenue', unit: 'USD', positions: [position('A', 1, 2, 3), position('C', 5, 6, 7)] },
          { name: 'Months', unit: 'months', positions: [position('A', 6, 12, 18)] },
        ],
      },
      ['A', 'B', 'C'],
    )
    assert.deepEqual(facts, {
      panelists: 3,
      factors: 4,
      byAll: 2,
      byOne: 1,
      first: { name: 'Location', count: 2, of: 3 },
      quantities: 2,
      overlapping: 1,
    })
  })

  test('on a tie for first place the earlier row wins', () => {
    const facts = panelFacts({ factors: [factor('One', { A: 1, B: 2 }), factor('Two', { A: 2, B: 1 })] }, ['A', 'B'])
    assert.deepEqual(facts.first, { name: 'One', count: 1, of: 2 })
  })

  test('a single panelist has nothing to compare', () => {
    const facts = panelFacts({ factors: [factor('One', { A: 1 })] }, ['A'])
    assert.deepEqual(facts, { panelists: 1, factors: 0, byAll: 0, byOne: 0, first: null, quantities: 0, overlapping: 0 })
  })
})
