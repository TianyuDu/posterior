// The background-mode output parsers in src/main/agents.ts, fed output shaped like each CLI's,
// and the invocations' flags that the handoff note relies on. The output here is written by hand
// from the parsers' own code and comments, not recorded from a real session.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, describe, test } from 'node:test'
import { DRIVERS, driverFor, parseJsonLoose, type InvocationContext, type StreamSink } from '../src/main/agents'
import type { ActivityKind, ModelUsage } from '../src/shared/types'
import { jsonl } from './helpers'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'posterior-test-'))
after(() => fs.rmSync(temp, { recursive: true, force: true }))
let folders = 0

/** A fresh scratch folder for one run, as the orchestrator gives each CLI. */
function scratch(): string {
  const dir = path.join(temp, `run-${++folders}`)
  fs.mkdirSync(dir)
  return dir
}

function context(overrides: Partial<InvocationContext> = {}): InvocationContext {
  return { role: 'panelist', prompt: 'What matters most?', cwd: scratch(), research: false, model: '', effort: '', extraArgs: [], ...overrides }
}

/** A sink that records every call, in order. */
function recorder() {
  const seen = {
    text: [] as string[],
    activity: [] as Array<[ActivityKind, string]>,
    model: [] as string[],
    cost: [] as number[],
    usage: [] as ModelUsage[][],
    session: [] as string[],
    finish: [] as Array<{ text: string; structured?: unknown }>,
    fail: [] as string[],
  }
  const sink: StreamSink = {
    setText: (text) => seen.text.push(text),
    activity: (kind, text) => seen.activity.push([kind, text]),
    setModel: (model) => seen.model.push(model),
    setCost: (usd) => seen.cost.push(usd),
    setUsage: (usage) => seen.usage.push(usage),
    setSession: (id) => seen.session.push(id),
    finish: (text, structured) => seen.finish.push({ text, structured }),
    fail: (message) => seen.fail.push(message),
  }
  return { sink, seen }
}

/** Runs a driver's parser over `output`, cut into `pieces` chunks at arbitrary places, then closes it. */
function parse(agent: keyof typeof DRIVERS, output: string, exitCode: number | null = 0, ctx = context(), pieces = 1) {
  const { sink, seen } = recorder()
  const parser = DRIVERS[agent].parser(ctx, sink)
  const size = Math.ceil(output.length / pieces)
  for (let i = 0; i < output.length; i += size) parser.write(output.slice(i, i + size))
  parser.close(exitCode)
  return seen
}

describe('parseJsonLoose', () => {
  test('reads plain JSON, a fenced block, or the outermost braces in prose', () => {
    assert.deepEqual(parseJsonLoose(' {"a": 1} '), { a: 1 })
    assert.deepEqual(parseJsonLoose('Here it is:\n```json\n{"a": [1, 2]}\n```\nDone.'), { a: [1, 2] })
    assert.deepEqual(parseJsonLoose('```\n{"b": true}\n```'), { b: true })
    assert.deepEqual(parseJsonLoose('The report: {"c": {"d": "e"}} as asked.'), { c: { d: 'e' } })
  })

  test('gives undefined when there is no JSON', () => {
    assert.equal(parseJsonLoose('no json here'), undefined)
    assert.equal(parseJsonLoose('{not: json}'), undefined)
    assert.equal(parseJsonLoose(''), undefined)
  })
})

describe('driverFor', () => {
  test('runs Gemini through agy, or through the Gemini CLI when the command found is gemini', () => {
    assert.equal(driverFor('gemini', null).bin, 'agy')
    assert.equal(driverFor('gemini', '/opt/tools/bin/agy').bin, 'agy')
    assert.equal(driverFor('gemini', '/opt/tools/bin/gemini').bin, 'gemini')
    assert.equal(driverFor('gemini', '/opt/tools/bin/gemini').interactive?.sharesWorkspace, true)
  })

  test('every other agent has one driver', () => {
    for (const id of ['claude', 'codex', 'kimi'] as const) {
      assert.equal(driverFor(id, `/opt/tools/bin/${id}`), DRIVERS[id])
      assert.equal(driverFor(id, null), DRIVERS[id])
    }
  })
})

describe('Claude Code stream-json', () => {
  const init = { type: 'system', subtype: 'init', model: 'claude-test-1' }
  const delta = (text: string) => ({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text } } })

  test('streams the text, then finishes with the result, its cost and its tokens per model', () => {
    const output = jsonl(
      init,
      { type: 'stream_event', event: { type: 'message_start' } },
      delta('Location '),
      delta('matters most.'),
      { type: 'assistant', message: { content: [{ type: 'text', text: 'Location matters most.' }] } },
      {
        type: 'result',
        subtype: 'success',
        is_error: false,
        result: 'Location matters most.',
        total_cost_usd: 0.25,
        modelUsage: {
          'claude-test-1': { inputTokens: 10, cacheReadInputTokens: 200, cacheCreationInputTokens: 30, outputTokens: 40, costUSD: 0.2 },
          'claude-small-1': { inputTokens: 5, outputTokens: 5, costUSD: 0.05 },
        },
      },
    )
    const seen = parse('claude', output, 0, context(), 7)
    assert.deepEqual(seen.model, ['claude-test-1'])
    assert.deepEqual(seen.text, ['Location ', 'Location matters most.'])
    assert.deepEqual(seen.cost, [0.25])
    assert.deepEqual(seen.usage, [
      [
        { model: 'claude-test-1', input: 10, cacheRead: 200, cacheWrite: 30, output: 40, costUsd: 0.2 },
        { model: 'claude-small-1', input: 5, cacheRead: 0, cacheWrite: 0, output: 5, costUsd: 0.05 },
      ],
    ])
    assert.deepEqual(seen.finish, [{ text: 'Location matters most.', structured: undefined }])
    assert.deepEqual(seen.fail, [])
  })

  test('a new message starts the streamed text again', () => {
    const output = jsonl(
      { type: 'stream_event', event: { type: 'message_start' } },
      delta('First step.'),
      { type: 'stream_event', event: { type: 'message_start' } },
      delta('The answer.'),
    )
    assert.deepEqual(parse('claude', output).text, ['First step.', 'The answer.'])
  })

  test('reports searches, fetches and other tools, and text beside a tool call as a note', () => {
    const output = jsonl({
      type: 'assistant',
      message: {
        content: [
          { type: 'text', text: 'Let me check.' },
          { type: 'tool_use', name: 'WebSearch', input: { query: 'bubble tea margins' } },
          { type: 'tool_use', name: 'WebFetch', input: { url: 'https://example.com/report' } },
          { type: 'tool_use', name: 'Read', input: { file_path: 'notes.md' } },
          { type: 'tool_use', name: 'StructuredOutput', input: {} },
        ],
      },
    })
    const seen = parse('claude', output)
    assert.deepEqual(seen.activity, [
      ['search', 'bubble tea margins'],
      ['fetch', 'https://example.com/report'],
      ['tool', 'Read'],
      ['note', 'Let me check.'],
    ])
    assert.deepEqual(seen.text, [])
  })

  test('takes the text of a whole message when nothing was streamed', () => {
    const output = jsonl({ type: 'assistant', message: { content: [{ type: 'text', text: 'Part one.' }, { type: 'text', text: 'Part two.' }] } })
    assert.deepEqual(parse('claude', output).text, ['Part one.\nPart two.'])
  })

  test("leaves out a sub-agent's messages", () => {
    const output = jsonl(
      { type: 'stream_event', parent_tool_use_id: 'tool-1', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: 'inner' } } },
      { type: 'assistant', parent_tool_use_id: 'tool-1', message: { content: [{ type: 'tool_use', name: 'WebSearch', input: { query: 'x' } }] } },
    )
    const seen = parse('claude', output)
    assert.deepEqual(seen.text, [])
    assert.deepEqual(seen.activity, [])
  })

  test('passes on the structured output the schema asked for', () => {
    const report = { summary_markdown: 'ok', factors: [] }
    const output = jsonl({ type: 'result', subtype: 'success', result: '', structured_output: report })
    assert.deepEqual(parse('claude', output).finish, [{ text: '', structured: report }])
  })

  test('without tokens per model, counts the one total under the model from init', () => {
    const output = jsonl(init, {
      type: 'result',
      subtype: 'success',
      result: 'ok',
      total_cost_usd: 0.01,
      usage: { input_tokens: 3, cache_read_input_tokens: 4, cache_creation_input_tokens: 5, output_tokens: 6 },
    })
    assert.deepEqual(parse('claude', output).usage, [[{ model: 'claude-test-1', input: 3, cacheRead: 4, cacheWrite: 5, output: 6, costUsd: 0.01 }]])
  })

  test('an error result fails the run with its message, or its subtype', () => {
    const failed = parse('claude', jsonl({ type: 'result', subtype: 'success', is_error: true, result: 'Not signed in' }))
    assert.deepEqual(failed.fail, ['Claude Code reported an error: Not signed in'])
    assert.deepEqual(failed.finish, [])
    const maxTurns = parse('claude', jsonl({ type: 'result', subtype: 'error_max_turns' }))
    assert.deepEqual(maxTurns.fail, ['Claude Code reported an error: error_max_turns'])
  })

  test('skips lines that are not JSON, and reads a last line that has no line break', () => {
    const output = 'Warning: something\n{"type":"system","subtype":"init","model":"m"}\n{broken\n' + JSON.stringify({ type: 'result', subtype: 'success', result: 'fine' })
    const seen = parse('claude', output, 0, context(), 5)
    assert.deepEqual(seen.model, ['m'])
    assert.deepEqual(seen.finish, [{ text: 'fine', structured: undefined }])
  })
})

describe('Codex exec --json', () => {
  const item = (type: string, fields: Record<string, unknown>, completed = true) => ({
    type: completed ? 'item.completed' : 'item.started',
    item: { type, ...fields },
  })

  test('shows each message as it completes; an earlier one becomes a note', () => {
    const output = jsonl(
      item('reasoning', { id: 'r1', text: 'Thinking about rent.' }),
      item('agent_message', { id: 'm1', text: 'A first draft.' }),
      item('agent_message', { id: 'm2', text: 'The answer.' }),
      item('agent_message', { id: 'm3', text: 'ignored while running' }, false),
    )
    const seen = parse('codex', output, 0)
    assert.deepEqual(seen.text, ['A first draft.', 'The answer.'])
    assert.deepEqual(seen.activity, [
      ['note', 'Thinking about rent.'],
      ['note', 'A first draft.'],
    ])
    assert.deepEqual(seen.finish, [{ text: 'The answer.', structured: undefined }])
  })

  test('reports each search, command and MCP call once, though it is started and completed', () => {
    const output = jsonl(
      item('web_search', { id: 'w1', query: 'campus rents' }, false),
      item('web_search', { id: 'w1', query: 'campus rents' }),
      item('command_execution', { id: 'c1', command: 'cat notes.md' }, false),
      item('command_execution', { id: 'c1', command: 'cat notes.md' }),
      item('mcp_tool_call', { id: 't1', server: 'docs', tool: 'search' }),
      item('mcp_tool_call', { id: 't2' }),
    )
    assert.deepEqual(parse('codex', output, 1).activity, [
      ['search', 'campus rents'],
      ['tool', '$ cat notes.md'],
      ['tool', 'docs · search'],
      ['tool', 'mcp · '],
    ])
  })

  test('reports errors, but not the notices of a managed policy', () => {
    const output = jsonl(
      { type: 'error', message: 'web_search is disallowed by requirements; falling back to required value' },
      { type: 'error', message: 'stream disconnected' },
      item('error', { id: 'e1', message: 'code-mode host is disabled' }),
      item('error', { id: 'e2', message: 'tool failed' }),
    )
    assert.deepEqual(parse('codex', output, 1).activity, [
      ['error', 'stream disconnected'],
      ['error', 'tool failed'],
    ])
  })

  test('counts tokens over turns, with the cached input apart and the reasoning noted', () => {
    const turn = (input: number, cached: number, output: number, reasoning: number) => ({
      type: 'turn.completed',
      usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning },
    })
    const seen = parse('codex', jsonl(turn(1000, 800, 50, 20), turn(500, 100, 10, 0)), 1, context({ model: 'gpt-test' }))
    assert.deepEqual(seen.usage, [
      [{ model: 'gpt-test', input: 200, cacheRead: 800, cacheWrite: 0, output: 50, reasoning: 20 }],
      [{ model: 'gpt-test', input: 600, cacheRead: 900, cacheWrite: 0, output: 60, reasoning: 20 }],
    ])
  })

  test('a failed turn fails the run', () => {
    const seen = parse('codex', jsonl({ type: 'turn.failed', error: { message: 'usage limit reached' } }), 1)
    assert.deepEqual(seen.fail, ['Codex turn failed: usage limit reached'])
  })

  test('prefers the last-message file to the streamed message, and parses it against a schema', () => {
    const ctx = context({ schema: { type: 'object' } })
    fs.writeFileSync(path.join(ctx.cwd, 'last-message.txt'), '\n{"summary_markdown": "from the file"}\n')
    const seen = parse('codex', jsonl(item('agent_message', { id: 'm1', text: 'streamed' })), 0, ctx)
    assert.deepEqual(seen.finish, [{ text: '{"summary_markdown": "from the file"}', structured: { summary_markdown: 'from the file' } }])
  })

  test('finishes only when Codex exits cleanly with a message', () => {
    assert.deepEqual(parse('codex', jsonl(item('agent_message', { id: 'm1', text: 'partial' })), 1).finish, [])
    assert.deepEqual(parse('codex', jsonl(item('reasoning', { id: 'r1', text: 'hmm' })), 0).finish, [])
  })
})

describe('Kimi stream-json', () => {
  test('takes the last assistant message without tool calls as the answer', () => {
    const output = jsonl(
      { role: 'meta', type: 'system.version', version: '2.8.0' },
      {
        role: 'assistant',
        content: 'Searching first.',
        tool_calls: [
          { id: 'c1', type: 'function', function: { name: 'SearchWeb', arguments: '{"query":"tea shop costs"}' } },
          { id: 'c2', type: 'function', function: { name: 'FetchURL', arguments: { url: 'https://example.com/a' } } },
          { id: 'c3', type: 'function', function: { name: 'Think', arguments: 'not json' } },
        ],
      },
      { role: 'tool', tool_call_id: 'c1', content: 'results' },
      { role: 'assistant', content: [{ type: 'text', text: 'Rent ' }, { type: 'image', url: 'x' }, { type: 'text', text: 'and staff.' }] },
      { role: 'meta', type: 'session.resume_hint', session_id: 'session-abc' },
    )
    const seen = parse('kimi', output, 0, context(), 4)
    assert.deepEqual(seen.activity, [
      ['search', 'tea shop costs'],
      ['fetch', 'https://example.com/a'],
      ['tool', 'Think'],
      ['note', 'Searching first.'],
    ])
    assert.deepEqual(seen.text, ['Rent and staff.'])
    assert.deepEqual(seen.session, ['session-abc'])
    assert.deepEqual(seen.finish, [{ text: 'Rent and staff.', structured: undefined }])
  })

  test('shows hook output, retries and errors as activity, not as the answer', () => {
    const output = jsonl(
      { role: 'assistant', content: 'Stop hook\n\nAll checks passed.' },
      { role: 'meta', type: 'turn.step.retrying', next_attempt: 2, max_attempts: 3, error_message: 'rate limited' },
      { role: 'meta', type: 'turn.step.retrying' },
      { type: 'error', message: 'connection reset' },
      { error: { message: 'model overloaded' } },
    )
    const seen = parse('kimi', output, 1)
    assert.deepEqual(seen.activity, [
      ['note', 'Stop hook: All checks passed.'],
      ['error', 'Retrying (attempt 2 of 3): rate limited'],
      ['error', 'Retrying'],
      ['error', 'connection reset'],
      ['error', 'model overloaded'],
    ])
    assert.deepEqual(seen.text, [])
  })

  test('falls back to plain text output, without terminal colours', () => {
    const seen = parse('kimi', '\x1b[1mPlain\x1b[0m answer\nsecond line\n', 0)
    assert.deepEqual(seen.finish, [{ text: 'Plain answer\nsecond line', structured: undefined }])
  })

  test('parses the answer against a schema, and finishes only on a clean exit', () => {
    const ctx = context({ role: 'admin', schema: { type: 'object' } })
    const output = jsonl({ role: 'assistant', content: '```json\n{"factors": []}\n```' })
    assert.deepEqual(parse('kimi', output, 0, ctx).finish[0].structured, { factors: [] })
    assert.deepEqual(parse('kimi', output, 1).finish, [])
  })
})

describe('plain-text CLIs (agy and the Gemini CLI)', () => {
  for (const [name, bin] of [
    ['agy', null],
    ['the Gemini CLI', '/opt/tools/bin/gemini'],
  ] as const) {
    test(`${name}: the output without colours is the answer, on a clean exit`, () => {
      const driver = driverFor('gemini', bin)
      const { sink, seen } = recorder()
      const parser = driver.parser(context(), sink)
      parser.write('\x1b[32mRent\x1b[0m is ')
      parser.write('the biggest cost.\x1b]0;title\x07\n')
      parser.close(0)
      assert.deepEqual(seen.text, ['Rent is ', 'Rent is the biggest cost.\n'])
      assert.deepEqual(seen.finish, [{ text: 'Rent is the biggest cost.', structured: undefined }])

      const failed = recorder()
      const again = driver.parser(context(), failed.sink)
      again.write('Error: not signed in')
      again.close(1)
      assert.deepEqual(failed.seen.finish, [])
    })
  }

  test('an administrator answer is parsed against the schema', () => {
    const { sink, seen } = recorder()
    const parser = driverFor('gemini', null).parser(context({ role: 'admin', schema: { type: 'object' } }), sink)
    parser.write('Report:\n{"consensus": {"score": 80, "reason": "close"}}\n')
    parser.close(0)
    assert.deepEqual(seen.finish[0].structured, { consensus: { score: 80, reason: 'close' } })
  })
})

describe('invocations', () => {
  test('Claude Code: --add-dir comes before the tools, and a seat with no tools gets none', () => {
    const files = path.join(temp, 'files')
    const { args, stdin } = DRIVERS.claude.invocation(context({ filesDir: files, model: 'opus', effort: 'low' }))
    assert.equal(stdin, 'What matters most?')
    assert.ok(args.indexOf('--add-dir') < args.indexOf('--tools'))
    assert.equal(args[args.indexOf('--tools') + 1], 'Read,Glob,Grep')
    assert.deepEqual(args.slice(args.indexOf('--model'), args.indexOf('--model') + 4), ['--model', 'opus', '--effort', 'low'])

    const bare = DRIVERS.claude.invocation(context()).args
    assert.equal(bare[bare.indexOf('--tools') + 1], '')
    assert.ok(bare.includes('--strict-mcp-config'))
    assert.ok(!bare.includes('--add-dir'))
  })

  test('Claude Code in a terminal: our session id, and the prompt after --', () => {
    const args = DRIVERS.claude.interactive!.args({ ...context(), sessionId: 'session-1', research: true, prompt: '-starts with a dash' })
    assert.deepEqual(args.slice(0, 2), ['--session-id', 'session-1'])
    assert.ok(args.includes('--tools=WebSearch,WebFetch'))
    assert.deepEqual(args.slice(-2), ['--', '-starts with a dash'])
  })

  test('Codex: read-only, the code-mode host off unless it must read files, live search never', () => {
    const plain = DRIVERS.codex.invocation(context()).args
    assert.ok(plain.includes('read-only'))
    assert.ok(plain.includes('code_mode_host'))
    assert.ok(plain.includes('--ephemeral'))
    assert.ok(plain.includes('web_search="disabled"'))
    const research = DRIVERS.codex.invocation(context({ research: true })).args
    assert.ok(research.includes('web_search="cached"'))
    const reading = DRIVERS.codex.invocation(context({ folder: path.join(temp, 'chosen') })).args
    assert.ok(!reading.includes('code_mode_host'))
    assert.equal(reading[reading.indexOf('-C') + 1], path.join(temp, 'chosen'))
  })

  test('Codex: a schema is written to the scratch folder and passed by path', () => {
    const ctx = context({ role: 'admin', schema: { type: 'object', required: ['x'] } })
    const args = DRIVERS.codex.invocation(ctx).args
    const file = args[args.indexOf('--output-schema') + 1]
    assert.equal(path.dirname(file), ctx.cwd)
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), { type: 'object', required: ['x'] })
  })

  test('Kimi: an agent file with no tools, or only the web ones; the administrator at high effort unless one is chosen', () => {
    const panelist = context()
    const args = DRIVERS.kimi.invocation(panelist).args
    const agentFile = args[args.indexOf('--agent-file') + 1]
    assert.match(fs.readFileSync(agentFile, 'utf8'), /^tools: \[\]$/m)
    const research = context({ research: true })
    const researchFile = DRIVERS.kimi.invocation(research).args.at(-1)!
    assert.match(fs.readFileSync(researchFile, 'utf8'), /^tools: \[WebSearch, FetchURL\]$/m)

    assert.deepEqual(DRIVERS.kimi.invocation(context({ role: 'admin' })).envDefaults, { KIMI_MODEL_THINKING_EFFORT: 'high' })
    assert.deepEqual(DRIVERS.kimi.invocation(context({ role: 'admin', effort: 'low' })).env, { KIMI_MODEL_THINKING_EFFORT: 'low' })
    assert.equal(DRIVERS.kimi.invocation(context()).envDefaults, undefined)
  })
})
