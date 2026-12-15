import { useEffect, useMemo, useState } from 'react'
import { Brain, Check, ChevronsDownUp, ChevronsUpDown, Copy, FileText, FolderOpen, Globe, Hand, Paperclip, SquareTerminal, X } from 'lucide-react'
import { runStatus, type AgentInfo, type Run } from '../../../shared/types'
import { answersText } from '../../../shared/answers'
import { totalUsage } from '../../../shared/usage'
import { api, errorMessage, fileSize, seatInfo, timeAgo, useNow } from '../lib'
import { AdminPanel } from './AdminPanel'
import { AgentPane } from './AgentPane'
import { usageDetails, usageLabel } from './Usage'

export function RunView({ run, agents }: { run: Run; agents: AgentInfo[] }) {
  const live = runStatus(run) === 'running'
  const now = useNow(live)
  const terminalMode = run.mode === 'terminal'
  const labelOf = new Map<string, string>()
  for (const [label, seatId] of Object.entries(run.labels)) labelOf.set(seatId, label)
  const openTerminals = terminalMode
    ? [...run.panel.map((id) => run.agents[id]), run.admin].filter((a) => a?.terminal?.alive).length
    : 0

  // Panes fold away once the panel has finished, so the summary comes first. A pane you
  // opened or closed yourself stays that way, and one that waits for you is always open.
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
  const attached = run.files ?? []
  const showAttached = () => {
    setReportsError(null)
    api.revealAttachments(run.id).catch((err) => setReportsError(errorMessage(err)))
  }
  const waitsForYou = (seatId: string) => !!run.agents[seatId]?.terminal?.alive && !!run.agents[seatId]?.attention
  const isCollapsed = (seatId: string) =>
    !waitsForYou(seatId) && (manual[seatId] ?? (!live && run.agents[seatId]?.status === 'done'))
  const allCollapsed = run.panel.every(isCollapsed)
  const setAll = (collapsed: boolean) => setManual(Object.fromEntries(run.panel.map((id) => [id, collapsed])))
  const waiting = [
    ...run.panel.filter(waitsForYou).map((id) => ({ key: id, name: seatInfo(run, id).full, what: run.agents[id]!.attention! })),
    ...(run.admin?.terminal?.alive && run.admin.attention
      ? [{ key: 'admin', name: 'The administrator', what: run.admin.attention }]
      : [])
  ]
  const showPane = (key: string) =>
    document.querySelector(key === 'admin' ? '.admin' : `#pane-${CSS.escape(key)}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })

  // The question is the page's headline; a long prompt is set smaller.
  const questionLength = run.question.trim().length
  const questionSize = questionLength > 420 ? 'long' : questionLength > 150 ? 'medium' : ''
  const answered = run.panel.filter((id) => run.agents[id]?.status === 'done').length
  // Whether a panelist has yet to answer (the administrator may still be working after the last one).
  const toCome = run.panel.some((id) => ['queued', 'running'].includes(run.agents[id]?.status ?? ''))
  // What the panel's agents used together. The administrator's tokens are on its own header.
  const panelUsage = totalUsage(...run.panel.map((id) => run.agents[id]?.usage))

  return (
    <div className="run-view">
      <header className="run-head">
        <h1 className={`question-text ${questionSize}`}>{run.question}</h1>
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
          <span className="meta-chip">{timeAgo(run.createdAt, Date.now())}</span>
        </div>
      </header>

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

      <div className="section-head">
        <h2>Panel</h2>
        <span className="section-note">
          {answered} of {run.panel.length} answered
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
            title="Every answer as one text to copy and paste: each under its model's name, word for word"
            onClick={() => setShowAnswers((v) => !v)}
          >
            <Copy size={13} />
            Copy answers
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
              {answered === 1 ? 'The answer' : answered === 2 ? 'Both answers' : `All ${answered} answers`}, word for word, under {answered === 1 ? "its model's name" : "each model's name"}.
              {live && toCome && ' Answers still to come are added as they arrive.'}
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
            seatId={seatId}
            label={labelOf.get(seatId)}
            now={now}
            collapsed={isCollapsed(seatId)}
            onToggle={() => setManual((m) => ({ ...m, [seatId]: !isCollapsed(seatId) }))}
          />
        ))}
      </div>

      <AdminPanel run={run} agents={agents} now={now} />
    </div>
  )
}
