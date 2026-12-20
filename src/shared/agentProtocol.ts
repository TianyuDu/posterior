import type { AgentId } from './types'

/**
 * Agent access (#124): what the app's socket (src/main/agentApi.ts) and its bridge (src/main/bridge.ts)
 * share. The bridge is the program Claude Code starts: it speaks MCP to Claude Code on one side and this
 * protocol to the open app on the other.
 *
 * One JSON object per line, both ways, over the Unix socket `agent.sock` in the app's data folder. A
 * request is `{ id, method, params }`; its answer is `{ id, result }` or `{ id, error: { message } }`.
 * The bridge opens a connection per request, so a restarted app leaves nothing stale behind.
 */

/** The socket's name in the app's data folder. */
export const AGENT_SOCKET = 'agent.sock'

/** Where the bridge finds the socket when the app's data folder isn't a usual one (a test copy). */
export const SOCKET_ENV = 'POSTERIOR_AGENT_SOCKET'

/**
 * Set in the environment of every CLI the app starts. A panelist whose CLI loads the bridge as one of
 * its own MCP servers would otherwise start panels inside a panel, or read the other panels' answers.
 */
export const PANEL_RUN_ENV = 'POSTERIOR_RUN'

/** Bumped when a method changes in a way an older bridge would misread. */
export const AGENT_PROTOCOL = 1

/** Agents may start this many panels and follow-ups a day, unless Settings says otherwise. */
export const DEFAULT_AGENT_DAILY_LIMIT = 10

/**
 * The most rounds of discussion an agent may give a panel it starts. The window allows far more
 * (MAX_DISCUSS_ROUNDS, #131); an agent stays at the 3 it was given in #124, so a panel it starts can't
 * run long on the owner's plans.
 */
export const AGENT_MAX_DISCUSS_ROUNDS = 3

/**
 * The CLIs a panel started by an agent may seat. Such a panel runs in the background, where nobody
 * answers a terminal's prompts, and Kimi Code's plan is for interactive use only.
 */
export const AGENT_SEATABLE: readonly AgentId[] = ['claude', 'codex', 'gemini']

/** How long wait_for_run waits by default, and at most, in seconds. */
export const WAIT_DEFAULT_SECONDS = 90
export const WAIT_MAX_SECONDS = 600

export type AgentMethod =
  | 'hello'
  | 'list_agents'
  | 'ask_panel'
  | 'ask_follow_up'
  | 'get_run'
  | 'wait_for_run'
  | 'list_runs'
  | 'stop_run'
  | 'summarize_now'
  | 'plan_usage'

export interface AgentRequest {
  id: number | string
  method: AgentMethod
  params?: Record<string, unknown>
}

/** Every method answers with Markdown, for a person or a model to read, and a few facts for a program. */
export interface AgentResult {
  markdown: string
  run_id?: string
  /** The round a follow-up made (1 for the first follow-up). */
  round?: number
  status?: 'running' | 'done' | 'error'
  [key: string]: unknown
}

export interface AgentReply {
  id: number | string | null
  result?: AgentResult
  error?: { message: string }
}
