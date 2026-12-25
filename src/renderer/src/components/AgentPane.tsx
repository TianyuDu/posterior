import { useEffect, useState, type CSSProperties, type MouseEvent } from 'react'
import {
  ChevronDown,
  ChevronRight,
  CircleStop,
  FileCheck,
  FileText,
  Hand,
  Link,
  MessageSquare,
  RotateCcw,
  Search,
  SquareTerminal,
  TriangleExclamationPoint,
  Wrench
} from 'lucide-react'
import { effortGivenNote, ranQuick, seatDetail, seatOf, stageKind, type ActivityKind, type Run, type StageKind } from '../../../shared/types'
import { changedAnswer, passed, stoppedNote } from '../../../shared/discussion'
import { api, elapsed, errorMessage, seatInfo, useStickToBottom } from '../lib'
import { Markdown } from './Markdown'
import { StatusPill, Thinking } from './StatusPill'
import { TerminalView } from './TerminalView'
import { UsageNote } from './Usage'

const ACTIVITY_ICON: Record<ActivityKind, typeof Search> = {
  search: Search,
  fetch: Link,
  tool: Wrench,
  note: MessageSquare,
  error: TriangleExclamationPoint
}

/**
 * The title of a model chip: what set the model and the effort where the seat didn't (one effort for
 * every model, or a quick test, which names what the seat itself says).
 */
function effortNote(run: Run, seatId: string): string {
  const agent = run.agents[seatId]
  const own = ranQuick(agent) ? seatDetail(seatOf(run, seatId)) : ''
  return ['Model and effort.', effortGivenNote(agent), own && `Its seat says ${own}.`].filter(Boolean).join(' ')
}

const ACTIVITY_NOUN: Record<ActivityKind, [string, string]> = {
  search: ['search', 'searches'],
  fetch: ['page read', 'pages read'],
  tool: ['tool call', 'tool calls'],
  note: ['note', 'notes'],
  error: ['warning', 'warnings']
}

interface Props {
  /** The run as this pane's round and stage see it (roundView, then stageView). */
  run: Run
  /** 0: the panel's question; n: its n-th follow-up. */
  round: number
  /** 0: the round's opening answers; t: its t-th round of discussion. */
  turn: number
  seatId: string
  label: string | undefined
  now: number
  /** Only the header shows. */
  collapsed: boolean
  onToggle(): void
}

/** A folded pane opens from anywhere on its header, except on the header's own buttons. */
function headClick(e: MouseEvent<HTMLElement>, onToggle: () => void) {
  if (!(e.target as HTMLElement).closest('button')) onToggle()
}

/** A panel that saves reports: the seat's file, one click from Finder. */
function ReportButton({ run, seatId, turn, onError }: { run: Run; seatId: string; turn: number; onError(message: string | null): void }) {
  const file = run.agents[seatId]?.reportFile
  if (!file) return null
  return (
    <button
      className="icon-btn pane-report"
      title={`Report saved as ${file.split('/').pop()}. Click to show it in Finder.`}
      onClick={() => {
        onError(null)
        api.revealReports(run.id, seatId, undefined, turn).catch((err) => onError(errorMessage(err)))
      }}
    >
      <FileCheck size={14} />
    </button>
  )
}

function CollapseButton({ collapsed, onToggle }: { collapsed: boolean; onToggle(): void }) {
  return (
    <button className="icon-btn pane-collapse" title={collapsed ? 'Show this pane' : 'Collapse this pane'} onClick={onToggle}>
      {collapsed ? <ChevronRight size={15} /> : <ChevronDown size={15} />}
    </button>
  )
}

/**
 * The seat this one waits for before it starts. Seats of one CLI in the same
 * folder start one at a time, so each keeps its own conversation; a seat that
 * was stopped while it waited is passed over.
 */
function seatAhead(run: Run, seatId: string): string | null {
  let ahead = run.agents[seatId]?.waitsFor ?? null
  for (let i = 0; ahead && i < run.panel.length; i++) {
    const seat = run.agents[ahead]
    if (!seat?.waitsFor || seat.status === 'queued' || seat.status === 'running') break
    ahead = seat.waitsFor
  }
  return ahead
}

/**
 * A pane's element id, for scrolling to it: "pane-codex", "pane-codex-r2" in the second follow-up,
 * "pane-codex-d1" for its reply in the first round of discussion.
 */
export function paneId(seatId: string, round: number, turn = 0): string {
  return `pane-${seatId}${round ? `-r${round}` : ''}${turn ? `-d${turn}` : ''}`
}

/** What a finished agent is said to have done, by the stage it wrote in. */
const DONE_LABEL: Record<StageKind, string> = { opening: 'Answered', round: 'Replied', turn: 'Replied', closing: 'Final answer' }
const doneLabel = (kind: StageKind, text: string) => (kind === 'turn' && passed(text) ? 'Passed' : DONE_LABEL[kind])

/**
 * A reply in a round of discussion, or a closing statement of a debate: whether the panelist says its
 * answer changed. A message in a debate: whether it had nothing to add.
 */
function ChangedTag({ text, kind }: { text: string; kind: StageKind }) {
  if (kind === 'opening' || !text) return null
  if (kind === 'turn') {
    return passed(text) ? (
      <span className="pane-tag" title="It had no point to answer and none to raise in this turn. The debate ends once every panelist says so.">
        Nothing to add
      </span>
    ) : null
  }
  const changed = changedAnswer(text)
  if (changed === null) return null
  const when = kind === 'closing' ? 'over the debate' : 'in this round'
  return (
    <span
      className={`pane-tag ${changed ? 'changed' : ''}`}
      title={
        changed
          ? `It says its answer changed in substance ${when}, after reading the others`
          : `It says its answer did not change in substance ${when}`
      }
    >
      {changed ? 'Changed' : 'Unchanged'}
    </span>
  )
}

export function AgentPane(props: Props) {
  return props.run.mode === 'terminal' ? <TerminalPane {...props} /> : <StreamPane {...props} />
}

/** Terminal mode: the agent's real CLI, live, with its collected answer one click away. */
function TerminalPane({ run, round, turn, seatId, label, now, collapsed, onToggle }: Props) {
  const agent = run.agents[seatId]
  const meta = seatInfo(run, seatId)
  const alive = !!agent?.terminal?.alive
  const [view, setView] = useState<'terminal' | 'answer'>(alive || !agent?.text ? 'terminal' : 'answer')
  const [actionError, setActionError] = useState<string | null>(null)
  // When the terminal closes, show the answer it gave.
  useEffect(() => {
    if (!alive && agent?.text) setView('answer')
  }, [alive, agent?.text])
  useEffect(() => {
    if (alive) setView('terminal')
  }, [alive])
  if (!agent) return null

  const kind = stageKind(run, turn)
  const time = elapsed(agent.startedAt, agent.endedAt, now)
  const ahead = seatAhead(run, seatId)
  const act = async (fn: () => Promise<void>) => {
    setActionError(null)
    try {
      await fn()
    } catch (err) {
      setActionError(errorMessage(err))
    }
  }
  const showTerminal = view === 'terminal' && !!agent.terminal

  return (
    <section
      id={paneId(seatId, round, turn)}
      className={`pane terminal-pane status-${agent.status} ${collapsed ? 'collapsed' : ''} ${alive && agent.attention ? 'needs-you' : ''}`}
      style={{ '--agent': meta.color } as CSSProperties}
    >
      <header className="pane-head" onClick={collapsed ? (e) => headClick(e, onToggle) : undefined}>
        <CollapseButton collapsed={collapsed} onToggle={onToggle} />
        <span className="agent-dot" />
        <div className="pane-title">
          <span className="pane-name">{meta.name}</span>
          {meta.detail && (
            <span className="chip mono" title={effortNote(run, seatId)}>
              {meta.detail}
            </span>
          )}
        </div>
        <UsageNote usage={agent.usage} who={meta.name} />
        <span className="spacer" />
        {alive && agent.attention && (
          <span className="pill pill-attention" title="Answer it in the terminal below">
            <Hand size={12} /> {agent.attention}
          </span>
        )}
        <ChangedTag text={agent.status === 'done' ? agent.text : ''} kind={kind} />
        {label && (
          <span className="panelist-tag" title="The administrator and the other panelists see this answer anonymously under this label">
            {label}
          </span>
        )}
        <StatusPill status={agent.status} label={agent.status === 'done' ? doneLabel(kind, agent.text) : undefined} />
        {time && <span className="timer">{time}</span>}
        {(agent.terminal || agent.text) && (
          <div className="view-toggle" role="tablist">
            <button
              className={showTerminal ? 'on' : ''}
              disabled={!agent.terminal}
              title="The agent's terminal"
              onClick={() => setView('terminal')}
            >
              <SquareTerminal size={13} />
            </button>
            <button
              className={!showTerminal ? 'on' : ''}
              disabled={!agent.text}
              title={
                {
                  opening: 'The answer the administrator receives',
                  round: 'Its reply in this round of the discussion',
                  turn: 'Its message in this turn of the debate',
                  closing: 'Its closing statement, with the final answer the administrator receives'
                }[kind]
              }
              onClick={() => setView('answer')}
            >
              <FileText size={13} />
            </button>
          </div>
        )}
        <ReportButton run={run} seatId={seatId} turn={turn} onError={setActionError} />
        {alive ? (
          <button
            className="icon-btn"
            title={agent.status === 'running' ? 'Stop this agent' : 'Close this terminal (the answer is kept)'}
            onClick={() => void act(() => api.stopAgent(run.id, seatId, round, turn))}
          >
            <CircleStop size={15} />
          </button>
        ) : (
          agent.session && (
            <button
              className="icon-btn pane-reopen"
              title="Reopen this conversation in a terminal"
              onClick={() => void act(() => api.reopenSession(run.id, seatId, round, turn))}
            >
              <RotateCcw size={14} />
            </button>
          )
        )}
      </header>
      {!collapsed && (
        <>

      {(agent.error || actionError || agent.reportError) && (
        <div className="error-box pane-error">{actionError ?? agent.error ?? agent.reportError}</div>
      )}

      <div className={`pane-body ${showTerminal ? 'terminal-body' : ''}`}>
        {showTerminal ? (
          <TerminalView id={agent.terminal!.id} />
        ) : agent.text ? (
          <Markdown text={agent.text} />
        ) : agent.status === 'queued' || (agent.status === 'running' && !agent.terminal) ? (
          <Thinking label={agent.status === 'queued' && ahead ? `Starts once ${seatInfo(run, ahead).full} is under way…` : 'Starting…'} />
        ) : (
          !agent.error && <p className="muted">{agent.status === 'stopped' ? stoppedNote(kind) : 'No answer.'}</p>
        )}
      </div>
        </>
      )}
    </section>
  )
}

/** Background mode: the CLI's streamed answer. */
function StreamPane({ run, round, turn, seatId, label, now, collapsed, onToggle }: Props) {
  const agent = run.agents[seatId]
  const meta = seatInfo(run, seatId)
  const [showActivity, setShowActivity] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const bodyRef = useStickToBottom<HTMLDivElement>(`${agent?.text.length}:${agent?.status}`)
  if (!agent) return null

  const kind = stageKind(run, turn)
  const live = agent.status === 'running' || agent.status === 'queued'
  const time = elapsed(agent.startedAt, agent.endedAt, now)
  const counts = new Map<ActivityKind, number>()
  for (const item of agent.activity) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1)
  const activitySummary = [...counts.entries()]
    .map(([kind, n]) => `${n} ${ACTIVITY_NOUN[kind][n === 1 ? 0 : 1]}`)
    .join(' · ')

  return (
    <section
      id={paneId(seatId, round, turn)}
      className={`pane status-${agent.status} ${collapsed ? 'collapsed' : ''}`}
      style={{ '--agent': meta.color } as CSSProperties}
    >
      <header className="pane-head" onClick={collapsed ? (e) => headClick(e, onToggle) : undefined}>
        <CollapseButton collapsed={collapsed} onToggle={onToggle} />
        <span className="agent-dot" />
        <div className="pane-title">
          <span className="pane-name">{meta.name}</span>
          {(meta.detail || agent.model) && (
            <span className="chip mono" title={effortNote(run, seatId)}>
              {meta.detail || agent.model}
            </span>
          )}
        </div>
        <UsageNote usage={agent.usage} who={meta.name} />
        <span className="spacer" />
        <ChangedTag text={agent.status === 'done' ? agent.text : ''} kind={kind} />
        {label && (
          <span className="panelist-tag" title="The administrator and the other panelists see this answer anonymously under this label">
            {label}
          </span>
        )}
        <StatusPill status={agent.status} label={agent.status === 'done' && kind !== 'opening' ? doneLabel(kind, agent.text) : undefined} />
        {time && <span className="timer">{time}</span>}
        <ReportButton run={run} seatId={seatId} turn={turn} onError={setActionError} />
        {live && (
          <button className="icon-btn" title="Stop this agent" onClick={() => void api.stopAgent(run.id, seatId, round, turn)}>
            <CircleStop size={15} />
          </button>
        )}
      </header>
      {!collapsed && (
        <>

      {agent.activity.length > 0 && (
        <button className="activity-toggle" onClick={() => setShowActivity((v) => !v)}>
          {showActivity ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          {activitySummary}
        </button>
      )}
      {showActivity && (
        <ul className="activity">
          {agent.activity.map((item, i) => {
            const Icon = ACTIVITY_ICON[item.kind]
            return (
              <li key={i} className={`activity-${item.kind}`}>
                <Icon size={12} />
                <span>{item.text}</span>
              </li>
            )
          })}
        </ul>
      )}

      <div className="pane-body" ref={bodyRef}>
        {agent.error && <div className="error-box">{agent.error}</div>}
        {(actionError || agent.reportError) && <div className="error-box">{actionError ?? agent.reportError}</div>}
        {agent.text ? (
          <Markdown text={agent.text} className={live ? 'streaming' : undefined} />
        ) : live ? (
          <Thinking label={agent.status === 'queued' ? 'Starting…' : run.research ? 'Researching…' : 'Thinking…'} />
        ) : (
          !agent.error && <p className="muted">{agent.status === 'stopped' ? stoppedNote(kind) : 'No answer.'}</p>
        )}
      </div>
        </>
      )}
    </section>
  )
}
