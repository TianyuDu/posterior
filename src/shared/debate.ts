// A debate (#146) read as a paper's reviews and rebuttals (#148). Each message is split into the
// points it raises, each put to one panelist or to the whole panel, and its replies to earlier
// points. The app numbers the points after their author's letter (B1, B2, …), so that a reply can
// cite the point it answers ("Re B1:"), and follows each point through the debate: who it was put
// to, what that panelist answered, and whether its author then gave it up. That is a directed
// graph, an edge per point, which the window draws. Every panelist still reads the whole debate:
// the edges show who addressed whom, not who may read what.
//
// Pure functions: the prompts, the chat and the graph all read a debate through them.

import { passed } from './discussion'
import { hasAnswer, type DiscussionTurn } from './types'

/**
 * What a reply says of the point it answers, in its first words:
 * - accepted, partly (accepted) or rejected (not accepted), from a panelist the point was put to;
 * - withdrawn, from the point's own author, once a reply has convinced it.
 */
export type Verdict = 'accepted' | 'partly' | 'rejected' | 'withdrawn'

/** The whole panel, as the addressee of a point ("@All:"). */
export const ALL = 'all'

/** A message of a debate: the letter of the panelist that wrote it, and what it wrote. */
export interface DebateSaid {
  label: string
  text: string
}

/** A part of a message: a point, a reply to one, or text that is neither. */
export interface Segment {
  kind: 'point' | 'reply' | 'text'
  /** The part as written, its marker included. */
  raw: string
  /** Its text without the marker ("@Panelist B:", "Re B1:"). */
  body: string
  /** A point: its number ("B1"). A reply: the number of the first point it answers; missing when no point has the number it cites. */
  id?: string
  /** A reply: every point it answers, where it cites more than one ("Re B1 and C2:"). */
  ids?: string[]
  /** A point: the letter it is put to, or ALL. A reply: the letter it goes to, the point's author, or its addressee when the author itself writes. */
  to?: string
  /** A reply: the verdict it opens with, if it gives one. */
  verdict?: Verdict | null
}

/** What was written about a point after it was raised. */
export interface DebateReply {
  /** The letter of the panelist that wrote it. */
  from: string
  /** The turn it was written in, from 1. */
  turn: number
  text: string
  verdict: Verdict | null
}

/** A point of the debate: who raised it, who it was put to, and what came of it. */
export interface DebatePoint {
  /** Its number: its author's letter and a count ("B1"), unique in the debate. */
  id: string
  /** The letter of the panelist that raised it. */
  from: string
  /** The letter of the panelist it was put to, or ALL. */
  to: string
  /** The turn it was raised in, from 1. */
  turn: number
  text: string
  /** In the order they were written. */
  replies: DebateReply[]
  /** The later turns in which the panelist it was put to wrote, a pass included. None for a point put to the whole panel. */
  since: number[]
}

/** A message as the app reads it. */
export interface DebateMessage {
  label: string
  /** It was a pass ("Nothing to add."). */
  passed: boolean
  segments: Segment[]
}

/** A debate as the app reads it: its points, and each turn's messages in their parts. */
export interface DebateRead {
  points: DebatePoint[]
  /** By turn (the first is turn 1), then in the panel's order. */
  turns: DebateMessage[][]
}

// What may stand before a marker at the start of a line: a list bullet or number, a quote mark.
const LEAD = String.raw`[ \t]*(?:(?:[-*+•]|\d{1,2}[.)])[ \t]+|>[ \t]*)*`
// Bold or italic marks around a marker.
const EM = String.raw`[*_]{0,3}`
// A point's number: "B1", "[B1]", "B-1".
const NUMBER = String.raw`\[?[A-Z][ \t]?-?\d{1,3}\]?`
// What may end a marker: the emphasis closing, then a colon, a comma or a dash.
const END = String.raw`${EM}[ \t]*[:,—–-]?[ \t]*${EM}[ \t]*`

/**
 * The start of a point: "@Panelist B:", "@All:", however a model sets it off ("**@Panelist B:**",
 * "- @Panelist B —", "@B:"). A number written before it, the model's own or one copied from the
 * debate, is part of the marker: the app numbers the points.
 */
const POINT = new RegExp(
  String.raw`^${LEAD}${EM}(?:${NUMBER}[ \t]*(?:[:.)]|→|->)?[ \t]*)?${EM}@[ \t]*(?:Panelists?[ \t]+([A-Z])\b|(All|Everyone|Everybody)\b|([A-Z])(?=${EM}[ \t]*[:,—–-]))${END}`,
  'i'
)

/** The start of a reply: "Re B1:", "**Re B1:**", "Re: [B1] —", "Reply to B1:", "Re B1 and C2:", "Re B1 (Panelist B):". */
const REPLY = new RegExp(
  String.raw`^${LEAD}${EM}Re(?:ply)?(?:[ \t]+to)?[ \t]*:?[ \t]*(${NUMBER}(?:[ \t]*(?:,|&|\+|/|and)[ \t]*${NUMBER})*)(?![A-Za-z0-9])${EM}[ \t]*(?:\([^)\n]{0,60}\))?${END}`,
  'i'
)

/** The verdict words a reply may open with, the longer ones first. */
const VERDICTS: [RegExp, Verdict][] = [
  [/^(?:partly|partially|in part)\s+(?:accepted|conceded)\b|^(?:accepted|conceded)\s+in\s+part\b/i, 'partly'],
  [/^not\s+accepted\b|^rejected\b/i, 'rejected'],
  [/^withdrawn\b|^(?:i\s+)?withdraw\b/i, 'withdrawn'],
  [/^accepted\b|^conceded\b/i, 'accepted']
]

/** The verdict a reply opens with ("Accepted.", "**Not accepted:**"), or null. */
export function verdictOf(body: string): Verdict | null {
  const start = body.replace(/^[\s*_"'“”‘’([]+/, '').slice(0, 40)
  return VERDICTS.find(([words]) => words.test(start))?.[1] ?? null
}

/**
 * A reply with the verdict it opens with in bold, for reading: "**Not accepted.** The table gives 3%."
 * As written, when it opens with none or has set it off itself.
 */
export function withVerdict(body: string): string {
  const lead = /^[\s"'“”‘’([]*/.exec(body)![0]
  const rest = body.slice(lead.length)
  const words = VERDICTS.map(([verdict]) => verdict.exec(rest)?.[0]).find(Boolean)
  if (!words) return body
  // The mark that ends the verdict belongs to it: "Accepted."
  const end = words.length + (/^[.:!]/.test(rest.slice(words.length)) ? 1 : 0)
  return `${lead}**${rest.slice(0, end)}**${rest.slice(end)}`
}

/** "b 01" -> "B1" */
function numberOf(written: string): string {
  const [, letter, count] = /([A-Z])[ \t]?-?(\d{1,3})/i.exec(written)!
  return `${letter.toUpperCase()}${Number(count)}`
}

/**
 * A message in its parts: a part starts at each line that opens with a point's or a reply's marker and
 * runs to the next one, so a point may take several paragraphs. What stands before the first marker
 * is text. The parts, joined, are the message. Points are not numbered here (`readDebate` does it).
 */
export function segmentsOf(text: string): Segment[] {
  const starts: { at: number; marker: string; segment: Omit<Segment, 'raw' | 'body'> }[] = []
  let at = 0
  let fenced = false
  for (const line of text.split('\n')) {
    if (/^[ \t]*(?:```|~~~)/.test(line)) fenced = !fenced
    else if (!fenced) {
      const reply = REPLY.exec(line)
      const point = reply ? null : POINT.exec(line)
      if (reply) {
        const ids = [...reply[1].matchAll(new RegExp(NUMBER, 'gi'))].map((match) => numberOf(match[0]))
        starts.push({ at, marker: reply[0], segment: { kind: 'reply', id: ids[0], ids } })
      } else if (point) {
        starts.push({ at, marker: point[0], segment: { kind: 'point', to: point[2] ? ALL : (point[1] ?? point[3]).toUpperCase() } })
      }
    }
    at += line.length + 1
  }
  const segments: Segment[] = []
  const before = text.slice(0, starts[0]?.at ?? text.length)
  if (before.trim()) segments.push({ kind: 'text', raw: before, body: before.trim() })
  starts.forEach((start, i) => {
    const raw = text.slice(start.at, starts[i + 1]?.at ?? text.length)
    const body = raw.slice(start.marker.length).trim()
    segments.push({ ...start.segment, raw, body, ...(start.segment.kind === 'reply' ? { verdict: verdictOf(body) } : {}) })
  })
  return segments
}

/** The replies between a point's author and the panelist it was put to, which decide whose turn it is. */
function between(point: DebatePoint): DebateReply[] {
  return point.replies.filter((reply) => reply.from === point.from || reply.from === point.to)
}

/** The reply in which a point's author gave it up, by turn `asOf`. A point given up stays given up, whatever its author writes of it after. */
function givenUp(point: DebatePoint, asOf = Infinity): DebateReply | undefined {
  return point.replies.find((reply) => reply.from === point.from && reply.verdict === 'withdrawn' && reply.turn <= asOf)
}

/**
 * Whether the panelist a point was put to owes it a reply: the last word between the two is its
 * author's (the point, or what the author answered to a reply), the author has not given it up, and
 * the panelist has not answered it twice already. After two answers each a point stands as it is.
 * A point put to the whole panel is owed by no one.
 */
function awaitsReply(point: DebatePoint): boolean {
  if (point.to === ALL) return false
  if (givenUp(point)) return false
  const said = between(point)
  const last = said[said.length - 1]
  if (last && last.from === point.to) return false
  return said.filter((reply) => reply.from === point.to).length < 2
}

/**
 * A debate read from its turns' messages: every point numbered after its author's letter, in the
 * order raised, and every reply tied to the point it cites. A message cannot reply to a point of
 * its own turn, since the messages of a turn are written at the same time.
 * `panel`: the letters on the panel; a point put to any other letter is read as text.
 */
export function readDebate(turns: DebateSaid[][], panel?: string[]): DebateRead {
  const points: DebatePoint[] = []
  const byId = new Map<string, DebatePoint>()
  const raisedBy = new Map<string, number>()
  const read = turns.map((said, i) => {
    const turn = i + 1
    const raised: DebatePoint[] = []
    const messages = said.map(({ label, text }): DebateMessage => {
      if (passed(text)) return { label, passed: true, segments: [{ kind: 'text', raw: text, body: text.trim() }] }
      const segments = segmentsOf(text).map((segment): Segment => {
        if (segment.kind === 'point') {
          const to = segment.to!
          if (to === label || (to !== ALL && panel && !panel.includes(to))) return { kind: 'text', raw: segment.raw, body: segment.raw.trim() }
          // A reply written the old way, to the panelist and not to the point ("@Panelist B: Conceded. …"):
          // it is one when it opens with a verdict and can only be about one point.
          const verdict = verdictOf(segment.body)
          const about =
            !verdict || to === ALL
              ? []
              : verdict === 'withdrawn'
                ? points.filter((point) => point.from === label && point.to === to && between(point).some((reply) => reply.from === to))
                : points.filter((point) => point.from === to && point.to === label && awaitsReply(point))
          if (about.length === 1) return { kind: 'reply', raw: segment.raw, body: segment.body, id: about[0].id, ids: [about[0].id], verdict }
          const n = (raisedBy.get(label) ?? 0) + 1
          raisedBy.set(label, n)
          const point: DebatePoint = { id: `${label}${n}`, from: label, to, turn, text: segment.body, replies: [], since: [] }
          raised.push(point)
          return { ...segment, id: point.id }
        }
        return segment
      })
      for (const segment of segments) {
        if (segment.kind !== 'reply') continue
        const about = (segment.ids ?? []).map((id) => byId.get(id)).filter((point): point is DebatePoint => !!point)
        if (about.length === 0) {
          // It cites a number no point has: shown as written, and tied to nothing.
          delete segment.id
          delete segment.ids
          continue
        }
        segment.id = about[0].id
        segment.ids = about.map((point) => point.id)
        segment.to = about[0].from === label ? about[0].to : about[0].from
        for (const point of about) {
          const own = point.from === label
          const given = segment.verdict ?? null
          // Its author gives a point up, and no one else can; "Accepted" from the author, of a reply
          // that had not accepted its point, gives it up too.
          const last = [...point.replies].reverse().find((reply) => reply.from !== label)
          const verdict = own ? (given === 'withdrawn' || (given === 'accepted' && last?.verdict === 'rejected') ? 'withdrawn' : null) : given === 'withdrawn' ? null : given
          point.replies.push({ from: label, turn, text: segment.body, verdict })
        }
        if (about[0].from === label) segment.verdict = about[0].replies[about[0].replies.length - 1].verdict
        else if (segment.verdict === 'withdrawn') segment.verdict = null
      }
      return { label, passed: false, segments }
    })
    // The panelists that wrote in this turn have had it to reply to the points put to them before it.
    for (const point of points) if (said.some(({ label }) => label === point.to)) point.since.push(turn)
    for (const point of raised) {
      points.push(point)
      byId.set(point.id, point)
    }
    return messages
  })
  return { points, turns: read }
}

/**
 * The debate of a round as the app reads it: the messages of its turns, under the panel's letters and
 * in their order. The closing statements are not part of it. The prompts and the window both read a
 * debate through this, so a point has the same number in both.
 */
export function debateOf(round: { labels: Record<string, string>; discussion?: DiscussionTurn[] }): DebateRead {
  const seats = Object.entries(round.labels).sort(([a], [b]) => a.localeCompare(b))
  const turns = (round.discussion ?? [])
    .filter((turn) => !turn.closing)
    .map((turn) => seats.filter(([, id]) => hasAnswer(turn.agents[id])).map(([label, id]) => ({ label, text: turn.agents[id]!.text })))
  return readDebate(
    turns,
    seats.map(([label]) => label)
  )
}

/** Whether a turn of a round's debate is being written: while one is, a reply to a point may still come. */
export function turnAtWork(round: { discussion?: DiscussionTurn[] }): boolean {
  const turns = (round.discussion ?? []).filter((turn) => !turn.closing)
  const last = turns[turns.length - 1]
  return !!last && last.panel.some((id) => ['queued', 'running'].includes(last.agents[id]?.status ?? ''))
}

/**
 * How a point stands:
 * - accepted, partly (accepted), rejected (not accepted): the last verdict the panelist it was put to
 *   gave of it. A later reply that gives none leaves it standing: it argues on, and takes nothing back;
 * - answered: that panelist replied, with no verdict the app could read;
 * - withdrawn: its author gave it up;
 * - unanswered: that panelist has written since, a pass included, and did not reply;
 * - open: no reply, and that panelist has not written since: its turn is still being written, it was
 *   stopped before it wrote, or the turns ended.
 * A point put to the whole panel takes the least accepting of the verdicts given, and is never
 * unanswered: no one owed it a reply.
 */
export type PointState = 'accepted' | 'partly' | 'rejected' | 'answered' | 'withdrawn' | 'unanswered' | 'open'

/** How a point stood after turn `asOf` (by default: how it stands now). */
export function pointState(point: DebatePoint, asOf = Infinity): PointState {
  if (givenUp(point, asOf)) return 'withdrawn'
  const replies = point.replies.filter((reply) => reply.turn <= asOf)
  if (point.to === ALL) {
    // Each panelist's last verdict on it, or that it replied with none.
    const last = new Map<string, Verdict | null>()
    for (const reply of replies) if (reply.from !== point.from && (reply.verdict || !last.has(reply.from))) last.set(reply.from, reply.verdict)
    const verdicts = [...last.values()]
    if (verdicts.length === 0) return 'open'
    return verdicts.includes('rejected') ? 'rejected' : verdicts.includes('partly') ? 'partly' : verdicts.includes('accepted') ? 'accepted' : 'answered'
  }
  const answer = decidingReply(point, asOf)
  if (answer) return answer.verdict === 'accepted' || answer.verdict === 'partly' || answer.verdict === 'rejected' ? answer.verdict : 'answered'
  return point.since.some((turn) => turn <= asOf) ? 'unanswered' : 'open'
}

/**
 * The reply a point's state is read from, by turn `asOf`: its author's, if it gave the point up;
 * otherwise the last one with a verdict from a panelist it was put to, or their last one when none
 * gave a verdict. Undefined for a point with no reply.
 */
export function decidingReply(point: DebatePoint, asOf = Infinity): DebateReply | undefined {
  const own = givenUp(point, asOf)
  if (own) return own
  const replies = point.replies.filter((reply) => reply.turn <= asOf)
  const theirs = [...replies].reverse().filter((reply) => (point.to === ALL ? reply.from !== point.from : reply.from === point.to))
  if (point.to !== ALL) return theirs.find((reply) => reply.verdict) ?? theirs[0]
  // Put to all, it takes the least accepting of the panelists' verdicts: the reply that gave it.
  const state = pointState(point, asOf)
  return theirs.find((reply) => reply.verdict === state) ?? theirs[0]
}

/** The points a panelist owes a reply to, as the debate stands (`awaitsReply`), oldest first. */
export function owedBy(debate: DebateRead, label: string): DebatePoint[] {
  return debate.points.filter((point) => point.to === label && awaitsReply(point))
}

/** What the others wrote in turn `turn` about the points a panelist raised: each with its point. */
export function repliesTo(debate: DebateRead, label: string, turn: number): { point: DebatePoint; reply: DebateReply }[] {
  return debate.points
    .filter((point) => point.from === label)
    .flatMap((point) => point.replies.filter((reply) => reply.turn === turn && reply.from !== label).map((reply) => ({ point, reply })))
}

/** How many panelists have replied to a point, its author apart: for one put to the whole panel, of which no single reply decides. */
export function repliedTo(point: DebatePoint, asOf = Infinity): number {
  return new Set(point.replies.filter((reply) => reply.from !== point.from && reply.turn <= asOf).map((reply) => reply.from)).size
}

/** The points put to the whole panel in turn `turn` by others than `label`, which it may answer. */
export function putToAll(debate: DebateRead, label: string, turn: number): DebatePoint[] {
  return debate.points.filter((point) => point.to === ALL && point.turn === turn && point.from !== label)
}

/** An edge of the debate's graph: one point, from the panelist that raised it to the one it was put to (or ALL). */
export interface DebateEdge {
  id: string
  from: string
  to: string
  turn: number
  state: PointState
}

/**
 * The debate's graph after turn `asOf` (by default: as it stands now): an edge for every point
 * raised by then, as it stood then.
 */
export function debateEdges(debate: DebateRead, asOf = Infinity): DebateEdge[] {
  return debate.points
    .filter((point) => point.turn <= asOf)
    .map((point) => ({ id: point.id, from: point.from, to: point.to, turn: point.turn, state: pointState(point, asOf) }))
}

/** An arrow of the graph as drawn: one point, or several from one panelist to another that stand alike. */
export interface DebateStrand {
  from: string
  to: string
  /** How it is drawn. For several points, 'unanswered' also stands for those with no reply yet: both are drawn alike. */
  state: PointState
  /** Its points, in the order raised. */
  edges: DebateEdge[]
}

const DRAWN: PointState[] = ['accepted', 'partly', 'rejected', 'answered', 'withdrawn', 'unanswered']
const drawnAs = (state: PointState): PointState => (state === 'open' ? 'unanswered' : state)

/**
 * The arrows to draw for a graph's edges. A point has an arrow of its own while its author has put
 * at most `most` points to the same panelist. Past that, those of them that stand alike share one
 * arrow, the most accepted first, so that a long debate stays a picture and not a skein.
 */
export function strandsOf(edges: DebateEdge[], most = 3): DebateStrand[] {
  const pairs = new Map<string, DebateEdge[]>()
  for (const edge of edges) pairs.set(`${edge.from}>${edge.to}`, [...(pairs.get(`${edge.from}>${edge.to}`) ?? []), edge])
  return [...pairs.values()].flatMap((pair): DebateStrand[] => {
    if (pair.length <= most) return pair.map((edge) => ({ from: edge.from, to: edge.to, state: edge.state, edges: [edge] }))
    return DRAWN.map((state) => pair.filter((edge) => drawnAs(edge.state) === state))
      .filter((alike) => alike.length > 0)
      .map((alike) => ({ from: alike[0].from, to: alike[0].to, state: alike.length === 1 ? alike[0].state : drawnAs(alike[0].state), edges: alike }))
  })
}

/** A point's marker as the app writes it: "@Panelist C", "@All". */
export function addressOf(to: string): string {
  return to === ALL ? '@All' : `@Panelist ${to}`
}

/**
 * A message as the panel and the administrator read it: each point with its number before it
 * ("[B1] @Panelist C: …"), so that a reply can cite it, and each reply the app could tie to a point
 * under that point's number ("Re B1: …"); the rest as written.
 */
export function numbered(message: DebateMessage): string {
  return message.segments
    .map((segment) =>
      segment.kind === 'point' && segment.id
        ? `[${segment.id}] ${addressOf(segment.to!)}: ${segment.body}`
        : segment.kind === 'reply' && segment.ids?.length
          ? `Re ${segment.ids.join(' and ')}: ${segment.body}`
          : segment.raw.trim()
    )
    .filter(Boolean)
    .join('\n\n')
}

/**
 * What a point's state is called. `pending`: a reply may still come, because a turn is being written
 * or an earlier turn is looked at, so an open point has none "yet".
 */
export function stateName(state: PointState, pending = true): string {
  return {
    accepted: 'Accepted',
    partly: 'Partly accepted',
    rejected: 'Not accepted',
    answered: 'Replied',
    withdrawn: 'Withdrawn',
    unanswered: 'No reply',
    open: pending ? 'No reply yet' : 'No reply'
  }[state]
}

/**
 * Why a point has no reply, as a sentence: `to` names the panelist it was put to. Empty for a point
 * with a reply, and for one that may still get one. The app's reading can miss a reply that cites no
 * number, which is why an unanswered point is put as what the app could tie, not as a refusal.
 */
export function noReplyWhy(point: DebatePoint, state: PointState, pending: boolean, to: string): string {
  if (state !== 'unanswered' && state !== 'open') return ''
  if (point.to === ALL) return 'A point put to the whole panel is owed no reply.'
  if (state === 'unanswered') return `${to} wrote again without a reply the app could tie to this point.`
  return pending ? '' : `${to} did not write again before the turns ended.`
}
