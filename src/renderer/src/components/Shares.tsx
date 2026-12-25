import { Fragment, useMemo, useState, type CSSProperties } from 'react'
import { attribute, wholePercents, type Credit } from '../../../shared/attribution'
import { turnsHeld, type AdminReport, type Run } from '../../../shared/types'
import { deanonymize } from '../lib'
import { matrixColumns, type Column } from './Matrix'

/** "38%"; "<1%" for a share above 0 that would round to 0. */
function percent(share: number): string {
  return share > 0 && share < 0.005 ? '<1%' : `${Math.round(share * 100)}%`
}

/** A share as shown in the chart and the table: whole percents that add up (wholePercents), "<1%" for a sliver. */
function shown(share: number, whole: number): string {
  return share > 0 && whole === 0 ? '<1%' : `${whole}%`
}

/** What a point's weight means, as the administrator was told it (src/main/prompts.ts). */
const WEIGHT_MEANING: Record<number, string> = {
  3: 'the bottom line, or a main reason for it',
  2: 'a supporting point',
  1: 'a minor point or caveat'
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
const some = (n: number) => (n === 0 ? 'none' : String(n))

/** One model's share in words: for its row's tooltip, and for a screen reader. */
function describe(column: Column, credit: Credit, whole: number, points: number, discussed: boolean, talk: string): string {
  const parts = [
    `${column.info.full}: ${shown(credit.share, whole)} of the consensus.`,
    credit.raised === 0
      ? `It raised none of the ${points} points.`
      : `It raised ${credit.raised} of the ${points} points${credit.only ? `, ${credit.only} of them alone` : ''}.`
  ]
  if (credit.only) parts.push(`Without it the consensus would lose ${percent(credit.alone)}: the points only it raised.`)
  if (discussed) parts.push(`In the ${talk}, others took up ${some(credit.taken)} of its points, and it took up ${some(credit.tookUp)} of theirs.`)
  return parts.join(' ')
}

/** Models by their labels, each with its dot, in the panel's order: "● Claude Code (opus · high), ● Codex". */
function Names({ labels, columns }: { labels: string[]; columns: Column[] }) {
  const named = columns.filter((c) => labels.includes(c.label))
  return (
    <>
      {named.map((c, i) => (
        <Fragment key={c.label}>
          {i > 0 && (i === named.length - 1 ? ' and ' : ', ')}
          <span className="share-who">
            <span className="agent-dot" style={{ background: c.info.color }} />
            {c.info.full}
          </span>
        </Fragment>
      ))}
    </>
  )
}

interface Props {
  report: AdminReport
  /** The run as the report's round sees it. */
  run: Run
  /** Panelist labels the administrator was given. */
  panelists: string[]
}

/**
 * Where the consensus comes from: each model's share of it, as ranked bars, with the points behind
 * the shares. The administrator traced each point of its summary to the panelists who raised it and
 * weighed it; the app splits each point's weight equally among them, which is each model's Shapley
 * value (src/shared/attribution.ts).
 */
export function Shares({ report, run, panelists }: Props) {
  const columns = useMemo(() => matrixColumns(run, panelists), [run, panelists])
  const result = useMemo(() => attribute(report.points, columns.map((c) => c.label)), [report.points, columns])
  const [asTable, setAsTable] = useState(false)
  if (columns.length < 2) return null

  const kicker = (
    <div className="consensus-kicker">
      Share of the consensus <span className="consensus-by">traced by the administrator, counted by the app</span>
    </div>
  )
  if (!report.points || !result) {
    return (
      <section className="shares" aria-label="Share of the consensus">
        {kicker}
        <p className="consensus-none">
          {report.points
            ? 'The administrator traced no point of its summary to the models, so there are no shares to show. Run it again to try once more.'
            : 'This report was written before the administrator traced the consensus to the models. Run it again to see how much of the consensus comes from each.'}
        </p>
      </section>
    )
  }

  const points = report.points
  const discussed = points.some((p) => p.held_by !== undefined)
  // How the panel talked the answers over (#146), and where a point first came up in it.
  const debate = run.discussStyle === 'debate'
  const talk = debate ? 'debate' : 'discussion'
  const firstIn = (stage: number) =>
    !debate ? `first in round ${stage} of the discussion` : stage > turnsHeld(run) ? 'first in the closing statements' : `first in turn ${stage} of the debate`
  // Largest first; a tie keeps the panel's order.
  const sorted = columns
    .map((column) => ({ column, credit: result.credits.find((c) => c.panelist === column.label)! }))
    .sort((a, b) => b.credit.share - a.credit.share)
  const wholes = wholePercents(
    sorted.map((row) => row.credit.share),
    result.untraced
  )
  const rows = sorted.map((row, i) => ({ ...row, whole: wholes[i] }))

  return (
    <section className="shares" aria-label="Share of the consensus">
      <div className="shares-head">
        {kicker}
        <span className="spacer" />
        <label className="check-inline">
          <input type="checkbox" checked={asTable} onChange={(e) => setAsTable(e.target.checked)} />
          Show as a table
        </label>
      </div>

      {asTable ? (
        <table className="share-table">
          <thead>
            <tr>
              <th>Model</th>
              <th className="num">Share</th>
              <th className="num" title="Points of the consensus it raised, alone or with others">
                Points raised
              </th>
              <th className="num" title="Points no other model raised: what the consensus would lose without it">
                Only it raised
              </th>
              {discussed && (
                <>
                  <th className="num" title={`Its points that another model took up in the ${talk}`}>
                    Taken up by others
                  </th>
                  <th className="num" title={`Points it took up in the ${talk}, raised by another model`}>
                    Took up from others
                  </th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.map(({ column, credit, whole }) => (
              <tr key={column.label}>
                <td>
                  <span className="share-who">
                    <span className="agent-dot" style={{ background: column.info.color }} />
                    {column.info.full}
                  </span>
                </td>
                <td className="num">{shown(credit.share, whole)}</td>
                <td className="num">
                  {credit.raised} of {points.length}
                </td>
                <td className="num">
                  {credit.only ? `${credit.only} (${percent(credit.alone)})` : '—'}
                </td>
                {discussed && (
                  <>
                    <td className="num">{credit.taken || '—'}</td>
                    <td className="num">{credit.tookUp || '—'}</td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="share-chart" role="list" aria-label="Each model's share of the consensus, largest first">
          {rows.map(({ column, credit, whole }) => {
            const text = describe(column, credit, whole, points.length, discussed, talk)
            return (
              <div key={column.label} className="share-row" role="listitem" tabIndex={0} title={text} aria-label={text}>
                <span className="share-name">
                  <span className="agent-dot" style={{ background: column.info.color }} />
                  <span>{column.info.name}</span>
                  {column.info.detail && <span className="share-detail">{column.info.detail}</span>}
                </span>
                {/* A meter: the track is the whole consensus, the ink its share. */}
                <span className="share-meter" aria-hidden>
                  {credit.share > 0 && <span className="share-fill" style={{ '--share': credit.share } as CSSProperties} />}
                </span>
                <span className="share-value">{shown(credit.share, whole)}</span>
              </div>
            )
          })}
        </div>
      )}

      <p className="consensus-foot">
        Each point of the consensus counts by how much the answer rests on it, shared equally among the models that raised it
        {discussed ? ` first, not those that took it up in the ${talk}` : ''}. That is each model&apos;s Shapley value: what it
        adds to the consensus, averaged over every order in which the models could have joined. The administrator traced and
        weighed the points; the app did the arithmetic.
        {result.untraced > 0 && ` ${percent(result.untraced)} of the weight is in points it traced to no model.`}
      </p>

      <details className="share-points">
        <summary>
          The {count(points.length, 'point', 'points')} the consensus rests on, and who raised each
        </summary>
        <ol>
          {points.map((point, i) => {
            const raisers = point.raised_by
            const takers = (point.held_by ?? []).filter((label) => !raisers.includes(label))
            return (
              <li key={i}>
                <span
                  className="weight-pips"
                  role="img"
                  aria-label={`Weight ${point.weight} of 3: ${WEIGHT_MEANING[point.weight]}`}
                  title={`Weight ${point.weight} of 3: ${WEIGHT_MEANING[point.weight]}`}
                >
                  {[1, 2, 3].map((k) => (
                    <span key={k} className={k <= point.weight ? 'on' : ''} />
                  ))}
                </span>
                <div className="share-point">
                  <div className="share-point-text">{deanonymize(point.point, run)}</div>
                  <div className="share-point-who">
                    {raisers.length > 0 ? (
                      <>
                        Raised by <Names labels={raisers} columns={columns} />
                      </>
                    ) : (
                      'Traced to no model'
                    )}
                    {discussed && !!point.round && <span className="share-point-note">{firstIn(point.round)}</span>}
                    {takers.length > 0 && (
                      <span className="share-point-note">
                        taken up by <Names labels={takers} columns={columns} />
                      </span>
                    )}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      </details>
    </section>
  )
}
