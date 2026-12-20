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

/** Split a discussion reply for reading: its response to the others, its revised answer, and whether it changed. */
export function splitReply(text: string): ReplyParts {
  const changed = changedAnswer(text)
  // The closing "Changed my answer" line is shown as a tag, not as text.
  const lines = text.trim().split('\n')
  while (lines.length > 0 && (!lines[lines.length - 1].trim() || /changed\s+my\s+answer/i.test(lines[lines.length - 1]))) lines.pop()
  const body = lines.join('\n')
  const at = body.search(/^#{1,6}\s*Revised answer\b/im)
  const response = (at < 0 ? body : body.slice(0, at)).replace(/^\s*#{1,6}\s*Discussion\s*$/im, '').trim()
  const revised = at < 0 ? null : body.slice(at).replace(/^#{1,6}\s*Revised answer\b[^\n]*\n?/i, '').trim()
  return { response, revised, changed }
}

/**
 * The start of a long answer, to show before "Show the whole answer": its first paragraphs up to about
 * `max` characters, or the first paragraph cut at a word when that alone is longer. `more`: something
 * was left out.
 */
export function answerPreview(text: string, max = 700): { preview: string; more: boolean } {
  const whole = text.trim()
  if (whole.length <= max) return { preview: whole, more: false }
  const paragraphs = whole.split(/\n\s*\n/)
  let preview = ''
  for (const paragraph of paragraphs) {
    const next = preview ? `${preview}\n\n${paragraph}` : paragraph
    if (next.length > max) break
    preview = next
  }
  if (!preview) {
    const cut = whole.slice(0, max)
    preview = `${cut.slice(0, Math.max(cut.lastIndexOf(' '), max * 0.6)).trimEnd()} …`
  }
  return { preview, more: true }
}

/** "1,240 words" */
export function wordCount(text: string): string {
  const n = text.split(/\s+/).filter(Boolean).length
  return `${n.toLocaleString('en-US')} word${n === 1 ? '' : 's'}`
}
