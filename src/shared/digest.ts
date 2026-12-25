import { modelName } from './answers'
import { attribute, wholePercents } from './attribution'
import { consensusLevel } from './consensus'
import { discussionAsked, roundEndNote } from './discussion'
import { pooledFormat, poolQuantity } from './estimates'
import { formatTokens, formatUsd, totalUsage } from './usage'
import {
  finalAnswers,
  ranQuick,
  roundsOf,
  roundStatus,
  roundView,
  runStatus,
  stageKind,
  stagesOf,
  type AgentRun,
  type ModelUsage,
  type Round,
  type Run,
  type RunSummary
} from './types'

/**
 * A run as Markdown, for agents (#124): what get_run and wait_for_run answer with. It gives what the
 * window shows, in the same order: how the panel stands, the consensus score, the summary, each model's
 * share of the consensus, the matrix and the estimates, and on request each model's final answer.
 * Models are named as Copy answers names them (answers.ts). The administrator writes about "Panelist A",
 * so the digest says which model each label is. Pure functions, so offline scripts can check them.
 */

export interface DigestOptions {
  /** Each panelist's final answer in every round, word for word. */
  answers?: boolean
  /** The time to measure "working for 2m 10s" against (ms). */
  now?: number
  /**
   * The app says the run is at work. Its status can say otherwise for a moment, between a panelist's
   * answer and the administrator's start; the last round then shows its progress.
   */
  atWork?: boolean
}

/** "2026-12-19 14:03", in local time. */
export function localTime(ms: number): string {
  const d = new Date(ms)
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}

/** "45s", "2m 10s", "1h 3m". */
function duration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000))
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

function firstLine(text: string | null | undefined): string {
  return (text ?? '').trim().split('\n')[0]?.slice(0, 300) || 'no reason given'
}

/**
 * Markdown a model wrote, set under a heading of level `under`: its own headings move down below that
 * level (at most to 6), and lines inside code blocks are left as they are.
 */
function nested(markdown: string, under: number): string {
  let fence: string | null = null
  return markdown
    .split('\n')
    .map((line) => {
      const mark = line.match(/^\s*(`{3,}|~{3,})/)
      if (mark) {
        if (!fence) fence = mark[1][0]
        else if (mark[1][0] === fence) fence = null
        return line
      }
      if (fence) return line
      const heading = line.match(/^(#{1,6})(\s.*)$/)
      return heading ? '#'.repeat(Math.min(6, heading[1].length + under)) + heading[2] : line
    })
    .join('\n')
}

/** A table cell: no line breaks, no pipes. */
function cell(text: string): string {
  return text.replace(/\s*\n\s*/g, ' ').replace(/\|/g, '\\|').trim()
}

/** Each seat of the panel, by id, with its model's name in this round; the second of a pair is "… (2)". */
function seatNames(run: Run, round: number): Map<string, string> {
  const view = roundView(run, round)
  const names = new Map<string, string>()
  const seen = new Map<string, number>()
  for (const id of run.panel) {
    const base = modelName(view, id)
    const n = (seen.get(base) ?? 0) + 1
    seen.set(base, n)
    names.set(id, n > 1 ? `${base} (${n})` : base)
  }
  return names
}

/** How one CLI stands. */
function agentState(agent: AgentRun | null | undefined, now: number): string {
  if (!agent) return 'not started'
  switch (agent.status) {
    case 'queued':
      return 'waiting to start'
    case 'running':
      return agent.startedAt ? `working for ${duration(now - agent.startedAt)}` : 'working'
    case 'done':
      return agent.text.trim() ? 'answered' : 'finished without an answer'
    case 'stopped':
      return 'stopped'
    case 'error':
      return `failed: ${firstLine(agent.error)}`
  }
}

const STATUS_WORD = { running: 'Running', done: 'Done', error: 'Ended without a report' } as const

/** A quick test ran a model of this round (#135): said with the round, since its answers are shallower. */
function quickFact(r: Round): string | null {
  const quick = [...stagesOf(r).flatMap((stage) => Object.values(stage.agents)), r.admin].some(ranQuick)
  return quick ? 'quick test (cheap models at their lowest effort)' : null
}

/** Every round's tokens and cost, added up. */
function usageLine(run: Run): string | null {
  const parts: Array<ModelUsage[] | null | undefined> = []
  for (const r of roundsOf(run)) {
    for (const stage of stagesOf(r)) for (const agent of Object.values(stage.agents)) parts.push(agent?.usage)
    parts.push(r.admin?.usage)
  }
  const total = totalUsage(...parts)
  if (!total) return null
  const cost = total.costUsd === null ? '' : ` · about ${formatUsd(total.costUsd)}${total.unpriced.length ? ' (some models have no known price)' : ''}`
  return `Tokens: ${formatTokens(total.tokens)} in all${cost}.`
}

/** One round: the panel's question (round 0) or a follow-up. */
function roundMarkdown(run: Run, round: number, options: DigestOptions, now: number): string[] {
  const last = round === roundsOf(run).length - 1
  const r = roundsOf(run)[round]
  const names = seatNames(run, round)
  const labelName = (label: string) => {
    const seat = run.labels[label]
    return seat ? (names.get(seat) ?? seat) : `Panelist ${label}`
  }
  const level = round === 0 ? 2 : 3
  const sub = '#'.repeat(level)
  const out: string[] = []
  const status = options.atWork && last ? 'running' : roundStatus(r)
  const stages = stagesOf(r)

  if (status === 'running') {
    out.push(`${sub} Progress`)
    stages.forEach((stage, turn) => {
      const asked = Math.max(turn, r.discuss ?? 0)
      const title = {
        opening: 'Opening answers',
        round: `Discussion, round ${turn} of ${asked}`,
        turn: `Debate, turn ${turn} of up to ${asked}`,
        closing: 'Debate, closing statements'
      }[stageKind(r, turn)]
      if (stages.length > 1) out.push(`- ${title}:`)
      const indent = stages.length > 1 ? '  ' : ''
      for (const id of stage.panel) out.push(`${indent}- ${names.get(id) ?? id}: ${agentState(stage.agents[id], now)}`)
    })
    out.push(`- Administrator: ${r.admin ? agentState(r.admin, now) : 'waits for the panelists'}`)
    out.push('')
    return out
  }

  const admin = r.admin
  const report = admin?.report
  if (!report) {
    out.push(`${sub} No report`)
    out.push(admin?.error ? `The administrator ${admin.status === 'stopped' ? 'was stopped' : 'failed'}: ${firstLine(admin.error)}` : 'The administrator gave no report.')
    const failed = stages.flatMap((stage) => stage.panel.filter((id) => stage.agents[id]?.status === 'error' || stage.agents[id]?.status === 'stopped'))
    for (const id of new Set(failed)) out.push(`- ${names.get(id) ?? id}: ${agentState(r.agents[id], now)}`)
    out.push('')
  } else {
    const score = report.consensus?.score
    if (typeof score === 'number') {
      out.push(`${sub} Consensus: ${score}/100, ${consensusLevel(score).label.toLowerCase()}`)
      if (report.consensus?.reason) out.push(report.consensus.reason.trim())
      out.push('')
    }
    out.push(`${sub} Summary`, nested(report.summary_markdown.trim(), level) || '(empty)', '')

    const attribution = attribute(report.points, admin.panelists)
    if (attribution) {
      const percents = wholePercents(
        attribution.credits.map((c) => c.share),
        attribution.untraced
      )
      const rows = attribution.credits
        .map((c, i) => ({ c, pct: percents[i] }))
        .sort((a, b) => b.pct - a.pct)
        .map(({ c, pct }) => `| ${cell(labelName(c.panelist))} | ${pct}% | ${c.raised} | ${c.only} |`)
      out.push(`${sub} Share of the consensus`, '| Model | Share | Points raised | Raised alone |', '|---|---:|---:|---:|', ...rows)
      if (attribution.untraced > 0) out.push(`${Math.round(attribution.untraced * 100)}% of the weight is in points no panelist raised.`)
      out.push('')
    }

    const columns = admin.panelists
    if (report.factors.length > 0 && columns.length > 0) {
      out.push(`${sub} Matrix`, 'Ranks by model: 1 is the most important, – means not mentioned.', '')
      out.push(`| Factor | ${columns.map((l) => cell(labelName(l))).join(' | ')} |`, `|---|${columns.map(() => '---:').join('|')}|`)
      for (const factor of report.factors) {
        const ranks = columns.map((l) => factor.positions.find((p) => p.panelist === l)?.rank ?? null)
        out.push(`| ${cell(factor.name)} | ${ranks.map((rank) => (rank === null ? '–' : String(rank))).join(' | ')} |`)
      }
      out.push('')
    }

    const estimates = (report.estimates ?? [])
      .map((q) => ({ q, pool: poolQuantity(q) }))
      .filter((e) => e.pool)
    if (estimates.length > 0) {
      out.push(`${sub} Estimates`, 'Pooled from every model that gave a range: the median and the 10th to 90th percentile.', '')
      out.push('| Quantity | Median | 80% range | Models |', '|---|---:|---:|---:|')
      for (const { q, pool } of estimates) {
        const f = pooledFormat(pool!)
        const unit = q.unit ? ` (${q.unit})` : ''
        out.push(`| ${cell(q.name + unit)} | ${f(pool!.median)} | ${f(pool!.low)}–${f(pool!.high)} | ${pool!.count} |`)
      }
      out.push('')
    }

    if (report.disagreements.length > 0) {
      out.push(`${sub} Disagreements`, ...report.disagreements.map((d) => `- **${cell(d.topic)}:** ${cell(d.detail)}`), '')
    }
    if (report.unique_insights.length > 0) {
      out.push(`${sub} Points only one model made`, ...report.unique_insights.map((u) => `- **${cell(labelName(u.panelist))}:** ${cell(u.point)}`), '')
    }
  }

  if (options.answers) {
    const final = finalAnswers(r)
    if (final.size > 0) {
      out.push(`${sub} What each model answered`)
      for (const id of r.panel) {
        const answer = final.get(id)
        if (!answer) continue
        const after = answer.turn === 0 ? '' : stageKind(r, answer.turn) === 'closing' ? ' (its closing statement, after the debate)' : ` (after round ${answer.turn} of the discussion)`
        out.push('', `${sub}# ${names.get(id) ?? id}${after}`, '', nested(answer.text.trim(), level + 1))
      }
      out.push('')
    }
  }
  return out
}

/** The whole run as Markdown: its question, then each round. */
export function runDigest(run: Run, options: DigestOptions = {}): string {
  const now = options.now ?? Date.now()
  const names = seatNames(run, 0)
  const status = options.atWork ? 'running' : runStatus(run)
  const facts = [
    STATUS_WORD[status],
    run.startedBy === 'agent' ? 'started by an agent' : 'asked in the window',
    run.mode === 'terminal' ? 'in terminals' : 'in the background',
    `${run.panel.length} panelist${run.panel.length === 1 ? '' : 's'}`,
    run.research ? 'with web search' : null,
    discussionAsked(run) || null,
    quickFact(run)
  ].filter(Boolean)
  const labels = Object.entries(run.labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, seat]) => `Panelist ${label} is ${names.get(seat) ?? seat}`)

  const out: string[] = [`# Panel ${run.id}`, '']
  out.push(run.question.includes('\n') ? `**Question:**\n\n${run.question.trim().replace(/^/gm, '> ')}` : `**Question:** ${run.question.trim()}`, '')
  out.push(`**Status:** ${facts.join(' · ')}`)
  out.push(`**Asked:** ${localTime(run.createdAt)}`)
  if (labels.length > 0) out.push(`**Panelists:** ${labels.join('; ')}.`)
  if (run.files?.length) out.push(`**Files:** ${run.files.map((f) => f.name).join(', ')}`)
  if (run.folder) out.push(`**Folder the panelists read:** ${run.folder}`)
  out.push('')
  out.push(...roundMarkdown(run, 0, options, now))
  const ended = roundEndNote(run)
  if (ended) out.push(ended, '')

  run.followUps?.forEach((followUp, i) => {
    const round = i + 1
    const state = STATUS_WORD[options.atWork && round === run.followUps!.length ? 'running' : roundStatus(followUp)]
    out.push(`## Follow-up ${round}: ${followUp.question.trim().split('\n')[0]}`, '')
    out.push(
      `**Status:** ${[state, followUp.startedBy === 'agent' ? 'asked by an agent' : 'asked in the window', followUp.hearing === 'all' ? 'each heard every answer' : 'each heard only its own answers', quickFact(followUp)].filter(Boolean).join(' · ')}`
    )
    out.push(`**Asked:** ${localTime(followUp.askedAt)}`, '')
    out.push(...roundMarkdown(run, round, options, now))
    const followUpEnded = roundEndNote(roundView(run, round))
    if (followUpEnded) out.push(followUpEnded, '')
  })

  const usage = usageLine(run)
  if (usage) out.push('---', usage)
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

/** Saved panels as a Markdown table, newest first. */
export function runsTable(runs: RunSummary[]): string {
  if (runs.length === 0) return 'No panels yet.\n'
  const rows = runs.map((r) => {
    const question = cell(r.question).slice(0, 90) + (r.question.length > 90 ? '…' : '')
    return `| ${r.id} | ${localTime(r.createdAt)} | ${STATUS_WORD[r.status]} | ${r.startedBy === 'agent' ? 'an agent' : 'the window'} | ${r.followUps} | ${question} |`
  })
  return ['| Run id | Asked | Status | Asked from | Follow-ups | Question |', '|---|---|---|---|---:|---|', ...rows].join('\n') + '\n'
}
