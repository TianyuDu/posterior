import { useEffect, useState, type CSSProperties } from 'react'
import { CircleStop, ClipboardList, Hand, Lightbulb, RefreshCw, Split, Sparkles, SquareTerminal } from 'lucide-react'
import { effortGivenNote, finalAnswers, seatDetail, stageKind, stagesOf, type AgentId, type AgentInfo, type Run } from '../../../shared/types'
import { AGENT_META, api, deanonymize, elapsed, errorMessage, seatInfo } from '../lib'
import { Consensus } from './Consensus'
import { Estimates } from './Estimates'
import { Markdown } from './Markdown'
import { Matrix } from './Matrix'
import { Shares } from './Shares'
import { StatusPill, Thinking } from './StatusPill'
import { TerminalView } from './TerminalView'
import { UsageNote } from './Usage'

type Tab = 'overview' | 'disagreements' | 'raw'

interface Props {
  /** The run as this report's round sees it (roundView). */
  run: Run
  /** 0: the panel's question; n: its n-th follow-up, which the administrator chairs. */
  round: number
  agents: AgentInfo[]
  now: number
}

/** The administrator's section's element id, for scrolling to it. */
export function adminId(round: number): string {
  return `admin-${round}`
}

export function AdminPanel({ run, round, agents, now }: Props) {
  const admin = run.admin
  const [tab, setTab] = useState<Tab>('overview')
  const [rerunWith, setRerunWith] = useState<AgentId>(run.adminAgent)
  const [actionError, setActionError] = useState<string | null>(null)
  const [showTerminal, setShowTerminal] = useState(false)
  useEffect(() => setRerunWith(run.adminAgent), [run.id, run.adminAgent])
  useEffect(() => setTab('overview'), [run.id])
  useEffect(() => setShowTerminal(false), [run.id])

  const meta = AGENT_META[run.adminAgent]
  // What it ran, once it has started: low effort can lower the effort chosen, and a quick test changes the model too.
  const adminDetail = seatDetail({
    agent: run.adminAgent,
    model: admin?.quickModel || (run.adminModel ?? ''),
    effort: admin?.effort ?? run.adminEffort ?? ''
  })
  // The stage the round is at: its opening answers, or the round of discussion under way.
  const stages = stagesOf(run)
  const turn = stages.length - 1
  const stage = stages[turn]
  // What it holds: answers, replies of a round, or a debate's messages or closing statements (#146).
  const kind = stageKind(run, turn)
  const debate = run.discussStyle === 'debate'
  const panelLive = stage.panel.filter((id) => {
    const status = stage.agents[id]?.status
    return status === 'running' || status === 'queued'
  })
  // Seats with an answer to sum up: their last reply, at whatever stage.
  const answered = [...finalAnswers(run).keys()]
  const discuss = run.discuss ?? 0
  const adminLive = admin?.status === 'running' || admin?.status === 'queued'
  const installed = agents.filter((a) => a.installed)
  const time = admin ? elapsed(admin.startedAt, admin.endedAt, now) : null
  const report = admin?.report ?? null
  const estimates = report?.estimates ?? []
  // Terminal mode: the administrator is a real CLI session too.
  const adminTerminal = run.mode === 'terminal' ? (admin?.terminal ?? null) : null
  const terminal = adminTerminal && (
    <div className="admin-terminal">
      <TerminalView id={adminTerminal.id} />
    </div>
  )

  const act = async (fn: () => Promise<void>) => {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }

  let status
  if (!admin) {
    status = panelLive.length ? <StatusPill status="queued" label={{ opening: 'Waiting for the panel', round: 'The panel is discussing', turn: 'The panel is debating', closing: 'Closing statements' }[kind]} /> : null
  } else if (adminLive) {
    status = <StatusPill status="running" label="Collecting feedback" />
  } else {
    status = <StatusPill status={admin.status} />
  }

  return (
    <section className="admin" id={adminId(round)} style={{ '--agent': meta.color } as CSSProperties}>
      <header className="admin-head">
        <div className="admin-title">
          <span className="admin-icon" aria-hidden>
            <ClipboardList size={16} />
          </span>
          <div>
            <div className="admin-name">Administrator</div>
            <div
              className="admin-sub"
              title={
                round
                  ? "The administrator chairs the follow-up: it reads the answers without knowing which model wrote which, then sums up what the panel thinks, in the light of the earlier rounds"
                  : 'The administrator reads every answer without knowing which model wrote it, then writes the summary and the matrix'
              }
            >
              <span className="agent-dot" /> {meta.name}
              {adminDetail && (
                <span className="mono" title={effortGivenNote(admin, 'the administrator') || undefined}>
                  {adminDetail}
                </span>
              )}
              <UsageNote usage={admin?.usage} who={meta.name} className="admin-usage" />
              {!report && (
                <span className="admin-role">
                  {round
                    ? 'chairs the follow-up: reads the answers without knowing which model wrote which, then sums up what the panel thinks'
                    : 'reads every answer without knowing which model wrote it, then writes the summary and the matrix'}
                </span>
              )}
            </div>
          </div>
        </div>
        <span className="spacer" />
        {adminTerminal?.alive && admin?.attention && (
          <span className="pill pill-attention" title="Answer it in the administrator's terminal">
            <Hand size={12} /> {admin.attention}
          </span>
        )}
        {status}
        {time && <span className="timer">{time}</span>}
        {adminTerminal && (report || adminLive) && (
          <button
            className={`icon-btn ${showTerminal ? 'on' : ''}`}
            title={showTerminal ? "Hide the administrator's terminal" : "Show the administrator's terminal"}
            onClick={() => setShowTerminal((v) => !v)}
          >
            <SquareTerminal size={15} />
          </button>
        )}

        {!admin && panelLive.length > 0 && (
          <button
            className="btn small"
            disabled={answered.length === 0}
            title={
              answered.length === 0
                ? 'Wait until at least one agent has answered'
                : kind === 'round'
                  ? 'End the discussion: stop the agents still replying, and summarize where each one stands'
                  : kind === 'turn'
                    ? 'End the debate: stop the agents still writing, and summarize it as it stands, without closing statements'
                    : kind === 'closing'
                      ? 'Stop the agents still writing their closing statements and summarize what there is: a panelist without one keeps its opening answer'
                      : discuss > 0
                        ? `Stop the agents still running and summarize the answers so far, without a ${debate ? 'debate' : 'discussion'}`
                        : 'Stop the agents still running and summarize the answers so far'
            }
            onClick={() => void act(() => api.summarizeNow(run.id, round))}
          >
            <Sparkles size={13} /> Summarize now
          </button>
        )}
        {!admin && panelLive.length > 0 && (
          <button
            className="btn small ghost stop-all"
            title="Stop every agent still at work, in any round of discussion or turn of a debate, without a summary. The answers given so far are kept, and Run again can still sum them up."
            onClick={() => void act(() => api.stopRun(run.id))}
          >
            <CircleStop size={13} /> Stop all
          </button>
        )}
        {adminLive && (
          <button className="icon-btn" title="Stop the administrator" onClick={() => void act(() => api.stopAgent(run.id, 'admin', round))}>
            <CircleStop size={15} />
          </button>
        )}
        {admin && !adminLive && panelLive.length === 0 && (
          <div className="rerun">
            <select value={rerunWith} onChange={(e) => setRerunWith(e.target.value as AgentId)} title="Administrator">
              {installed.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
            <button
              className="btn small"
              onClick={() =>
                void act(() =>
                  api.rerunAdmin(
                    run.id,
                    // Same CLI: keep its model and effort. Another CLI: its defaults.
                    rerunWith === run.adminAgent
                      ? { agent: rerunWith, model: run.adminModel ?? '', effort: run.adminEffort ?? '' }
                      : { agent: rerunWith, model: '', effort: '' },
                    round
                  )
                )
              }
            >
              <RefreshCw size={13} /> Run again
            </button>
          </div>
        )}
      </header>

      {actionError && <div className="error-box">{actionError}</div>}

      {!admin && (
        <div className="admin-waiting">
          <div className="progress">
            <div className="progress-bar" style={{ width: `${(100 * (stage.panel.length - panelLive.length)) / Math.max(1, stage.panel.length)}%` }} />
          </div>
          <p className="muted">
            {!panelLive.length
              ? 'No agent finished with an answer.'
              : kind === 'round'
                ? `Discussion, round ${turn} of ${Math.max(turn, discuss)}: ${stage.panel.length - panelLive.length} of ${stage.panel.length} panelists have replied. The administrator starts once the discussion is over, or when you click Summarize now.`
                : kind === 'turn'
                  ? `Debate, turn ${turn} of up to ${Math.max(turn, discuss)}: ${stage.panel.length - panelLive.length} of ${stage.panel.length} panelists have written. When the debate is over each gives a closing statement, and then the administrator starts; Summarize now starts it at once, without them.`
                  : kind === 'closing'
                    ? `Closing statements: ${stage.panel.length - panelLive.length} of ${stage.panel.length} panelists have given theirs. The administrator starts once they all have, or when you click Summarize now.`
                    : discuss > 0 && debate
                      ? `${stage.panel.length - panelLive.length} of ${stage.panel.length} agents finished. Once they all have, they debate each other's answers for up to ${discuss} turn${discuss === 1 ? '' : 's'} and give their closing statements, then the administrator sums up. Summarize now skips the debate.`
                      : discuss > 0
                  ? `${stage.panel.length - panelLive.length} of ${stage.panel.length} agents finished. Once they all have, they discuss each other's answers for up to ${discuss} round${discuss === 1 ? '' : 's'}, then the administrator sums up. Summarize now skips the discussion.`
                  : `${stage.panel.length - panelLive.length} of ${stage.panel.length} agents finished. The administrator starts once every agent is done, or when you click Summarize now.`}
          </p>
        </div>
      )}

      {admin && adminLive && (
        <div className="admin-body">
          {/* Its terminal stays folded while it works, like the panelists', unless it waits for you. */}
          {terminal && (showTerminal || (adminTerminal?.alive && !!admin.attention)) ? (
            <>
              <p className="muted admin-note">
                Reading {admin.panelists.length} answer{admin.panelists.length === 1 ? '' : 's'} in its own terminal. The summary and
                matrix appear here when it replies.
              </p>
              {terminal}
            </>
          ) : (
            <Thinking
              label={`Reading ${admin.panelists.length} answer${admin.panelists.length === 1 ? '' : 's'}, merging overlapping points and building the matrix…`}
            />
          )}
        </div>
      )}

      {admin && !adminLive && !report && (
        <div className="admin-body">
          {admin.status === 'stopped' ? (
            <p className="muted admin-note">
              {admin.error ?? 'The administrator was stopped.'} Run again to sum up the answers there are.
            </p>
          ) : (
            admin.error && <div className="error-box">{admin.error}</div>
          )}
          {terminal}
          {admin.text && (
            <details className="raw">
              <summary>Raw output</summary>
              <pre>{admin.text}</pre>
            </details>
          )}
        </div>
      )}

      {admin && report && (
        <div className="admin-body">
          {showTerminal && terminal}
          <div className="segmented">
            <button className={tab === 'overview' ? 'on' : ''} onClick={() => setTab('overview')}>
              Summary &amp; matrix
            </button>
            <button className={tab === 'disagreements' ? 'on' : ''} onClick={() => setTab('disagreements')}>
              Disagreements{report.disagreements.length ? ` (${report.disagreements.length})` : ''}
            </button>
            <button className={tab === 'raw' ? 'on' : ''} onClick={() => setTab('raw')}>
              Raw
            </button>
          </div>

          {/* The report opens with how far the models agree, then where their consensus comes from. */}
          {tab === 'overview' && (
            <>
              <Consensus report={report} panelists={admin.panelists} reason={deanonymize(report.consensus?.reason ?? '', run)} />
              <Shares report={report} run={run} panelists={admin.panelists} />
            </>
          )}

          {/* On a wide window the summary sits beside the data; otherwise above it. */}
          {tab === 'overview' && (
            <div className={`report ${report.summary_markdown ? '' : 'no-text'}`}>
              {report.summary_markdown && (
                <div className="summary report-text">
                  <Markdown text={deanonymize(report.summary_markdown, run)} />
                </div>
              )}
              <div className="report-data">
                {estimates.length > 0 && (
                  <>
                    <h3 className="section-title">Estimates</h3>
                    <Estimates estimates={estimates} run={run} panelists={admin.panelists} />
                  </>
                )}
                {(report.factors.length > 0 || estimates.length === 0) && (
                  <>
                    <h3 className="section-title">Factor × model matrix</h3>
                    <Matrix report={report} run={run} panelists={admin.panelists} />
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'disagreements' && (
            <div className="insights">
              <h3 className="section-title">
                <Split size={14} /> Where the models disagree
              </h3>
              {report.disagreements.length === 0 ? (
                <p className="muted">No real disagreements found.</p>
              ) : (
                <ul className="cards">
                  {report.disagreements.map((d, i) => (
                    <li key={i}>
                      <strong>{deanonymize(d.topic, run)}</strong>
                      <span>{deanonymize(d.detail, run)}</span>
                    </li>
                  ))}
                </ul>
              )}

              <h3 className="section-title">
                <Sparkles size={14} /> Raised by only one model
              </h3>
              {report.unique_insights.length === 0 ? (
                <p className="muted">Every point was raised by more than one model.</p>
              ) : (
                <ul className="cards">
                  {report.unique_insights.map((u, i) => {
                    const seatId = run.labels[u.panelist]
                    const info = seatId ? seatInfo(run, seatId) : null
                    return (
                      <li key={i}>
                        <strong>
                          {info && <span className="agent-dot" style={{ background: info.color }} />}
                          {info ? info.full : `Panelist ${u.panelist}`}
                        </strong>
                        <span>{deanonymize(u.point, run)}</span>
                      </li>
                    )
                  })}
                </ul>
              )}

              {report.admin_additions.length > 0 && (
                <>
                  <h3 className="section-title">
                    <Lightbulb size={14} /> Missed by every model <span className="title-note">added by the administrator</span>
                  </h3>
                  <ul className="cards additions">
                    {report.admin_additions.map((a, i) => (
                      <li key={i}>
                        <span>{a}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}

          {tab === 'raw' && <pre className="raw-json">{JSON.stringify(report, null, 2)}</pre>}
        </div>
      )}
    </section>
  )
}
