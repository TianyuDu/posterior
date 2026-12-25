import { Fragment, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Check, ChevronDown, ChevronRight, CircleStop, Copy, Hand, SquareTerminal } from 'lucide-react'
import { hasAnswer, runStatus, stageKind, stagesOf, stageView, turnsHeld, type AgentRun, type Run } from '../../../shared/types'
import {
  ALL,
  debateOf,
  decidingReply,
  noReplyWhy,
  numbered,
  pointState,
  repliedTo,
  stateName,
  turnAtWork,
  withVerdict,
  type DebateMessage,
  type DebatePoint,
  type DebateRead
} from '../../../shared/debate'
import { answerPreview, passed, roundEndNote, splitClosing, splitReply, stageTitle, stoppedNote, wordCount } from '../../../shared/discussion'
import { api, deanonymize, elapsed, errorMessage, seatInfo, shortSeatName } from '../lib'
import { paneId } from './AgentPane'
import { adminId } from './AdminPanel'
import { ArrowSample, DebateGraph } from './DebateGraph'
import { Markdown } from './Markdown'

/** "14:03" in local time. */
function clock(at: number): string {
  const d = new Date(at)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const isLive = (agent: AgentRun | undefined) => agent?.status === 'running' || agent?.status === 'queued'

/** The order a stage's messages appear in, as in a chat: as they came in, those still coming last. */
function inOrder(stage: Run): string[] {
  const panel = stage.panel.filter((id) => stage.agents[id])
  const came = panel.filter((id) => !isLive(stage.agents[id]))
  came.sort((a, b) => (stage.agents[a]!.endedAt ?? Infinity) - (stage.agents[b]!.endedAt ?? Infinity))
  return [...came, ...panel.filter((id) => isLive(stage.agents[id]))]
}

/**
 * The whole conversation as one text to copy: each message under its model's name, word for word. In
 * a debate each point has its number before it, as the panelists read it (#148): the replies cite
 * the points by those numbers, and the app is what gives them.
 */
function transcript(run: Run, debate: DebateRead | null): string {
  const stages = stagesOf(run)
  const letter = new Map(Object.entries(run.labels).map(([label, seatId]) => [seatId, label]))
  const parts: string[] = []
  stages.forEach((_, turn) => {
    const stage = stageView(run, turn)
    const said = inOrder(stage).filter((id) => stage.agents[id]?.status === 'done' && stage.agents[id]!.text.trim())
    if (said.length === 0) return
    parts.push(`# ${stageTitle(run, turn)}`)
    for (const id of said) {
      const message = stageKind(run, turn) === 'turn' ? messageOf(debate, turn, letter.get(id)) : undefined
      // In a debate the points are numbered after their authors' letters, so each message says whose letter is whose.
      const by = run.discussStyle === 'debate' && letter.has(id) ? ` (Panelist ${letter.get(id)})` : ''
      parts.push(`${seatInfo(stage, id).full}${by} says:\n\n${message ? numbered(message) : stage.agents[id]!.text.trim()}`)
    }
  })
  return parts.join('\n\n')
}

/** A panelist's message in a turn of the debate, as the app reads it. */
function messageOf(debate: DebateRead | null, turn: number, label: string | undefined): DebateMessage | undefined {
  return debate?.turns[turn - 1]?.find((message) => message.label === label)
}

/** Where a point is shown in the conversation, and a reply to one: the ids of their elements. */
const pointElement = (round: number, pointId: string): string => `debate-point-${round}-${pointId}`
const replyElement = (round: number, turn: number, label: string, part: number): string => `debate-reply-${round}-${turn}-${label}-${part}`

interface Props {
  /** The run as this round sees it (roundView). */
  run: Run
  round: number
  now: number
  /** Go to the panes, and to one of them (its element id), to answer a prompt in its terminal or stop it. */
  onShowPanes(elementId?: string): void
}

/** A message of a debate for reading: the panelist a point is addressed to stands out, as a mention does in a chat. */
function withMentions(text: string): string {
  return text.replace(/^([ \t>]*)@\s*(Panelist [A-Z])\b\s*[:,]?/gm, '$1**@$2:**')
}

/** What the line over a stage says of how its panelists wrote. */
function stageNote(run: Run, turn: number): string {
  const kind = stageKind(run, turn)
  if (kind === 'opening') return 'each on its own'
  if (kind === 'closing') return 'each gave its final answer, unseen by the others'
  if (kind === 'turn') return turn === 1 ? "each read the others' answers and put its points to them" : `each read the debate up to turn ${turn - 1} and replied`
  return turn === 1 ? "each read the others' answers" : `each read the others' replies in round ${turn - 1}`
}

/**
 * A round with a discussion as a group chat (#133): the opening answers and each round's replies as
 * messages, in the order they came in, each under its model, letter and time. A reply shows its
 * response to the others in full, with "Panelist B" named by its model, and its revised answer folded
 * away; an opening answer shows its start. Those still answering show as typing. A debate (#146)
 * reads the same way: its messages in full, a pass as one quiet line, and each closing statement with
 * what changed and what is still disputed in full and its final answer folded away. A message of a
 * debate is shown in its parts (#148): each point under its number and the panelist it was put to,
 * with what came of it, and each reply under the point it answers; over them all, the graph of who
 * addressed whom.
 */
export function DiscussionChat({ run, round, now, onShowPanes }: Props) {
  const stages = stagesOf(run)
  const held = turnsHeld(run)
  const asked = Math.max(held, run.discuss ?? 0)
  const debate = run.discussStyle === 'debate'
  // A debate that has come to its closing statements takes no more turns.
  const closing = stages.length - 1 > held
  const endNote = roundEndNote(run)
  const live = runStatus(run) === 'running'
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const labelOf = new Map(Object.entries(run.labels).map(([label, seatId]) => [seatId, label]))
  // The debate as the app reads it: its points by number, and each message in its parts.
  const read = useMemo(() => (debate ? debateOf(run) : null), [debate, run])
  const thread = useMemo(
    () =>
      read
        ? {
            debate: read,
            points: new Map(read.points.map((point) => [point.id, point])),
            live: turnAtWork(run),
            panelists: run.panel.filter((id) => hasAnswer(run.agents[id])).length
          }
        : null,
    [read, run]
  )
  // The point or reply just jumped to, which stands out for a moment once the scroll has brought it into view.
  const [shown, setShown] = useState<string | null>(null)
  const arrival = useRef<{ watch?: IntersectionObserver; timer?: ReturnType<typeof setTimeout> }>({})
  const settle = () => {
    arrival.current.watch?.disconnect()
    clearTimeout(arrival.current.timer)
  }
  useEffect(() => settle, [])
  const jump = (elementId: string) => {
    const element = document.getElementById(elementId)
    if (!element) return
    settle()
    setShown(null)
    element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    // A long way takes the scroll a while, so the moment starts when the point is there to see, not at the click.
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return
      watch.disconnect()
      setShown(elementId)
      arrival.current.timer = setTimeout(() => setShown((current) => (current === elementId ? null : current)), 2000)
    })
    watch.observe(element)
    arrival.current.watch = watch
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(transcript(run, read))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const admin = run.admin
  const adminLive = isLive(admin ?? undefined)

  return (
    <section className="chat" aria-label={debate ? "The panel's debate" : "The panel's discussion"}>
      <div className="chat-head">
        <span className="section-note">
          {debate
            ? held === 0
              ? live
                ? `The panelists answer first; then they debate for up to ${asked} turn${asked === 1 ? '' : 's'}.`
                : 'The panelists answered; there was no debate.'
              : `${held} turn${held === 1 ? '' : 's'} of debate${closing ? ', then the closing statements' : asked > held && live ? ` so far, of up to ${asked}` : ''}`
            : held === 0
              ? live
                ? `The panelists answer first; then they discuss for up to ${asked} round${asked === 1 ? '' : 's'}.`
                : 'The panelists answered; there was no discussion.'
              : `${held} round${held === 1 ? '' : 's'} of discussion${asked > held && live ? ` so far, of up to ${asked}` : ''}`}
        </span>
        <span className="spacer" />
        <button
          className="btn ghost small"
          title={`The whole conversation as one text: each message under its model's name, word for word${debate ? ', each point of the debate with its number' : ''}`}
          onClick={() => void copy()}
        >
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy conversation'}
        </button>
      </div>
      {error && <div className="error-box">{error}</div>}
      {thread && held > 0 && <DebateGraph run={run} debate={thread.debate} live={thread.live} onJump={(pointId) => jump(pointElement(round, pointId))} />}

      {stages.map((_, turn) => {
        const stage = stageView(run, turn)
        return (
          <Fragment key={turn}>
            <div className="chat-divider" role="separator">
              <span className="chat-divider-name">{stageTitle(run, turn)}</span>
              <span className="chat-divider-note">{stageNote(run, turn)}</span>
            </div>
            {inOrder(stage).map((seatId) => (
              <ChatMessage
                key={seatId}
                run={stage}
                fullRun={run}
                round={round}
                turn={turn}
                seatId={seatId}
                label={labelOf.get(seatId)}
                now={now}
                onShowPanes={onShowPanes}
                thread={thread}
                shown={shown}
                onJump={jump}
              />
            ))}
          </Fragment>
        )
      })}

      {endNote && <p className="chat-system">{endNote}</p>}
      {admin && (
        <p className="chat-system">
          {adminLive ? `The administrator is summing up the ${debate ? 'debate' : 'discussion'}. ` : admin.report ? `The administrator summed up the ${debate ? 'debate' : 'discussion'}. ` : ''}
          <button className="chat-link" onClick={() => document.getElementById(adminId(round))?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>
            {admin.report ? 'Read the summary' : 'Go to the administrator'}
          </button>
        </p>
      )}
    </section>
  )
}

interface MessageProps {
  /** The run as this message's stage sees it (stageView). */
  run: Run
  /** The run as its round sees it, for naming panelists in the text. */
  fullRun: Run
  round: number
  turn: number
  seatId: string
  label: string | undefined
  now: number
  onShowPanes(elementId?: string): void
  /** In a debate: its points by number, and whether a turn is being written. */
  thread: Thread | null
  /** The element just jumped to. */
  shown: string | null
  /** Show a point or a reply, by its element's id. */
  onJump(elementId: string): void
}

/** A debate as the conversation needs it: read by the app, its points by number, whether a turn is being written, and how many panelists it has. */
interface Thread {
  debate: DebateRead
  points: Map<string, DebatePoint>
  live: boolean
  panelists: number
}

interface PartsProps {
  message: DebateMessage
  thread: Thread
  /** The run as its round sees it, for naming panelists. */
  run: Run
  round: number
  turn: number
  shown: string | null
  onJump(elementId: string): void
}

/**
 * A message of a debate in its parts (#148). A point stands under its number and the panelist it
 * was put to, with what came of it, which leads to the reply that says so; a reply stands under the
 * point it answers, which leads back to that point. What is neither reads as it was written.
 */
function DebateParts({ message, thread, run, round, turn, shown, onJump }: PartsProps) {
  const name = (text: string) => deanonymize(text, run)
  const who = (label: string) => (label === ALL ? 'the whole panel' : run.labels[label] ? shortSeatName(run, run.labels[label]) : `Panelist ${label}`)
  return (
    <>
      {message.segments.map((segment, part) => {
        if (segment.kind === 'point' && segment.id) {
          const point = thread.points.get(segment.id)
          const state = point ? pointState(point) : 'open'
          // No reply: said once none can come any more, or once the panelist wrote again without one.
          const why = point ? noReplyWhy(point, state, thread.live, who(point.to)) : ''
          const replied = point && point.to === ALL ? repliedTo(point) : 0
          const reply = point && decidingReply(point)
          // Where that reply is shown: the part of its author's message that answers this point.
          const at = reply ? (messageOf(thread.debate, reply.turn, reply.from)?.segments.findIndex((s) => s.kind === 'reply' && s.ids?.includes(segment.id!)) ?? -1) : -1
          const elementId = pointElement(round, segment.id)
          const tag = (
            <>
              <ArrowSample state={state} width={26} />
              {stateName(state, thread.live)}
              {/* No single reply decides a point put to all: say how many of the others replied. */}
              {replied > 0 ? ` (${replied} of ${thread.panelists - 1} replied)` : ''}
            </>
          )
          return (
            <div key={part} id={elementId} className={`chat-point ${shown === elementId ? 'shown' : ''}`}>
              <div className="chat-thread">
                <span className="thread-chip" title={`Point ${segment.id}, put to ${who(segment.to!)}`}>
                  <b>{segment.id}</b> → {who(segment.to!)}
                </span>
                {state === 'open' && thread.live ? null : reply && at >= 0 ? (
                  <button className="thread-state" title="Show the reply" onClick={() => onJump(replyElement(round, reply.turn, reply.from, at))}>
                    {tag}
                  </button>
                ) : (
                  <span className="thread-state" title={why || undefined}>
                    {tag}
                  </span>
                )}
              </div>
              <Markdown text={name(segment.body)} />
            </div>
          )
        }
        if (segment.kind === 'reply' && segment.id) {
          const elementId = replyElement(round, turn, message.label, part)
          return (
            <div key={part} id={elementId} className={`chat-point ${shown === elementId ? 'shown' : ''}`}>
              <div className="chat-thread">
                <button className="thread-chip" title={`Show point ${segment.id}`} onClick={() => onJump(pointElement(round, segment.id!))}>
                  Re <b>{(segment.ids ?? [segment.id]).join(', ')}</b>
                  {segment.to ? ` → ${who(segment.to)}` : ''}
                </button>
              </div>
              <Markdown text={name(withVerdict(segment.body))} />
            </div>
          )
        }
        return <Markdown key={part} text={name(segment.kind === 'text' ? segment.body : segment.raw.trim())} />
      })}
    </>
  )
}

/** One message: a panelist's opening answer, or its reply in a round of discussion; in a debate, its message in a turn, or its closing statement. */
function ChatMessage({ run, fullRun, round, turn, seatId, label, now, onShowPanes, thread, shown, onJump }: MessageProps) {
  const agent = run.agents[seatId]!
  const info = seatInfo(run, seatId)
  const [open, setOpen] = useState(false)
  const live = isLive(agent)
  const waits = !!agent.terminal?.alive && !!agent.attention
  const time = elapsed(agent.startedAt, agent.endedAt, now)
  const kind = stageKind(fullRun, turn)
  const parts = kind === 'round' && agent.text ? splitReply(agent.text) : null
  const statement = kind === 'closing' && agent.text ? splitClosing(agent.text) : null
  const changed = parts?.changed ?? statement?.changed ?? null
  const name = (text: string) => deanonymize(text, fullRun)

  let body
  if (waits) {
    body = (
      <div className="chat-wait">
        <Hand size={13} /> Waiting for you: {agent.attention}
        <button className="btn small" onClick={() => onShowPanes(paneId(seatId, round, turn))}>
          <SquareTerminal size={13} /> Show its terminal
        </button>
      </div>
    )
  } else if (agent.status === 'stopped' && !agent.text.trim()) {
    body = <p className="chat-quiet">{stoppedNote(kind)}</p>
  } else if (agent.status === 'error') {
    body = <p className="chat-quiet chat-failed">{agent.error ?? 'It failed.'}</p>
  } else if (live && !agent.text.trim()) {
    body = (
      <div className="chat-typing" aria-live="polite">
        <span className="chat-dots" aria-hidden>
          <span />
          <span />
          <span />
        </span>
        {agent.status === 'queued'
          ? 'waiting to start'
          : { opening: 'is answering', round: 'is replying', turn: 'is writing', closing: 'is writing its closing statement' }[kind]}
        {time && <span className="chat-time">{time}</span>}
      </div>
    )
  } else if (parts) {
    body = (
      <>
        <Markdown text={name(parts.response || '(It wrote nothing to the others.)')} className={live ? 'streaming' : undefined} />
        {parts.revised && (
          <>
            <button className="chat-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              Revised answer <span className="chat-more-note">{wordCount(parts.revised)}</span>
            </button>
            {open && (
              <div className="chat-revised">
                <Markdown text={name(parts.revised)} />
              </div>
            )}
          </>
        )}
      </>
    )
  } else if (kind === 'turn') {
    // A message of a debate is short and is read whole; one with nothing to add is a quiet line.
    // Once written, it is shown in its parts: its points and its replies.
    const message = thread ? messageOf(thread.debate, turn, label) : undefined
    body =
      passed(agent.text) && !live ? (
        <p className="chat-quiet">Nothing to add.</p>
      ) : message && thread ? (
        <DebateParts message={message} thread={thread} run={fullRun} round={round} turn={turn} shown={shown} onJump={onJump} />
      ) : (
        <Markdown text={name(withMentions(agent.text))} className={live ? 'streaming' : undefined} />
      )
  } else if (statement) {
    const listed = statement.changes !== null || statement.disputed !== null
    body = (
      <>
        {statement.changes !== null && (
          <div className="chat-part">
            <h5>What changed</h5>
            <Markdown text={name(statement.changes || 'Nothing changed.')} />
          </div>
        )}
        {statement.disputed !== null && (
          <div className="chat-part">
            <h5>Still disputed</h5>
            <Markdown text={name(statement.disputed || 'Nothing.')} />
          </div>
        )}
        {listed ? (
          <>
            <button className="chat-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
              {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              Final answer <span className="chat-more-note">{wordCount(statement.final)}</span>
            </button>
            {open && (
              <div className="chat-revised">
                <Markdown text={name(statement.final)} />
              </div>
            )}
          </>
        ) : (
          <Markdown text={name(statement.final)} className={live ? 'streaming' : undefined} />
        )}
      </>
    )
  } else {
    const { preview, more } = answerPreview(agent.text)
    body = (
      <>
        <Markdown text={name(open || !more ? agent.text : preview)} className={live ? 'streaming' : undefined} />
        {more && (
          <button className="chat-more" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
            {open ? 'Show less' : 'Show the whole answer'} <span className="chat-more-note">{wordCount(agent.text)}</span>
          </button>
        )}
      </>
    )
  }

  return (
    <article className={`chat-message ${live ? 'live' : ''}`} style={{ '--agent': info.color } as CSSProperties}>
      <span className="chat-avatar" aria-hidden title={label ? `Panelist ${label}` : undefined}>
        {label ?? '·'}
      </span>
      <div className="chat-main">
        <header className="chat-meta">
          <span className="chat-name">{info.name}</span>
          {info.detail && <span className="chat-detail">{info.detail}</span>}
          {label && <span className="chat-label">Panelist {label}</span>}
          {agent.endedAt && !live && <span className="chat-time" title={`Took ${time}`}>{clock(agent.endedAt)}</span>}
          {changed != null && !live && <span className={`pane-tag ${changed ? 'changed' : ''}`}>{changed ? 'Changed its answer' : 'Kept its answer'}</span>}
          {live && agent.terminal?.alive !== false && (
            <button
              className="icon-btn chat-stop"
              title={{ opening: 'Stop this agent', round: 'Stop this reply', turn: 'Stop this message', closing: 'Stop this closing statement' }[kind]}
              onClick={() => void api.stopAgent(fullRun.id, seatId, round, turn)}
            >
              <CircleStop size={14} />
            </button>
          )}
        </header>
        <div className="chat-body">{body}</div>
      </div>
    </article>
  )
}
