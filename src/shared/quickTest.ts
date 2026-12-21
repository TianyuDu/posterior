import { effortsFor, lowestEffort, type AgentId, type AgentInfo, type ModelOption } from './types'
import { priceOf, type Price } from './usage'

/**
 * Quick test (`Settings.quickTest`, #135), for trying out the app itself and changing it quickly.
 *
 * While it is on, every seat and the administrator run the cheapest model their CLI offers, at that
 * model's lowest effort, whatever the seat says and whatever effort every model is given. A panel then
 * answers in seconds and uses little of the plans; the answers are shallower.
 *
 * "Cheapest" is by list price (src/shared/usage.ts), among the models the CLI lists. A model with no
 * known price is never picked, since nothing says it is cheap; Settings can name another model per CLI
 * (`AgentSettings.quickModel`). Decided each time a CLI starts, like the effort for every model.
 *
 * Pure functions, shared by the main process and the window, so offline scripts can check them.
 */

/** Claude Code names its latest models by alias: each is priced as the model it names. */
const CLAUDE_ALIASES: Record<string, string> = {
  haiku: 'claude-haiku-5-5',
  sonnet: 'claude-sonnet-5-5',
  opus: 'claude-opus-5-5',
  fable: 'claude-fable-5-2'
}

/** A CLI can list other vendors' models too (agy lists Claude's): a quick test keeps to the CLI's own. */
const OWN_MODELS: Partial<Record<AgentId, RegExp>> = {
  gemini: /^gemini/i
}

/**
 * The list price of a model a CLI lists, or null when the table doesn't have it. By its id; for Claude
 * Code, by the model its alias names; else by its name, since Kimi Code lists its plan's models by role
 * ("kimi-for-coding-highspeed") and says which model that is in the name ("K2.7 Code Highspeed").
 */
export function listPrice(agent: AgentId, model: Pick<ModelOption, 'id' | 'label'>): Price | null {
  const id = agent === 'claude' ? (CLAUDE_ALIASES[model.id] ?? model.id) : model.id
  return priceOf(id) ?? priceOf(model.label.trim().toLowerCase().replace(/\s+/g, '-'))
}

/** One figure to compare prices by: a million tokens in and a million out. */
const weight = (price: Price): number => price.input + price.output

/**
 * The cheapest model a CLI lists, by list price; the one listed first on a tie. '' when none of its
 * models has a known price (or it lists none, as the Gemini CLI).
 */
export function cheapestModel(agent: Pick<AgentInfo, 'id' | 'models'> | undefined): string {
  if (!agent) return ''
  const own = OWN_MODELS[agent.id]
  let best: { id: string; cost: number } | null = null
  for (const model of agent.models) {
    if (own && !own.test(model.id)) continue
    const price = listPrice(agent.id, model)
    if (!price) continue
    const cost = weight(price)
    if (!best || cost < best.cost) best = { id: model.id, cost }
  }
  return best?.id ?? ''
}

/** What a CLI runs under a quick test. */
export interface QuickRun {
  /** The model a quick test chose: the one Settings names, else the cheapest the CLI lists. '' = neither is known. */
  quickModel: string
  /** The model the CLI is started with: `quickModel`, or the seat's own (`ownModel`) when there is none. */
  model: string
  /** That model's lowest effort ('' = it takes none, or the CLI's default). */
  effort: string
}

/**
 * What a seat runs under a quick test: the model Settings names for its CLI (`chosen`), else the cheapest
 * the CLI lists, else the seat's own model (`ownModel`: the seat's, or the default one from Settings); and
 * that model's lowest effort, as low effort picks it.
 */
export function quickRun(agent: Pick<AgentInfo, 'id' | 'models' | 'efforts'> | undefined, chosen: string, ownModel: string): QuickRun {
  const quickModel = chosen.trim() || cheapestModel(agent)
  const model = quickModel || ownModel
  return { quickModel, model, effort: lowestEffort(effortsFor(agent, model)) }
}
