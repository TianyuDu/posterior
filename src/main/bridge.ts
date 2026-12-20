import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import readline from 'node:readline'
import {
  AGENT_SOCKET,
  PANEL_RUN_ENV,
  SOCKET_ENV,
  WAIT_DEFAULT_SECONDS,
  WAIT_MAX_SECONDS,
  type AgentMethod,
  type AgentReply,
  type AgentResult
} from '../shared/agentProtocol'

/**
 * Posterior's agent bridge (#124): the program Claude Code starts to reach the open app. It speaks MCP
 * over stdio to Claude Code and passes each tool call on to the app's socket (agentApi.ts), which does
 * the work and answers in Markdown. It runs with the app's own Electron as plain Node, so nothing else
 * needs installing:
 *
 *   ELECTRON_RUN_AS_NODE=1 <Posterior's executable> <this file> mcp
 *
 * Settings → Agent access shows the `claude mcp add` command with this copy's paths. The same file is a
 * command line for a terminal or a script: `… bridge.js ask "question" --wait`, `… get <run id>`.
 *
 * It holds no state and reads nothing of the app's but the socket; every request opens a connection of
 * its own. A CLI that Posterior started as a panelist has POSTERIOR_RUN set, and the bridge refuses it.
 */

const NOT_OPEN =
  "Posterior isn't open, or its agent access is off. Open Posterior and turn on Settings → Agent access → Let agents ask panels."

/** Set when a CLI that Posterior started as a panelist loaded this bridge as one of its own MCP servers. */
const panelist = process.env[PANEL_RUN_ENV]
const PANELIST =
  'This agent is a panelist on a Posterior panel, so it may not start or read panels itself. Answer the question you were given.'

function version(): string {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '../../package.json'), 'utf8')) as { version?: string }
    return pkg.version ?? '0'
  } catch {
    return '0'
  }
}

// ---------------------------------------------------------------------------
// the app's socket

/** Where the open app's socket may be: the one named, or the data folders the app uses, new name first. */
function sockets(): string[] {
  const named = process.env[SOCKET_ENV]
  if (named) return [named]
  const support = path.join(os.homedir(), 'Library', 'Application Support')
  return ['Posterior', 'Consensus'].map((name) => path.join(support, name, AGENT_SOCKET))
}

function connectTo(file: string): Promise<net.Socket> {
  return new Promise((resolve, reject) => {
    const socket = net.connect(file)
    socket.once('connect', () => {
      socket.removeListener('error', reject)
      resolve(socket)
    })
    socket.once('error', reject)
  })
}

/** A connection to the open app: the first socket that answers (one left by a copy that crashed doesn't). */
async function connect(): Promise<net.Socket> {
  for (const file of sockets()) {
    if (!fs.existsSync(file)) continue
    try {
      return await connectTo(file)
    } catch {
      // try the next
    }
  }
  throw new Error(NOT_OPEN)
}

/** One request to the app, and its answer. */
async function request(method: AgentMethod, params: Record<string, unknown> = {}, waitMs = 60_000): Promise<AgentResult> {
  if (panelist) throw new Error(PANELIST)
  const socket = await connect()
  return new Promise<AgentResult>((resolve, reject) => {
    let buffer = ''
    let settled = false
    const finish = (error: Error | null, result?: AgentResult) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      socket.destroy()
      if (error) reject(error)
      else resolve(result!)
    }
    const timer = setTimeout(() => finish(new Error('Posterior took too long to answer.')), waitMs)
    socket.setEncoding('utf8')
    socket.on('data', (chunk: string) => {
      buffer += chunk
      const nl = buffer.indexOf('\n')
      if (nl < 0) return
      let reply: AgentReply
      try {
        reply = JSON.parse(buffer.slice(0, nl)) as AgentReply
      } catch {
        finish(new Error('Posterior gave an answer the bridge could not read.'))
        return
      }
      if (reply.error) finish(new Error(reply.error.message))
      else if (reply.result) finish(null, reply.result)
      else finish(new Error('Posterior gave an empty answer.'))
    })
    socket.on('error', (err) => finish(err))
    socket.on('close', () => finish(new Error('Posterior closed the connection before answering. It may have quit.')))
    socket.write(JSON.stringify({ id: 1, method, params }) + '\n')
  })
}

/** How long to wait for an answer to wait_for_run: its own wait, and some time to spare. */
function waitBudget(params: Record<string, unknown>): number {
  const seconds = typeof params.timeout_seconds === 'number' ? params.timeout_seconds : WAIT_DEFAULT_SECONDS
  return Math.min(WAIT_MAX_SECONDS, Math.max(1, seconds)) * 1000 + 15_000
}

// ---------------------------------------------------------------------------
// MCP

const SEAT = {
  type: 'object',
  properties: {
    agent: { type: 'string', enum: ['claude', 'codex', 'gemini'], description: 'claude (Claude Code), codex (Codex) or gemini (Gemini).' },
    model: { type: 'string', description: 'A model id from list_agents, such as "opus". Empty or missing: the default.' },
    effort: { type: 'string', description: 'A reasoning effort the model takes, from list_agents, such as "high". Empty or missing: the default.' }
  },
  required: ['agent'],
  additionalProperties: false
}

const RUN_ID = { type: 'string', description: 'The run id ask_panel returned, or one from list_runs.' }

interface Tool {
  name: string
  method: AgentMethod
  description: string
  inputSchema: Record<string, unknown>
  annotations: Record<string, unknown>
}

const TOOLS: Tool[] = [
  {
    name: 'ask_panel',
    method: 'ask_panel',
    description:
      'Ask a panel of AI models one question through Posterior, the Mac app, and get their consensus. Each panelist ' +
      '(Claude Code, Codex or Gemini, with the model and effort you choose) answers on its own; optionally they then ' +
      'discuss each other\'s answers; an administrator model merges the anonymised answers into a summary, a consensus ' +
      "score from 0 to 100, a factor-by-model matrix, pooled estimates for numbers, and each model's share of the consensus. " +
      'Returns a run id at once. A panel takes from one to ten minutes: call wait_for_run next. Every panel spends the ' +
      "user's plan limits, Posterior caps how many agents start a day, and one runs at a time, so ask only what the user " +
      'wants several models to weigh. Without seats, every installed CLI but Kimi sits once on its default model.',
    inputSchema: {
      type: 'object',
      properties: {
        question: { type: 'string', description: 'The question, as you would ask it of an expert. It may be long.' },
        seats: { type: 'array', items: SEAT, maxItems: 12, description: 'The panelists. A CLI may sit more than once, with different models or efforts.' },
        administrator: { ...SEAT, description: 'The model that merges the answers. Missing: the one in Posterior\'s Settings.' },
        discussion_rounds: {
          type: 'integer',
          minimum: 0,
          maximum: 3,
          description: "Rounds in which every panelist reads the others' answers and answers again, before the summary. Default 0."
        },
        web_search: { type: 'boolean', description: 'Let the panelists search the web. Slower. Default false.' },
        files: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 20,
          description:
            'Absolute paths of files for every panelist to read (copies are made). Their content goes to each panelist\'s provider.'
        },
        folder: { type: 'string', description: 'Absolute path of a folder the panelists run in and may read, but not change.' }
      },
      required: ['question'],
      additionalProperties: false
    },
    annotations: { title: 'Ask a panel', readOnlyHint: false, destructiveHint: false, openWorldHint: true }
  },
  {
    name: 'wait_for_run',
    method: 'wait_for_run',
    description:
      'Wait until a panel and its follow-ups have finished, or until timeout_seconds pass, then report it in Markdown: ' +
      'progress while it runs; once done, the consensus score, the summary, the shares, the matrix and the estimates. ' +
      'If it says the panel is still at work, call it again.',
    inputSchema: {
      type: 'object',
      properties: {
        run_id: RUN_ID,
        timeout_seconds: { type: 'integer', minimum: 1, maximum: WAIT_MAX_SECONDS, description: `How long to wait. Default ${WAIT_DEFAULT_SECONDS}.` },
        include_answers: { type: 'boolean', description: "Also give each model's final answer, word for word. Default false." }
      },
      required: ['run_id'],
      additionalProperties: false
    },
    annotations: { title: 'Wait for a panel', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'get_run',
    method: 'get_run',
    description:
      'Read a panel saved in Posterior, whoever asked it, in Markdown: its question, status, consensus score, summary, ' +
      "shares, matrix, estimates and follow-ups, and on request each model's final answers.",
    inputSchema: {
      type: 'object',
      properties: {
        run_id: RUN_ID,
        include_answers: { type: 'boolean', description: "Also give each model's final answer, word for word. Default false." }
      },
      required: ['run_id'],
      additionalProperties: false
    },
    annotations: { title: 'Read a panel', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'list_runs',
    method: 'list_runs',
    description: "List the panels saved in Posterior, newest first: run id, when, status, question, and whether an agent or the window asked it.",
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many. Default 10.' } },
      additionalProperties: false
    },
    annotations: { title: 'List panels', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'ask_follow_up',
    method: 'ask_follow_up',
    description:
      'Ask a finished panel that an agent started a follow-up question. The seats asked answer it given the earlier ' +
      'rounds, and the administrator sums up again. Then call wait_for_run. Counts toward the day\'s limit like a panel.',
    inputSchema: {
      type: 'object',
      properties: {
        run_id: RUN_ID,
        question: { type: 'string', description: 'The follow-up question.' },
        seats: {
          type: 'array',
          items: { type: 'string' },
          description: 'Seat ids to ask ("claude", "claude-2", "codex"), as get_run lists them. Missing: every seat.'
        },
        hear_each_other: {
          type: 'boolean',
          description: "Each seat hears every seat's earlier answers, not only its own. Default false."
        },
        discussion_rounds: { type: 'integer', minimum: 0, maximum: 3, description: 'Rounds of discussion before the summary. Default 0.' }
      },
      required: ['run_id', 'question'],
      additionalProperties: false
    },
    annotations: { title: 'Ask a follow-up', readOnlyHint: false, destructiveHint: false, openWorldHint: true }
  },
  {
    name: 'stop_run',
    method: 'stop_run',
    description: 'Stop a running panel that an agent started. What it collected is kept; no summary is written.',
    inputSchema: { type: 'object', properties: { run_id: RUN_ID }, required: ['run_id'], additionalProperties: false },
    annotations: { title: 'Stop a panel', readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  },
  {
    name: 'summarize_now',
    method: 'summarize_now',
    description: "Stop waiting for a running panel's slower panelists or the rest of its discussion: the administrator sums up what is there.",
    inputSchema: { type: 'object', properties: { run_id: RUN_ID }, required: ['run_id'], additionalProperties: false },
    annotations: { title: 'Summarize now', readOnlyHint: false, destructiveHint: false, openWorldHint: false }
  },
  {
    name: 'list_agents',
    method: 'list_agents',
    description: 'List the agent CLIs Posterior finds on this Mac, whether each may sit on a panel an agent starts, and their models and efforts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'List agent CLIs', readOnlyHint: true, openWorldHint: false }
  },
  {
    name: 'plan_usage',
    method: 'plan_usage',
    description: "How much of the user's plan limits each CLI has used, as the CLIs report it. Check it before a large panel.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    annotations: { title: 'Plan usage', readOnlyHint: true, openWorldHint: false }
  }
]

const INSTRUCTIONS =
  'Posterior is a Mac app that asks a panel of AI models (Claude Code, Codex, Gemini) the same question and merges ' +
  'their answers into a consensus. Start a panel with ask_panel, then call wait_for_run until it reports Done; ' +
  'get_run and list_runs read the saved panels, including those asked in the app\'s window. Panels spend the user\'s ' +
  'plan limits and Posterior allows agents only a few a day, so start one only when the user asks for a panel or ' +
  'clearly wants several models to weigh a question.'

/** Protocol revisions this server knows; it answers in the client's if it knows it, else in the newest. */
const PROTOCOL_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']

interface RpcMessage {
  jsonrpc?: string
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
}

function serveMcp(): void {
  const send = (message: object) => process.stdout.write(JSON.stringify(message) + '\n')
  const lines = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
  lines.on('line', (line) => {
    if (!line.trim()) return
    let message: RpcMessage
    try {
      message = JSON.parse(line) as RpcMessage
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
      return
    }
    void answerMcp(message, send)
  })
  lines.on('close', () => process.exit(0))
}

async function answerMcp(message: RpcMessage, send: (message: object) => void): Promise<void> {
  const { id, method, params = {} } = message
  // Notifications (initialized, cancelled) need no answer.
  if (id === undefined || id === null) return
  const ok = (result: object) => send({ jsonrpc: '2.0', id, result })
  const fail = (code: number, text: string) => send({ jsonrpc: '2.0', id, error: { code, message: text } })
  switch (method) {
    case 'initialize': {
      const asked = typeof params.protocolVersion === 'string' ? params.protocolVersion : ''
      ok({
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'posterior', title: 'Posterior', version: version() },
        instructions: INSTRUCTIONS
      })
      return
    }
    case 'ping':
      ok({})
      return
    case 'tools/list':
      ok({ tools: TOOLS.map(({ name, description, inputSchema, annotations }) => ({ name, description, inputSchema, annotations })) })
      return
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === params.name)
      if (!tool) {
        fail(-32602, `Unknown tool: ${String(params.name)}`)
        return
      }
      const args = params.arguments && typeof params.arguments === 'object' ? (params.arguments as Record<string, unknown>) : {}
      try {
        const result = await request(tool.method, args, tool.method === 'wait_for_run' ? waitBudget(args) : 60_000)
        ok({ content: [{ type: 'text', text: result.markdown }], isError: false })
      } catch (err) {
        // A tool that fails answers with the reason, for the model to read.
        ok({ content: [{ type: 'text', text: (err as Error).message || String(err) }], isError: true })
      }
      return
    }
    default:
      fail(-32601, `Method not found: ${String(method)}`)
  }
}

// ---------------------------------------------------------------------------
// the command line

const USAGE = `Posterior's agent bridge: ask panels from a terminal or a script, or serve them to Claude Code.

  mcp                              Serve the tools to Claude Code over stdio (MCP)
  agents                           The agent CLIs, their models and efforts
  ask <question> [options]         Start a panel; "-" reads the question from stdin
      --seat agent[:model[:effort]]   A panelist (repeat for more); default: every CLI but Kimi
      --admin agent[:model[:effort]]  The administrator; default: the one in Settings
      --discuss N                      Rounds of discussion, 0 to 3
      --web                            Let the panelists search the web
      --file PATH                      A file for the panelists to read (repeat for more)
      --folder PATH                    A folder the panelists run in and may read
      --wait                           Wait for the panel and print its report
  wait <run id> [--timeout S]      Wait for a panel to finish (default ${WAIT_DEFAULT_SECONDS}s)
  get <run id> [--answers]         A panel's report; --answers adds each model's answer
  list [--limit N]                 Saved panels, newest first
  follow-up <run id> <question>    Ask a follow-up: --seat ID (repeat), --hear-each-other, --discuss N, --wait
  stop <run id>                    Stop a panel an agent started
  summarize <run id>               Sum up a running panel now
  usage                            Plan usage, as each CLI reports it

  --json                           Print the answer as JSON instead of Markdown

Run it with Posterior's own Electron as Node: ELECTRON_RUN_AS_NODE=1 <Posterior's executable> <this file> <command>.
`

interface Parsed {
  command: string
  words: string[]
  flags: Map<string, string[]>
}

const VALUED = new Set(['seat', 'admin', 'discuss', 'file', 'folder', 'timeout', 'limit'])

function parse(argv: string[]): Parsed {
  const [command = 'help', ...rest] = argv
  const words: string[] = []
  const flags = new Map<string, string[]>()
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i]
    if (!arg.startsWith('--')) {
      words.push(arg)
      continue
    }
    const [name, inline] = arg.slice(2).split(/=(.*)/s, 2)
    const value = VALUED.has(name) ? (inline ?? rest[++i]) : 'true'
    if (value === undefined) throw new Error(`--${name} needs a value.`)
    flags.set(name, [...(flags.get(name) ?? []), value])
  }
  return { command, words, flags }
}

function seatOf(spec: string): Record<string, string> {
  const [agent, model = '', effort = ''] = spec.split(':')
  return { agent, model, effort }
}

function numberFlag(flags: Map<string, string[]>, name: string): number | undefined {
  const value = flags.get(name)?.[0]
  if (value === undefined) return undefined
  const n = Number(value)
  if (!Number.isInteger(n)) throw new Error(`--${name} must be a whole number.`)
  return n
}

async function questionOf(words: string[]): Promise<string> {
  if (words.length === 1 && words[0] === '-') {
    let input = ''
    for await (const chunk of process.stdin) input += chunk
    return input
  }
  return words.join(' ')
}

/** Wait for a run in steps, so a long panel never outlives one request's patience. */
async function waitUntilDone(runId: string, answers: boolean): Promise<AgentResult> {
  for (;;) {
    const params = { run_id: runId, timeout_seconds: 60, include_answers: answers }
    const result = await request('wait_for_run', params, waitBudget(params))
    if (result.status !== 'running') return result
  }
}

async function runCommand(argv: string[]): Promise<AgentResult | null> {
  const { command, words, flags } = parse(argv)
  const has = (name: string) => flags.has(name)
  const answers = has('answers')
  switch (command) {
    case 'agents':
      return request('list_agents')
    case 'ask': {
      const question = await questionOf(words)
      const params: Record<string, unknown> = { question }
      if (has('seat')) params.seats = flags.get('seat')!.map(seatOf)
      if (has('admin')) params.administrator = seatOf(flags.get('admin')![0])
      if (has('discuss')) params.discussion_rounds = numberFlag(flags, 'discuss')
      if (has('web')) params.web_search = true
      if (has('file')) params.files = flags.get('file')!.map((f) => path.resolve(f))
      if (has('folder')) params.folder = path.resolve(flags.get('folder')![0])
      const started = await request('ask_panel', params)
      return has('wait') && started.run_id ? waitUntilDone(started.run_id, answers) : started
    }
    case 'wait': {
      const params = { run_id: words[0], timeout_seconds: numberFlag(flags, 'timeout') ?? WAIT_DEFAULT_SECONDS, include_answers: answers }
      return request('wait_for_run', params, waitBudget(params))
    }
    case 'get':
      return request('get_run', { run_id: words[0], include_answers: answers })
    case 'list':
      return request('list_runs', { limit: numberFlag(flags, 'limit') ?? 10 })
    case 'follow-up': {
      const [runId, ...rest] = words
      const params: Record<string, unknown> = { run_id: runId, question: await questionOf(rest) }
      if (has('seat')) params.seats = flags.get('seat')
      if (has('hear-each-other')) params.hear_each_other = true
      if (has('discuss')) params.discussion_rounds = numberFlag(flags, 'discuss')
      const asked = await request('ask_follow_up', params)
      return has('wait') ? waitUntilDone(runId, answers) : asked
    }
    case 'stop':
      return request('stop_run', { run_id: words[0] })
    case 'summarize':
      return request('summarize_now', { run_id: words[0] })
    case 'usage':
      return request('plan_usage')
    case 'help':
    case '--help':
    case '-h':
      process.stdout.write(USAGE)
      return null
    default:
      throw new Error(`Unknown command: ${command}\n\n${USAGE}`)
  }
}

const argv = process.argv.slice(2)
if (argv[0] === 'mcp') {
  serveMcp()
} else {
  runCommand(argv)
    .then((result) => {
      if (!result) return
      const json = argv.includes('--json')
      process.stdout.write(json ? JSON.stringify(result, null, 2) + '\n' : result.markdown.endsWith('\n') ? result.markdown : result.markdown + '\n')
    })
    .catch((err: Error) => {
      process.stderr.write(`${err.message || String(err)}\n`)
      process.exitCode = 1
    })
}
