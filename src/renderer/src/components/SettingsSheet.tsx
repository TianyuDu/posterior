import { useEffect, useState, type CSSProperties } from 'react'
import { Check, Copy, FolderOpen, X } from 'lucide-react'
import type { AgentAccessStatus, AgentId, AgentInfo, AgentSettings, Settings } from '../../../shared/types'
import { AGENT_META, api, errorMessage } from '../lib'

interface Props {
  settings: Settings
  agents: AgentInfo[]
  onClose(): void
  onSaved(settings: Settings, agents: AgentInfo[]): void
}

export function SettingsSheet({ settings, agents, onClose, onSaved }: Props) {
  const [draft, setDraft] = useState<Settings>(settings)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [access, setAccess] = useState<AgentAccessStatus | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    api.agentStatus().then(setAccess, () => setAccess(null))
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const setAgent = (id: AgentId, patch: Partial<AgentSettings>) =>
    setDraft((d) => ({ ...d, agents: { ...d.agents, [id]: { ...d.agents[id], ...patch } } }))

  const chooseReportsFolder = async () => {
    setError(null)
    try {
      const chosen = await api.chooseReportsFolder(draft.reportsFolder || undefined)
      if (chosen) setDraft((d) => ({ ...d, reportsFolder: chosen }))
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const showReportsFolder = () => {
    setError(null)
    api.revealReports(undefined, undefined, draft.reportsFolder || undefined).catch((err) => setError(errorMessage(err)))
  }

  const copyCommand = async () => {
    if (!access) return
    setError(null)
    try {
      await navigator.clipboard.writeText(access.command)
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const save = async () => {
    setSaving(true)
    setError(null)
    try {
      const saved = await api.saveSettings(draft)
      const detected = await api.detectAgents()
      onSaved(saved, detected)
    } catch (err) {
      setError(errorMessage(err))
      setSaving(false)
    }
  }

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="Settings">
        <header className="sheet-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} title="Close (Esc)">
            <X size={16} />
          </button>
        </header>

        <div className="sheet-body">
          <h3 className="section-title">Run agents</h3>
          <div className="run-mode">
            <label className={`run-mode-option ${draft.runMode === 'terminal' ? 'on' : ''}`}>
              <input
                type="radio"
                name="runMode"
                checked={draft.runMode === 'terminal'}
                onChange={() => setDraft((d) => ({ ...d, runMode: 'terminal' }))}
              />
              <span>
                <span className="option-title">
                  <strong>In terminals</strong>
                  <span className="tag">recommended</span>
                </span>
                <span className="muted small">
                  Each CLI runs interactively in its own terminal in the window, the way you would use it yourself. You can
                  watch it, answer its prompts and keep chatting. Answers are read from the CLIs&rsquo; own session files.
                  Needed for Kimi Code, whose subscription is for interactive use only.
                </span>
              </span>
            </label>
            <label className={`run-mode-option ${draft.runMode === 'headless' ? 'on' : ''}`}>
              <input
                type="radio"
                name="runMode"
                checked={draft.runMode === 'headless'}
                onChange={() => setDraft((d) => ({ ...d, runMode: 'headless' }))}
              />
              <span>
                <strong>In the background</strong>
                <span className="muted small">
                  Each CLI runs in its non-interactive print mode (<code>claude -p</code>, <code>codex exec</code>,{' '}
                  <code>kimi -p</code>) with every tool off. Faster and fully automatic, but check each provider&rsquo;s terms
                  for automated use.
                </span>
              </span>
            </label>
          </div>

          <h3 className="section-title">Agents</h3>
          <p className="muted small">
            Each agent is the official CLI, signed in with your own account. Sign in once in a terminal (for example run{' '}
            <code>claude</code> or <code>codex login</code>) and Posterior reuses that login.
          </p>
          <div className="agent-settings">
            {agents.map((agent) => {
              const s = draft.agents[agent.id]
              return (
                <div
                  key={agent.id}
                  className="agent-setting"
                  style={{ '--agent': AGENT_META[agent.id].color } as CSSProperties}
                >
                  <div className="agent-setting-head">
                    <span className="agent-dot" />
                    <strong>{agent.name}</strong>
                    <span className="muted small">{agent.vendor}</span>
                    {!agent.verified && <span className="beta">beta</span>}
                    <span className="spacer" />
                    <span className={`small ${agent.installed ? 'ok' : 'muted'}`}>
                      {agent.installed ? `${agent.version ?? 'installed'} · ${agent.path}` : 'Not installed'}
                    </span>
                  </div>
                  {agent.note && <p className="muted small note">{agent.note}</p>}
                  <div className="agent-setting-grid">
                    <label className="check-inline">
                      <input
                        type="checkbox"
                        checked={s.enabled}
                        onChange={(e) => setAgent(agent.id, { enabled: e.target.checked })}
                      />
                      On the panel by default
                    </label>
                    <label>
                      <span>Model</span>
                      <input
                        value={s.model}
                        placeholder="CLI default"
                        onChange={(e) => setAgent(agent.id, { model: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Command path</span>
                      <input
                        value={s.binPath}
                        placeholder={agent.bin}
                        onChange={(e) => setAgent(agent.id, { binPath: e.target.value })}
                      />
                    </label>
                    <label>
                      <span>Extra arguments</span>
                      <input
                        value={s.extraArgs}
                        placeholder="none"
                        onChange={(e) => setAgent(agent.id, { extraArgs: e.target.value })}
                      />
                    </label>
                  </div>
                </div>
              )
            })}
          </div>

          <h3 className="section-title">Panel</h3>
          <div className="panel-settings">
            <label>
              <span>Default administrator</span>
              <select
                value={draft.adminAgent}
                onChange={(e) => setDraft((d) => ({ ...d, adminAgent: e.target.value as AgentId }))}
              >
                {agents.map((a) => (
                  <option key={a.id} value={a.id} disabled={!a.installed}>
                    {a.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>Time limit per agent (minutes)</span>
              <input
                type="number"
                min={1}
                max={120}
                value={draft.timeoutMinutes}
                onChange={(e) => setDraft((d) => ({ ...d, timeoutMinutes: Number(e.target.value) }))}
              />
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.research}
                onChange={(e) => setDraft((d) => ({ ...d, research: e.target.checked }))}
              />
              Start new panels in research mode (web search)
            </label>
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.askForRanking}
                onChange={(e) => setDraft((d) => ({ ...d, askForRanking: e.target.checked }))}
              />
              Ask agents for a ranked list (gives the matrix its ranks)
            </label>
          </div>

          <h3 className="section-title">Reports</h3>
          <p className="muted small">
            With reports on, each agent is asked for a detailed report in place of a short answer, and Posterior saves
            each one as a Markdown file: a folder per panel, a file per agent. The agents themselves write no files.
            Deleting a panel leaves its reports where they are.
          </p>
          <div className="reports-settings">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.reports}
                onChange={(e) => setDraft((d) => ({ ...d, reports: e.target.checked }))}
              />
              Start new panels with reports on
            </label>
            <div className="reports-folder">
              <span className="field-label">Reports folder</span>
              <div className="reports-folder-row">
                <input
                  readOnly
                  value={draft.reportsFolder}
                  placeholder="In Posterior's own data folder"
                  title={draft.reportsFolder || "The reports folder inside Posterior's data folder"}
                />
                <button className="btn small" onClick={() => void chooseReportsFolder()}>
                  Choose…
                </button>
                {draft.reportsFolder && (
                  <button
                    className="btn small ghost"
                    title="Save reports in Posterior's own data folder again"
                    onClick={() => setDraft((d) => ({ ...d, reportsFolder: '' }))}
                  >
                    Reset
                  </button>
                )}
                <button className="btn small ghost" title="Show the reports folder in Finder" onClick={showReportsFolder}>
                  <FolderOpen size={13} /> Show
                </button>
              </div>
            </div>
          </div>

          <h3 className="section-title">Updates</h3>
          <p className="muted small">
            Posterior can tell you when a newer version is out. It asks GitHub for the list of releases and sends
            nothing about you or your panels. It doesn&rsquo;t install anything: the notice opens the release&rsquo;s page,
            where the download is. <strong>Posterior → Check for Updates…</strong> looks at any time.
          </p>
          <div className="reports-settings">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.checkForUpdates}
                onChange={(e) => setDraft((d) => ({ ...d, checkForUpdates: e.target.checked }))}
              />
              Look for newer versions automatically
            </label>
          </div>

          <h3 className="section-title">Agent access</h3>
          <p className="muted small">
            Let Claude Code, or another agent that speaks MCP, ask panels for you: it can start a panel, wait for it, read
            its report and ask follow-ups. With Claude Code&rsquo;s Remote Control you can then ask a panel from your phone.
            A panel an agent starts runs in the background without Kimi (its plan is for interactive use), one at a time,
            and is marked in the sidebar. Agents can read every saved panel but stop or follow up only on their own, and
            they can&rsquo;t type into a terminal or change settings. Each panel spends your plan limits, so the day&rsquo;s
            panels are capped.
          </p>
          <div className="reports-settings">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.agentAccess}
                onChange={(e) => setDraft((d) => ({ ...d, agentAccess: e.target.checked }))}
              />
              Let agents ask panels
            </label>
            <div className="panel-settings">
              <label>
                <span>Panels and follow-ups agents may start a day</span>
                <input
                  type="number"
                  min={1}
                  max={100}
                  value={draft.agentDailyLimit}
                  onChange={(e) => setDraft((d) => ({ ...d, agentDailyLimit: Number(e.target.value) }))}
                />
              </label>
            </div>
            {access && (
              <div className="reports-folder">
                <span className="field-label">To connect Claude Code, run this once in a terminal</span>
                <div className="reports-folder-row">
                  <input readOnly className="mono" value={access.command} title={access.command} onFocus={(e) => e.currentTarget.select()} />
                  <button className="btn small" onClick={() => void copyCommand()}>
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <span className="muted small">
                  {draft.agentAccess !== access.enabled
                    ? 'Save to apply.'
                    : access.error
                      ? `Agent access couldn't start: ${access.error}`
                      : access.listening
                        ? `On: agents can connect while Posterior is open. ${access.usedToday} of ${access.limit} used today.`
                        : 'Off.'}
                </span>
              </div>
            )}
          </div>

          <h3 className="section-title">Developer</h3>
          <p className="muted small">
            For trying out Posterior itself. With low effort on, every model, the administrator included, runs at its
            lowest thinking effort (low, where the model offers it), whatever its seat says, so a panel answers
            quickly. It holds for follow-ups and for running the administrator again. The answers are shallower, so turn
            it off for real questions. Each model&rsquo;s chip shows the effort it ran with. The <strong>Low effort</strong>{' '}
            chip in the question box and the follow-up box switches it too: it is always there when Posterior runs from
            source, and in the download it shows while low effort is on.
          </p>
          <div className="reports-settings">
            <label className="check-inline">
              <input
                type="checkbox"
                checked={draft.developerMode}
                onChange={(e) => setDraft((d) => ({ ...d, developerMode: e.target.checked }))}
              />
              Low effort: run every model at its lowest effort
            </label>
          </div>
          {error && <div className="error-box">{error}</div>}
        </div>

        <footer className="sheet-foot">
          <button className="btn ghost small" onClick={() => void api.revealRunsFolder()}>
            <FolderOpen size={13} /> Show runs folder
          </button>
          <span className="spacer" />
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn primary" disabled={saving} onClick={() => void save()}>
            Save
          </button>
        </footer>
      </div>
    </div>
  )
}
