import fs from 'node:fs'
import path from 'node:path'
import { AGENT_IDS, MAX_DISCUSS_ROUNDS, type AgentId, type DiscussStyle, type FollowUpInput, type SeatSpec } from '../shared/types'
import { validEffort, validModel } from './models'

/**
 * Checks on what reaches the main process from outside it: the window (IPC) and agents (the agent
 * socket, #124). Each returns the value it was given in a safe shape, or throws a message for the user.
 */

const RUN_ID = /^[A-Za-z0-9_-]+$/

export function assertRunId(id: unknown): string {
  if (typeof id !== 'string' || !RUN_ID.test(id) || id.length > 200) throw new Error('Invalid run id')
  return id
}

export function assertAgent(id: unknown): AgentId {
  if (!AGENT_IDS.includes(id as AgentId)) throw new Error('Unknown agent')
  return id as AgentId
}

/** A seat: a known CLI, plus a model and effort that can't pass for flags. */
export function assertSeat(value: unknown): SeatSpec {
  const v = (value ?? {}) as Partial<SeatSpec>
  const model = typeof v.model === 'string' ? v.model.trim() : ''
  const effort = typeof v.effort === 'string' ? v.effort.trim() : ''
  if (!validModel(model)) throw new Error(`"${model}" isn't a valid model name.`)
  if (!validEffort(effort)) throw new Error(`"${effort}" isn't a valid effort level.`)
  return { agent: assertAgent(v.agent), model, effort }
}

/** The folder a panel runs in: an existing directory given by its absolute path, or none. */
export function assertFolder(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined
  if (typeof value !== 'string' || !path.isAbsolute(value)) throw new Error('Invalid folder.')
  let real: string
  try {
    real = fs.realpathSync(value)
    if (!fs.statSync(real).isDirectory()) throw new Error('not a folder')
  } catch {
    throw new Error(`The folder ${value} can't be opened. Choose another one, or clear it.`)
  }
  return real
}

/** A seat id ("claude", "claude-2", ...) or "admin". */
export function assertSeatKey(key: unknown): string {
  if (key === 'admin') return key
  if (typeof key === 'string' && /^[a-z]+(-\d{1,2})?$/.test(key) && AGENT_IDS.includes(key.replace(/-\d+$/, '') as AgentId)) {
    return key
  }
  throw new Error('Unknown seat')
}

/** A round of a run: 0 (also when not given) is the panel's question, n its n-th follow-up. */
export function assertRound(value: unknown): number {
  if (value === undefined || value === null) return 0
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 999) return value
  throw new Error('Unknown round')
}

/** A stage of a round: 0 (also when not given) its opening answers, t its t-th round of discussion. */
export function assertTurn(value: unknown): number {
  if (value === undefined || value === null) return 0
  // One more than the rounds: a debate's closing statements are the stage after its last turn (#146).
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_DISCUSS_ROUNDS + 1) return value
  throw new Error('Unknown round of discussion')
}

/** Rounds of discussion asked for: a whole number from 0 to MAX_DISCUSS_ROUNDS (0 for anything else). */
export function assertDiscuss(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_DISCUSS_ROUNDS ? value : 0
}

/** How a discussion is held: a debate when asked for, in rounds for anything else. */
export function assertDiscussStyle(value: unknown): DiscussStyle {
  return value === 'debate' ? 'debate' : 'rounds'
}

/** The longest question the app takes. */
export const MAX_QUESTION = 100_000

/** A follow-up: a question, the seats to ask, what they hear and how long they discuss it. */
export function assertFollowUp(value: unknown): FollowUpInput {
  const v = (value ?? {}) as Partial<FollowUpInput>
  const question = typeof v.question === 'string' ? v.question : ''
  if (question.length > MAX_QUESTION) throw new Error('That question is too long.')
  const seats = Array.isArray(v.seats) ? v.seats.slice(0, 12).map(assertSeatKey).filter((key) => key !== 'admin') : []
  return { question, seats, hearing: v.hearing === 'all' ? 'all' : 'own', discuss: assertDiscuss(v.discuss), discussStyle: assertDiscussStyle(v.discussStyle) }
}
