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
