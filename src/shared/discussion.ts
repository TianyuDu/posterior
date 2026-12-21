// A panel's discussion (#119): after answering on their own, the panelists read each other's
// answers and answer again, for a few rounds, before the administrator sums up. Each reply ends
// with a line saying whether the panelist changed its answer, which the app reads here. Pure
// functions, so offline scripts can check them.

import type { DiscussionEnd } from './types'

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

/** Split a discussion reply for reading: its response to the others, its revised answer, and whether it changed. */
export function splitReply(text: string): ReplyParts {
  const changed = changedAnswer(text)
  // The "Changed my answer" line is shown as a tag, not as text: at the end, where it is asked for, and
  // wherever else a model puts it by itself (some close their response to the others with it, #136).
  const lines = text
    .trim()
    .split('\n')
    .filter((line) => !CHANGED_LINE.test(line))
  while (lines.length > 0 && (!lines[lines.length - 1].trim() || /changed\s+my\s+answer/i.test(lines[lines.length - 1]))) lines.pop()
  const body = lines.join('\n')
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
