import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react'
import {
  ArrowUp,
  Bot,
  Brain,
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  ClipboardList,
  Copy,
  CornerDownRight,
  Ear,
  EarOff,
  FileText,
  FlaskConical,
  FolderOpen,
  Globe,
  Hand,
  LayoutGrid,
  LoaderCircle,
  MessagesSquare,
  Paperclip,
  SquareTerminal,
  Gauge,
  Users,
  X,
  Zap
} from 'lucide-react'
import {
  ALL_EFFORTS,
  allEffortName,
  effortGiven,
  ranQuick,
  roundsOf,
  roundView,
  runStatus,
  seatDetail,
  seatOf,
  stageKind,
  stagesOf,
  stageView,
  turnsHeld,
  type DiscussStyle,
  type AgentInfo,
  type FollowUp,
  type Run,
  type Settings
} from '../../../shared/types'
import { answersText } from '../../../shared/answers'
import { changedAnswer, passed, roundEndNote } from '../../../shared/discussion'
import { totalUsage } from '../../../shared/usage'
import { AGENT_META, api, errorMessage, fileSize, plannedNote, plannedSeat, seatInfo, timeAgo, useNow } from '../lib'
import { AdminPanel, adminId } from './AdminPanel'
import { AgentPane, paneId } from './AgentPane'
import { DiscussChip } from './DiscussChip'
import { DiscussionChat } from './DiscussionChat'
import { EffortChip } from './EffortChip'
import { QuickChip } from './QuickChip'
import { SeatDetail } from './SeatMenu'
import { usageDetails, usageLabel } from './Usage'

interface Props {
  run: Run
  agents: AgentInfo[]
  settings: Settings
  onSettingsChange(next: Settings): void
  /** A follow-up was asked: the run as it now stands. */
  onAsked(run: Run): void
}

/** The rounds of discussion a question was given, or the turns of its debate, for its meta chip; null: none. */
function DiscussionMeta({ discuss, style }: { discuss?: number; style?: DiscussStyle }) {
  if (!discuss) return null
  if (style === 'debate') {
    return (
      <span
        className="meta-chip"
        title={`Once they had answered on their own, the panelists debated, anonymously, for up to ${discuss} turn${discuss === 1 ? '' : 's'}, as a paper is reviewed: in each turn every panelist wrote one short message, replying to the points put to its answer and putting its own to the others. Then each gave its revised answer in a closing statement, and the administrator summed up. A debate ends early once no panelist has anything to add.`}
      >
        <MessagesSquare size={12} />
        Debate · up to {discuss} turn{discuss === 1 ? '' : 's'}
      </span>
    )
  }
  return (
    <span
      className="meta-chip"
      title={`Once they had answered on their own, the panelists read each other's answers, anonymously, and answered again, for up to ${discuss} round${discuss === 1 ? '' : 's'}, before the administrator summed up. A discussion ends early once a round of it changes no one's answer.`}
    >
      <MessagesSquare size={12} />
      Discussion · up to {discuss} round{discuss === 1 ? '' : 's'}
    </span>
  )
}

/** "medium" or "long" for a question that would be too large as a headline. */
function questionSize(question: string): string {
  const length = question.trim().length
  return length > 420 ? 'long' : length > 150 ? 'medium' : ''
}

export function RunView({ run, agents, settings, onSettingsChange, onAsked }: Props) {
  const live = runStatus(run) === 'running'
  const now = useNow(live)
  const terminalMode = run.mode === 'terminal'
  // The run as each round sees it: the panel's question first, then each follow-up.
  const views = useMemo(() => [run, ...(run.followUps ?? [])].map((_, round) => roundView(run, round)), [run])
  const [headError, setHeadError] = useState<string | null>(null)
  useEffect(() => setHeadError(null), [run.id])

  // Every agent of the panel, in whichever round and round of discussion, with the administrators.
  const everyone = roundsOf(run).flatMap((r) => [...stagesOf(r).flatMap((stage) => Object.values(stage.agents)), r.admin])
  // The efforts given to every model in some round (low effort, high effort...), in the menu's order.
  const given = new Set(everyone.map(effortGiven))
  const efforts = ALL_EFFORTS.filter((level) => level && given.has(level))
  // A quick test ran some of them on a cheap model at its lowest effort (#135).
  const quickRan = everyone.some(ranQuick)
  const attached = run.files ?? []
  const showAttached = () => {
    setHeadError(null)
    api.revealAttachments(run.id).catch((err) => setHeadError(errorMessage(err)))
  }

  // Agents that wait for you, in whichever round and round of discussion.
  const waiting = views.flatMap((view, round) => [
    ...stagesOf(view).flatMap((_, turn) => {
      const stage = stageView(view, turn)
      return stage.panel
        .filter((id) => stage.agents[id]?.terminal?.alive && stage.agents[id]?.attention)
        .map((id) => ({ key: paneId(id, round, turn), name: seatInfo(stage, id).full, what: stage.agents[id]!.attention! }))
    }),
    ...(view.admin?.terminal?.alive && view.admin.attention
      ? [{ key: adminId(round), name: 'The administrator', what: view.admin.attention }]
      : [])
  ])
  // How a round with a discussion is shown (#133): as a group chat, or as panes. Remembered on this Mac.
  const [discussionView, setDiscussionView] = useState<DiscussionView>(() =>
    localStorage.getItem(VIEW_KEY) === 'panes' ? 'panes' : 'chat'
  )
  const chooseView = (next: DiscussionView) => {
    setDiscussionView(next)
    localStorage.setItem(VIEW_KEY, next)
  }
  // A pane that a chat hides comes into view with the panes: an agent that waits for you is answered in its terminal.
  const showPane = (elementId?: string) => {
    const scroll = () => elementId && document.getElementById(elementId)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    if (!elementId || !document.getElementById(elementId)) {
      chooseView('panes')
      setTimeout(scroll, 120)
    } else {
      scroll()
    }
  }

  // A follow-up just asked: its question comes into view. Opening another panel scrolls nothing.
  const seen = useRef({ id: run.id, rounds: views.length })
  useEffect(() => {
    const before = seen.current
    seen.current = { id: run.id, rounds: views.length }
    if (before.id === run.id && views.length > before.rounds) {
      document.getElementById(`round-${views.length - 1}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
  }, [run.id, views.length])

  return (
    <div className="run-view">
      <header className="run-head">
        <h1 className={`question-text ${questionSize(run.question)}`}>{run.question}</h1>
        <div className="question-meta">
          <span className="meta-chip">
            {run.research ? <Globe size={12} /> : <Brain size={12} />}
            {run.research ? 'Research mode' : 'Knowledge mode'}
          </span>
          {terminalMode && (
            <span className="meta-chip" title="Each agent runs in its own interactive terminal">
              <SquareTerminal size={12} />
              In terminals
            </span>
          )}
          {run.folder && (
            <span className="meta-chip" title={`The agents ran in ${run.folder} and could read its files`}>
              <FolderOpen size={12} />
              {run.folder.split('/').filter(Boolean).pop()}
            </span>
          )}
          {attached.length > 0 && (
            <button
              className="meta-chip meta-button"
              title={`Attached to the question:\n${attached.map((f) => `${f.name} (${fileSize(f.size)})`).join('\n')}\nThe agents read copies that Posterior keeps with this panel. Click to show ${attached.length === 1 ? 'the copy' : 'them'} in Finder.`}
              onClick={showAttached}
            >
              <Paperclip size={12} />
              <span className="folder-name">{attached.length === 1 ? attached[0].name : `${attached.length} files attached`}</span>
            </button>
          )}
          {run.reportsDir && (
            <span className="meta-chip" title={`Each agent was asked for a detailed report, saved in ${run.reportsDir}`}>
              <FileText size={12} />
              Detailed reports
            </span>
          )}
          <DiscussionMeta discuss={run.discuss} style={run.discussStyle} />
          {run.startedBy === 'agent' && (
            <span
              className="meta-chip"
              title="An agent such as Claude Code asked this panel through agent access (Settings). It ran in the background."
            >
              <Bot size={12} />
              Started by an agent
            </span>
          )}
          {quickRan && (
            <span
              className="meta-chip low-effort-meta"
              title="Quick test was on: models ran on the cheapest model of their CLI at its lowest effort, whatever their seats said, so these answers are shallower than usual. Each model's chip shows what it ran."
            >
              <FlaskConical size={12} />
              Quick test
            </span>
          )}
          {efforts.map((level) => (
            <span
              key={level}
              className={`meta-chip ${level === 'low' ? 'low-effort-meta' : ''}`}
              title={
                level === 'low'
                  ? "Low effort was on: models ran at their lowest thinking effort, so these answers are shallower than usual. Each model's chip shows the effort it ran with."
                  : `${allEffortName(level)} was on: models ran at ${level === 'highest' ? 'the highest effort each takes' : `${level} effort, or the nearest level each takes`}, whatever their seats said. Each model's chip shows the effort it ran with.`
              }
            >
              {level === 'low' ? <Zap size={12} /> : <Gauge size={12} />}
              {allEffortName(level)}
            </span>
          ))}
          <span className="meta-chip">{timeAgo(run.createdAt, Date.now())}</span>
        </div>
      </header>

      {headError && <div className="error-box">{headError}</div>}

      {waiting.length > 0 && (
        <div className="attention-banner" role="alert">
          <Hand size={15} />
          <div className="attention-list">
            <strong>
              {waiting.length === 1 ? 'An agent is waiting for you' : `${waiting.length} agents are waiting for you`}
            </strong>
            {waiting.map((w) => (
              <button key={w.key} className="attention-item" title="Go to its terminal and answer there" onClick={() => showPane(w.key)}>
                {w.name}: {w.what}
              </button>
            ))}
          </div>
        </div>
      )}

      {views.map((view, round) => (
        <RoundSection
          key={round}
          run={view}
          round={round}
          followUp={round === 0 ? null : run.followUps![round - 1]}
          agents={agents}
          now={now}
          view={discussionView}
          onView={chooseView}
          onShowPanes={showPane}
        />
      ))}

      {!live && <FollowUpBox run={run} agents={agents} settings={settings} onSettingsChange={onSettingsChange} onAsked={onAsked} />}
    </div>
  )
}

/** How a round with a discussion is shown: as a group chat, or as a pane per agent and stage. */
type DiscussionView = 'chat' | 'panes'
const VIEW_KEY = 'consensus.discussionView'

interface RoundProps {
  /** The run as this round sees it (roundView). */
  run: Run
  round: number
  /** The follow-up this round answers; null for the panel's own question. */
  followUp: FollowUp | null
  agents: AgentInfo[]
  now: number
  view: DiscussionView
  onView(view: DiscussionView): void
  onShowPanes(elementId?: string): void
}

/**
 * One round: a follow-up's question, then the panes of the seats asked, then each round of their
 * discussion, if they had one, then the administrator's report.
 */
function RoundSection({ run, round, followUp, agents, now, view, onView, onShowPanes }: RoundProps) {
  const live = runStatus(run) === 'running'
  const stages = stagesOf(run)
  // The stage the round is at, and the rounds of discussion held (a debate's turns, without its closing statements).
  const last = stages.length - 1
  const held = turnsHeld(run)
  const debate = run.discussStyle === 'debate'
  const talk = debate ? 'debate' : 'discussion'
  const endNote = roundEndNote(run)
  const terminalMode = run.mode === 'terminal'
  // Terminals still open in this round: the last stage's and the administrator's (a new round of
  // discussion closes the stage before it).
  const openTerminals = terminalMode
    ? [...stages.flatMap((stage) => stage.panel.map((id) => stage.agents[id])), run.admin].filter((a) => a?.terminal?.alive).length
    : 0
  // A round with a discussion can be read as a group chat (#133).
  const discussed = (run.discuss ?? 0) > 0 || last > 0
  const chat = discussed && view === 'chat'
  return (
    <>
      {followUp && <FollowUpHead run={run} round={round} followUp={followUp} />}
      {discussed && (
        <div className="view-switch">
          {chat && <h2>{debate ? 'Debate' : 'Discussion'}</h2>}
          <div className="segmented compact" role="tablist" aria-label={`How to show the panel and its ${talk}`}>
            <button role="tab" aria-selected={chat} className={chat ? 'on' : ''} onClick={() => onView('chat')} title={`Read the answers and the ${talk} as a group chat`}>
              <MessagesSquare size={13} /> Chat
            </button>
            <button role="tab" aria-selected={!chat} className={!chat ? 'on' : ''} onClick={() => onView('panes')} title={`A pane per agent for each ${debate ? 'turn' : 'round'}, with its terminal`}>
              <LayoutGrid size={13} /> Panes
            </button>
          </div>
          <span className="spacer" />
          {chat && openTerminals > 0 && !live && (
            <button
              className="btn ghost small"
              title="End the agents' sessions. Their answers stay here, and each conversation can be reopened."
              onClick={() => void api.endSessions(run.id)}
            >
              <X size={13} />
              Close {openTerminals} terminal{openTerminals === 1 ? '' : 's'}
            </button>
          )}
        </div>
      )}
      {chat ? (
        <DiscussionChat run={run} round={round} now={now} onShowPanes={onShowPanes} />
      ) : (
        <>
          {stages.map((_, turn) => (
            <StageSection
              key={turn}
              run={stageView(run, turn)}
              round={round}
              turn={turn}
              rounds={Math.max(held, run.discuss ?? 0)}
              over={turn < last || !live}
              live={live}
              openTerminals={turn === last ? openTerminals : 0}
              now={now}
            />
          ))}
          {endNote && <p className="discussion-end">{endNote}</p>}
        </>
      )}
      <AdminPanel run={run} round={round} agents={agents} now={now} />
    </>
  )
}

interface StageProps {
  /** The run as this stage sees it (roundView, then stageView): its seats and their answers. */
  run: Run
  round: number
  /** 0: the round's opening answers; t: its t-th round of discussion. In a debate: its t-th turn, or its closing statements. */
  turn: number
  /** Rounds of discussion asked for, or held if more. In a debate: the most turns it may take. */
  rounds: number
  /** The stage has finished: a later one has started, or the whole round is over. */
  over: boolean
  /** The round is still at work. */
  live: boolean
  /** Terminals still open in the round, for its Close button; 0 shows none. */
  openTerminals: number
  now: number
}

/** One stage of a round: the opening answers ("Panel"), or one round of the discussion, with a pane per seat. */
function StageSection({ run, round, turn, rounds, over, live, openTerminals, now }: StageProps) {
  const terminalMode = run.mode === 'terminal'
  const labelOf = new Map<string, string>()
  for (const [label, seatId] of Object.entries(run.labels)) labelOf.set(seatId, label)

  // In terminals a pane starts folded to its header, while its agent works too: a terminal is large,
  // and the header says how the agent is doing. One that failed stays open, to show why. In the
  // background a pane folds away once its stage has finished (the round, or the round of discussion,
  // with a later one under way), so what comes next is in view. A pane you opened or closed yourself
  // stays that way, and one that waits for you is always open.
  const [manual, setManual] = useState<Record<string, boolean>>({})
  const [reportsError, setReportsError] = useState<string | null>(null)
  // Every answer under its model's name, as one text to copy and paste elsewhere.
  const [showAnswers, setShowAnswers] = useState(false)
  const [copied, setCopied] = useState(false)
  const answers = useMemo(() => (showAnswers ? answersText(run) : ''), [showAnswers, run])
  useEffect(() => {
    setManual({})
    setReportsError(null)
    setShowAnswers(false)
    setCopied(false)
  }, [run.id])
  const copyAnswers = async () => {
    try {
      await navigator.clipboard.writeText(answers)
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch (err) {
      setReportsError(errorMessage(err))
    }
  }
  const savedReports = run.panel.filter((id) => run.agents[id]?.reportFile).length
  // A pane that answered folds away, so a report that could not be saved is said here too.
  const unsaved = run.panel.filter((id) => run.agents[id]?.reportError)
  const showReports = () => {
    setReportsError(null)
    api.revealReports(run.id).catch((err) => setReportsError(errorMessage(err)))
  }
  const waitsForYou = (seatId: string) => !!run.agents[seatId]?.terminal?.alive && !!run.agents[seatId]?.attention
  const foldedAtFirst = (seatId: string) => {
    const status = run.agents[seatId]?.status
    return terminalMode ? status !== 'error' : over && status === 'done'
  }
  const isCollapsed = (seatId: string) => !waitsForYou(seatId) && (manual[seatId] ?? foldedAtFirst(seatId))
  const allCollapsed = run.panel.every(isCollapsed)
  const setAll = (collapsed: boolean) => setManual(Object.fromEntries(run.panel.map((id) => [id, collapsed])))

  const answered = run.panel.filter((id) => run.agents[id]?.status === 'done').length
  // What the stage holds: answers, replies of a round, or a debate's messages or closing statements (#146).
  const kind = stageKind(run, turn)
  // In a round of discussion, and in a debate's closing statements: how many say their answer changed.
  const changed =
    kind === 'round' || kind === 'closing'
      ? run.panel.filter((id) => run.agents[id]?.status === 'done' && changedAnswer(run.agents[id]!.text) === true).length
      : 0
  // In a turn of a debate: how many had nothing to add.
  const quiet = kind === 'turn' ? run.panel.filter((id) => run.agents[id]?.status === 'done' && passed(run.agents[id]!.text)).length : 0
  // Whether a panelist has yet to answer (the administrator may still be working after the last one).
  const toCome = run.panel.some((id) => ['queued', 'running'].includes(run.agents[id]?.status ?? ''))
  // What the stage's agents used together. The administrator's tokens are on its own header.
  const panelUsage = totalUsage(...run.panel.map((id) => run.agents[id]?.usage))
  const what = { opening: 'answers', round: 'replies', turn: 'messages', closing: 'statements' }[kind]
  const did = { opening: 'answered', round: 'replied', turn: 'wrote', closing: 'given' }[kind]

  return (
    <>
      <div className={`section-head ${turn > 0 ? 'discussion-head' : ''}`} id={turn > 0 ? `discussion-${round}-${turn}` : undefined}>
        {kind === 'opening' ? (
          <h2>Panel</h2>
        ) : kind !== 'round' ? (
          <h2
            title={
              kind === 'closing'
                ? "Each panelist gave its final answer once, without seeing the others' closing statements: what it changed from its opening answer and why, what it still disputes, then the answer"
                : turn === 1
                  ? "Each panelist read the others' answers, anonymously, and wrote one short message: its points, each put to one panelist or to all"
                  : `Each panelist read the debate up to turn ${turn - 1}, replied to the points put to it and raised its own`
            }
          >
            <MessagesSquare size={13} />
            {kind === 'closing' ? 'Debate · closing statements' : `Debate · turn ${turn} of up to ${rounds}`}
          </h2>
        ) : (
          <h2
            title={
              turn === 1
                ? "Each panelist read the others' answers, anonymously, replied to them and answered the question again"
                : `Each panelist read the others' replies in round ${turn - 1}, then replied again`
            }
          >
            <MessagesSquare size={13} />
            Discussion · round {turn} of {rounds}
          </h2>
        )}
        <span className="section-note">
          {answered} of {run.panel.length} {did}
          {(kind === 'round' || kind === 'closing') && answered > 0 && ` · ${changed} changed ${changed === 1 ? 'its' : 'their'} answer`}
          {kind === 'turn' && quiet > 0 && ` · ${quiet} had nothing to add`}
          {panelUsage && (
            <span className="usage-total" title={usageDetails(panelUsage, null)}>
              {usageLabel(panelUsage)}
            </span>
          )}
        </span>
        <span className="spacer" />
        {answered > 0 && (
          <button
            className="btn ghost small"
            aria-expanded={showAnswers}
            title={`Every ${what === 'replies' ? 'reply' : what.slice(0, -1)} as one text to copy and paste: each under its model's name, word for word`}
            onClick={() => setShowAnswers((v) => !v)}
          >
            <Copy size={13} />
            Copy {what}
          </button>
        )}
        {savedReports > 0 && (
          <button
            className="btn ghost small"
            title={`${savedReports === 1 ? 'The report is' : `The ${savedReports} reports are`} saved in ${run.reportsDir}. Click to show the folder in Finder.`}
            onClick={showReports}
          >
            <FolderOpen size={13} />
            Show reports
          </button>
        )}
        {openTerminals > 0 && !live && (
          <button
            className="btn ghost small"
            title="End the agents' sessions. Their answers stay here, and each conversation can be reopened."
            onClick={() => void api.endSessions(run.id)}
          >
            <X size={13} />
            Close {openTerminals} terminal{openTerminals === 1 ? '' : 's'}
          </button>
        )}
        <button
          className="btn ghost small"
          title={allCollapsed ? "Show every agent's pane" : "Fold every agent's pane down to its header"}
          onClick={() => setAll(!allCollapsed)}
        >
          {allCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
          {allCollapsed ? 'Expand all' : 'Collapse all'}
        </button>
      </div>

      {showAnswers && answered > 0 && (
        <div className="answers-copy">
          <div className="answers-copy-head">
            <span className="section-note">
              {answered === 1 ? `The ${what === 'replies' ? 'reply' : what.slice(0, -1)}` : answered === 2 ? `Both ${what}` : `All ${answered} ${what}`}, word for word, under{' '}
              {answered === 1 ? "its model's name" : "each model's name"}.
              {live && toCome && ` ${what[0].toUpperCase()}${what.slice(1)} still to come are added as they arrive.`}
            </span>
            <span className="spacer" />
            <button className="btn small" onClick={() => void copyAnswers()}>
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied ? 'Copied' : 'Copy'}
            </button>
            <button className="icon-btn" title="Close" onClick={() => setShowAnswers(false)}>
              <X size={14} />
            </button>
          </div>
          <textarea readOnly value={answers} spellCheck={false} onFocus={(e) => e.currentTarget.select()} />
        </div>
      )}

      {(reportsError || unsaved.length > 0) && (
        <div className="error-box">
          {reportsError ??
            `${unsaved.length === 1 ? `${seatInfo(run, unsaved[0]).full}'s report was not saved; its answer is` : `${unsaved.length} reports were not saved; the answers are`} still here. ${run.agents[unsaved[0]]!.reportError} Check the reports folder in Settings.`}
        </div>
      )}

      <div className={`panes ${terminalMode ? 'panes-terminal' : ''} ${allCollapsed ? 'all-collapsed' : ''}`}>
        {run.panel.map((seatId) => (
          <AgentPane
            key={seatId}
            run={run}
            round={round}
            turn={turn}
            seatId={seatId}
            label={labelOf.get(seatId)}
            now={now}
            collapsed={isCollapsed(seatId)}
            onToggle={() => setManual((m) => ({ ...m, [seatId]: !isCollapsed(seatId) }))}
          />
        ))}
      </div>
    </>
  )
}

/** A follow-up's question, with what its panelists heard and who was asked. */
function FollowUpHead({ run, round, followUp }: { run: Run; round: number; followUp: FollowUp }) {
  const all = Object.keys(run.seats ?? {}).length || run.panel.length
  const askedNames = followUp.panel.map((id) => seatInfo(run, id).full)
  const asked =
    followUp.panel.length < all
      ? `${followUp.panel.length} of ${all} panelists asked`
      : all === 1
        ? 'Its one panelist asked'
        : all === 2
          ? 'Both panelists asked'
          : `All ${all} panelists asked`
  return (
    <header className="followup-head" id={`round-${round}`}>
      <div className="followup-label">
        <CornerDownRight size={13} />
        Follow-up {round}
      </div>
      <h2 className={`followup-question ${questionSize(followUp.question)}`}>{followUp.question}</h2>
      <div className="question-meta">
        <span
          className="meta-chip"
          title={
            followUp.hearing === 'all'
              ? "Each panelist was given the earlier questions and every panelist's answers to them, under the same letters the administrator sees."
              : 'Each panelist was given the earlier questions and its own answers to them, and none of the others’.'
          }
        >
          {followUp.hearing === 'all' ? <Ear size={12} /> : <EarOff size={12} />}
          {followUp.hearing === 'all' ? 'The panelists heard each other' : 'Each panelist heard only itself'}
        </span>
        <span className="meta-chip" title={`Asked:\n${askedNames.join('\n')}`}>
          <Users size={12} />
          {asked}
        </span>
        <DiscussionMeta discuss={followUp.discuss} style={followUp.discussStyle} />
        {followUp.startedBy === 'agent' && (
          <span className="meta-chip" title="An agent such as Claude Code asked this follow-up through agent access (Settings).">
            <Bot size={12} />
            Asked by an agent
          </span>
        )}
        <span className="meta-chip">{timeAgo(followUp.askedAt, Date.now())}</span>
      </div>
    </header>
  )
}

/** A model as a card names it: "kimi-code/k3" shows as "k3". */
const shortModel = (model: string) => model.replace(/^[\w.-]+\//, '')

interface FollowUpBoxProps {
  run: Run
  agents: AgentInfo[]
  settings: Settings
  onSettingsChange(next: Settings): void
  onAsked(run: Run): void
}

/**
 * The next follow-up, under a finished panel: the question, the seats to ask (all of them
 * to begin with), and whether they hear each other's earlier answers or only their own.
 */
function FollowUpBox({ run, agents, settings, onSettingsChange, onAsked }: FollowUpBoxProps) {
  const installed = (seatId: string) => !!agents.find((a) => a.id === seatOf(run, seatId).agent)?.installed
  const [question, setQuestion] = useState('')
  const [chosen, setChosen] = useState<string[]>(() => run.panel.filter(installed))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    setQuestion('')
    setChosen(run.panel.filter(installed))
    setError(null)
    // Another panel: start again from all of its seats.
  }, [run.id])

  const hearAll = settings.hearEachOther
  const asking = run.panel.filter((id) => chosen.includes(id) && installed(id))
  const canSend = question.trim().length > 0 && asking.length > 0 && !busy
  // The administrator who chaired the last round chairs this one too.
  const last = run.followUps?.length ? run.followUps[run.followUps.length - 1] : run
  // With one effort given to every model, the chair runs at that one (#129); under a quick test, on its CLI's cheap model (#135).
  const chairSeat = { agent: last.adminAgent, model: last.adminModel ?? '', effort: last.adminEffort ?? '' }
  const chairPlanned = plannedSeat(agents, settings, chairSeat)
  const chairDetail = seatDetail(chairPlanned ? { ...chairSeat, model: chairPlanned.model, effort: chairPlanned.effort } : chairSeat)
  const chair = `${AGENT_META[last.adminAgent].name}${chairDetail ? ` (${chairDetail})` : ''}`

  const submit = async () => {
    if (!canSend) return
    setBusy(true)
    setError(null)
    try {
      const updated = await api.askFollowUp(run.id, {
        question: question.trim(),
        seats: asking,
        hearing: hearAll ? 'all' : 'own',
        discuss: settings.discussRounds,
        discussStyle: settings.discussStyle
      })
      setQuestion('')
      onAsked(updated)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }
  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }
  const toggle = (seatId: string) =>
    setChosen((cur) => (cur.includes(seatId) ? cur.filter((id) => id !== seatId) : [...cur, seatId]))
  // What each seat will run in the follow-up: its own model and effort, the effort every model is given
  // (#129), or a quick test's cheap model at its lowest effort (#135). `runs` tells alike seats apart.
  const plans = run.panel.map((seatId) => {
    const seat = seatOf(run, seatId)
    const planned = plannedSeat(agents, settings, seat)
    return { seatId, seat, planned, runs: `${seat.agent} ${seatDetail(planned ? { ...seat, model: planned.model, effort: planned.effort } : seat)}` }
  })

  return (
    <section className="followup">
      <div className="section-head">
        <h2>Ask a follow-up</h2>
        <span className="section-note">
          The panelists you pick answer it{settings.discussRounds > 0 ? (settings.discussStyle === 'debate' ? ' and debate their answers' : ' and discuss their answers') : ''}, then the administrator sums up again.
        </span>
      </div>
      <div className="composer-card">
        <textarea
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Ask the panel a follow-up…"
          spellCheck
        />
        <div className="composer-row panel-row">
          <span className="row-label">Ask</span>
          <div className="agent-chips">
            {plans.map((plan) => {
              const { seatId, seat, planned } = plan
              const info = seatInfo(run, seatId)
              const ok = installed(seatId)
              const on = asking.includes(seatId)
              // Seats that will run alike are numbered, as their panes will be.
              const alike = plans.filter((other) => other.runs === plan.runs)
              const twin = alike.length > 1 ? `#${alike.indexOf(plan) + 1}` : null
              return (
                <button
                  key={seatId}
                  className={`agent-chip ${on ? 'on' : ''} ${ok ? '' : 'unavailable'}`}
                  style={{ '--agent': info.color } as CSSProperties}
                  disabled={!ok}
                  aria-pressed={on}
                  title={
                    !ok
                      ? `${info.name} isn't installed any more`
                      : `${on ? `${info.full} answers the follow-up. Click to leave it out.` : `${info.full} sits this one out. Click to ask it too.`}${planned ? `\n${plannedNote(agents, settings, seat, planned)}` : ''}`
                  }
                  onClick={() => toggle(seatId)}
                >
                  <span className="agent-dot" />
                  {info.name}
                  {/* What the follow-up will run, with the seat's own struck through where the settings decide it. */}
                  <SeatDetail
                    model={shortModel(seat.model)}
                    effort={seat.effort}
                    planned={planned && { model: shortModel(planned.model), effort: planned.effort }}
                    low={settings.quickTest || settings.allEffort === 'low'}
                  />
                  {twin && <span className="seat-detail">{twin}</span>}
                </button>
              )
            })}
          </div>
        </div>
        <div className="composer-row">
          <span className="row-label">Options</span>
          <button
            className={`toggle-chip ${hearAll ? 'on' : ''}`}
            aria-pressed={hearAll}
            onClick={() => onSettingsChange({ ...settings, hearEachOther: !hearAll })}
            title={
              hearAll
                ? "The panelists hear each other: each is given the earlier questions and every panelist's answers to them, under the letters the administrator sees, so it can answer the others. Click to give each only its own answers."
                : 'Each panelist hears only itself: it is given the earlier questions and its own answers to them, and none of the others’, so its answer stays its own. Click to let them hear each other.'
            }
          >
            {hearAll ? <Ear size={14} /> : <EarOff size={14} />}
            {hearAll ? 'Panelists hear each other' : 'Each hears only itself'}
          </button>
          <DiscussChip settings={settings} onSettingsChange={onSettingsChange} />
          <EffortChip settings={settings} onSettingsChange={onSettingsChange} />
          <QuickChip settings={settings} onSettingsChange={onSettingsChange} />
          <span className="followup-chair" title="The administrator of the last round chairs the follow-up: it reads the new answers without knowing which model wrote which, and sums them up">
            <ClipboardList size={13} />
            {chair} sums up
          </span>
          <span className="spacer" />
          <button className="send" disabled={!canSend} onClick={() => void submit()} title="Ask the follow-up (↩)">
            {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={17} strokeWidth={2.5} />}
          </button>
        </div>
      </div>
      {error && <div className="error-box">{error}</div>}
    </section>
  )
}
