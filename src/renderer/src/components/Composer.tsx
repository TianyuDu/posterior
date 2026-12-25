import { useEffect, useRef, useState, type ClipboardEvent, type CSSProperties, type DragEvent, type KeyboardEvent } from 'react'
import { ArrowUp, Brain, ChevronDown, ClipboardList, FileText, FolderOpen, Globe, Layers, LoaderCircle, Paperclip, Plus, SquareTerminal, TriangleAlert, X } from 'lucide-react'
import { ATTACH_MAX_FILES, type AgentId, type AgentInfo, type FileChoice, type SeatSpec, type Settings, type StartRunInput } from '../../../shared/types'
import { AGENT_META, api, errorMessage, fileSize, plannedNote, plannedSeat } from '../lib'
import { DiscussChip } from './DiscussChip'
import { EffortChip } from './EffortChip'
import { QuickChip } from './QuickChip'
import { Logo } from './Logo'
import { SeatDetail, SeatMenu, modelLabel } from './SeatMenu'

// The first asks for a ranking and for numbers, so its report has both the matrix and the estimates.
// Then one that asks for a ranking only, and two that ask for numbers only.
const SUGGESTIONS = [
  'What matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even should I expect?',
  'Rank Python, Rust, Go and TypeScript as a first language for a new backend team.',
  'On a scale of 1 to 10, how risky is it to deploy to production on a Friday afternoon?',
  'How many hours of study does it take an English speaker to hold a basic conversation in Spanish, Mandarin and Japanese?'
]

/** The panel you set up last time (seats and administrator), remembered on this Mac. */
const STORE_KEY = 'consensus.composer.v1'

interface Saved {
  seats: SeatSpec[]
  admin: SeatSpec
  /** The folder the agents run in ('' = none). */
  folder?: string
}

function loadSaved(): Partial<Saved> {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null')
    return value && typeof value === 'object' ? value : {}
  } catch {
    return {}
  }
}

interface Props {
  agents: AgentInfo[]
  settings: Settings
  draft: string
  /** Files to start with: the copies a panel kept, when its question is asked again. */
  draftFiles?: string[]
  onStart(input: StartRunInput): Promise<void>
  onSettingsChange(next: Settings): void
}

export function Composer({ agents, settings, draft, draftFiles, onStart, onSettingsChange }: Props) {
  const mode = settings.runMode
  // In terminal mode only CLIs with an interactive integration can join the panel.
  const usable = (a: AgentInfo | undefined) => !!a && a.installed && (mode !== 'terminal' || a.terminal)
  const agentInfo = (id: AgentId) => agents.find((a) => a.id === id)
  const installed = (id: AgentId) => !!agentInfo(id)?.installed

  const [question, setQuestion] = useState(draft)
  const [seats, setSeats] = useState<SeatSpec[]>(() => {
    const saved = (loadSaved().seats ?? []).filter((s) => s && installed(s.agent))
    if (saved.length > 0) return saved.map((s) => ({ agent: s.agent, model: s.model ?? '', effort: s.effort ?? '' }))
    return agents.filter((a) => a.installed && settings.agents[a.id].enabled).map((a) => ({ agent: a.id, model: '', effort: '' }))
  })
  const [admin, setAdmin] = useState<SeatSpec>(() => {
    const saved = loadSaved().admin
    if (saved && installed(saved.agent)) return { agent: saved.agent, model: saved.model ?? '', effort: saved.effort ?? '' }
    const id = installed(settings.adminAgent) ? settings.adminAgent : (agents.find((a) => a.installed)?.id ?? 'claude')
    return { agent: id, model: '', effort: '' }
  })
  // Kept with the settings, like the run mode, so the choice comes back with the next panel.
  const research = settings.research
  const reports = settings.reports
  const [folder, setFolder] = useState<string>(() => {
    const saved = loadSaved().folder
    return typeof saved === 'string' ? saved : ''
  })
  // The files attached to this question. They go with the question, so they are not remembered.
  const [files, setFiles] = useState<FileChoice[]>([])
  const filesRef = useRef(files)
  filesRef.current = files
  // Files are being dragged over the question box.
  const [dropping, setDropping] = useState(false)
  const dragDepth = useRef(0)
  const [openMenu, setOpenMenu] = useState<number | 'admin' | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    localStorage.setItem(STORE_KEY, JSON.stringify({ seats, admin, folder } satisfies Saved))
  }, [seats, admin, folder])

  const activeSeats = seats.filter((s) => usable(agentInfo(s.agent)))
  const adminOk = usable(agentInfo(admin.agent))
  const canSend = question.trim().length > 0 && activeSeats.length > 0 && adminOk && !busy
  const anyUsable = agents.some(usable)

  const updateSeat = (index: number, next: SeatSpec) => setSeats((cur) => cur.map((s, i) => (i === index ? next : s)))
  const removeSeat = (index: number) => {
    setSeats((cur) => cur.filter((_, i) => i !== index))
    setOpenMenu(null)
  }
  const addSeat = (agent: AgentId, after?: number) =>
    setSeats((cur) => {
      const next = [...cur]
      const seat = { agent, model: '', effort: '' }
      if (after === undefined) next.push(seat)
      else next.splice(after + 1, 0, seat)
      return next
    })

  const submit = async () => {
    if (!canSend) return
    setBusy(true)
    setError(null)
    try {
      await onStart({
        question: question.trim(),
        seats: activeSeats,
        research,
        admin,
        mode,
        folder: folder || undefined,
        reports,
        files: files.length > 0 ? files.map((f) => f.path) : undefined,
        discuss: settings.discussRounds,
        discussStyle: settings.discussStyle
      })
    } catch (err) {
      setError(errorMessage(err))
      setBusy(false)
    }
  }

  const chooseFolder = async () => {
    try {
      const chosen = await api.chooseFolder(folder || undefined)
      if (chosen) setFolder(chosen)
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const folderName = folder.split('/').filter(Boolean).pop() ?? folder

  // Add files to the ones already attached. The main process checks the whole list (each file
  // once, no folders, the limits), so a list that fails leaves the attached files as they were.
  const attach = async (paths: string[], note: string | null = null) => {
    setError(note)
    if (paths.length === 0) return
    try {
      setFiles(await api.describeFiles([...filesRef.current.map((f) => f.path), ...paths]))
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  const chooseFiles = async () => {
    try {
      const chosen = await api.chooseFiles()
      if (chosen) await attach(chosen)
    } catch (err) {
      setError(errorMessage(err))
    }
  }
  /** Files handed to the window (dropped or pasted), as paths. Something with no place on disk is said, not attached. */
  const attachHanded = (handed: File[]) => {
    const paths = handed.map((file) => api.pathForFile(file)).filter(Boolean)
    const left = handed.length - paths.length
    void attach(
      paths,
      left === 0
        ? null
        : `${paths.length === 0 ? 'That' : left === 1 ? 'One of those' : `${left} of those`} can't be attached: only files saved on this Mac can be. Save ${left === 1 ? 'it' : 'them'} as ${left === 1 ? 'a file' : 'files'} first.`
    )
  }
  const removeFile = (path: string) => {
    setError(null)
    setFiles((cur) => cur.filter((f) => f.path !== path))
  }
  // Asking a question again brings its files along.
  useEffect(() => {
    if (draftFiles?.length) void attach(draftFiles)
    // Once: each question handed over gets a composer of its own.
  }, [])
  const carriesFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes('Files')
  const onDragEnter = (e: DragEvent) => {
    if (!carriesFiles(e)) return
    e.preventDefault()
    dragDepth.current += 1
    setDropping(true)
  }
  const onDragOver = (e: DragEvent) => {
    if (!carriesFiles(e)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
  }
  const onDragLeave = (e: DragEvent) => {
    if (!carriesFiles(e)) return
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDropping(false)
  }
  const onDrop = (e: DragEvent) => {
    if (!carriesFiles(e)) return
    e.preventDefault()
    dragDepth.current = 0
    setDropping(false)
    attachHanded(Array.from(e.dataTransfer.files))
  }
  // A file copied in Finder and pasted into the question is attached; pasted text is left alone.
  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = Array.from(e.clipboardData.files)
    if (pasted.length === 0 || !pasted.some((file) => api.pathForFile(file))) return
    e.preventDefault()
    attachHanded(pasted)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      void submit()
    }
  }

  // A card shows the seat's model and effort; while the settings decide what it runs (a quick test, or
  // one effort for every model), what it will run, with its own struck through (#129, #135).
  const quick = settings.quickTest
  const lowGiven = quick || settings.allEffort === 'low'
  const detailOf = (seat: SeatSpec) => {
    const info = agentInfo(seat.agent)
    const planned = plannedSeat(agents, settings, seat)
    return (
      <SeatDetail
        model={modelLabel(info, seat.model)}
        effort={seat.effort}
        planned={planned && { model: modelLabel(info, planned.model), effort: planned.effort }}
        low={lowGiven}
      />
    )
  }
  const noteOf = (seat: SeatSpec, who?: string) => plannedNote(agents, settings, seat, plannedSeat(agents, settings, seat), who)
  const unavailableReason = (a: AgentInfo | undefined, id: AgentId) =>
    !a?.installed
      ? `${a?.name ?? id} isn't installed (no "${a?.bin ?? id}" command found)`
      : `${a.name} can't run in a terminal yet. Switch to Background to include it.`
  const adminInfo = agentInfo(admin.agent)
  const adminDetail = detailOf(admin)
  const kimiInBackground = mode === 'headless' && activeSeats.some((s) => s.agent === 'kimi')

  return (
    <div className="composer-page">
      <div className="composer">
        <div className="hero">
          <Logo size={56} />
          <h1>Ask the panel</h1>
          <p>
            One question goes to every agent you pick. When they&rsquo;re done, the administrator collects their answers
            into one summary and a table showing which factors each model raised and how it ranked them.
          </p>
        </div>

        <div
          className={`composer-card ${dropping ? 'dropping' : ''}`}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <textarea
            autoFocus
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            placeholder="Ask anything… e.g. What matters most when opening a bubble tea shop?"
            spellCheck
          />

          {files.length > 0 && (
            <div className="attached-files">
              {files.map((file) => (
                <span key={file.path} className="file-chip" title={`${file.path}\nThe agents read a copy of this file, made when you ask.`}>
                  <Paperclip size={12} />
                  <span className="file-name">{file.name}</span>
                  <span className="file-size">{fileSize(file.size)}</span>
                  <button className="file-remove" title={`Don't attach ${file.name}`} aria-label={`Don't attach ${file.name}`} onClick={() => removeFile(file.path)}>
                    <X size={11} strokeWidth={2.5} />
                  </button>
                </span>
              ))}
            </div>
          )}
          {dropping && <div className="drop-note">Drop to attach</div>}

          <div className="composer-row panel-row">
            <span className="row-label">Panel</span>
            <div className="agent-chips">
              {seats.map((seat, i) => {
                const info = agentInfo(seat.agent)
                const ok = usable(info)
                const given = noteOf(seat)
                return (
                  <div key={i} className="seat-wrap">
                    <button
                      className={`agent-chip on seat-chip ${ok ? '' : 'unavailable'}`}
                      style={{ '--agent': AGENT_META[seat.agent].color } as CSSProperties}
                      title={
                        ok
                          ? `Choose the model and effort for this seat${given ? `\n${given}` : ''}${info?.note ? `\n${info.note}` : ''}`
                          : unavailableReason(info, seat.agent)
                      }
                      onClick={() => setOpenMenu(openMenu === i ? null : i)}
                    >
                      <span className="agent-dot" />
                      {info?.name ?? seat.agent}
                      {info && !info.verified && ok && <span className="beta">beta</span>}
                      {detailOf(seat)}
                      <ChevronDown size={12} className="caret" />
                    </button>
                    <button className="seat-remove" title="Remove from the panel" onClick={() => removeSeat(i)}>
                      <X size={10} strokeWidth={3} />
                    </button>
                    {openMenu === i && info && (
                      <SeatMenu
                        agents={agents}
                        value={seat}
                        onChange={(next) => updateSeat(i, next)}
                        onClose={() => setOpenMenu(null)}
                        defaultModel={(id) => settings.agents[id].model}
                        givenNote={given}
                        givenModel={quick}
                        footer={
                          <>
                            <button
                              className="btn small"
                              onClick={() => {
                                addSeat(seat.agent, i)
                                setOpenMenu(i + 1)
                              }}
                            >
                              <Plus size={12} /> Add another {info.name}
                            </button>
                            <span className="spacer" />
                            <button className="btn small ghost" onClick={() => removeSeat(i)}>
                              Remove
                            </button>
                          </>
                        }
                      />
                    )}
                  </div>
                )
              })}
              {agents
                .filter((a) => !seats.some((s) => s.agent === a.id))
                .map((a) => (
                  <button
                    key={a.id}
                    className="agent-chip"
                    style={{ '--agent': AGENT_META[a.id].color } as CSSProperties}
                    disabled={!usable(a)}
                    title={usable(a) ? `Add ${a.name} ${a.version ?? ''}${a.note ? `\n${a.note}` : ''}` : unavailableReason(a, a.id)}
                    onClick={() => addSeat(a.id)}
                  >
                    <span className="agent-dot" />
                    {a.name}
                    {!a.verified && usable(a) && <span className="beta">beta</span>}
                  </button>
                ))}
            </div>
          </div>

          <div className="composer-row">
            <span className="row-label">Options</span>
            <button
              className={`toggle-chip ${mode === 'terminal' ? 'on' : ''}`}
              onClick={() => onSettingsChange({ ...settings, runMode: mode === 'terminal' ? 'headless' : 'terminal' })}
              title={
                mode === 'terminal'
                  ? 'Terminals: each agent runs interactively in its own terminal in this window, the way you would use it yourself. You can watch it, answer its prompts and keep chatting. Click to run agents in the background instead.'
                  : 'Background: each agent runs in its non-interactive print mode, fully automatic. Click to run agents in terminals instead.'
              }
            >
              {mode === 'terminal' ? <SquareTerminal size={14} /> : <Layers size={14} />}
              {mode === 'terminal' ? 'Terminals' : 'Background'}
            </button>
            <button
              className={`toggle-chip ${research ? 'on' : ''}`}
              onClick={() => onSettingsChange({ ...settings, research: !research })}
              title={
                research
                  ? 'Research mode: agents may search the web and cite sources (slower)'
                  : 'Knowledge mode: agents answer from what they already know, without tools (fast)'
              }
            >
              {research ? <Globe size={14} /> : <Brain size={14} />}
              {research ? 'Web search on' : 'Web search off'}
            </button>
            <div className="seat-wrap">
              <button
                className={`toggle-chip folder-chip ${folder ? 'on' : ''}`}
                onClick={() => void chooseFolder()}
                title={
                  folder
                    ? `The agents run in ${folder} and may read its files, without changing them. Each CLI may first ask you to trust the folder. Click to choose another folder.`
                    : 'No folder: each agent runs in an empty folder and sees none of your files. Click to choose a folder for the agents to run in and read.'
                }
              >
                <FolderOpen size={14} />
                <span className="folder-name">{folder ? folderName : 'No folder'}</span>
              </button>
              {folder && (
                <button className="seat-remove" title="Run the agents in empty folders again" onClick={() => setFolder('')}>
                  <X size={10} strokeWidth={3} />
                </button>
              )}
            </div>
            <button
              className={`toggle-chip ${files.length > 0 ? 'on' : ''}`}
              onClick={() => void chooseFiles()}
              title={`Attach files to the question (up to ${ATTACH_MAX_FILES}): a draft, a proposal, a table. You can also drop them on the question box. Posterior copies them when you ask, and the agents read the copies, without changing them; your own files are not touched.`}
            >
              <Paperclip size={14} />
              {files.length === 0 ? 'Attach files' : files.length === 1 ? '1 file' : `${files.length} files`}
            </button>
            <button
              className={`toggle-chip ${reports ? 'on' : ''}`}
              onClick={() => onSettingsChange({ ...settings, reports: !reports })}
              title={
                reports
                  ? `Reports on: each agent is asked for a detailed report, and Posterior saves each one as a Markdown file in ${settings.reportsFolder || 'its reports folder'} (change it in Settings). The agents themselves write no files. Click to turn off.`
                  : 'Reports off: the answers stay in the app. Click to ask each agent for a detailed report and have each one saved as a Markdown file.'
              }
            >
              <FileText size={14} />
              {reports ? 'Reports on' : 'Reports off'}
            </button>
            <DiscussChip settings={settings} onSettingsChange={onSettingsChange} />
            <EffortChip settings={settings} onSettingsChange={onSettingsChange} />
            <QuickChip settings={settings} onSettingsChange={onSettingsChange} />
            <div className="seat-wrap">
              <button
                className={`admin-chip ${adminOk ? '' : 'unavailable'}`}
                style={{ '--agent': AGENT_META[admin.agent].color } as CSSProperties}
                onClick={() => setOpenMenu(openMenu === 'admin' ? null : 'admin')}
                title={
                  adminOk
                    ? `The administrator reads every answer without knowing which model wrote it, then writes the summary and the factor × model matrix. Click to choose who does it.${noteOf(admin, 'the administrator') ? `\n${noteOf(admin, 'the administrator')}` : ''}`
                    : unavailableReason(adminInfo, admin.agent)
                }
              >
                <ClipboardList size={14} />
                <span className="admin-chip-label">Administrator:</span>
                <span className="agent-dot" />
                {adminInfo?.name ?? admin.agent}
                {adminDetail}
                <ChevronDown size={12} className="caret" />
              </button>
              {openMenu === 'admin' && (
                <SeatMenu
                  agents={agents.filter(usable)}
                  value={admin}
                  onChange={setAdmin}
                  onClose={() => setOpenMenu(null)}
                  pickAgent
                  defaultModel={(id) => settings.agents[id].model}
                  givenNote={noteOf(admin, 'the administrator')}
                  givenModel={quick}
                />
              )}
            </div>
            <span className="spacer" />
            <button className="send" disabled={!canSend} onClick={() => void submit()} title="Ask the panel (↩)">
              {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowUp size={17} strokeWidth={2.5} />}
            </button>
          </div>
        </div>

        {kimiInBackground && (
          <div className="warning-box">
            <TriangleAlert size={14} /> Kimi Code&rsquo;s subscription is for interactive use only
            {files.length > 0 && ', and in the background Kimi can\u2019t read attached files'}. To include Kimi, switch to
            Terminals.
          </div>
        )}
        {error && <div className="error-box">{error}</div>}
        {!anyUsable && agents.length > 0 && (
          <div className="error-box">
            No agent CLIs were found. Install Claude Code (`claude`) or Codex (`codex`), sign in once in a terminal, then
            reopen Posterior. If they are installed in an unusual place, set the path in Settings.
          </div>
        )}

        <div className="suggestions">
          <div className="suggestions-label">Try asking</div>
          {SUGGESTIONS.map((s) => (
            <button key={s} onClick={() => setQuestion(s)}>
              {s}
            </button>
          ))}
        </div>

        <p className="fineprint">
          Agents run on this Mac through your own CLI logins.{' '}
          {mode === 'terminal'
            ? 'Each opens in its own terminal, as if you had started it yourself: watch it, answer its prompts, keep chatting.'
            : 'Each runs in the background in an empty scratch folder with every tool off (research mode allows web search only).'}
        </p>
      </div>
    </div>
  )
}
