import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import {
  AGENT_IDS,
  MAX_DISCUSS_ROUNDS,
  attachedPaths,
  effortsFor,
  finalAnswers,
  hasAnswer,
  effortAt,
  roundOf,
  roundsOf,
  runStatus,
  stageKind,
  stageOf,
  stageView,
  stagesOf,
  type AdminRun,
  type AgentId,
  type AgentInfo,
  type AgentRun,
  type DiscussionTurn,
  type FollowUp,
  type FollowUpInput,
  type Hearing,
  type ModelUsage,
  type Run,
  type RunStatus,
  type Seat,
  type SeatSpec,
  type Settings,
  type StartRunInput,
  seatOf
} from '../shared/types'
import { PANEL_RUN_ENV } from '../shared/agentProtocol'
import { debateOf, numbered } from '../shared/debate'
import { changedAnswer, debateStep, lengthToKeep, passed } from '../shared/discussion'
import { quickRun } from '../shared/quickTest'
import { randomUUID } from 'node:crypto'
import {
  DRIVERS,
  driverFor,
  parseJsonLoose,
  type AgentDriver,
  type InteractiveContext,
  type InvocationContext,
  type StreamSink
} from './agents'
import { attachmentsDir, copyAttachments, describeFiles } from './attachments'
import { agentEnv, splitArgs } from './env'
import { modelCatalog } from './models'
import { startProcess, type ProcessHandle, type ProcessResult } from './process'
import {
  adminPrompt,
  adminSchema,
  closingPrompt,
  debatePrompt,
  discussionPrompt,
  followUpPrompt,
  normalizeReport,
  panelistPrompt,
  type DiscussionAnswer,
  type DiscussionHeld,
  type HeardRound
} from './prompts'
import { reportDocument, reportFileName, runReportsDir, writeReport } from './reports'
import { settleInterrupted, type Store } from './store'
import { dialogOnScreen, terminalEnv, type TerminalManager } from './terminals'
import { sessionUsageReader } from './transcripts'

export interface OrchestratorDeps {
  store: Store
  /** Root for per-run scratch directories the agents run in. */
  tempRoot: string
  /**
   * Root for the persistent, empty folders of drivers with `sharedWorkdir`, and of
   * every agent in terminal mode (one per agent).
   */
  workspaceRoot: string
  /** Terminal mode: the real terminals the CLIs run in. */
  terminals: TerminalManager
  /** The folder reports are saved in: each panel that saves them gets a folder of its own inside it. */
  reportsRoot(): string
  /** Root for the copies of attached files: each run that has any gets a folder of its own inside it. */
  attachmentsRoot: string
  /** Claude Code: session-only settings adding a status line that records plan usage. */
  claudeSettings?(): string | null
  settings(): Settings
  /** The agent CLIs as detected, with their models and the efforts each takes (for low effort). */
  catalog(): Promise<AgentInfo[]>
  resolveBin(id: AgentId): Promise<string | null>
  emit(run: Run): void
  runsChanged(): void
  /**
   * A run's work has all finished: no panelist or administrator is at work in any round (#124). A run
   * can look finished for a moment before that, between a panelist's answer and the administrator's start.
   */
  idle?(run: Run): void
}

/** A seat id ("claude", "claude-2", ...) or 'admin'. */
type Key = string

/**
 * Where a CLI works in a run: a seat or the administrator, in one round (0: the panel's question, n: its
 * n-th follow-up), at one stage of it (`turn` 0: the opening answers, t: round t of its discussion; the
 * administrator's is always 0).
 */
interface Slot {
  key: Key
  round: number
  turn?: number
}

/**
 * A slot's name, which its process, terminal and scratch folder go by: the key alone for the panel's
 * opening answers ("claude", "admin"), then with the round ("claude@2", "admin@2"), then with the
 * round of discussion ("claude+1", "claude@2+1").
 */
function slotName(key: Key, round: number, turn = 0): string {
  const name = round === 0 ? key : `${key}@${round}`
  return turn === 0 ? name : `${name}+${turn}`
}

/** The rounds of discussion asked for, as a whole number from 0 to MAX_DISCUSS_ROUNDS. */
function discussRounds(value: unknown): number {
  const n = Math.round(Number(value))
  return Number.isFinite(n) ? Math.min(MAX_DISCUSS_ROUNDS, Math.max(0, n)) : 0
}

/** The anonymous labels and their seats, in label order. */
function labelsInOrder(run: Run): [string, string][] {
  return Object.entries(run.labels).sort(([a], [b]) => a.localeCompare(b))
}

interface ActiveRun {
  run: Run
  /** By slot name. */
  procs: Map<string, ProcessHandle>
  /** By slot name. */
  stopRequested: Set<string>
  /** The rounds whose administrator has started (or had, when the run was loaded). */
  adminStarted: Set<number>
  /** The rounds whose summary was asked for (Summarize now, Run again): no further round of discussion starts. */
  wrapUp: Set<number>
  emitTimer: NodeJS.Timeout | null
  saveTimer: NodeJS.Timeout | null
  lastStatus: RunStatus
  /** Terminal mode, by slot name: re-read an agent's latest finished reply from its session file. */
  capture: Map<string, () => void>
  /** Terminal mode: seats that start one at a time, by round, CLI and folder (see takeTurn). */
  lines: Map<string, { last: Key; over: boolean; settled: Promise<void> }>
  /** The run was deleted: don't save or emit it any more. */
  discarded?: boolean
  /** Panelists' and administrators' turns under way (runPanelist, runAdmin): the run is at work while any is. */
  working: number
}

function terminalId(runId: string, key: Key, round = 0, turn = 0): string {
  return `${runId}:${slotName(key, round, turn)}`
}

/** A seat's run at a stage of a round (its opening answer, or its reply in a round of discussion), or the round's administrator. */
function targetOf(run: Run, key: Key, round: number, turn = 0): AgentRun | null {
  const r = roundOf(run, round)
  if (!r) return null
  return key === 'admin' ? r.admin : (stageOf(r, turn)?.agents[key] ?? null)
}

/**
 * The workspace folder a seat's CLI runs in. Seats of one CLI share a folder
 * when the CLI's sessions can be told apart by id (Claude); otherwise each seat
 * has its own ("codex", "codex-2"), because seats send identical prompts. The
 * administrator shares the CLI's first folder: its prompt is different.
 */
function workspaceName(driver: AgentDriver, key: Key): string {
  if (key === 'admin' || driver.interactive?.sharesWorkspace) return driver.id
  return key
}

const EMIT_INTERVAL_MS = 80
const SAVE_INTERVAL_MS = 1000

function newAgentRun(agentId: AgentId): AgentRun {
  return {
    agentId,
    status: 'queued',
    startedAt: null,
    endedAt: null,
    text: '',
    activity: [],
    model: null,
    error: null,
    costUsd: null,
    usage: null
  }
}

function isLive(agent: AgentRun | null | undefined): boolean {
  return !!agent && (agent.status === 'running' || agent.status === 'queued')
}

/** Record the tokens a CLI reports. Returns whether they changed. */
function setUsage(target: AgentRun, usage: ModelUsage[] | null): boolean {
  if (!usage || JSON.stringify(usage) === JSON.stringify(target.usage ?? null)) return false
  target.usage = usage
  return true
}

/** The model a CLI runs when none is chosen, where its own files say (for pricing tokens it reports without a model). */
function defaultModel(agent: AgentId, env: NodeJS.ProcessEnv): string {
  try {
    return modelCatalog(agent, env).models.find((m) => m.isDefault)?.id ?? ''
  } catch {
    return ''
  }
}

function makeRunId(): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\..+/, '').replace('T', '-')
  return `${stamp}-${crypto.randomBytes(3).toString('hex')}`
}

function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** Point the user at the sign-in command when a CLI fails because it isn't logged in. */
function withLoginHint(message: string, driver: AgentDriver): string {
  const looksLikeAuth = /\blog ?in\b|sign ?in|not logged|unauthori[sz]ed|authenticat|credential|api[ _-]?key|token (has )?expired|\b401\b/i
  if (!looksLikeAuth.test(message) || message.includes(driver.loginHint)) return message
  return `${message}\n\nIf ${driver.name} isn't signed in, run this in a terminal: ${driver.loginHint}`
}

function describeFailure(name: string, result: ProcessResult): string {
  if (result.spawnError) return `Couldn't start ${name}: ${result.spawnError}`
  const tail = result.stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line && !/Reading additional input from stdin|disallowed by requirements/i.test(line))
    .slice(-6)
    .join('\n')
  const how = result.signal ? `was stopped (${result.signal})` : `exited with code ${result.code}`
  return tail ? `${name} ${how}:\n${tail}` : `${name} ${how} without giving an answer.`
}

/**
 * Runs panels: fans the question out to every selected agent in parallel, then
 * hands the finished answers (anonymised as Panelist A, B, ...) to the
 * administrator agent, which returns the consensus report.
 */
export class Orchestrator {
  private readonly active = new Map<string, ActiveRun>()
  /** The app is quitting: nothing new starts. */
  private stopping = false

  constructor(private readonly deps: OrchestratorDeps) {}

  get(id: string): Run | null {
    return this.active.get(id)?.run ?? null
  }

  /** A panelist or an administrator of the run is at work, or about to start (see `idle`). */
  isWorking(id: string): boolean {
    return (this.active.get(id)?.working ?? 0) > 0
  }

  /** Counts a turn of work in a run, so that `idle` says when the last one ends. */
  private async working(state: ActiveRun, work: () => Promise<void>): Promise<void> {
    state.working++
    try {
      await work()
    } finally {
      state.working--
      if (state.working === 0 && !state.discarded) this.deps.idle?.(state.run)
    }
  }

  async start(input: StartRunInput): Promise<Run> {
    const question = input.question.trim()
    const specs = input.seats.filter((s) => AGENT_IDS.includes(s.agent)).slice(0, 12)
    if (!question) throw new Error('Ask a question first.')
    if (specs.length === 0) throw new Error('Pick at least one agent for the panel.')
    if (!AGENT_IDS.includes(input.admin.agent)) throw new Error('Pick an administrator.')
    const attached = describeFiles(input.files)

    // Seat ids: the CLI id for its first seat, then "claude-2", "claude-3", ...
    const seats: Record<string, Seat> = {}
    const panel: string[] = []
    const count = new Map<AgentId, number>()
    for (const spec of specs) {
      const n = (count.get(spec.agent) ?? 0) + 1
      count.set(spec.agent, n)
      const id = n === 1 ? spec.agent : `${spec.agent}-${n}`
      seats[id] = { id, agent: spec.agent, model: spec.model, effort: spec.effort }
      panel.push(id)
    }
    const labels: Record<string, string> = {}
    shuffle(panel).forEach((seatId, i) => {
      labels[String.fromCharCode(65 + i)] = seatId
    })
    const discuss = discussRounds(input.discuss)
    const run: Run = {
      id: makeRunId(),
      question,
      createdAt: Date.now(),
      research: input.research,
      mode: input.mode,
      ...(input.folder ? { folder: input.folder } : {}),
      panel,
      seats,
      labels,
      agents: {},
      adminAgent: input.admin.agent,
      adminModel: input.admin.model,
      adminEffort: input.admin.effort,
      admin: null,
      ...(discuss > 0 ? { discuss } : {}),
      // Missing: in rounds, as every panel before #146 was.
      ...(discuss > 0 && input.discussStyle === 'debate' ? { discussStyle: 'debate' as const } : {}),
      ...(input.startedBy === 'agent' ? { startedBy: 'agent' as const } : {})
    }
    for (const id of panel) run.agents[id] = newAgentRun(seats[id].agent)
    // The folder is made when the first report is saved, so a panel nobody answers leaves none.
    if (input.reports) run.reportsDir = runReportsDir(this.deps.reportsRoot(), run)
    // The panelists read copies, made now: what is attached is what was on disk when the panel was asked.
    if (attached.length > 0) {
      const dir = attachmentsDir(this.deps.attachmentsRoot, run.id)
      run.files = await copyAttachments(dir, attached)
      run.filesDir = dir
    }

    // Only the panels still in progress keep their terminals open; finished ones
    // keep their answers, and their conversations can be reopened. A panel an agent starts
    // runs in the background and leaves the terminals you have open alone.
    if (input.startedBy !== 'agent') {
      for (const other of [...this.active.values()]) {
        if (runStatus(other.run) !== 'running') this.endSessions(other.run.id)
      }
    }

    const state = this.track(run)
    this.deps.store.writeRun(run)
    this.deps.runsChanged()
    for (const id of panel) void this.runPanelist(state, id, 0)
    return run
  }

  /**
   * Ask a finished panel a follow-up: a round of its own, in the panel's mode and folder, with
   * its files. Each seat asked is given the earlier rounds as `hearing` says; once they have
   * answered, the administrator chairs again and sums up their answers.
   */
  async askFollowUp(runId: string, input: FollowUpInput): Promise<Run> {
    if (this.stopping) throw new Error('Posterior is quitting.')
    const question = input.question.trim()
    if (!question) throw new Error('Ask a question first.')
    let state = this.active.get(runId)
    if (!state) {
      const stored = this.deps.store.readRun(runId)
      if (!stored) throw new Error('That panel no longer exists.')
      state = this.track(settleInterrupted(stored))
    }
    const { run } = state
    if (runStatus(run) === 'running') throw new Error('The panel is still at work. Ask the follow-up once it has finished, or stop it first.')
    const asked = run.panel.filter((id) => input.seats.includes(id))
    if (asked.length === 0) throw new Error('Pick at least one panelist to ask.')

    // The administrator who chaired the last round chairs this one too.
    const rounds = roundsOf(run)
    const chair = rounds[rounds.length - 1]
    const discuss = discussRounds(input.discuss)
    const followUp: FollowUp = {
      question,
      askedAt: Date.now(),
      hearing: input.hearing === 'all' ? 'all' : 'own',
      panel: asked,
      agents: {},
      adminAgent: chair.adminAgent,
      adminModel: chair.adminModel ?? '',
      adminEffort: chair.adminEffort ?? '',
      admin: null,
      ...(discuss > 0 ? { discuss } : {}),
      ...(discuss > 0 && input.discussStyle === 'debate' ? { discussStyle: 'debate' as const } : {}),
      ...(input.startedBy === 'agent' ? { startedBy: 'agent' as const } : {})
    }
    for (const id of asked) followUp.agents[id] = newAgentRun(seatOf(run, id).agent)
    run.followUps = [...(run.followUps ?? []), followUp]
    const round = run.followUps.length

    // Only the round at work keeps its terminals open: the earlier rounds' close, as do those of
    // other panels that have finished. Their answers are kept, and their conversations can be reopened.
    if (input.startedBy !== 'agent') {
      for (const other of [...this.active.values()]) {
        if (other !== state && runStatus(other.run) !== 'running') this.endSessions(other.run.id)
      }
    }
    this.deps.terminals.disposeWhere(`${run.id}:`)

    this.touch(state, true)
    this.deps.runsChanged()
    for (const id of asked) void this.runPanelist(state, id, round)
    return run
  }

  stopAgent(runId: string, key: Key, round = 0, turn = 0): void {
    const state = this.active.get(runId)
    if (!state) return
    if (key === 'admin') turn = 0
    const name = slotName(key, round, turn)
    state.stopRequested.add(name)
    const handle = state.procs.get(name)
    if (handle) {
      handle.stop()
      return
    }
    const id = terminalId(runId, key, round, turn)
    if (this.deps.terminals.isAlive(id)) {
      this.deps.terminals.kill(id)
      return
    }
    // Not spawned yet: mark it stopped right away.
    const target = targetOf(state.run, key, round, turn)
    if (target && isLive(target)) {
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      if (key !== 'admin') this.advance(state, round)
    }
  }

  /**
   * Stop a whole run (an agent's stop_run, #124, and the window's Stop all, #130): every panelist and
   * administrator still at work, in every round. No administrator starts afterwards on what the stopped
   * panelists left: a round whose administrator hadn't started gets one marked stopped, and Run again
   * can still sum the round up. A discussion it cuts short says so.
   */
  stopRun(runId: string): void {
    const state = this.active.get(runId)
    if (!state) return
    roundsOf(state.run).forEach((r, round) => {
      const stages = stagesOf(r)
      const atWork = stages.some((stage) => stage.panel.some((id) => isLive(stage.agents[id])))
      if (atWork && !state.adminStarted.has(round)) {
        state.adminStarted.add(round)
        state.wrapUp.add(round)
        if ((r.discuss ?? 0) > 0) r.discussionEnd = 'stopped'
        r.admin = {
          ...newAgentRun(r.adminAgent),
          status: 'stopped',
          endedAt: Date.now(),
          error: 'Stopped before the administrator started.',
          report: null,
          panelists: []
        }
      }
      stages.forEach((stage, turn) => {
        for (const id of stage.panel) if (isLive(stage.agents[id])) this.stopAgent(runId, id, round, turn)
      })
      if (isLive(r.admin)) this.stopAgent(runId, 'admin', round)
    })
    this.touch(state, true)
  }

  /**
   * Stop waiting: stop the panelists that are still running, end the discussion if one is under
   * way or still to come, and have the administrator collect what is there.
   */
  summarizeNow(runId: string, round = 0): void {
    const state = this.active.get(runId)
    const r = state && roundOf(state.run, round)
    if (!state || !r || state.adminStarted.has(round)) return
    state.wrapUp.add(round)
    if ((r.discuss ?? 0) > 0) r.discussionEnd = 'summarized'
    const stages = stagesOf(r)
    const turn = stages.length - 1
    for (const id of stages[turn].panel) {
      if (isLive(stages[turn].agents[id])) this.stopAgent(runId, id, round, turn)
    }
    this.advance(state, round)
  }

  /** Run a round's administrator again, optionally with a different agent. */
  rerunAdmin(runId: string, admin: SeatSpec, round = 0): void {
    if (!AGENT_IDS.includes(admin.agent)) throw new Error('Unknown administrator.')
    let state = this.active.get(runId)
    if (!state) {
      const stored = this.deps.store.readRun(runId)
      if (!stored) throw new Error('That run no longer exists.')
      state = this.track(settleInterrupted(stored))
    }
    const r = roundOf(state.run, round)
    if (!r) throw new Error('That follow-up no longer exists.')
    const name = slotName('admin', round)
    if (state.procs.has(name)) return
    // Terminal mode: the new administrator replaces the previous one's terminal.
    this.deps.terminals.dispose(terminalId(runId, 'admin', round))
    state.capture.delete(name)
    r.adminAgent = admin.agent
    r.adminModel = admin.model
    r.adminEffort = admin.effort
    state.stopRequested.delete(name)
    if (stagesOf(r).some((stage) => stage.panel.some((id) => isLive(stage.agents[id])))) {
      this.touch(state, true) // will start when the round's seats finish
      return
    }
    // The administrator runs on what the round has; a discussion left unfinished doesn't start again.
    state.wrapUp.add(round)
    state.adminStarted.delete(round)
    this.advance(state, round)
  }

  stopAll(): void {
    this.stopping = true
    for (const state of this.active.values()) {
      for (const [key, handle] of state.procs) {
        state.stopRequested.add(key)
        handle.stop()
      }
    }
    this.deps.terminals.killAll()
  }

  private safeClaudeSettings(): string | null {
    try {
      return this.deps.claudeSettings?.() ?? null
    } catch (err) {
      console.error('Could not prepare the Claude status line', err)
      return null
    }
  }

  /** The run is being deleted: close its terminals and never save it again. */
  discard(runId: string): void {
    const state = this.active.get(runId)
    if (state) {
      state.discarded = true
      this.active.delete(runId)
    }
    this.deps.terminals.disposeWhere(`${runId}:`)
  }

  /** Terminal mode: close a run's terminals, in every round. Answers already collected are kept. */
  endSessions(runId: string): void {
    const state = this.active.get(runId)
    if (state) {
      roundsOf(state.run).forEach((r, round) => {
        const slots: Slot[] = [
          ...stagesOf(r).flatMap((stage, turn) => stage.panel.map((key) => ({ key, round, turn }))),
          { key: 'admin', round }
        ]
        for (const { key, turn = 0 } of slots) {
          const target = targetOf(state.run, key, round, turn)
          // Agents that hadn't answered yet count as stopped, not failed.
          if (target && isLive(target) && this.deps.terminals.isAlive(terminalId(runId, key, round, turn))) {
            state.stopRequested.add(slotName(key, round, turn))
          }
        }
      })
    }
    this.deps.terminals.disposeWhere(`${runId}:`)
  }

  /** Terminal mode: open an agent's saved conversation again, to keep talking to it. */
  async reopenSession(runId: string, key: Key, round = 0, turn = 0): Promise<void> {
    let state = this.active.get(runId)
    if (!state) {
      const stored = this.deps.store.readRun(runId)
      if (!stored) throw new Error('That run no longer exists.')
      state = this.track(settleInterrupted(stored))
    }
    const r = roundOf(state.run, round)
    if (!r) throw new Error('That follow-up no longer exists.')
    if (key === 'admin') turn = 0
    const target = targetOf(state.run, key, round, turn)
    const agentId = key === 'admin' ? r.adminAgent : seatOf(state.run, key).agent
    const driver = DRIVERS[agentId]
    if (!target?.session || !driver.interactive) throw new Error(`There is no saved ${driver.name} conversation to reopen.`)
    const id = terminalId(runId, key, round, turn)
    if (this.deps.terminals.isAlive(id)) return
    const [env, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(agentId)])
    if (!bin) throw new Error(`${driver.name} isn't installed.`)
    const resumeArgs = (driverFor(agentId, bin).interactive ?? driver.interactive).resumeArgs(target.session.id)
    fs.mkdirSync(target.session.cwd, { recursive: true })
    const live = state
    // The conversation's tokens keep counting while you talk to it.
    const usage = sessionUsageReader(agentId, target.session.id, target.startedAt ?? live.run.createdAt, env)
    const refreshUsage = () => {
      try {
        if (setUsage(target, usage.poll())) this.touch(live)
      } catch (err) {
        console.error(`[${agentId}] reading the session's tokens failed`, err)
      }
    }
    let usageTimer: NodeJS.Timeout | null = null
    this.deps.terminals.spawn(
      id,
      { file: bin, args: resumeArgs, cwd: target.session.cwd, env: terminalEnv({ ...env, [PANEL_RUN_ENV]: runId }) },
      {
        onExit: () => {
          if (usageTimer) clearInterval(usageTimer)
          refreshUsage()
          target.terminal = { id, alive: false }
          target.attention = null
          this.touch(live, true)
          this.release(live)
        },
        onAttention: (text) => {
          target.attention = text
          this.touch(live, true)
        }
      }
    )
    target.terminal = { id, alive: true }
    this.touch(live, true)
    usageTimer = setInterval(refreshUsage, 2000)
  }

  // -------------------------------------------------------------------------

  private track(run: Run): ActiveRun {
    const state: ActiveRun = {
      run,
      procs: new Map(),
      stopRequested: new Set(),
      adminStarted: new Set(roundsOf(run).flatMap((r, round) => (r.admin !== null ? [round] : []))),
      wrapUp: new Set(),
      emitTimer: null,
      saveTimer: null,
      lastStatus: runStatus(run),
      capture: new Map(),
      lines: new Map(),
      working: 0
    }
    this.active.set(run.id, state)
    return state
  }

  /**
   * A seat answers at one stage of a round: its opening answer (`turn` 0), or its reply in round `turn` of
   * the discussion; in a debate, its message in that turn, or its closing statement.
   */
  private runPanelist(state: ActiveRun, seatId: string, round: number, turn = 0): Promise<void> {
    return this.working(state, () => this.panelistTurn(state, seatId, round, turn))
  }

  private async panelistTurn(state: ActiveRun, seatId: string, round: number, turn: number): Promise<void> {
    const settings = this.deps.settings()
    const { run } = state
    const r = roundOf(run, round)!
    const seat = seatOf(run, seatId)
    const agentSettings = settings.agents[seat.agent]
    // The copies of the attached files, if the question came with any.
    const files = attachedPaths(run)
    const filesDir = files.length > 0 ? run.filesDir : undefined
    const target = stageOf(r, turn)!.agents[seatId]!
    const { model, effort } = await this.runAs(target, seat.agent, seat.model || agentSettings.model.trim(), seat.effort)
    await this.execute(
      state,
      { key: seatId, round, turn },
      target,
      DRIVERS[seat.agent],
      {
        role: 'panelist',
        prompt:
          turn > 0
            ? stageKind(r, turn) === 'round'
              ? this.discussionPromptFor(run, seatId, round, turn, settings)
              : this.debatePromptFor(run, seatId, round, turn, settings)
            : round === 0
              ? panelistPrompt(run.question, run.research, settings.askForRanking, !!run.folder, !!run.reportsDir, files)
              : this.followUpPromptFor(run, seatId, round, settings),
        folder: run.folder,
        filesDir,
        research: run.research,
        model,
        effort,
        extraArgs: splitArgs(agentSettings.extraArgs)
      },
      // Terminal mode: a later reply replaces the answer, and so the saved report.
      { onLaterReply: () => this.saveReport(state, seatId, round, turn) }
    )
    this.saveReport(state, seatId, round, turn)
    this.advance(state, round)
    // A panelist stopped late can outlive the administrator; whoever finishes last releases the run.
    const admin = r.admin
    if (admin && admin.status !== 'running' && admin.status !== 'queued') this.release(state)
  }

  /**
   * The rounds before `round`, as one seat may hear them: each question with that seat's final answer
   * only, or with every seat's under the panel's anonymous labels. A seat's final answer in a round is
   * its last reply in that round's discussion, or its own answer when there was none.
   */
  private heardRounds(run: Run, seatId: string, round: number, hearing: Hearing): HeardRound[] {
    const all = hearing === 'all'
    const labels = labelsInOrder(run)
    return roundsOf(run)
      .slice(0, round)
      .map((r) => {
        const final = finalAnswers(r)
        return {
          question: r.question,
          asked: r.panel.includes(seatId),
          answers: labels
            .filter(([, id]) => r.panel.includes(id) && (all || id === seatId))
            .map(([l, id]) => ({ label: l, own: id === seatId, text: final.get(id)?.text ?? null }))
        }
      })
  }

  /**
   * A follow-up as one seat is asked it: the earlier rounds, with its own answers only, or with
   * every seat's under the panel's anonymous labels, then the question.
   */
  private followUpPromptFor(run: Run, seatId: string, round: number, settings: Settings): string {
    const followUp = run.followUps![round - 1]
    const label = labelsInOrder(run).find(([, id]) => id === seatId)?.[0] ?? '?'
    return followUpPrompt(followUp.question, followUp.hearing, label, this.heardRounds(run, seatId, round, followUp.hearing), {
      research: run.research,
      askForRanking: settings.askForRanking,
      inFolder: !!run.folder,
      files: attachedPaths(run)
    })
  }

  /**
   * A round of discussion as one seat is asked it: every seat's answer from the stage before, its own
   * included, under the panel's anonymous labels. In a follow-up, the earlier rounds come too, as the
   * follow-up's hearing says.
   */
  private discussionPromptFor(run: Run, seatId: string, round: number, turn: number, settings: Settings): string {
    const r = roundOf(run, round)!
    const before = stageOf(r, turn - 1)!
    const labels = labelsInOrder(run)
    const label = labels.find(([, id]) => id === seatId)?.[0] ?? '?'
    const answers: DiscussionAnswer[] = labels
      .filter(([, id]) => before.panel.includes(id) && hasAnswer(before.agents[id]))
      .map(([l, id]) => ({ label: l, own: id === seatId, text: before.agents[id]!.text }))
    const hearing: Hearing = round === 0 ? 'own' : run.followUps![round - 1].hearing
    return discussionPrompt(r.question, label, turn, Math.max(turn, r.discuss ?? 0), answers, {
      research: run.research,
      askForRanking: settings.askForRanking,
      inFolder: !!run.folder,
      files: attachedPaths(run),
      earlier: round === 0 ? [] : this.heardRounds(run, seatId, round, hearing),
      hearing,
      // Its revised answers are held to the length of the answer it opened with (#136).
      keep: lengthToKeep(r.agents[seatId]?.text ?? '')
    })
  }

  /**
   * A stage of a debate as one seat is asked it: every seat's opening answer, its own included, and
   * every message of the turns before, under the panel's anonymous labels; then one message to write
   * or, in the closing stage, its final answer. In a follow-up, the earlier rounds come too, as the
   * follow-up's hearing says.
   */
  private debatePromptFor(run: Run, seatId: string, round: number, turn: number, settings: Settings): string {
    const r = roundOf(run, round)!
    const labels = labelsInOrder(run)
    const label = labels.find(([, id]) => id === seatId)?.[0] ?? '?'
    const openings: DiscussionAnswer[] = labels
      .filter(([, id]) => r.panel.includes(id) && hasAnswer(r.agents[id]))
      .map(([l, id]) => ({ label: l, own: id === seatId, text: r.agents[id]!.text }))
    // The turns before this stage, as the app reads them: every point with its number (#148). The
    // closing statements come after them all, and none reads another's.
    const talk = debateOf({ labels: run.labels, discussion: (r.discussion ?? []).slice(0, turn - 1) })
    const hearing: Hearing = round === 0 ? 'own' : run.followUps![round - 1].hearing
    const options = {
      research: run.research,
      askForRanking: settings.askForRanking,
      inFolder: !!run.folder,
      files: attachedPaths(run),
      earlier: round === 0 ? [] : this.heardRounds(run, seatId, round, hearing),
      hearing
    }
    if (stageKind(r, turn) === 'closing') {
      // Its final answer is held to the length of the answer it opened with, as a revised answer is (#136).
      return closingPrompt(r.question, label, openings, talk, { ...options, keep: lengthToKeep(r.agents[seatId]?.text ?? '') })
    }
    return debatePrompt(r.question, label, turn, Math.max(turn, r.discuss ?? 0), openings, talk, options)
  }

  /**
   * A panel that saves reports: write this seat's answer to its file. Called each
   * time the answer is set, and at no other time, so a file edited by hand is
   * only replaced when the panelist itself has said something new. Follow-ups
   * are not saved: the reports hold the answers to the panel's question. A reply
   * in the panel's discussion is saved as a file of its own, and so is a closing
   * statement of its debate. The messages of a debate are not answers, and are not saved.
   */
  private saveReport(state: ActiveRun, seatId: string, round: number, turn = 0): void {
    const { run } = state
    const stage = round === 0 && stageKind(run, turn) !== 'turn' ? stageOf(run, turn) : null
    const agent = stage?.agents[seatId]
    if (!stage || !run.reportsDir || state.discarded || !agent || agent.status !== 'done' || !agent.text.trim()) return
    try {
      const name = DRIVERS[seatOf(run, seatId).agent].name
      // The stage as it ran: its seats' efforts name the file.
      const view = stageView(run, turn)
      const content = reportDocument(view, seatId, name, agent.text, agent.model, turn)
      agent.reportFile = writeReport(run.reportsDir, reportFileName(view, seatId, turn), content)
      agent.reportError = null
    } catch (err) {
      console.error(`[${seatId}] saving the report failed`, err)
      agent.reportFile = null
      agent.reportError = `The report could not be saved: ${(err as Error).message}`
    }
    this.touch(state, true)
  }

  /**
   * A stage of a round may have finished: once no seat of it is at work, start the next round of
   * discussion, if more were asked for and at least two panelists have an answer to discuss, or else
   * the administrator. The discussion ends early once a round of it changes no panelist's answer.
   * A debate takes turns until no panelist has anything to add, or the turns asked for are held; then
   * come its closing statements, and then the administrator (`debateStep`).
   */
  private advance(state: ActiveRun, round: number): void {
    if (state.adminStarted.has(round) || state.discarded || this.stopping) return
    const r = roundOf(state.run, round)
    if (!r) return
    const stages = stagesOf(r)
    const stage = stages[stages.length - 1]
    if (stage.panel.some((id) => isLive(stage.agents[id]))) return
    const held = stages.length - 1
    if (r.discussStyle === 'debate') {
      // Asked for the summary, or stopped: the administrator comes next, on what there is.
      if ((r.discuss ?? 0) > 0 && !state.wrapUp.has(round)) {
        // Those that wrote in the last stage, a pass included, are still in the debate.
        const speakers = stage.panel.filter((id) => hasAnswer(stage.agents[id]))
        const turns = (r.discussion ?? []).filter((turn) => !turn.closing)
        const step = debateStep({
          held: turns.length,
          asked: r.discuss ?? 0,
          speakers: speakers.length,
          allPassed: turns.length > 0 && speakers.every((id) => passed(stage.agents[id]!.text)),
          anySaid: turns.some((turn) => turn.panel.some((id) => hasAnswer(turn.agents[id]) && !passed(turn.agents[id]!.text))),
          closed: stageKind(r, held) === 'closing'
        })
        if (step.end) r.discussionEnd = step.end
        if (step.next !== 'admin') {
          this.discuss(state, round, speakers, step.next === 'closing')
          return
        }
      }
    } else if (held < (r.discuss ?? 0) && !state.wrapUp.has(round)) {
      const speakers = stage.panel.filter((id) => hasAnswer(stage.agents[id]))
      // Every panelist that replied in the last round said its answer didn't change.
      const settled = held > 0 && speakers.length > 0 && speakers.every((id) => changedAnswer(stage.agents[id]!.text) === false)
      if (speakers.length >= 2 && !settled) {
        this.discuss(state, round, speakers)
        return
      }
      r.discussionEnd = settled ? 'settled' : 'too-few'
    }
    state.adminStarted.add(round)
    void this.runAdmin(state, round)
  }

  /**
   * Start the next round of a round's discussion: each of `speakers`, the seats that answered in the
   * stage before, reads every one of their answers and replies. In a debate: its next turn, or, with
   * `closing`, its closing statements.
   */
  private discuss(state: ActiveRun, round: number, speakers: string[], closing = false): void {
    const { run } = state
    const r = roundOf(run, round)!
    const before = r.discussion?.length ?? 0
    const stage = stageOf(r, before)!
    // Terminal mode: you may have kept talking to a panelist; the others read its latest reply.
    for (const id of stage.panel) state.capture.get(slotName(id, round, before))?.()
    const turn: DiscussionTurn = { panel: speakers, agents: {}, ...(closing ? { closing: true as const } : {}) }
    for (const id of speakers) turn.agents[id] = newAgentRun(seatOf(run, id).agent)
    r.discussion = [...(r.discussion ?? []), turn]
    // The replies are read now, so the stage's terminals close; their conversations can be reopened.
    for (const id of stage.panel) this.deps.terminals.dispose(terminalId(run.id, id, round, before))
    this.touch(state, true)
    for (const id of speakers) void this.runPanelist(state, id, round, before + 1)
  }

  private runAdmin(state: ActiveRun, round: number): Promise<void> {
    return this.working(state, () => this.adminTurn(state, round))
  }

  private async adminTurn(state: ActiveRun, round: number): Promise<void> {
    const { run } = state
    const r = roundOf(run, round)!
    const settings = this.deps.settings()
    // Terminal mode: you may have kept talking to a panelist; use its latest reply.
    stagesOf(r).forEach((stage, turn) => {
      for (const id of stage.panel) state.capture.get(slotName(id, round, turn))?.()
    })
    // Each seat's final answer: its last reply in the discussion, or its own answer. Only a seat
    // that answered on its own takes part in a discussion, so these are the seats that did.
    const final = finalAnswers(r)
    const answered = labelsInOrder(run).filter(([, id]) => final.has(id))

    const admin: AdminRun = {
      ...newAgentRun(r.adminAgent),
      report: null,
      panelists: answered.map(([label]) => label)
    }
    r.admin = admin

    if (answered.length === 0) {
      admin.status = 'error'
      admin.error = 'No panelist produced an answer, so there was nothing to collect.'
      admin.endedAt = Date.now()
      this.touch(state, true)
      this.release(state)
      return
    }

    // A follow-up: the administrator chairs the meeting, and is reminded of the earlier
    // questions and of its own summaries of them.
    const meeting =
      round === 0
        ? undefined
        : {
            hearing: run.followUps![round - 1].hearing,
            earlier: roundsOf(run)
              .slice(0, round)
              .map((e) => ({ question: e.question, summary: e.admin?.report?.summary_markdown || null }))
          }
    // A discussion: each round of it, with the replies given in it. A debate: each turn of it with its
    // messages, then the closing statements, if any was given.
    const debate = r.discussStyle === 'debate'
    const turns = (r.discussion ?? []).filter((turn) => !turn.closing)
    const said = (turn: DiscussionTurn) => answered.filter(([, id]) => hasAnswer(turn.agents[id])).map(([label, id]) => ({ label, text: turn.agents[id]!.text }))
    // A debate's messages, as the panelists read them: every point with its number, which the replies cite (#148).
    const messages = () => debateOf({ labels: run.labels, discussion: turns }).turns.map((turn) => turn.map((message) => ({ label: message.label, text: numbered(message) })))
    // The closing statements, once they were asked for: none, if no panelist came to give one.
    const closing = r.discussion?.find((turn) => turn.closing)
    const discussion: DiscussionHeld | undefined =
      turns.length > 0
        ? {
            rounds: Math.max(turns.length, r.discuss ?? 0),
            end: r.discussionEnd,
            turns: debate ? messages() : turns.map(said),
            ...(debate ? { style: 'debate' as const } : {}),
            ...(debate && closing ? { closing: said(closing) } : {})
          }
        : undefined
    const driver = DRIVERS[r.adminAgent]
    const adminSettings = settings.agents[r.adminAgent]
    // Worked out once the administrator is on the round, so the round never looks finished meanwhile.
    const { model, effort } = await this.runAs(admin, r.adminAgent, r.adminModel || adminSettings.model.trim(), r.adminEffort ?? '')
    const result = await this.execute(
      state,
      { key: 'admin', round },
      admin,
      driver,
      {
        role: 'admin',
        prompt: adminPrompt(
          r.question,
          answered.filter(([, id]) => hasAnswer(r.agents[id])).map(([label, id]) => ({ label, text: r.agents[id]!.text })),
          meeting,
          discussion
        ),
        research: false,
        model,
        effort,
        extraArgs: splitArgs(adminSettings.extraArgs),
        schema: driver.structuredOutput ? adminSchema(!!discussion) : undefined
      },
      {
        holdDone: true,
        // Terminal mode: if the first reply wasn't the report, you can ask again in its terminal.
        onLaterReply: () => {
          if (!admin.report) this.applyAdminReport(state, admin)
        }
      }
    )

    if (result.ok) this.applyAdminReport(state, admin, result.structured)
    this.release(state)
  }

  private applyAdminReport(state: ActiveRun, admin: AdminRun, structured?: unknown): void {
    const report = normalizeReport(structured ?? parseJsonLoose(admin.text), admin.panelists)
    if (report && (report.factors.length > 0 || report.summary_markdown || report.estimates?.length)) {
      admin.report = report
      admin.status = 'done'
      admin.error = null
    } else {
      admin.status = 'error'
      admin.error =
        state.run.mode === 'terminal'
          ? 'The administrator did not return the expected JSON. Its reply is under "Raw". You can ask it again in its terminal, or run it again.'
          : 'The administrator did not return the expected JSON. Its raw output is under "Raw".'
    }
    admin.endedAt = Date.now()
    this.touch(state, true)
  }

  /**
   * The model and the effort a CLI runs with, recorded on its run. Its seat's own (`ownModel` is the
   * seat's model, or the default one from Settings), unless the settings say otherwise:
   * - a quick test (`Settings.quickTest`, #135): the cheapest model its CLI lists, or the one Settings
   *   names for it, at that model's lowest effort (`quickRun`), so a test of the app is fast and cheap;
   * - one effort for every model (`Settings.allEffort`): the seat's model at that level as it takes it
   *   (`effortAt`): the lowest (low effort), medium, high or the highest.
   * Decided each time a CLI starts, so it holds for follow-ups, rounds of discussion and re-runs too.
   */
  private async runAs(target: AgentRun, agent: AgentId, ownModel: string, chosen: string): Promise<{ model: string; effort: string }> {
    const settings = this.deps.settings()
    const level = settings.allEffort
    let model = ownModel
    let effort = chosen
    delete target.quickModel
    delete target.allEffort
    delete target.developerMode
    if (settings.quickTest || level) {
      let info: AgentInfo | undefined
      try {
        info = (await this.deps.catalog()).find((a) => a.id === agent)
      } catch (err) {
        console.error('Could not read the agents for a quick test or the effort of every model', err)
      }
      if (settings.quickTest) {
        const quick = quickRun(info, settings.agents[agent]?.quickModel ?? '', ownModel)
        model = quick.model
        effort = quick.effort
        target.quickModel = quick.quickModel
      } else {
        effort = effortAt(effortsFor(info, model), level)
        target.allEffort = level
        // Copies from before #127 know low effort only as this.
        if (level === 'low') target.developerMode = true
      }
    }
    target.effort = effort
    return { model, effort }
  }

  /** Spawn one CLI, stream its output into `target`, and wait for it to exit. */
  private async execute(
    state: ActiveRun,
    slot: Slot,
    target: AgentRun,
    driver: AgentDriver,
    base: Omit<InvocationContext, 'cwd'>,
    options: { holdDone?: boolean; onLaterReply?: (text: string) => void } = {}
  ): Promise<{ ok: boolean; structured?: unknown }> {
    if (state.run.mode === 'terminal') return this.executeInTerminal(state, slot, target, driver, base, options)
    const { key } = slot
    const name = slotName(key, slot.round, slot.turn)
    const settings = this.deps.settings()
    const timeoutMs = Math.max(1, settings.timeoutMinutes) * 60_000
    const cwd = path.join(this.deps.tempRoot, state.run.id, name)
    fs.rmSync(cwd, { recursive: true, force: true })
    fs.mkdirSync(cwd, { recursive: true })

    if (state.stopRequested.has(name)) {
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      return { ok: false }
    }

    Object.assign(target, {
      status: 'running',
      startedAt: Date.now(),
      endedAt: null,
      text: '',
      activity: [],
      error: null,
      costUsd: null,
      usage: null
    } satisfies Partial<AgentRun>)
    this.touch(state, true)

    let settled = false
    let ok = false
    let structured: unknown
    // For tokens the CLI reports without naming the model: the model chosen, or the CLI's default.
    let usageModel = base.model
    // The CLI's own session, when its tokens are recorded there and not in its output.
    let usageSession: string | null = null
    const sink: StreamSink = {
      setText: (text) => {
        if (settled) return
        target.text = text
        this.touch(state)
      },
      activity: (kind, text) => {
        const clean = text.trim()
        if (!clean) return
        target.activity.push({ at: Date.now(), kind, text: clean.length > 4000 ? `${clean.slice(0, 4000)}…` : clean })
        this.touch(state)
      },
      setModel: (model) => {
        target.model = model
        this.touch(state)
      },
      setCost: (usd) => {
        target.costUsd = usd
      },
      setUsage: (usage) => {
        if (setUsage(target, usage.map((u) => (u.model ? u : { ...u, model: usageModel })))) this.touch(state)
      },
      setSession: (id) => {
        usageSession = id
      },
      finish: (text, structuredOutput) => {
        if (settled) return
        settled = true
        ok = true
        structured = structuredOutput
        target.text = text
        if (!options.holdDone) {
          target.status = 'done'
          target.endedAt = Date.now()
        }
        this.touch(state, true)
      },
      fail: (message) => {
        if (settled) return
        settled = true
        target.status = 'error'
        target.error = withLoginHint(message, driver)
        target.endedAt = Date.now()
        this.touch(state, true)
      }
    }

    const ctx: InvocationContext = { ...base, cwd }
    const [env, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(driver.id)])
    driver = driverFor(driver.id, bin)
    if (!usageModel) usageModel = defaultModel(driver.id, env)
    if (state.stopRequested.has(name)) {
      // Stopped while we were resolving the command: don't start it at all.
      settled = true
      target.status = 'stopped'
      target.endedAt = Date.now()
      this.touch(state, true)
      return { ok: false }
    }
    if (!bin) {
      sink.fail(
        `${driver.name} isn't installed: the "${driver.bin}" command wasn't found. Install it, or set its path in Settings.`
      )
      return { ok: false }
    }

    let invocation
    let workdir = cwd
    try {
      invocation = driver.invocation(ctx)
      if (driver.sharedWorkdir) {
        workdir = path.join(this.deps.workspaceRoot, workspaceName(driver, key))
        fs.mkdirSync(workdir, { recursive: true })
      } else if (ctx.folder) {
        // The folder the user chose. The driver's own files stay in the scratch folder.
        workdir = ctx.folder
      }
    } catch (err) {
      sink.fail(`Couldn't prepare ${driver.name}: ${(err as Error).message}`)
      return { ok: false }
    }
    const parser = driver.parser(ctx, sink)
    let timedOut = false
    const handle = startProcess({
      file: bin,
      args: invocation.args,
      cwd: workdir,
      // The run's id marks the CLI as a panelist, which may not use agent access itself.
      env: { ...invocation.envDefaults, ...env, ...invocation.env, [PANEL_RUN_ENV]: state.run.id },
      stdin: invocation.stdin,
      timeoutMs,
      onStdout: (chunk) => {
        try {
          parser.write(chunk)
        } catch (err) {
          console.error(`[${driver.id}] parser error`, err)
        }
      },
      onTimeout: () => {
        timedOut = true
      }
    })
    state.procs.set(name, handle)
    if (state.stopRequested.has(name)) handle.stop()

    const result = await handle.exited
    state.procs.delete(name)
    try {
      parser.close(result.code)
    } catch (err) {
      console.error(`[${driver.id}] parser close error`, err)
    }
    if (usageSession && !target.usage) {
      try {
        const reader = sessionUsageReader(driver.id, usageSession, target.startedAt ?? Date.now(), env)
        if (setUsage(target, reader.poll())) this.touch(state, true)
      } catch (err) {
        console.error(`[${driver.id}] reading the session's tokens failed`, err)
      }
    }

    if (!settled) {
      if (state.stopRequested.has(name)) {
        settled = true
        target.status = 'stopped'
        target.endedAt = Date.now()
        this.touch(state, true)
      } else if (timedOut) {
        sink.fail(`Stopped after ${settings.timeoutMinutes} min without finishing. You can raise the limit in Settings.`)
      } else if (result.code === 0 && target.text.trim()) {
        sink.finish(target.text)
      } else {
        sink.fail(describeFailure(driver.name, result))
      }
    }
    return { ok, structured }
  }

  /**
   * Terminal mode: start the CLI interactively in a real terminal, give it the
   * prompt like a person would, and read its reply from its own session file.
   * Resolves once the first reply is in (or the CLI closes); the terminal stays
   * open afterwards, so you can keep talking to the agent.
   */
  private async executeInTerminal(
    state: ActiveRun,
    slot: Slot,
    target: AgentRun,
    driver: AgentDriver,
    base: Omit<InvocationContext, 'cwd'>,
    options: { holdDone?: boolean; onLaterReply?: (text: string) => void }
  ): Promise<{ ok: boolean }> {
    const { key, round } = slot
    const turn = slot.turn ?? 0
    const name = slotName(key, round, turn)
    const id = terminalId(state.run.id, key, round, turn)
    const markStopped = () => {
      target.status = 'stopped'
      target.endedAt = Date.now()
      target.attention = null
      this.touch(state, true)
    }
    const fail = (message: string) => {
      target.status = 'error'
      target.error = withLoginHint(message, driver)
      target.endedAt = Date.now()
      target.attention = null
      this.touch(state, true)
    }

    if (state.stopRequested.has(name)) {
      markStopped()
      return { ok: false }
    }

    const [baseEnv, bin] = await Promise.all([agentEnv(), this.deps.resolveBin(driver.id)])
    if (state.stopRequested.has(name)) {
      markStopped()
      return { ok: false }
    }
    if (!bin) {
      fail(`${driver.name} isn't installed: the "${driver.bin}" command wasn't found. Install it, or set its path in Settings.`)
      return { ok: false }
    }
    driver = driverFor(driver.id, bin)
    const spec = driver.interactive
    if (!spec) {
      fail(`${driver.name} can't run in a terminal yet. To include it, switch Settings → "Run agents" to the background.`)
      return { ok: false }
    }

    // A panelist runs in the folder the user chose, if any; otherwise in its own empty workspace.
    const cwd = base.folder ?? path.join(this.deps.workspaceRoot, workspaceName(driver, key))

    // In a folder the user chose, seats of one CLI send the same prompt from the same place. Unless
    // the CLI lets the app choose its session id, nothing in its session files says which seat a
    // conversation belongs to. So those seats start one at a time (see takeTurn).
    const endTurn = base.folder && !spec.sharesWorkspace ? await this.takeTurn(state, `${round}+${turn}\n${driver.id}\n${cwd}`, key, target) : () => {}
    if (state.stopRequested.has(name) || state.discarded || this.stopping) {
      endTurn()
      markStopped()
      return { ok: false }
    }

    Object.assign(target, {
      status: 'running',
      startedAt: Date.now(),
      endedAt: null,
      text: '',
      activity: [],
      error: null,
      costUsd: null,
      usage: null,
      terminal: null,
      attention: null,
      session: null
    } satisfies Partial<AgentRun>)
    this.touch(state, true)

    const ctx: InteractiveContext = {
      role: base.role,
      prompt: base.prompt,
      research: base.research,
      model: base.model,
      effort: base.effort,
      extraArgs: base.extraArgs,
      cwd,
      folder: base.folder,
      filesDir: base.filesDir,
      sessionId: randomUUID(),
      claudeSettings: driver.id === 'claude' ? (this.safeClaudeSettings() ?? undefined) : undefined
    }
    let args: string[]
    try {
      if (!base.folder) fs.mkdirSync(cwd, { recursive: true })
      args = spec.args(ctx)
    } catch (err) {
      endTurn()
      fail(`Couldn't prepare ${driver.name}: ${(err as Error).message}`)
      return { ok: false }
    }
    const env = terminalEnv({ ...spec.envDefaults?.(ctx), ...baseEnv, ...spec.env?.(ctx), [PANEL_RUN_ENV]: state.run.id })
    const terminals = this.deps.terminals
    const reader = spec.reader(ctx, Date.now(), env)

    return new Promise((resolve) => {
      let answered = false
      let typed = spec.promptVia === 'arg'
      let timer: NodeJS.Timeout | null = null
      let resolved = false
      const finish = (ok: boolean) => {
        if (resolved) return
        resolved = true
        resolve({ ok })
      }

      const capture = () => {
        let reply
        try {
          reply = reader.poll()
        } catch (err) {
          console.error(`[${driver.id}] reading session failed`, err)
          return
        }
        // This seat's conversation is found: the next seat in its line can start.
        if (reply.found) endTurn()
        if (reply.sessionId && !target.session) {
          target.session = { id: reply.sessionId, cwd }
          this.touch(state)
        }
        // The count keeps growing while you talk to the agent, even once its answer is collected.
        if (setUsage(target, reply.usage)) this.touch(state)
        if (!reply.reply || reply.reply === target.text) return
        // A CLI whose session file doesn't mark the end of a turn (Gemini): take
        // the reply only once its screen shows it has finished, with no dialog up.
        if (spec.idle && terminals.isAlive(id)) {
          const screen = terminals.screenText(id)
          if (!spec.idle(screen) || dialogOnScreen(screen)) return
        }
        if (!answered) {
          answered = true
          target.text = reply.reply
          if (!options.holdDone) {
            target.status = 'done'
            target.endedAt = Date.now()
          }
          this.touch(state, true)
          finish(true)
          return
        }
        // A later reply (you kept talking to the agent in its terminal). Panelists' answers are
        // frozen once the administrator, or the next round of discussion, has read them.
        if (key !== 'admin' && (state.adminStarted.has(round) || (roundOf(state.run, round)?.discussion?.length ?? 0) > turn)) return
        target.text = reply.reply
        this.touch(state, true)
        options.onLaterReply?.(reply.reply)
      }
      state.capture.set(name, capture)

      try {
        terminals.spawn(
          id,
          { file: bin, args, cwd, env },
          {
            onExit: (code) => {
              if (timer) clearInterval(timer)
              capture() // a reply written just before it closed
              endTurn()
              target.terminal = { id, alive: false }
              target.attention = null
              if (!answered) {
                if (state.stopRequested.has(name)) markStopped()
                else fail(`${driver.name} closed before answering${code ? ` (exit code ${code})` : ''}.`)
              } else {
                this.touch(state, true)
              }
              finish(answered)
              this.release(state)
            },
            onAttention: (text) => {
              target.attention = text
              this.touch(state, true)
            }
          }
        )
      } catch (err) {
        endTurn()
        fail(`Couldn't start ${driver.name}: ${(err as Error).message}`)
        finish(false)
        return
      }
      target.terminal = { id, alive: true }
      this.touch(state, true)

      timer = setInterval(() => {
        if (!terminals.isAlive(id)) return
        if (!typed) {
          // Type the prompt once the CLI's input box is up. Never while it is asking
          // you something (a trust or permission prompt): that is yours to answer.
          const screen = terminals.screenText(id)
          if (target.attention || dialogOnScreen(screen)) return
          const ready = spec.ready?.(screen) && terminals.idleMs(id) > 800
          const settledLongAgo = terminals.ageMs(id) > 25_000 && terminals.idleMs(id) > 3000
          if (ready || settledLongAgo) {
            typed = true
            terminals.submit(id, ctx.prompt)
          }
          return
        }
        capture()
      }, 1000)
    })
  }

  /**
   * Terminal mode: wait for this seat's turn to start, in a line of seats that
   * only the order they start in can tell apart: the same CLI, sending the same
   * prompt from the same folder, with sessions the app can't name. Started
   * together, a seat could be matched to its neighbour's conversation and be
   * credited with that model's answer. A seat's turn is over once its own
   * conversation has been found in the CLI's files, or its terminal has closed.
   * Resolves when the turn begins, with the function that ends it.
   */
  private async takeTurn(state: ActiveRun, line: string, key: Key, target: AgentRun): Promise<() => void> {
    const ahead = state.lines.get(line)
    let endTurn: () => void = () => {}
    const turn = new Promise<void>((resolve) => (endTurn = resolve))
    const mine = { last: key, over: false, settled: (ahead?.settled ?? Promise.resolve()).then(() => turn) }
    void mine.settled.then(() => (mine.over = true))
    state.lines.set(line, mine)
    if (ahead && !ahead.over) {
      target.waitsFor = ahead.last
      this.touch(state, true)
      await ahead.settled
      target.waitsFor = null
    }
    return endTurn
  }

  // -------------------------------------------------------------------------
  // change propagation

  private touch(state: ActiveRun, immediate = false): void {
    if (state.discarded) return
    if (immediate) {
      this.flushEmit(state)
      this.save(state)
      return
    }
    if (!state.emitTimer) state.emitTimer = setTimeout(() => this.flushEmit(state), EMIT_INTERVAL_MS)
    if (!state.saveTimer) state.saveTimer = setTimeout(() => this.save(state), SAVE_INTERVAL_MS)
  }

  private flushEmit(state: ActiveRun): void {
    if (state.emitTimer) {
      clearTimeout(state.emitTimer)
      state.emitTimer = null
    }
    this.deps.emit(state.run)
    const status = runStatus(state.run)
    if (status !== state.lastStatus) {
      state.lastStatus = status
      this.deps.runsChanged()
    }
  }

  private save(state: ActiveRun): void {
    if (state.saveTimer) {
      clearTimeout(state.saveTimer)
      state.saveTimer = null
    }
    if (state.discarded) return
    try {
      this.deps.store.writeRun(state.run)
    } catch (err) {
      console.error('Failed to save run', err)
    }
  }

  /** The run is finished: persist it, stop tracking it, remove its scratch dirs. */
  private release(state: ActiveRun): void {
    if (state.procs.size > 0) return
    // Terminal mode: keep tracking while any of its terminals is open, in any round (later replies, prompts).
    const { run } = state
    const open = roundsOf(run).some(
      (r, round) =>
        this.deps.terminals.isAlive(terminalId(run.id, 'admin', round)) ||
        stagesOf(r).some((stage, turn) => stage.panel.some((key) => this.deps.terminals.isAlive(terminalId(run.id, key, round, turn))))
    )
    if (open) return
    if (runStatus(run) === 'running') return
    this.flushEmit(state)
    this.save(state)
    this.active.delete(state.run.id)
    fs.rm(path.join(this.deps.tempRoot, state.run.id), { recursive: true, force: true }, () => {})
  }
}
