// A panel's discussion (#119): after answering on their own, the panelists read each other's
// answers and answer again, for a few rounds, before the administrator sums up. Each reply ends
// with a line saying whether the panelist changed its answer, which the app reads here. A debate
// (#146) is the other way to hold it: short messages in turns, then one closing statement each;
// what the app reads of those is here too. Pure functions, so offline scripts can check them.

import { stageKind, turnsHeld, type DiscussionEnd, type Round, type StageKind } from './types'

/** The line each reply ends with, as the discussion prompt asks for it (src/main/prompts.ts). */
const CHANGED = /changed\s+my\s+answer\W{0,6}?\b(yes|no)\b/gi

/**
 * Whether a panelist says it changed its answer in a round of discussion: from the last
 * "Changed my answer: yes" or "…: no" in its reply. null: it doesn't say.
 */
export function changedAnswer(text: string): boolean | null {
  let last: string | null = null
  for (const match of text.matchAll(CHANGED)) last = match[1]
  return last === null ? null : last.toLowerCase() === 'yes'
}

/** "2 rounds of discussion" */
export function roundsOfDiscussion(n: number): string {
  return `${n} round${n === 1 ? '' : 's'} of discussion`
}

/** Why a discussion stopped before the rounds asked for, after `held` rounds. */
export function discussionEndNote(end: DiscussionEnd, held: number): string {
  if (end === 'too-few') {
    return held === 0
      ? 'There was no discussion: fewer than two panelists answered.'
      : `The discussion stopped after round ${held}: fewer than two panelists replied.`
  }
  if (end === 'summarized') {
    return held === 0 ? 'There was no discussion: you asked for the summary first.' : `The discussion stopped in round ${held}: you asked for the summary.`
  }
  if (end === 'stopped') {
    return held === 0 ? 'There was no discussion: you stopped every agent first.' : `The discussion stopped in round ${held}: you stopped every agent.`
  }
  return `The discussion ended after round ${held}: no panelist changed its answer.`
}

/** "up to 2 rounds of discussion", "a debate of up to 5 turns"; '' when the round was given none. */
export function discussionAsked(round: Pick<Round, 'discuss' | 'discussStyle'>): string {
  const n = round.discuss ?? 0
  if (n <= 0) return ''
  return round.discussStyle === 'debate' ? `a debate of up to ${n} turn${n === 1 ? '' : 's'}` : `up to ${roundsOfDiscussion(n)}`
}

/** Why a debate stopped before the turns asked for, after `held` turns. `closing`: its closing statements had begun. */
export function debateEndNote(end: DiscussionEnd, held: number, closing = false): string {
  if (end === 'too-few') {
    return held === 0 ? 'There was no debate: fewer than two panelists answered.' : `The debate stopped after turn ${held}: fewer than two panelists were left in it.`
  }
  if (end === 'summarized') {
    if (closing) return 'The closing statements were cut short: you asked for the summary.'
    return held === 0 ? 'There was no debate: you asked for the summary first.' : `The debate stopped in turn ${held}: you asked for the summary.`
  }
  if (end === 'stopped') {
    if (closing) return 'The closing statements were cut short: you stopped every agent.'
    return held === 0 ? 'There was no debate: you stopped every agent first.' : `The debate stopped in turn ${held}: you stopped every agent.`
  }
  return `The debate ended after turn ${held}: no panelist had anything to add.`
}

/** Why a round's discussion or debate stopped early, as a sentence; null when it ran its course, or there was none to run. */
export function roundEndNote(round: Round): string | null {
  if (!round.discussionEnd) return null
  if (round.discussStyle !== 'debate') return discussionEndNote(round.discussionEnd, round.discussion?.length ?? 0)
  const held = turnsHeld(round)
  return debateEndNote(round.discussionEnd, held, (round.discussion?.length ?? 0) > held)
}

/** A stage's name, as a heading: "Opening answers", "Round 2 of 3", "Turn 2 of up to 5", "Closing statements". */
export function stageTitle(round: Round, turn: number): string {
  const kind = stageKind(round, turn)
  if (kind === 'opening') return 'Opening answers'
  if (kind === 'closing') return 'Closing statements'
  const asked = Math.max(turnsHeld(round), round.discuss ?? 0)
  return kind === 'turn' ? `Turn ${turn} of up to ${asked}` : `Round ${turn} of ${asked}`
}

/** What is said of a panelist that was stopped before it wrote anything in a stage, and what that leaves of it. */
export function stoppedNote(kind: StageKind): string {
  if (kind === 'opening') return 'Stopped before it answered. The administrator left it out.'
  if (kind === 'round') return 'Stopped before it replied. Its answer from before stands.'
  if (kind === 'turn') return 'Stopped before it wrote. Its opening answer stands.'
  return 'Stopped before it gave its closing statement. Its opening answer stands.'
}

/** The whole reply of a panelist with nothing to say in a turn of a debate, as its prompt asks for it (src/main/prompts.ts). */
export const PASS_LINE = 'Nothing to add.'

/**
 * Whether a message in a debate is a pass: "Nothing to add.", however it is set off, by itself or with
 * one short remark, and with no point put to anyone and no reply to one (#148). A message that opens
 * with those words and goes on to argue is not one, so a debate never ends on it.
 */
export function passed(text: string): boolean {
  const whole = text.trim()
  if (!whole || whole.length > 200 || /@\s*(?:panelist|all|everyone)\b/i.test(whole)) return false
  const lines = whole
    .split('\n')
    .map((line) => line.replace(/^[\s>*_`#-]+/, '').trim())
    .filter(Boolean)
  // "Re B1: Accepted." is a reply, whatever stands before it.
  if (lines.some((line) => /^re(?:ply)?(?:\s+to)?\s*:?\s*\[?[a-z]\s?-?\d/i.test(line))) return false
  return lines.length <= 2 && /^(?:i\s+have\s+|i['’]ve\s+)?nothing\s+(?:more\s+|further\s+|else\s+)?to\s+add\b/i.test(lines[0] ?? '')
}

/** A closing statement of a debate, in the parts its prompt asks for (src/main/prompts.ts). */
export interface ClosingParts {
  /** Its final answer. The whole statement when it set no "Final answer" heading. */
  final: string
  /** What it changed from its opening answer, and whose argument made it; null when it set no such heading. */
  changes: string | null
  /** The points on which it still disagrees with another panelist; null when it set no such heading. */
  disputed: string | null
  /** Whether it says its answer changed (`changedAnswer`). */
  changed: boolean | null
}

/**
 * Split a closing statement for reading. Its final answer comes last and runs to the end, so a heading
 * inside the answer never cuts it short; what changed and what is still disputed are read before it.
 */
export function splitClosing(text: string): ClosingParts {
  const changed = changedAnswer(text)
  const body = withoutChangedLine(text)
  const at = body.search(/^#{1,6}\s*Final answer\b/im)
  if (at < 0) return { final: body, changes: null, disputed: null, changed }
  const final = body
    .slice(at)
    .replace(/^#{1,6}\s*Final answer\b[^\n]*\n?/i, '')
    .trim()
  const head = body.slice(0, at)
  const part = (heading: RegExp, others: RegExp): string | null => {
    const from = head.search(heading)
    if (from < 0) return null
    const rest = head.slice(from).replace(/^[^\n]*\n?/, '')
    const to = rest.search(others)
    return (to < 0 ? rest : rest.slice(0, to)).trim()
  }
  const CHANGES = /^#{1,6}\s*What changed\b/im
  const DISPUTED = /^#{1,6}\s*Still disputed\b/im
  return { final, changes: part(CHANGES, DISPUTED), disputed: part(DISPUTED, CHANGES), changed }
}

/**
 * What follows a stage of a debate, once no panelist of it is at work.
 * - `held`: turns held so far; `asked`: the most it may take.
 * - `speakers`: panelists that wrote in the last stage, a pass included.
 * - `allPassed`: each of them passed. `anySaid`: some message of the debate was more than a pass.
 * - `closed`: the last stage was the closing statements.
 * Another turn, while turns are left, at least two panelists are in it and the last one was not passed
 * by all. Otherwise the closing statements, if anything was said that an answer could change for; a
 * debate in which every panelist only passed goes straight to the administrator, on the opening answers.
 * `end`: why it stopped before the turns asked for.
 */
export function debateStep(state: {
  held: number
  asked: number
  speakers: number
  allPassed: boolean
  anySaid: boolean
  closed: boolean
}): { next: 'turn' | 'closing' | 'admin'; end?: DiscussionEnd } {
  if (state.closed) return { next: 'admin' }
  const settled = state.held > 0 && state.speakers > 0 && state.allPassed
  if (state.held < state.asked && state.speakers >= 2 && !settled) return { next: 'turn' }
  const end: DiscussionEnd | undefined = settled ? 'settled' : state.held < state.asked ? 'too-few' : undefined
  return { next: state.anySaid && state.speakers > 0 ? 'closing' : 'admin', ...(end ? { end } : {}) }
}

/** A reply in a round of discussion, in the parts its prompt asks for (src/main/prompts.ts). */
export interface ReplyParts {
  /** What it said to the other panelists: the part before its revised answer, without the "Discussion" heading. The whole reply when it set no "Revised answer" heading. */
  response: string
  /** Its answer given again in full; null when it set no "Revised answer" heading. */
  revised: string | null
  /** Whether it says its answer changed (`changedAnswer`). */
  changed: boolean | null
}

/** A line that says nothing but whether the answer changed, however it is set off: "**Changed my answer:** no." */
const CHANGED_LINE = /^[\s>*_`#-]*changed\s+my\s+answer\W{0,6}(?:yes|no)\b[\s.*_`]*$/i

/**
 * A reply without its "Changed my answer" line, which is shown as a tag, not as text: at the end, where
 * it is asked for, and wherever else a model puts it by itself (some close their response to the others
 * with it, #136).
 */
function withoutChangedLine(text: string): string {
  const lines = text
    .trim()
    .split('\n')
    .filter((line) => !CHANGED_LINE.test(line))
  while (lines.length > 0 && (!lines[lines.length - 1].trim() || /changed\s+my\s+answer/i.test(lines[lines.length - 1]))) lines.pop()
  return lines.join('\n')
}

/** Split a discussion reply for reading: its response to the others, its revised answer, and whether it changed. */
export function splitReply(text: string): ReplyParts {
  const changed = changedAnswer(text)
  const body = withoutChangedLine(text)
  const at = body.search(/^#{1,6}\s*Revised answer\b/im)
  const response = (at < 0 ? body : body.slice(0, at)).replace(/^\s*#{1,6}\s*Discussion\s*$/im, '').trim()
  const revised = at < 0 ? null : body.slice(at).replace(/^#{1,6}\s*Revised answer\b[^\n]*\n?/i, '').trim()
  return { response, revised, changed }
}

/**
 * The start of a long answer, to show before "Show the whole answer": its first paragraphs up to about
 * `max` characters. When those stop well short of that, because the next paragraph is a long one (a
 * heading followed by a list set without blank lines left only the heading, #136), the start of that
 * paragraph comes too: its first lines, or its first words when even one line is too long. `more`:
 * something was left out.
 */
export function answerPreview(text: string, max = 700): { preview: string; more: boolean } {
  const whole = text.trim()
  if (whole.length <= max) return { preview: whole, more: false }
  const paragraphs = whole.split(/\n\s*\n/)
  let preview = ''
  let taken = 0
  for (const paragraph of paragraphs) {
    const next = preview ? `${preview}\n\n${paragraph}` : paragraph
    if (next.length > max) break
    preview = next
    taken++
  }
  if (preview.length < max * 0.5 && taken < paragraphs.length) {
    const room = max - preview.length
    const rest = paragraphs[taken]
    let part = ''
    for (const line of rest.split('\n')) {
      const next = part ? `${part}\n${line}` : line
      if (next.length > room) break
      part = next
    }
    if (!part) {
      const cut = rest.slice(0, room)
      part = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), room * 0.6)).trimEnd()} …`
    }
    preview = preview ? `${preview}\n\n${part}` : part
  }
  return { preview, more: true }
}

/**
 * The length a panelist's answer is held to through a discussion (#136), from its opening answer, as its
 * prompt says it: a range around that answer's length, "between about 450 and 600 words", or in
 * characters for an answer written mostly in Chinese, Japanese or Korean, where spaces don't mark words.
 * A range, with a floor, because a single figure made some models write far less than it said, and none
 * made others write a fifth more each round. '' for no answer.
 */
export function lengthToKeep(text: string): string {
  const whole = text.trim()
  if (!whole) return ''
  const round = (n: number) => (n < 300 ? Math.max(10, Math.round(n / 10) * 10) : n < 1500 ? Math.round(n / 50) * 50 : Math.round(n / 100) * 100)
  const cjk = (whole.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/g) ?? []).length
  const letters = whole.replace(/\s+/g, '').length
  const inCharacters = cjk > letters * 0.3
  const n = inCharacters ? letters : whole.split(/\s+/).filter(Boolean).length
  const unit = inCharacters ? 'characters' : 'words'
  const low = round(n * 0.9)
  const high = round(n * 1.15)
  const figure = (value: number) => value.toLocaleString('en-US')
  return low === high ? `about ${figure(low)} ${unit}` : `between about ${figure(low)} and ${figure(high)} ${unit}`
}

/** "1,240 words" */
export function wordCount(text: string): string {
  const n = text.split(/\s+/).filter(Boolean).length
  return `${n.toLocaleString('en-US')} word${n === 1 ? '' : 's'}`
}
