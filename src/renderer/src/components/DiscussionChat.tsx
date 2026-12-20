import { Fragment, useState, type CSSProperties } from 'react'
import { Check, ChevronDown, ChevronRight, CircleStop, Copy, Hand, SquareTerminal } from 'lucide-react'
import { runStatus, stagesOf, stageView, type AgentRun, type Run } from '../../../shared/types'
import { answerPreview, discussionEndNote, splitReply, wordCount } from '../../../shared/discussion'
import { api, deanonymize, elapsed, errorMessage, seatInfo } from '../lib'
import { paneId } from './AgentPane'
import { adminId } from './AdminPanel'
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

/** The whole conversation as one text to copy: each message under its model's name, word for word. */
function transcript(run: Run): string {
  const stages = stagesOf(run)
  const asked = Math.max(stages.length - 1, run.discuss ?? 0)
  const parts: string[] = []
  stages.forEach((_, turn) => {
    const stage = stageView(run, turn)
    const said = inOrder(stage).filter((id) => stage.agents[id]?.status === 'done' && stage.agents[id]!.text.trim())
    if (said.length === 0) return
    parts.push(turn === 0 ? '# Opening answers' : `# Round ${turn} of ${asked}`)
    for (const id of said) parts.push(`${seatInfo(stage, id).full} says:\n\n${stage.agents[id]!.text.trim()}`)
  })
  return parts.join('\n\n')
}

interface Props {
  /** The run as this round sees it (roundView). */
  run: Run
  round: number
  now: number
  /** Go to the panes, and to one of them (its element id), to answer a prompt in its terminal or stop it. */
  onShowPanes(elementId?: string): void
}

/**
 * A round with a discussion as a group chat (#133): the opening answers and each round's replies as
 * messages, in the order they came in, each under its model, letter and time. A reply shows its
 * response to the others in full, with "Panelist B" named by its model, and its revised answer folded
 * away; an opening answer shows its start. Those still answering show as typing.
 */
export function DiscussionChat({ run, round, now, onShowPanes }: Props) {
  const stages = stagesOf(run)
  const held = stages.length - 1
  const asked = Math.max(held, run.discuss ?? 0)
  const live = runStatus(run) === 'running'
  const [copied, setCopied] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const labelOf = new Map(Object.entries(run.labels).map(([label, seatId]) => [seatId, label]))
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(transcript(run))
      setCopied(true)
      setTimeout(() => setCopied(false), 1600)
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const admin = run.admin
  const adminLive = isLive(admin ?? undefined)

  return (
    <section className="chat" aria-label="The panel's discussion">
      <div className="chat-head">
        <span className="section-note">
          {held === 0
            ? live
              ? `The panelists answer first; then they discuss for up to ${asked} round${asked === 1 ? '' : 's'}.`
              : 'The panelists answered; there was no discussion.'
            : `${held} round${held === 1 ? '' : 's'} of discussion${asked > held && live ? ` so far, of up to ${asked}` : ''}`}
        </span>
        <span className="spacer" />
        <button className="btn ghost small" title="The whole conversation as one text: each message under its model's name, word for word" onClick={() => void copy()}>
          {copied ? <Check size={13} /> : <Copy size={13} />}
          {copied ? 'Copied' : 'Copy conversation'}
        </button>
      </div>
      {error && <div className="error-box">{error}</div>}

      {stages.map((_, turn) => {
        const stage = stageView(run, turn)
        return (
          <Fragment key={turn}>
            <div className="chat-divider" role="separator">
              <span className="chat-divider-name">{turn === 0 ? 'Opening answers' : `Round ${turn} of ${asked}`}</span>
              <span className="chat-divider-note">
                {turn === 0 ? 'each on its own' : turn === 1 ? "each read the others' answers" : `each read the others' replies in round ${turn - 1}`}
              </span>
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
              />
            ))}
          </Fragment>
        )
      })}

      {run.discussionEnd && <p className="chat-system">{discussionEndNote(run.discussionEnd, held)}</p>}
      {admin && (
        <p className="chat-system">
          {adminLive ? 'The administrator is summing up the discussion. ' : admin.report ? 'The administrator summed up the discussion. ' : ''}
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
}

/** One message: a panelist's opening answer, or its reply in a round of discussion. */
function ChatMessage({ run, fullRun, round, turn, seatId, label, now, onShowPanes }: MessageProps) {
  const agent = run.agents[seatId]!
  const info = seatInfo(run, seatId)
  const [open, setOpen] = useState(false)
  const live = isLive(agent)
  const waits = !!agent.terminal?.alive && !!agent.attention
  const time = elapsed(agent.startedAt, agent.endedAt, now)
  const parts = turn > 0 && agent.text ? splitReply(agent.text) : null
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
    body = <p className="chat-quiet">{turn > 0 ? 'Stopped before it replied; its answer from before stands.' : 'Stopped before it answered.'}</p>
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
        {agent.status === 'queued' ? 'waiting to start' : turn > 0 ? 'is replying' : 'is answering'}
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
          {parts?.changed != null && !live && (
            <span className={`pane-tag ${parts.changed ? 'changed' : ''}`}>{parts.changed ? 'Changed its answer' : 'Kept its answer'}</span>
          )}
          {live && agent.terminal?.alive !== false && (
            <button
              className="icon-btn chat-stop"
              title={turn > 0 ? 'Stop this reply' : 'Stop this agent'}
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
