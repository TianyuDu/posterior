import { useId, useState, type CSSProperties, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { debateEdges, noReplyWhy, stateName, strandsOf, ALL, type DebateRead, type PointState } from '../../../shared/debate'
import { arrowsOf, spots, CX, CY, HUB, NODE, W, type Arrow, type Spot } from '../../../shared/debateLayout'
import { hasAnswer, type Run } from '../../../shared/types'
import { deanonymize, seatInfo, shortSeatName } from '../lib'

const FOLD_KEY = 'consensus.debateGraph'

/** A text on one line and without its Markdown marks, cut to about `max` characters. */
function excerpt(text: string, max: number): string {
  const line = text
    .replace(/[*_`#>]+/g, '')
    .replace(/\s+/g, ' ')
    .trim()
  return line.length <= max ? line : `${line.slice(0, max).trimEnd()} …`
}

/** A small arrow drawn as the graph draws one in this state: for the legend, and beside a state's name. */
export function ArrowSample({ state, width = 34 }: { state: PointState; width?: number }) {
  return (
    <svg className={`dg-edge ${state}`} viewBox={`0 0 ${width} 10`} width={width} height="10" aria-hidden>
      <path className="dg-line" d={`M2 5 L${width - 10} 5`} />
      <polygon className="dg-arrowhead" points={`${width - 2},5 ${width - 9},1.4 ${width - 9},8.6`} />
    </svg>
  )
}

/** The states the legend lists, the most accepting first, and how each arrow is drawn. */
const LEGEND: { state: PointState; also?: PointState; name: string }[] = [
  { state: 'accepted', name: 'Accepted' },
  { state: 'partly', name: 'Partly accepted' },
  { state: 'rejected', name: 'Not accepted' },
  { state: 'answered', name: 'Replied, no verdict' },
  { state: 'withdrawn', name: 'Withdrawn' },
  { state: 'unanswered', also: 'open', name: 'No reply' }
]

interface Props {
  /** The run as this round sees it (roundView). */
  run: Run
  /** Its debate, as the app reads it (`debateOf`). */
  debate: DebateRead
  /** A turn of it is being written (`turnAtWork`), so a reply may still come. */
  live: boolean
  /** Show a point in the conversation below. */
  onJump(pointId: string): void
}

/**
 * Who addressed whom in a debate (#148): a panelist per disc and an arrow per point, from the
 * panelist that raised it to the one it was put to; a point put to the whole panel goes to the
 * ring in the middle. How an arrow is drawn says what came of its point: the darker, the further
 * it was accepted; dashed, it has no reply. It is a picture of whom each point was put to and
 * nothing more: every panelist reads every message.
 *
 * The arrows wear ink only, in three steps, since the app keeps colour for the agents. A point's
 * number is written on its arrow; on hover or focus its thread opens beside the picture, where the
 * legend is, so that it hides no arrow; and a click shows the point in the conversation, which
 * holds everything the picture does, in words.
 */
export function DebateGraph({ run, debate, live, onJump }: Props) {
  const held = debate.turns.length
  // A run with a follow-up shows a graph for each of its debates: the label's id is this graph's own.
  const turnLabel = useId()
  const [open, setOpen] = useState(() => localStorage.getItem(FOLD_KEY) !== '0')
  // The turn the picture stands at: the last one, and so each new one, until another is picked.
  const [picked, setPicked] = useState<number | null>(null)
  const asOf = picked !== null && picked < held ? picked : held
  const [hot, setHot] = useState<{ edge?: string; node?: string } | null>(null)

  const fold = () => {
    localStorage.setItem(FOLD_KEY, open ? '0' : '1')
    setOpen(!open)
  }

  // The panelists of the debate: those with an opening answer, by letter.
  const seats = Object.entries(run.labels)
    .sort(([a], [b]) => a.localeCompare(b))
    .filter(([, id]) => run.panel.includes(id) && hasAnswer(run.agents[id]))
  const placed = spots(seats.length)
  const where = new Map<string, Spot>(seats.map(([label], i) => [label, placed[i]]))
  // As tall as the panelists need, with room over and under them for their names and the arrows around them.
  const top = Math.min(CY - 50, ...placed.map((spot) => spot.y)) - 52
  const height = Math.max(CY + 50, ...placed.map((spot) => spot.y)) + 50 - top
  const nameOf = (label: string): string => (run.labels[label] ? shortSeatName(run, run.labels[label]) : `Panelist ${label}`)
  // The ring for the whole panel stays once any point was put to it, so the picture does not move from turn to turn.
  const hub = debate.points.some((point) => point.to === ALL)
  // The last turn may still be written: its replies count as they come in.
  const edges = debateEdges(debate, asOf === held ? Infinity : asOf)
  // A reply may still come: a turn is being written, or the turn looked at is not the last.
  const pending = live || asOf < held
  const arrows = arrowsOf(strandsOf(edges), where, hub)
  const shared = arrows.some(({ strand }) => strand.edges.length > 1)
  const count = (state: PointState, also?: PointState): number => edges.filter((edge) => edge.state === state || edge.state === also).length
  const lit = ({ key, strand }: Arrow): boolean => !hot || hot.edge === key || (!!hot.node && (hot.node === strand.from || hot.node === strand.to))
  const shown = hot?.edge ? arrows.find(({ key }) => key === hot.edge) : undefined
  // What its note tells: of one point, the point and its replies; of several, each in a line.
  const told = shown ? shown.strand.edges.flatMap((edge) => debate.points.find((p) => p.id === edge.id) ?? []) : []
  const point = told.length === 1 ? told[0] : undefined
  const replies = point ? point.replies.filter((reply) => asOf === held || reply.turn <= asOf) : []
  const toName = (to: string): string => (to === ALL ? 'the whole panel' : nameOf(to))

  return (
    <div className="debate-graph">
      <div className="dg-head">
        <button className="dg-fold" aria-expanded={open} onClick={fold}>
          {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          Who addressed whom
        </button>
        <span className="section-note">
          {edges.length === 0 ? 'No point put to a panelist yet' : `${edges.length} point${edges.length === 1 ? '' : 's'}${asOf < held ? ` by turn ${asOf}` : ''}`}
        </span>
        <span className="spacer" />
        {open && held > 1 && (
          <>
            <span className="section-note" id={turnLabel}>
              After turn
            </span>
            <div className="segmented compact" role="group" aria-labelledby={turnLabel}>
              {Array.from({ length: held }, (_, i) => i + 1).map((turn) => (
                <button key={turn} className={turn === asOf ? 'on' : ''} aria-pressed={turn === asOf} onClick={() => setPicked(turn === held ? null : turn)}>
                  {turn}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {open && (
        <div className="dg-body">
          <div className="dg-plot">
            <svg viewBox={`0 ${top} ${W} ${height}`} role="group" aria-label="Who addressed whom in the debate: an arrow for each point">
              {arrows.map((arrow) => {
                const { strand, key, chip } = arrow
                const [first] = strand.edges
                const many = strand.edges.length
                const label =
                  many === 1
                    ? `${first.id}: ${nameOf(first.from)} to ${toName(first.to)}, turn ${first.turn}. ${stateName(first.state, pending)}. Show it in the conversation.`
                    : `${many} points, ${strand.edges.map((edge) => edge.id).join(', ')}: ${nameOf(strand.from)} to ${toName(strand.to)}. ${stateName(strand.state, false)}. Show the first in the conversation.`
                const press = (event: KeyboardEvent) => {
                  if (event.key !== 'Enter' && event.key !== ' ') return
                  event.preventDefault()
                  onJump(first.id)
                }
                // An arrow for several points is drawn heavier, the more the heavier, up to a point.
                const more = many === 1 ? 0 : Math.min(3, Math.log2(many))
                const wide = chip ? Math.max(22, 10 + chip.length * 5.6) : 0
                return (
                  <g
                    key={key}
                    className={`dg-edge ${strand.state} ${lit(arrow) ? '' : 'dim'} ${hot?.edge === key ? 'hot' : ''}`}
                    style={more ? ({ '--more': more.toFixed(2) } as CSSProperties) : undefined}
                    role="button"
                    tabIndex={0}
                    aria-label={label}
                    onMouseEnter={() => setHot({ edge: key })}
                    onMouseLeave={() => setHot(null)}
                    onFocus={() => setHot({ edge: key })}
                    onBlur={() => setHot(null)}
                    onClick={() => onJump(first.id)}
                    onKeyDown={press}
                  >
                    <path className="dg-line" d={arrow.line} />
                    <polygon className="dg-arrowhead" points={arrow.head} />
                    {chip && (
                      <>
                        <rect className="dg-number-back" x={arrow.middle.x - wide / 2} y={arrow.middle.y - 7} width={wide} height={14} rx={7} />
                        <text className="dg-number" x={arrow.middle.x} y={arrow.middle.y + 3.4} textAnchor="middle">
                          {chip}
                        </text>
                      </>
                    )}
                    {/* What the pointer and the focus ring take: wider than the line. */}
                    <path className="dg-hit" d={arrow.line} />
                  </g>
                )
              })}

              {hub && (
                <g className={`dg-hub ${!hot || hot.node === ALL || (shown && shown.strand.to === ALL) ? '' : 'dim'}`} onMouseEnter={() => setHot({ node: ALL })} onMouseLeave={() => setHot(null)}>
                  <title>The whole panel: the points put to every panelist</title>
                  <circle cx={CX} cy={CY} r={HUB} />
                  <text x={CX} y={CY + 3.4} textAnchor="middle">
                    All
                  </text>
                </g>
              )}

              {seats.map(([label, seatId], i) => {
                const spot = placed[i]
                const info = seatInfo(run, seatId)
                // Its name as short as tells it apart, on two lines: the CLI, then what sets this seat apart, if anything must.
                const [, name, detail = ''] = /^(.*?)(?: \((.*)\))?$/.exec(nameOf(label))!
                const near = !hot || hot.node === label || (shown && (shown.strand.from === label || shown.strand.to === label || shown.strand.to === ALL))
                const lines = detail ? 2 : 1
                const text =
                  spot.side === 'top'
                    ? { x: spot.x, y: spot.y - NODE - (lines === 2 ? 21 : 9), anchor: 'middle' as const }
                    : spot.side === 'bottom'
                      ? { x: spot.x, y: spot.y + NODE + 17, anchor: 'middle' as const }
                      : spot.side === 'right'
                        ? { x: spot.x + NODE + 8, y: spot.y + (lines === 2 ? -2 : 4), anchor: 'start' as const }
                        : { x: spot.x - NODE - 8, y: spot.y + (lines === 2 ? -2 : 4), anchor: 'end' as const }
                const cut = (words: string) => (words.length > 24 ? `${words.slice(0, 23)}…` : words)
                return (
                  <g
                    key={label}
                    className={`dg-node ${near ? '' : 'dim'}`}
                    style={{ '--agent': info.color } as CSSProperties}
                    onMouseEnter={() => setHot({ node: label })}
                    onMouseLeave={() => setHot(null)}
                  >
                    <title>{`${info.full}, Panelist ${label}`}</title>
                    <circle cx={spot.x} cy={spot.y} r={NODE} />
                    <text className="dg-letter" x={spot.x} y={spot.y + 4.2} textAnchor="middle">
                      {label}
                    </text>
                    <text className="dg-name" x={text.x} y={text.y} textAnchor={text.anchor}>
                      {cut(name)}
                    </text>
                    {detail && (
                      <text className="dg-detail" x={text.x} y={text.y + 13} textAnchor={text.anchor}>
                        {cut(detail)}
                      </text>
                    )}
                  </g>
                )
              })}
            </svg>
          </div>

          <div className={`dg-side ${shown && told.length > 0 ? 'reading' : ''}`}>
            <ul className="dg-legend" aria-label="How an arrow is drawn">
              {LEGEND.filter(({ state }) => state !== 'answered' || count('answered') > 0).map(({ state, also, name }) => {
                const n = count(state, also)
                return (
                  <li key={state} className={n === 0 ? 'none' : ''}>
                    <ArrowSample state={state} />
                    <span className="dg-legend-name">{name}</span>
                    <span className="dg-legend-count">{n}</span>
                  </li>
                )
              })}
            </ul>
            <p className="dg-caption">
              One arrow per point, from the panelist who raised it to the one it was put to
              {shared ? '; past three points from one panelist to another, those that came to the same share a heavier arrow (×3: three points)' : ''}. Every
              panelist reads every message: an arrow shows whom a point was put to, not who read it.
            </p>

            {shown && point && (
              <div className="dg-tip" role="status">
                <div className="dg-tip-head">
                  <span className="dg-tip-id">{point.id}</span>
                  <span className="dg-tip-turn">turn {point.turn}</span>
                  <span className="spacer" />
                  <span className="thread-state">
                    <ArrowSample state={shown.strand.state} width={26} />
                    {stateName(shown.strand.state, pending)}
                  </span>
                </div>
                <div className="dg-tip-who">
                  {nameOf(point.from)} → {toName(point.to)}
                </div>
                <p>{excerpt(deanonymize(point.text, run), 220)}</p>
                {replies.map((reply, i) => (
                  <p key={i} className="dg-tip-reply">
                    <b>{nameOf(reply.from)}</b>, turn {reply.turn}: {excerpt(deanonymize(reply.text, run), 170)}
                  </p>
                ))}
                <div className="dg-tip-foot">
                  {[noReplyWhy(point, shown.strand.state, pending, toName(point.to)), 'Click the arrow to read it in the conversation.'].filter(Boolean).join(' ')}
                </div>
              </div>
            )}

            {shown && told.length > 1 && (
              <div className="dg-tip" role="status">
                <div className="dg-tip-head">
                  <span className="dg-tip-count">{told.length} points</span>
                  <span className="spacer" />
                  <span className="thread-state">
                    <ArrowSample state={shown.strand.state} width={26} />
                    {stateName(shown.strand.state, false)}
                  </span>
                </div>
                <div className="dg-tip-who">
                  {nameOf(shown.strand.from)} → {toName(shown.strand.to)}
                </div>
                {told.slice(0, 5).map((each) => (
                  <p key={each.id} className="dg-tip-reply">
                    <b>{each.id}</b>, turn {each.turn}: {excerpt(deanonymize(each.text, run), 90)}
                  </p>
                ))}
                <div className="dg-tip-foot">
                  {told.length > 5 ? `And ${told.length - 5} more. ` : ''}Click the arrow to read the first in the conversation.
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
