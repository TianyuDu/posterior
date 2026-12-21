import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import type { ModelUsage } from '../src/shared/types'
import { costOf, formatTokens, formatUsd, mergeUsage, PRICES, priceOf, tokensOf, totalUsage } from '../src/shared/usage'

const usage = (model: string, input: number, output: number, extra: Partial<ModelUsage> = {}): ModelUsage => ({
  model,
  input,
  cacheRead: 0,
  cacheWrite: 0,
  output,
  ...extra,
})

const close = (actual: number | null, expected: number) =>
  assert.ok(actual !== null && Math.abs(actual - expected) < 1e-9, `${actual} is not ${expected}`)

describe('the price table', () => {
  test('every model in it is found under its own name', () => {
    for (const [model, price] of Object.entries(PRICES)) assert.equal(priceOf(model), price, model)
  })

  test('every price is a sane list price', () => {
    for (const [model, p] of Object.entries(PRICES)) {
      for (const value of Object.values(p)) assert.ok(Number.isFinite(value) && value >= 0, model)
      assert.ok(p.cacheRead <= p.input, `${model}: reading the cache costs no more than input`)
      assert.ok(p.output >= p.input, `${model}: output costs at least as much as input`)
      assert.ok(p.cacheWriteLong >= p.cacheWrite, `${model}: the longer cache costs at least as much`)
    }
  })
})

describe('priceOf', () => {
  test('a model as a CLI names it: an effort, a date, a tag or a provider in front change nothing', () => {
    const sonnet = PRICES['claude-sonnet-4-6']
    for (const name of ['claude-sonnet-4-6', 'Claude-Sonnet-4-6 ', 'claude-sonnet-4-6[1m]', 'claude-sonnet-4-6-20261209', 'claude-sonnet-4-6@2026-12-09']) {
      assert.equal(priceOf(name), sonnet, name)
    }
    assert.equal(priceOf('gemini-4-neon-high'), PRICES['gemini-4-neon'])
    assert.equal(priceOf('kimi-code/k3.1-pro'), PRICES['k3.1-pro'])
    assert.equal(priceOf('kimi-k3.1-pro'), PRICES['k3.1-pro'])
  })

  test('the longest name that fits wins', () => {
    assert.equal(priceOf('k3.1-pro-highspeed'), PRICES['k3.1-pro-highspeed'])
    assert.equal(priceOf('claude-opus-5-5'), PRICES['claude-opus-5-5'])
    assert.equal(priceOf('claude-opus-5'), PRICES['claude-opus-5'])
  })

  test('another model is not priced as its neighbour', () => {
    for (const name of ['claude-opus-5-6', 'claude-sonnet-4-6-mini', 'gpt-6.2-sol-mini', 'gemini-4-neonx', 'llama-9', '']) {
      assert.equal(priceOf(name), null, name)
    }
  })
})

describe('costOf', () => {
  test('the CLI’s own figure comes first', () => {
    assert.equal(costOf(usage('llama-9', 1_000_000, 0, { costUsd: 0.42 })), 0.42)
  })

  test('otherwise every kind of token at its list price, the long cache writes at theirs', () => {
    const p = PRICES['claude-sonnet-4-6']
    const u = usage('claude-sonnet-4-6', 1_000_000, 2_000_000, { cacheRead: 3_000_000, cacheWrite: 1_000_000, cacheWriteLong: 400_000 })
    close(costOf(u), p.input + 2 * p.output + 3 * p.cacheRead + 0.6 * p.cacheWrite + 0.4 * p.cacheWriteLong)
  })

  test('more long cache writes than writes counts no more than the writes', () => {
    const p = PRICES['claude-sonnet-4-6']
    close(costOf(usage('claude-sonnet-4-6', 0, 0, { cacheWrite: 1_000_000, cacheWriteLong: 5_000_000 })), p.cacheWriteLong)
  })

  test('a model with no price: null', () => {
    assert.equal(costOf(usage('llama-9', 10, 10)), null)
  })
})

describe('mergeUsage', () => {
  test('adds up entries of one model, keeps the CLI-priced ones apart, and drops empty ones', () => {
    const merged = mergeUsage([
      usage('a', 10, 1, { reasoning: 1 }),
      usage('a', 5, 2, { cacheRead: 7, cacheWriteLong: 1, cacheWrite: 1 }),
      usage('a', 1, 1, { costUsd: 0.1 }),
      usage('a', 2, 2, { costUsd: 0.2 }),
      usage('b', 0, 0),
    ])
    assert.equal(merged.length, 2)
    assert.deepEqual(merged[0], { model: 'a', input: 15, cacheRead: 7, cacheWrite: 1, cacheWriteLong: 1, output: 3, reasoning: 1 })
    assert.equal(merged[1].model, 'a')
    assert.equal(merged[1].input, 3)
    close(merged[1].costUsd ?? null, 0.3)
  })
})

describe('totalUsage', () => {
  test('adds every list up and orders the models by the tokens they used', () => {
    const total = totalUsage(
      [usage('claude-sonnet-4-6', 100, 50, { cacheRead: 1000, reasoning: 20 })],
      null,
      [usage('llama-9', 10, 10), usage('llama-9', 5, 5), usage('gpt-6.2-sol', 2000, 100, { costUsd: 1.5 })],
      undefined,
    )!
    assert.equal(total.tokens, 100 + 50 + 1000 + 20 + 10 + 2100)
    assert.equal(total.input, 100 + 1000 + 15 + 2000)
    assert.equal(total.output, 50 + 15 + 100)
    assert.equal(total.reasoning, 20)
    assert.deepEqual(total.models, ['gpt-6.2-sol', 'claude-sonnet-4-6', 'llama-9'])
    assert.deepEqual(total.unpriced, ['llama-9'])
    assert.equal(total.fromCli, true)
    close(total.costUsd, 1.5 + costOf(usage('claude-sonnet-4-6', 100, 50, { cacheRead: 1000 }))!)
    assert.equal(tokensOf(usage('x', 1, 2, { cacheRead: 3, cacheWrite: 4 })), 10)
  })

  test('no tokens: null; only unpriced models: tokens without a cost', () => {
    assert.equal(totalUsage(), null)
    assert.equal(totalUsage([usage('a', 0, 0)], null), null)
    assert.equal(totalUsage([usage('llama-9', 1, 1)])!.costUsd, null)
  })
})

describe('formatting', () => {
  test('tokens', () => {
    const cases: [number, string][] = [
      [842, '842'],
      [8_412, '8.4k'],
      [67_456, '67.5k'],
      [99_949, '99.9k'],
      [99_950, '100k'],
      [412_300, '412k'],
      [999_499, '999k'],
      [999_500, '1.00M'],
      [1_234_567, '1.23M'],
      [9_995_000, '10.0M'],
      [99_950_000, '100M'],
    ]
    for (const [n, text] of cases) assert.equal(formatTokens(n), text, String(n))
  })

  test('dollars', () => {
    const cases: [number, string][] = [
      [0, '$0.00'],
      [0.004, '<$0.01'],
      [0.005, '$0.01'],
      [0.42, '$0.42'],
      [12.3, '$12.30'],
      [99.994, '$99.99'],
      [99.995, '$100'],
      [1234.4, '$1,234'],
    ]
    for (const [usd, text] of cases) assert.equal(formatUsd(usd), text, String(usd))
  })
})
