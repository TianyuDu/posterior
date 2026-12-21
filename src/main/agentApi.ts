import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import {
  AGENT_MAX_DISCUSS_ROUNDS,
  AGENT_PROTOCOL,
  AGENT_SEATABLE,
  AGENT_SOCKET,
  WAIT_DEFAULT_SECONDS,
  WAIT_MAX_SECONDS,
  type AgentReply,
  type AgentRequest,
  type AgentResult
} from '../shared/agentProtocol'
import { localTime, runDigest, runsTable } from '../shared/digest'
import {
  roundsOf,
  runStatus,
  seatDetail,
  type AgentAccessStatus,
  type AgentId,
  type AgentInfo,
  type AgentQuota,
  type Run,
  type SeatSpec,
  type Settings
} from '../shared/types'
import type { Orchestrator } from './orchestrator'
import type { Store } from './store'
import { assertFolder, assertRunId, assertSeat, assertSeatKey, MAX_QUESTION } from './validate'

/**
 * Agent access (#124): agents such as Claude Code start panels and read them through a Unix socket in
 * the app's data folder, while the app is open and Settings allows it. The bridge (bridge.ts) is the
 * program Claude Code starts: it turns MCP tool calls into requests on this socket.
 *
 * What an agent may do is narrower than what the window may:
 * - its panels run in the background and never seat Kimi, whose plan is for interactive use only, so no
 *   terminal waits on a prompt that only the owner may answer;
 * - one of its panels runs at a time, and it may start `agentDailyLimit` panels and follow-ups a day;
 * - it may read every saved panel, but stop, sum up or ask follow-ups only on the panels an agent started;
 * - it can't type into a terminal, change Settings, delete a panel or see who is signed in.
 * The socket's file is the owner's alone (0600, in a folder under ~/Library), and the app opens no port.
 */

export interface AgentApiDeps {
  orchestrator: Orchestrator
  store: Store
  settings(): Settings
  catalog(): Promise<AgentInfo[]>
  /** A run as the window would open it: the live one, or the saved one. */
  loadRun(id: string): Promise<Run | null>
  quotas(): Promise<AgentQuota[]>
  /** The app's data folder: the socket and today's count are kept there. */
  dataFolder: string
  version: string
  /** The command that connects Claude Code to this copy of the app. */
  command(socket: string): string
}

/** A request longer than this closes its connection. */
const MAX_LINE = 1_000_000

/** Said to an agent that starts a panel or a follow-up while the owner's quick test is on (#135), so it doesn't take the answers for the models' best. */
const QUICK_TEST_NOTE =
  "Quick test is on in Posterior, so every model runs on the cheapest model of its CLI at its lowest effort, whatever is named here, and the answers are shallower. The owner turns it off in the app's window."

/** Does a copy of the app answer on this socket? */
function answers(file: string): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect(file)
    const done = (value: boolean) => {
      socket.destroy()
      resolve(value)
    }
    socket.once('connect', () => done(true))
    socket.once('error', () => done(false))
    socket.setTimeout(500, () => done(false))
  })
}

function text(value: unknown, name: string, max = MAX_QUESTION): string {
  if (value === undefined || value === null) return ''
  if (typeof value !== 'string') throw new Error(`${name} must be text.`)
  if (value.length > max) throw new Error(`${name} is too long.`)
  return value
}

function wholeNumber(value: unknown, name: string, min: number, max: number, fallback: number): number {
  if (value === undefined || value === null) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`)
  }
  return value
}

function list(value: unknown, name: string, max: number): unknown[] | undefined {
  if (value === undefined || value === null) return undefined
  if (!Array.isArray(value)) throw new Error(`${name} must be a list.`)
  if (value.length > max) throw new Error(`${name} can hold at most ${max} entries.`)
  return value
}

export class AgentApi {
  readonly socket: string
  private server: net.Server | null = null
  private readonly connections = new Set<net.Socket>()
  private error: string | null = null
  /** wait_for_run calls, by run id, each answered once the run is no longer running. */
  private readonly waiters = new Map<string, Set<(run: Run) => void>>()
  /** The panel an agent started last, while it may still be running. */
  private current: string | null = null

  constructor(private readonly deps: AgentApiDeps) {
    this.socket = path.join(deps.dataFolder, AGENT_SOCKET)
  }

  /** Open or close the socket, as Settings says. */
  async sync(): Promise<void> {
    if (this.deps.settings().agentAccess) await this.open()
    else this.close()
  }

  status(): AgentAccessStatus {
    return {
      enabled: this.deps.settings().agentAccess,
      listening: !!this.server,
      error: this.error,
      command: this.deps.command(this.socket),
      usedToday: this.usedToday(),
      limit: this.deps.settings().agentDailyLimit
    }
  }

  /** A run's work has all finished (Orchestrator's `idle`): its wait_for_run calls get their answer. */
  runIdle(run: Run): void {
    const waiting = this.waiters.get(run.id)
    if (!waiting) return
    this.waiters.delete(run.id)
    for (const resolve of waiting) resolve(run)
  }

  /**
   * A run is at work while the orchestrator says so, and not only while its status says running: for a
   * moment after a panelist answers, before the administrator starts, nothing looks at work.
   */
  private atWork(run: Run): boolean {
    return runStatus(run) === 'running' || this.deps.orchestrator.isWorking(run.id)
  }

  close(): void {
    const server = this.server
    this.error = null
    if (!server) return
    this.server = null
    server.close()
    for (const socket of this.connections) socket.destroy()
    this.connections.clear()
    try {
      fs.rmSync(this.socket, { force: true })
    } catch (err) {
      console.error('[agent access] could not remove the socket', err)
    }
  }

  private async open(): Promise<void> {
    if (this.server) return
    this.error = null
    try {
      // macOS keeps a socket's path in 104 bytes.
      if (Buffer.byteLength(this.socket) > 103) throw new Error(`The data folder's path is too long for a socket: ${this.socket}`)
      if (fs.existsSync(this.socket)) {
        if (await answers(this.socket)) throw new Error('Another copy of Posterior already lets agents in from this data folder.')
        // Left by a copy that didn't quit cleanly.
        fs.rmSync(this.socket, { force: true })
      }
      const server = net.createServer((socket) => this.serve(socket))
      await new Promise<void>((resolve, reject) => {
        server.once('error', reject)
        server.listen(this.socket, () => {
          server.off('error', reject)
          resolve()
        })
      })
      fs.chmodSync(this.socket, 0o600)
      server.on('error', (err) => console.error('[agent access]', err))
      this.server = server
    } catch (err) {
      this.error = (err as Error).message
      console.error('[agent access] could not open the socket', err)
    }
  }

  private serve(socket: net.Socket): void {
    this.connections.add(socket)
    socket.setEncoding('utf8')
    let buffer = ''
    socket.on('data', (chunk: string) => {
      buffer += chunk
      if (buffer.length > MAX_LINE) {
        socket.destroy()
        return
      }
      for (let nl = buffer.indexOf('\n'); nl >= 0; nl = buffer.indexOf('\n')) {
        const line = buffer.slice(0, nl)
        buffer = buffer.slice(nl + 1)
        if (line.trim()) void this.handle(line, socket)
      }
    })
    socket.on('close', () => this.connections.delete(socket))
    socket.on('error', () => {})
  }

  private async handle(line: string, socket: net.Socket): Promise<void> {
    let id: AgentReply['id'] = null
    let reply: AgentReply
    try {
      const request = JSON.parse(line) as Partial<AgentRequest>
      id = typeof request.id === 'number' || typeof request.id === 'string' ? request.id : null
      const params = request.params && typeof request.params === 'object' && !Array.isArray(request.params) ? request.params : {}
      reply = { id, result: await this.dispatch(String(request.method), params) }
    } catch (err) {
      reply = { id, error: { message: (err as Error)?.message || String(err) } }
    }
    if (!socket.destroyed && socket.writable) socket.write(JSON.stringify(reply) + '\n')
  }

  private dispatch(method: string, params: Record<string, unknown>): Promise<AgentResult> | AgentResult {
    if (!this.deps.settings().agentAccess) throw new Error("Agent access is off in Posterior's Settings.")
    switch (method) {
      case 'hello':
        return { markdown: `Posterior ${this.deps.version}`, app: 'Posterior', version: this.deps.version, protocol: AGENT_PROTOCOL }
      case 'list_agents':
        return this.listAgents()
      case 'ask_panel':
        return this.askPanel(params)
      case 'ask_follow_up':
        return this.askFollowUp(params)
      case 'get_run':
        return this.getRun(params)
      case 'wait_for_run':
        return this.waitForRun(params)
      case 'list_runs':
        return this.listRuns(params)
      case 'stop_run':
        return this.stopRun(params)
      case 'summarize_now':
        return this.summarizeNow(params)
      case 'plan_usage':
        return this.planUsage()
      default:
        throw new Error(`Unknown method: ${method}`)
    }
  }

  // -------------------------------------------------------------------------
  // the day's count

  private get countFile(): string {
    return path.join(this.deps.dataFolder, 'agent-usage.json')
  }

  /** Panels and follow-ups agents have started today, in local time. */
  private usedToday(): number {
    try {
      const saved = JSON.parse(fs.readFileSync(this.countFile, 'utf8')) as { day?: unknown; count?: unknown }
      return saved.day === localTime(Date.now()).slice(0, 10) && typeof saved.count === 'number' ? saved.count : 0
    } catch {
      return 0
    }
  }

  private countOne(): void {
    try {
      const next = { day: localTime(Date.now()).slice(0, 10), count: this.usedToday() + 1 }
      fs.writeFileSync(this.countFile, JSON.stringify(next))
    } catch (err) {
      console.error("[agent access] could not save today's count", err)
    }
  }

  /** Before an agent starts anything: one panel at a time, and no more than the day allows. */
  private checkMayStart(): void {
    if (this.current) {
      const live = this.deps.orchestrator.get(this.current)
      if (live && this.atWork(live)) {
        throw new Error(
          `An agent's panel is still running (${this.current}). Agents run one panel at a time: wait for it with wait_for_run, or stop it with stop_run.`
        )
      }
      this.current = null
    }
    const limit = this.deps.settings().agentDailyLimit
    const used = this.usedToday()
    if (used >= limit) {
      throw new Error(
        `Agents have started ${used} panels and follow-ups today, as many as Posterior's Settings allow (${limit}). The count starts again at midnight; the limit is in Settings → Agent access.`
      )
    }
  }

  // -------------------------------------------------------------------------
  // methods

  private async listAgents(): Promise<AgentResult> {
    const catalog = await this.deps.catalog()
    const rows = catalog.map((agent) => {
      const seatable = AGENT_SEATABLE.includes(agent.id)
      const models = agent.models.map((m) => `${m.id}${m.isDefault ? ' (default)' : ''}${m.efforts.length ? `: ${m.efforts.join(', ')}` : ''}`)
      const may = !agent.installed ? 'not installed' : seatable ? 'yes' : 'no: its plan is for interactive use'
      const offered = agent.installed ? models.join('; ') || 'its default' : '–'
      return `| ${agent.name} | \`${agent.id}\` | ${agent.installed ? (agent.version ?? 'installed') : '–'} | ${may} | ${offered} |`
    })
    const admin = await this.defaultAdmin(catalog).catch(() => null)
    const markdown = [
      '| Agent | id | Version | May sit on an agent\'s panel | Models: efforts |',
      '|---|---|---|---|---|',
      ...rows,
      '',
      'A seat is `{ "agent": "<id>", "model": "<model id or empty>", "effort": "<effort or empty>" }`; empty means the default.',
      admin ? `Without an administrator given, ${admin.agent} chairs the panel.` : ''
    ].join('\n')
    return {
      markdown,
      agents: catalog.map((a) => ({
        id: a.id,
        name: a.name,
        installed: a.installed,
        version: a.version,
        seatable: AGENT_SEATABLE.includes(a.id) && a.installed,
        models: a.models.map((m) => ({ id: m.id, efforts: m.efforts, default: !!m.isDefault }))
      }))
    }
  }

  /** A seat an agent may use: an installed CLI other than Kimi. */
  private checkSeat(seat: SeatSpec, catalog: AgentInfo[], role: string): SeatSpec {
    const info = catalog.find((a) => a.id === seat.agent)
    if (!AGENT_SEATABLE.includes(seat.agent)) {
      throw new Error(`${info?.name ?? seat.agent} can't be ${role} on a panel an agent starts: its plan is for interactive use, and these panels run in the background.`)
    }
    if (!info?.installed) throw new Error(`${info?.name ?? seat.agent} isn't installed on this Mac.`)
    return seat
  }

  /** The administrator in Settings, or else the first CLI an agent may seat. */
  private async defaultAdmin(catalog: AgentInfo[]): Promise<SeatSpec> {
    const usable = (id: AgentId) => AGENT_SEATABLE.includes(id) && !!catalog.find((a) => a.id === id)?.installed
    const preferred = this.deps.settings().adminAgent
    const agent = usable(preferred) ? preferred : AGENT_SEATABLE.find(usable)
    if (!agent) throw new Error('None of the CLIs an agent may seat is installed: Claude Code, Codex or Gemini.')
    return { agent, model: '', effort: '' }
  }

  private async askPanel(params: Record<string, unknown>): Promise<AgentResult> {
    const question = text(params.question, 'The question').trim()
    if (!question) throw new Error('Give the question to ask.')
    const catalog = await this.deps.catalog()
    const given = list(params.seats, 'seats', 12)
    const seats = (given ?? AGENT_SEATABLE.filter((id) => catalog.find((a) => a.id === id)?.installed).map((agent) => ({ agent })))
      .map((s) => this.checkSeat(assertSeat(s), catalog, 'a panelist'))
    if (seats.length === 0) throw new Error('None of the CLIs an agent may seat is installed: Claude Code, Codex or Gemini.')
    const admin =
      params.administrator === undefined || params.administrator === null
        ? await this.defaultAdmin(catalog)
        : this.checkSeat(assertSeat(params.administrator), catalog, 'the administrator')
    const files = list(params.files, 'files', 20)?.map((f) => {
      if (typeof f !== 'string' || !path.isAbsolute(f)) throw new Error('Each file must be given by its absolute path.')
      return f
    })
    const folder = assertFolder(params.folder)
    const discuss = wholeNumber(params.discussion_rounds, 'discussion_rounds', 0, AGENT_MAX_DISCUSS_ROUNDS, 0)
    this.checkMayStart()

    const run = await this.deps.orchestrator.start({
      question,
      seats,
      admin,
      research: params.web_search === true,
      mode: 'headless',
      folder,
      files,
      discuss,
      startedBy: 'agent'
    })
    this.current = run.id
    this.countOne()
    const name = (s: SeatSpec) => [catalog.find((a) => a.id === s.agent)?.name ?? s.agent, seatDetail(s)].filter(Boolean).join(' ')
    return {
      markdown: [
        `Started panel \`${run.id}\`.`,
        `Panelists: ${seats.map(name).join(', ')}. Administrator: ${name(admin)}.${discuss ? ` Up to ${discuss} round${discuss === 1 ? '' : 's'} of discussion.` : ''}`,
        ...(this.deps.settings().quickTest ? [QUICK_TEST_NOTE] : []),
        `A panel takes from one to ten minutes. Call wait_for_run with run_id "${run.id}".`
      ].join('\n'),
      run_id: run.id,
      status: 'running'
    }
  }

  /** A run an agent started, for the calls that change one. */
  private async agentRun(params: Record<string, unknown>, what: string): Promise<Run> {
    const runId = assertRunId(params.run_id)
    const run = await this.deps.loadRun(runId)
    if (!run) throw new Error(`No panel has the id ${runId}.`)
    if (run.startedBy !== 'agent') throw new Error(`Agents can only ${what} panels an agent started. Panel ${runId} was asked in the window.`)
    return run
  }

  private async askFollowUp(params: Record<string, unknown>): Promise<AgentResult> {
    const run = await this.agentRun(params, 'ask follow-ups on')
    const question = text(params.question, 'The question').trim()
    if (!question) throw new Error('Give the follow-up question.')
    const given = list(params.seats, 'seats', 12)?.map(assertSeatKey)
    const seats = given ? run.panel.filter((id) => given.includes(id)) : run.panel
    if (given && seats.length !== given.length) throw new Error(`Panel ${run.id}'s seats are ${run.panel.join(', ')}.`)
    const discuss = wholeNumber(params.discussion_rounds, 'discussion_rounds', 0, AGENT_MAX_DISCUSS_ROUNDS, 0)
    this.checkMayStart()
    const updated = await this.deps.orchestrator.askFollowUp(run.id, {
      question,
      seats,
      hearing: params.hear_each_other === true ? 'all' : 'own',
      discuss,
      startedBy: 'agent'
    })
    this.current = run.id
    this.countOne()
    const round = updated.followUps?.length ?? 1
    return {
      markdown: `Asked follow-up ${round} of panel \`${run.id}\` to ${seats.join(', ')}.${this.deps.settings().quickTest ? ` ${QUICK_TEST_NOTE}` : ''} Call wait_for_run with run_id "${run.id}".`,
      run_id: run.id,
      round,
      status: 'running'
    }
  }

  private async getRun(params: Record<string, unknown>): Promise<AgentResult> {
    const runId = assertRunId(params.run_id)
    const run = await this.deps.loadRun(runId)
    if (!run) throw new Error(`No panel has the id ${runId}.`)
    const atWork = this.atWork(run)
    return {
      markdown: runDigest(run, { answers: params.include_answers === true, atWork }),
      run_id: run.id,
      status: atWork ? 'running' : runStatus(run)
    }
  }

  private async waitForRun(params: Record<string, unknown>): Promise<AgentResult> {
    const runId = assertRunId(params.run_id)
    const seconds = wholeNumber(params.timeout_seconds, 'timeout_seconds', 1, WAIT_MAX_SECONDS, WAIT_DEFAULT_SECONDS)
    let run = await this.deps.loadRun(runId)
    if (!run) throw new Error(`No panel has the id ${runId}.`)
    if (this.atWork(run)) {
      const before = run
      run = await new Promise<Run>((resolve) => {
        const waiting = this.waiters.get(runId) ?? new Set<(run: Run) => void>()
        this.waiters.set(runId, waiting)
        const timer = setTimeout(() => {
          waiting.delete(done)
          if (waiting.size === 0) this.waiters.delete(runId)
          resolve(this.deps.orchestrator.get(runId) ?? before)
        }, seconds * 1000)
        const done = (finished: Run) => {
          clearTimeout(timer)
          resolve(finished)
        }
        waiting.add(done)
      })
    }
    const atWork = this.atWork(run)
    const status = atWork ? 'running' : runStatus(run)
    const digest = runDigest(run, { answers: params.include_answers === true, atWork })
    return {
      markdown: status === 'running' ? `The panel is still at work after ${seconds}s. Call wait_for_run again.\n\n${digest}` : digest,
      run_id: run.id,
      status
    }
  }

  private listRuns(params: Record<string, unknown>): AgentResult {
    const limit = wholeNumber(params.limit, 'limit', 1, 100, 10)
    const runs = this.deps.store.listRuns().slice(0, limit)
    return { markdown: runsTable(runs), runs }
  }

  private async stopRun(params: Record<string, unknown>): Promise<AgentResult> {
    const run = await this.agentRun(params, 'stop')
    if (!this.atWork(run)) return { markdown: `Panel \`${run.id}\` isn't running.`, run_id: run.id, status: runStatus(run) }
    this.deps.orchestrator.stopRun(run.id)
    return { markdown: `Stopping panel \`${run.id}\`. What it had collected is kept.`, run_id: run.id }
  }

  private async summarizeNow(params: Record<string, unknown>): Promise<AgentResult> {
    const run = await this.agentRun(params, 'sum up')
    if (!this.atWork(run)) return { markdown: `Panel \`${run.id}\` isn't running.`, run_id: run.id, status: runStatus(run) }
    this.deps.orchestrator.summarizeNow(run.id, roundsOf(run).length - 1)
    return { markdown: `The administrator of panel \`${run.id}\` now sums up what the panelists have said. Call wait_for_run.`, run_id: run.id }
  }

  private async planUsage(): Promise<AgentResult> {
    const quotas = await this.deps.quotas()
    const catalog = await this.deps.catalog()
    const lines = quotas.map((q) => {
      const name = catalog.find((a) => a.id === q.agent)?.name ?? q.agent
      const windows = q.windows.map((w) => `${w.label} ${Math.round(w.usedPercent)}% used${w.resetsAt ? `, resets ${localTime(w.resetsAt)}` : ''}`)
      return `- **${name}**${q.plan ? ` (${q.plan})` : ''}: ${windows.join('; ') || q.note || 'no figures yet'}`
    })
    // Who is signed in stays out of it.
    return {
      markdown: lines.length ? ['Plan usage, as each CLI reports it:', ...lines].join('\n') : 'No CLI has reported its plan usage yet.',
      usage: quotas.map(({ agent, windows, plan, asOf }) => ({ agent, windows, plan, asOf }))
    }
  }
}
