// The session-file readers in src/main/transcripts.ts, which collect replies and tokens in
// terminal mode. Each CLI's files are written by hand into a temporary folder, shaped from the
// readers' own code and comments; nothing here reads a real session. HOME points at a temporary
// folder for the whole file, so a reader that falls back to the home folder never reaches the
// real one (agy's reader always uses it).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import {
  agyReader,
  backfillUsage,
  claudeModelUsage,
  claudeReader,
  codexReader,
  geminiReader,
  kimiReader,
  sessionUsageReader,
} from '../src/main/transcripts'
import type { Run } from '../src/shared/types'
import { jsonl } from './helpers'

const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'posterior-test-'))
const realHome = process.env.HOME
const fakeHome = path.join(temp, 'home')
before(() => {
  fs.mkdirSync(fakeHome)
  process.env.HOME = fakeHome
  assert.equal(os.homedir(), fakeHome)
})
after(() => {
  process.env.HOME = realHome
  fs.rmSync(temp, { recursive: true, force: true })
})

let made = 0
/** A new, empty folder under the test's temporary folder. */
function folder(name: string): string {
  const dir = path.join(temp, `${name}-${++made}`)
  fs.mkdirSync(dir, { recursive: true })
  return dir
}

function write(file: string, text: string): string {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  return file
}

function append(file: string, text: string): void {
  fs.appendFileSync(file, text)
}

/** Makes a file look as if it was last written ten seconds ago, so a reader that waits for quiet reads it. */
function quiet(file: string): void {
  const at = (Date.now() - 10_000) / 1000
  fs.utimesSync(file, at, at)
}

const PROMPT = 'What matters most when opening a bubble tea shop near a university campus?'

// ---------------------------------------------------------------------------

describe('claudeModelUsage', () => {
  test("reads Claude Code's totals per model, with the cost it worked out", () => {
    const usage = claudeModelUsage({
      'claude-test-1': {
        inputTokens: 10,
        cacheReadInputTokens: 200,
        cacheCreationInputTokens: 30,
        cacheCreationEphemeral1hInputTokens: 20,
        outputTokens: 40,
        thinkingTokens: 15,
        costUSD: 0.5,
      },
      'claude-unpriced': { inputTokens: 1, outputTokens: 2, costUSD: 0 },
      'claude-idle': { inputTokens: 0, outputTokens: 0 },
      broken: null,
    })
    assert.deepEqual(usage, [
      { model: 'claude-test-1', input: 10, cacheRead: 200, cacheWrite: 30, cacheWriteLong: 20, output: 40, reasoning: 15, costUsd: 0.5 },
      { model: 'claude-unpriced', input: 1, cacheRead: 0, cacheWrite: 0, output: 2 },
    ])
  })

  test('anything else gives nothing', () => {
    assert.deepEqual(claudeModelUsage(undefined), [])
    assert.deepEqual(claudeModelUsage('x'), [])
  })
})

// ---------------------------------------------------------------------------

describe('claudeReader', () => {
  const sessionFile = (config: string, id: string) => path.join(config, 'projects', '-workspace-claude', `${id}.jsonl`)
  const usage = (input: number, cacheRead: number, cacheWrite: number, output: number) => ({
    input_tokens: input,
    cache_read_input_tokens: cacheRead,
    cache_creation_input_tokens: cacheWrite,
    output_tokens: output,
  })
  const assistant = (id: string, content: unknown[], extra: Record<string, unknown> = {}) => ({
    type: 'assistant',
    message: { id, model: 'claude-test-1', content, ...extra },
  })
  const text = (t: string) => ({ type: 'text', text: t })
  const prompt = { type: 'user', message: { role: 'user', content: PROMPT } }

  test('finds the session by its id, and takes the last message of a finished turn', () => {
    const config = folder('claude-config')
    const id = '0f1e2d3c-1111-4222-8333-444455556666'
    const reader = claudeReader(id, { CLAUDE_CONFIG_DIR: config })
    assert.deepEqual(reader.poll(), { found: false, sessionId: id, turns: 0, reply: null, usage: null })

    const file = write(
      sessionFile(config, id),
      jsonl(prompt, assistant('msg_1', [text('Let me think.')], { usage: usage(10, 100, 20, 5) })),
    )
    let state = reader.poll()
    assert.equal(state.found, true)
    assert.equal(state.turns, 0)
    assert.equal(state.reply, null)

    append(
      file,
      jsonl(
        // The same message again, now with a tool call and its final usage: the last line with an id counts.
        assistant('msg_1', [{ type: 'tool_use', name: 'Read', input: {} }], { usage: usage(10, 100, 20, 30) }),
        assistant('msg_2', [text('Location matters most.')], { usage: usage(1, 200, 0, 40) }),
        assistant('msg_2', [text('Then rent.')], { stop_reason: 'end_turn', usage: usage(1, 200, 0, 50) }),
        { type: 'system', subtype: 'turn_duration', durationMs: 12000 },
      ),
    )
    state = reader.poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'Location matters most.\n\nThen rent.')
    assert.deepEqual(state.usage, [{ model: 'claude-test-1', input: 11, cacheRead: 300, cacheWrite: 20, output: 80 }])
  })

  test('an end_turn with nothing after it ends the turn at the next poll; a new prompt ends it too', () => {
    const config = folder('claude-config')
    const id = 'aaaa1111-2222-4333-8444-555566667777'
    const file = write(sessionFile(config, id), jsonl(prompt, assistant('m1', [text('One.')], { stop_reason: 'end_turn' })))
    const reader = claudeReader(id, { CLAUDE_CONFIG_DIR: config })
    assert.equal(reader.poll().turns, 0) // the lines just arrived: more may follow
    assert.equal(reader.poll().turns, 1)
    assert.equal(reader.poll().turns, 1)

    append(
      file,
      jsonl(
        prompt,
        assistant('m2', [text('Two.')], { stop_reason: 'end_turn' }),
        { type: 'user', isMeta: true, message: { content: 'a note Claude Code adds' } },
        prompt,
        assistant('m3', [text('Three, still writing')]),
      ),
    )
    const state = reader.poll()
    assert.equal(state.turns, 2)
    assert.equal(state.reply, 'Two.')
  })

  test('a line cut in two is read once it is whole', () => {
    const config = folder('claude-config')
    const id = 'bbbb1111-2222-4333-8444-555566667777'
    const line = JSON.stringify(assistant('m1', [text('Whole.')], { stop_reason: 'end_turn' }))
    const file = write(sessionFile(config, id), line.slice(0, 20))
    const reader = claudeReader(id, { CLAUDE_CONFIG_DIR: config })
    reader.poll()
    append(file, `${line.slice(20)}\n${JSON.stringify({ type: 'system', subtype: 'turn_duration' })}\n`)
    assert.equal(reader.poll().reply, 'Whole.')
  })

  test("counts tokens from Claude Code's last cost-state plus the messages after it", () => {
    const config = folder('claude-config')
    const id = 'cccc1111-2222-4333-8444-555566667777'
    const file = write(
      sessionFile(config, id),
      jsonl(
        assistant('m1', [text('a')], { usage: usage(10, 0, 0, 10) }),
        { type: 'cost-state', modelUsage: { 'claude-test-1': { inputTokens: 100, outputTokens: 50, costUSD: 1 } } },
        assistant('m2', [text('b')], { usage: usage(1, 0, 0, 2) }),
        { type: 'assistant', message: { id: 'm3', model: '<synthetic>', content: [text('c')], usage: usage(999, 0, 0, 999) } },
      ),
    )
    const reader = claudeReader(id, { CLAUDE_CONFIG_DIR: config })
    assert.deepEqual(reader.poll().usage, [
      { model: 'claude-test-1', input: 100, cacheRead: 0, cacheWrite: 0, output: 50, costUsd: 1 },
      { model: 'claude-test-1', input: 1, cacheRead: 0, cacheWrite: 0, output: 2 },
    ])

    // The conversation reopened: a new session counts from zero again, so the earlier totals carry on.
    append(file, jsonl({ type: 'cost-state', modelUsage: { 'claude-test-1': { inputTokens: 5, outputTokens: 5, costUSD: 0.25 } } }))
    assert.deepEqual(reader.poll().usage, [{ model: 'claude-test-1', input: 105, cacheRead: 0, cacheWrite: 0, output: 55, costUsd: 1.25 }])
  })
})

// ---------------------------------------------------------------------------

/** Codex files a rollout under the local day it started: sessions/YYYY/MM/DD. */
function codexDay(home: string, at = Date.now()): string {
  const d = new Date(at)
  return path.join(home, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0'))
}

describe('codexReader', () => {
  const meta = (id: string, cwd: string) => ({ type: 'session_meta', payload: { id, cwd } })
  const userMessage = (text: string) => ({ type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text }] } })
  const context = userMessage('<environment_context>a sandboxed shell</environment_context>')
  const agentMessage = (message: string) => ({ type: 'event_msg', payload: { type: 'agent_message', message } })
  const done = (last?: string) => ({ type: 'event_msg', payload: { type: 'task_complete', ...(last === undefined ? {} : { last_agent_message: last }) } })
  const rollout = (home: string, id: string, ...lines: unknown[]) =>
    write(path.join(codexDay(home), `rollout-2026-12-21T10-00-00-${id}.jsonl`), jsonl(...lines))

  test('takes the rollout in our folder whose first message is our prompt, past the context messages', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    rollout(home, 'other-folder', meta('other-folder', folder('elsewhere')), userMessage(PROMPT))
    rollout(home, 'other-prompt', meta('other-prompt', cwd), context, userMessage('An earlier question'))
    const ours = rollout(home, 'ours', meta('ours', cwd), context, userMessage(PROMPT), agentMessage('Working on it.'))

    const reader = codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home })
    let state = reader.poll()
    assert.equal(state.found, true)
    assert.equal(state.sessionId, 'ours')
    assert.equal(state.turns, 0)

    append(ours, jsonl(agentMessage('Location matters most.'), done('Location matters most.')))
    state = reader.poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'Location matters most.')
  })

  test('without a last message on task_complete, the reply is the last assistant message', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    rollout(home, 'r1', meta('r1', cwd), userMessage(PROMPT), {
      type: 'response_item',
      payload: { type: 'message', role: 'assistant', content: [{ type: 'output_text', text: 'From the response item.' }] },
    }, done())
    const state = codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll()
    assert.equal(state.reply, 'From the response item.')
  })

  test('matches the prompt on its first 160 characters, whitespace aside, also as a user_message event', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    const long = `${PROMPT} ${'More context. '.repeat(20)}`
    const recorded = `${long.slice(0, 170).replace(/ /g, '\n  ')} and a different ending`
    rollout(home, 'long', meta('long', cwd), { type: 'event_msg', payload: { type: 'user_message', message: recorded } })
    assert.equal(codexReader(cwd, Date.now(), long, { CODEX_HOME: home }).poll().sessionId, 'long')
  })

  test('tells apart prompts that differ only after their first hundred characters, as a discussion round’s do', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    const opening = 'Panel discussion, round 1 of 3. The question: '.padEnd(110, '.')
    const promptFor = (label: string) => `${opening} You are Panelist ${label}.`
    rollout(home, 'panelist-a', meta('panelist-a', cwd), userMessage(promptFor('A')))
    assert.equal(codexReader(cwd, Date.now(), promptFor('B'), { CODEX_HOME: home }).poll().found, false)
    rollout(home, 'panelist-b', meta('panelist-b', cwd), userMessage(promptFor('B')))
    assert.equal(codexReader(cwd, Date.now(), promptFor('B'), { CODEX_HOME: home }).poll().sessionId, 'panelist-b')
  })

  test('two seats with the same prompt in one folder take different rollouts', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    rollout(home, 'seat-a', meta('seat-a', cwd), userMessage(PROMPT))
    rollout(home, 'seat-b', meta('seat-b', cwd), userMessage(PROMPT))
    const first = codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().sessionId
    const second = codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().sessionId
    assert.ok(first && second)
    assert.notEqual(first, second)
    assert.equal(codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().found, false)
  })

  test('a rollout written before the panel started is not ours', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    const old = rollout(home, 'old', meta('old', cwd), userMessage(PROMPT))
    quiet(old) // ten seconds ago, more than the five seconds allowed
    assert.equal(codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().found, false)
  })

  test('reads past the first 256 KB when a long first message comes before the prompt', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    rollout(home, 'long-head', meta('long-head', cwd), userMessage(`<instructions>${'x'.repeat(300 * 1024)}</instructions>`), userMessage(PROMPT))
    assert.equal(codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().sessionId, 'long-head')
  })

  test('counts tokens per response, with the cached input apart; older rollouts by their running total', () => {
    const home = folder('codex-home')
    const cwd = folder('workspace-codex')
    const record = (response: string, input: number, cached: number, output: number, reasoning: number) => ({
      type: 'token_usage_record',
      payload: {
        response_id: response,
        model: 'gpt-test',
        usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: reasoning },
      },
    })
    rollout(home, 'records', meta('records', cwd), userMessage(PROMPT), record('r1', 1000, 600, 100, 40), record('r2', 500, 400, 50, 0))
    assert.deepEqual(codexReader(cwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().usage, [
      { model: 'gpt-test', input: 500, cacheRead: 1000, cacheWrite: 0, output: 150, reasoning: 40 },
    ])

    const olderCwd = folder('workspace-codex')
    rollout(
      home,
      'totals',
      meta('totals', olderCwd),
      { type: 'turn_context', payload: { model: 'gpt-old' } },
      userMessage(PROMPT),
      { type: 'event_msg', payload: { type: 'token_count', info: { total_token_usage: { input_tokens: 300, cached_input_tokens: 100, output_tokens: 20 } } } },
    )
    assert.deepEqual(codexReader(olderCwd, Date.now(), PROMPT, { CODEX_HOME: home }).poll().usage, [
      { model: 'gpt-old', input: 200, cacheRead: 100, cacheWrite: 0, output: 20 },
    ])
  })
})

// ---------------------------------------------------------------------------

describe('kimiReader', () => {
  const promptLine = (text: string) => ({ type: 'turn.prompt', input: [{ type: 'text', text }] })
  const part = (step: string, text: string) => ({
    type: 'context.append_loop_event',
    event: { type: 'content.part', stepUuid: step, part: { type: 'text', text } },
  })
  const usageRecord = (input: number, output: number) => ({
    type: 'usage.record',
    model: 'kimi-test',
    usage: { inputOther: input, inputCacheRead: 50, inputCacheCreation: 0, output },
  })

  /** A Kimi session folder for `cwd`: its state.json, and the main agent's wire with `lines`. */
  function session(home: string, cwd: string, id: string, lines: unknown[], createdAt = Date.now()): string {
    const dir = path.join(home, 'sessions', `wd_${path.basename(fs.realpathSync(cwd))}_0a1b2c`, `session_${id}`)
    write(path.join(dir, 'state.json'), JSON.stringify({ id, cwd, createdAt }))
    return write(path.join(dir, 'agents', 'main', 'wire.jsonl'), lines.length ? jsonl(...lines) : '')
  }

  test('waits for the prompt to be written, then takes the last step with text when the turn completes', () => {
    const home = folder('kimi-home')
    const cwd = folder('workspace-kimi')
    const wire = session(home, cwd, 'k1', [])
    const reader = kimiReader(cwd, Date.now(), PROMPT, { KIMI_CODE_HOME: home })
    assert.equal(reader.poll().found, false)

    append(wire, jsonl(promptLine(PROMPT), part('s1', 'Let me think.'), part('s2', 'Rent '), part('s2', 'matters most.'), usageRecord(100, 20)))
    let state = reader.poll()
    assert.equal(state.found, true)
    assert.equal(state.sessionId, 'k1')
    assert.equal(state.turns, 0)

    // A sub-agent's wire counts toward the tokens.
    write(path.join(path.dirname(path.dirname(wire)), 'sub-1', 'wire.jsonl'), jsonl(usageRecord(10, 5)))
    append(wire, jsonl({ type: 'turn.ended', reason: 'completed' }))
    state = reader.poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'Rent matters most.')
    assert.deepEqual(state.usage, [{ model: 'kimi-test', input: 110, cacheRead: 100, cacheWrite: 0, output: 25 }])
  })

  test('a turn that did not complete adds nothing; the next prompt starts afresh', () => {
    const home = folder('kimi-home')
    const cwd = folder('workspace-kimi')
    session(home, cwd, 'k2', [
      promptLine(PROMPT),
      part('s1', 'First answer.'),
      { type: 'turn.ended', reason: 'completed' },
      promptLine('A follow-up'),
      part('s2', 'Cut off.'),
      { type: 'turn.ended', reason: 'cancelled' },
      promptLine('Again'),
      { type: 'turn.ended', reason: 'completed' },
    ])
    const state = kimiReader(cwd, Date.now(), PROMPT, { KIMI_CODE_HOME: home }).poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'First answer.')
  })

  test('skips sessions of another folder, from before the panel, or with another prompt; seats take one each', () => {
    const home = folder('kimi-home')
    const cwd = folder('workspace-kimi')
    session(home, cwd, 'early', [promptLine(PROMPT)], Date.now() - 60_000)
    session(home, cwd, 'other', [promptLine('Something else')])
    const elsewhere = folder('workspace-kimi')
    session(home, elsewhere, 'theirs', [promptLine(PROMPT)])
    assert.equal(kimiReader(cwd, Date.now(), PROMPT, { KIMI_CODE_HOME: home }).poll().found, false)

    session(home, cwd, 'seat-a', [promptLine(PROMPT)])
    session(home, cwd, 'seat-b', [promptLine(PROMPT)])
    const first = kimiReader(cwd, Date.now(), PROMPT, { KIMI_CODE_HOME: home }).poll().sessionId
    const second = kimiReader(cwd, Date.now(), PROMPT, { KIMI_CODE_HOME: home }).poll().sessionId
    assert.deepEqual([first, second].sort(), ['seat-a', 'seat-b'])
  })
})

// ---------------------------------------------------------------------------

describe('geminiReader', () => {
  const sessionFile = (home: string, id: string) =>
    path.join(home, '.gemini', 'tmp', 'project-hash', 'chats', `session-2026-12-21T10-00-${id.slice(0, 8)}.jsonl`)
  const head = (id: string) => ({ sessionId: id, projectHash: 'project-hash', startTime: '2026-12-21T10:00:00Z' })
  const user = { id: 'u1', type: 'user', content: [{ text: PROMPT }] }
  const step = {
    id: 'g1',
    type: 'gemini',
    model: 'gemini-test',
    content: 'Let me check.',
    toolCalls: [{ name: 'read_file' }],
    tokens: { input: 100, cached: 40, output: 10, thoughts: 5, tool: 0 },
  }
  const toolResult = { id: 'u2', type: 'user', content: [{ functionResponse: { name: 'read_file', response: {} } }] }
  const answer = (text: string) => ({
    id: 'g2',
    type: 'gemini',
    model: 'gemini-test',
    content: [{ text: 'thinking aloud', thought: true }, { text }],
    tokens: { input: 200, cached: 100, output: 30, thoughts: 0, tool: 7 },
  })

  test('takes the last response without tool calls, once the file has been quiet', () => {
    const home = folder('gemini-home')
    const id = 'abcdef12-3333-4444-8555-666677778888'
    const file = write(sessionFile(home, id), jsonl(head(id), user, step, toolResult, answer('Rent'), { $set: { lastUpdated: 'now' } }))
    const reader = geminiReader(id, { GEMINI_CLI_HOME: home })
    let state = reader.poll()
    assert.equal(state.found, true)
    assert.equal(state.turns, 0) // just written: tool calls may still follow
    assert.deepEqual(state.usage, [{ model: 'gemini-test', input: 167, cacheRead: 140, cacheWrite: 0, output: 45, reasoning: 5 }])

    append(file, jsonl(answer('Rent matters most.'))) // the same message, written again in full
    quiet(file)
    state = reader.poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'Rent matters most.')
  })

  test('a response that calls tools is a step, not the answer', () => {
    const home = folder('gemini-home')
    const id = 'bcdef123-3333-4444-8555-666677778888'
    const file = write(sessionFile(home, id), jsonl(head(id), user, step))
    quiet(file)
    const state = geminiReader(id, { GEMINI_CLI_HOME: home }).poll()
    assert.equal(state.turns, 0)
    assert.equal(state.reply, null)
  })

  test('only the session whose first line holds our whole id', () => {
    const home = folder('gemini-home')
    const id = 'cdef1234-3333-4444-8555-666677778888'
    write(sessionFile(home, id), jsonl(head('cdef1234-9999-4444-8555-000000000000'), user))
    assert.equal(geminiReader(id, { GEMINI_CLI_HOME: home }).poll().found, false)
  })
})

// ---------------------------------------------------------------------------

describe('agyReader', () => {
  const agy = () => path.join(fakeHome, '.gemini', 'antigravity-cli')
  const transcript = (id: string) => path.join(agy(), 'brain', id, '.system_generated', 'logs', 'transcript_full.jsonl')
  const lastConversations = (map: Record<string, string>) => write(path.join(agy(), 'cache', 'last_conversations.json'), JSON.stringify(map))
  const input = (prompt: string, at = new Date()) => ({
    step_index: 0,
    source: 'USER',
    type: 'USER_INPUT',
    status: 'DONE',
    created_at: at.toISOString(),
    content: `<USER_REQUEST>\n${prompt}\n</USER_REQUEST>\n<ADDITIONAL_METADATA>The local time is 10:00.</ADDITIONAL_METADATA>`,
  })
  const response = (index: number, status: string, content: string, tools: unknown[] = [], tokens = [0, 0, 0]) => ({
    step_index: index,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status,
    content,
    tool_calls: tools,
    model: 'gemini-test',
    input_tokens: tokens[0],
    output_tokens: tokens[1],
    cache_read_tokens: tokens[2],
  })

  test("finds the folder's last conversation, and takes its last finished response without tool calls", () => {
    const cwd = folder('workspace-agy')
    lastConversations({ [cwd]: 'conv-1' })
    const reader = agyReader(cwd, Date.now(), PROMPT)
    assert.equal(reader.poll().found, false) // no transcript yet

    const file = write(
      transcript('conv-1'),
      jsonl(input(PROMPT), response(1, 'DONE', 'Let me look.', [{ name: 'search_web' }], [100, 10, 30]), response(2, 'RUNNING', 'Rent')),
    )
    let state = reader.poll()
    assert.equal(state.found, true)
    assert.equal(state.sessionId, 'conv-1')
    quiet(file)
    state = reader.poll()
    assert.equal(state.turns, 0) // the response is still running

    append(file, jsonl(response(2, 'DONE', 'Rent matters most.', [], [200, 40, 50])))
    quiet(file)
    state = reader.poll()
    assert.equal(state.turns, 1)
    assert.equal(state.reply, 'Rent matters most.')
    assert.deepEqual(state.usage, [{ model: 'gemini-test', input: 300, cacheRead: 80, cacheWrite: 0, output: 50 }])
    assert.deepEqual(reader.poll(), state) // unchanged file: nothing new
  })

  test('an earlier conversation in the folder, or one with another prompt, is not ours', () => {
    const early = folder('workspace-agy')
    const other = folder('workspace-agy')
    lastConversations({ [early]: 'conv-early', [other]: 'conv-other' })
    write(transcript('conv-early'), jsonl(input(PROMPT, new Date(Date.now() - 60_000))))
    write(transcript('conv-other'), jsonl(input('Something else')))
    assert.equal(agyReader(early, Date.now(), PROMPT).poll().found, false)
    assert.equal(agyReader(other, Date.now(), PROMPT).poll().found, false)
  })
})

// ---------------------------------------------------------------------------

describe('sessionUsageReader', () => {
  test('refuses an id that is not a plain name', () => {
    for (const id of ['', '../escape', 'a/b', '.hidden']) assert.equal(sessionUsageReader('claude', id, Date.now(), {}).poll(), null, id)
  })

  test("Claude Code: the session's tokens by its id, in any project folder", () => {
    const config = folder('claude-config')
    const id = 'dddd1111-2222-4333-8444-555566667777'
    write(
      path.join(config, 'projects', '-another-project', `${id}.jsonl`),
      jsonl({ type: 'assistant', message: { id: 'm1', model: 'claude-test-1', usage: { input_tokens: 4, output_tokens: 6 } } }),
    )
    assert.deepEqual(sessionUsageReader('claude', id, Date.now(), { CLAUDE_CONFIG_DIR: config }).poll(), [
      { model: 'claude-test-1', input: 4, cacheRead: 0, cacheWrite: 0, output: 6 },
    ])
    assert.equal(sessionUsageReader('claude', 'missing-session', Date.now(), { CLAUDE_CONFIG_DIR: config }).poll(), null)
  })

  test('Codex: the rollout filed under the day the session started', () => {
    const home = folder('codex-home')
    const started = Date.now() - 10 * 86_400_000
    write(
      path.join(codexDay(home, started), 'rollout-2026-12-11T10-00-00-codex-session-1.jsonl'),
      jsonl({ type: 'token_usage_record', payload: { response_id: 'r1', model: 'gpt-test', usage: { input_tokens: 10, output_tokens: 3 } } }),
    )
    assert.deepEqual(sessionUsageReader('codex', 'codex-session-1', started, { CODEX_HOME: home }).poll(), [
      { model: 'gpt-test', input: 10, cacheRead: 0, cacheWrite: 0, output: 3 },
    ])
  })

  test("Kimi: every agent's wire in the session", () => {
    const home = folder('kimi-home')
    const agents = path.join(home, 'sessions', 'wd_somewhere_0a1b2c', 'session_k9', 'agents')
    const record = (input: number) => jsonl({ type: 'usage.record', model: 'kimi-test', usage: { inputOther: input, output: 1 } })
    write(path.join(agents, 'main', 'wire.jsonl'), record(10))
    write(path.join(agents, 'sub-1', 'wire.jsonl'), record(5))
    assert.deepEqual(sessionUsageReader('kimi', 'k9', Date.now(), { KIMI_CODE_HOME: home }).poll(), [
      { model: 'kimi-test', input: 15, cacheRead: 0, cacheWrite: 0, output: 2 },
    ])
  })

  test("Gemini: an Antigravity conversation's transcript, else a Gemini CLI session", () => {
    write(
      path.join(fakeHome, '.gemini', 'antigravity-cli', 'brain', 'conv-usage', '.system_generated', 'logs', 'transcript_full.jsonl'),
      jsonl({ step_index: 1, type: 'PLANNER_RESPONSE', model: 'gemini-test', input_tokens: 7, output_tokens: 2 }),
    )
    assert.deepEqual(sessionUsageReader('gemini', 'conv-usage', Date.now(), {}).poll(), [
      { model: 'gemini-test', input: 7, cacheRead: 0, cacheWrite: 0, output: 2 },
    ])

    const home = folder('gemini-home')
    const id = 'ef123456-3333-4444-8555-666677778888'
    write(
      path.join(home, '.gemini', 'tmp', 'p', 'chats', `session-2026-12-21T10-00-${id.slice(0, 8)}.jsonl`),
      jsonl({ sessionId: id }, { id: 'g1', type: 'gemini', model: 'gemini-test', tokens: { input: 9, output: 1 } }),
    )
    assert.deepEqual(sessionUsageReader('gemini', id, Date.now(), { GEMINI_CLI_HOME: home }).poll(), [
      { model: 'gemini-test', input: 9, cacheRead: 0, cacheWrite: 0, output: 1, },
    ])
  })
})

describe('backfillUsage', () => {
  test('fills the tokens of seats saved without them, once; a session that is gone gets null', () => {
    const config = folder('claude-config')
    const id = 'eeee1111-2222-4333-8444-555566667777'
    write(
      path.join(config, 'projects', '-p', `${id}.jsonl`),
      jsonl({ type: 'assistant', message: { id: 'm1', model: 'claude-test-1', usage: { input_tokens: 1, output_tokens: 1 } } }),
    )
    const run = {
      createdAt: Date.now(),
      panel: ['s1', 's2', 's3'],
      agents: {
        s1: { agentId: 'claude', startedAt: Date.now(), session: { id, cwd: '/workspace' } },
        s2: { agentId: 'claude', startedAt: Date.now(), session: { id: 'gone-session', cwd: '/workspace' } },
        s3: { agentId: 'claude', startedAt: Date.now(), session: { id, cwd: '/workspace' }, usage: [] },
      },
      admin: null,
    } as unknown as Run
    assert.equal(backfillUsage(run, { CLAUDE_CONFIG_DIR: config }), true)
    assert.deepEqual(run.agents.s1.usage, [{ model: 'claude-test-1', input: 1, cacheRead: 0, cacheWrite: 0, output: 1 }])
    assert.equal(run.agents.s2.usage, null)
    assert.deepEqual(run.agents.s3.usage, [])
    assert.equal(backfillUsage(run, { CLAUDE_CONFIG_DIR: config }), false)
  })
})
