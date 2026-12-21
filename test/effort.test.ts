import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import {
  ALL_EFFORTS,
  allEffortName,
  allEffortOf,
  effortAt,
  effortGiven,
  effortGivenNote,
  effortsFor,
  lowestEffort,
  seatDetail,
  type AgentInfo,
} from '../src/shared/types'

// Effort lists shaped like the CLIs' own: a full ladder, one with a level off the ladder, and one
// with gaps (low, high, max).
const FULL = ['low', 'medium', 'high', 'xhigh', 'max']
const OFF_LADDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'persistent', 'ultra']
const GAPS = ['low', 'high', 'max']

describe('effortAt', () => {
  test('a level the model takes is used as it is', () => {
    for (const level of ['low', 'medium', 'high'] as const) assert.equal(effortAt(FULL, level), level)
  })

  test('highest is the top of the ladder the model takes, never a level off it', () => {
    assert.equal(effortAt(FULL, 'highest'), 'max')
    assert.equal(effortAt(OFF_LADDER, 'highest'), 'ultra')
    assert.equal(effortAt(['low', 'persistent'], 'highest'), 'low')
  })

  test('a level the model lacks goes to the nearest it takes, the lower one on a tie', () => {
    assert.equal(effortAt(GAPS, 'medium'), 'low')
    assert.equal(effortAt(GAPS, 'high'), 'high')
    assert.equal(effortAt(['minimal', 'xhigh'], 'medium'), 'minimal')
    assert.equal(effortAt(['minimal', 'max'], 'high'), 'max')
  })

  test('low is the lowest effort: "low" where the model takes it, else the first it lists', () => {
    assert.equal(effortAt(OFF_LADDER, 'low'), 'low')
    assert.equal(effortAt(['minimal', 'high'], 'low'), 'minimal')
    assert.equal(lowestEffort([]), '')
  })

  test('no level, or a model that takes no effort: none', () => {
    assert.equal(effortAt(FULL, ''), '')
    assert.equal(effortAt([], 'high'), '')
  })

  test('only levels off the ladder: the first one', () => {
    assert.equal(effortAt(['persistent'], 'medium'), 'persistent')
  })

  test('whatever the level, the answer is an effort the model takes', () => {
    for (const efforts of [FULL, OFF_LADDER, GAPS, ['max'], ['none', 'ultra']]) {
      for (const level of ALL_EFFORTS.filter(Boolean)) assert.ok(efforts.includes(effortAt(efforts, level)), `${level} on ${efforts}`)
    }
  })
})

describe('the setting for every model', () => {
  test('reads a saved level, and low effort from a settings file before #127', () => {
    for (const level of ALL_EFFORTS) assert.equal(allEffortOf({ allEffort: level }), level)
    assert.equal(allEffortOf({ developerMode: true }), 'low')
    assert.equal(allEffortOf({ allEffort: 'high', developerMode: true }), 'high')
    assert.equal(allEffortOf({ allEffort: 'turbo' }), '')
    assert.equal(allEffortOf({}), '')
  })

  test('which level set an agent’s effort', () => {
    assert.equal(effortGiven({ allEffort: 'high' }), 'high')
    assert.equal(effortGiven({ developerMode: true }), 'low')
    assert.equal(effortGiven({}), '')
    assert.equal(effortGiven(null), '')
  })

  test('names and notes', () => {
    assert.equal(allEffortName(''), 'Effort per seat')
    assert.equal(allEffortName('highest'), 'Highest effort')
    assert.equal(effortGivenNote({}), '')
    assert.match(effortGivenNote({ allEffort: 'low' }), /^Low effort was on/)
    assert.match(effortGivenNote({ allEffort: 'medium' }, 'Codex'), /^Medium effort was on, so Codex ran at medium effort/)
    assert.match(effortGivenNote({ quickModel: '' }), /^Quick test was on.*kept its own\.$/)
    assert.match(effortGivenNote({ quickModel: 'small-model', allEffort: 'high' }), /^Quick test was on, so this model ran on its CLI's cheap model/)
  })
})

describe('seats', () => {
  const agent: Pick<AgentInfo, 'models' | 'efforts'> = {
    efforts: ['low', 'medium', 'high'],
    models: [
      { id: 'big', label: 'Big', efforts: ['low', 'high', 'max'] },
      { id: 'small', label: 'Small', efforts: ['low'], isDefault: true },
    ] as AgentInfo['models'],
  }

  test('a model’s efforts: its own list, the default model’s, or the CLI’s for a model typed in', () => {
    assert.deepEqual(effortsFor(agent, 'big'), ['low', 'high', 'max'])
    assert.deepEqual(effortsFor(agent, ''), ['low'])
    assert.deepEqual(effortsFor(agent, 'typed-in'), ['low', 'medium', 'high'])
    assert.deepEqual(effortsFor(undefined, 'big'), [])
  })

  test('a seat’s detail drops the provider in front of the model', () => {
    assert.equal(seatDetail({ agent: 'kimi', model: 'kimi-code/k3', effort: 'high' }), 'k3 · high')
    assert.equal(seatDetail({ agent: 'claude', model: 'opus', effort: '' }), 'opus')
    assert.equal(seatDetail({ agent: 'codex', model: '', effort: '' }), '')
  })
})
