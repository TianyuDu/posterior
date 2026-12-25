// Types shared by the main process (Node) and the renderer (React).

export type AgentId = 'claude' | 'codex' | 'gemini' | 'kimi'
export const AGENT_IDS: AgentId[] = ['claude', 'codex', 'gemini', 'kimi']

export interface AgentInfo {
  id: AgentId
  name: string
  vendor: string
  bin: string
  /** Absolute path of the CLI, or null when it is not installed. */
  path: string | null
  version: string | null
  /** A newer version of the CLI is published, and the command that installs it. null: up to date or unknown. */
  update: { version: string; command: string } | null
  installed: boolean
  /** Whether this integration has been verified end to end (flags + output parsing). */
  verified: boolean
  /** Short caveat shown in the UI (login changes, policy limits, ...). */
  note: string | null
  /** Can run interactively in a terminal (terminal mode). */
  terminal: boolean
  /** Models this CLI offers (from its own config or cache where it has one), for the composer. */
  models: ModelOption[]
  /** Effort levels the CLI accepts when no specific model is chosen. Empty = no effort control. */
  efforts: string[]
}

export interface ModelOption {
  /** Value passed to the CLI's model flag. */
  id: string
  label: string
  /** Effort levels this model accepts (empty: none). */
  efforts: string[]
  /** The CLI's own default model. */
  isDefault?: boolean
}

/** What one seat on the panel runs: an agent CLI, optionally with a model and an effort. */
export interface SeatSpec {
  agent: AgentId
  /** Passed to the CLI's model flag. '' = the default model in Settings, or the CLI's own. */
  model: string
  /** Reasoning effort. '' = the CLI's default. */
  effort: string
}

/** A seat in a run. A panel can seat the same CLI several times with different models or efforts. */
export interface Seat extends SeatSpec {
  /** Id within the run: the CLI id for its first seat ("claude"), then "claude-2", "claude-3", ... */
  id: string
}

export interface AgentSettings {
  /** Selected by default when composing a new panel. */
  enabled: boolean
  /** Optional model override passed to the CLI (empty = the CLI's default). */
  model: string
  /** The model a quick test runs this CLI on (#135). '' = the cheapest the app knows of (`cheapestModel`). */
  quickModel: string
  /** Optional absolute path override for the CLI binary. */
  binPath: string
  /** Extra CLI arguments, space separated, appended to every invocation. */
  extraArgs: string
}

/**
 * How the agent CLIs run:
 * - terminal: each CLI runs interactively in a real terminal in the window (like Orca);
 *   you can watch it, answer its prompts and keep chatting. Answers are read from
 *   the CLIs' own session files.
 * - headless: each CLI runs in its non-interactive print mode in the background.
 */
export type RunMode = 'terminal' | 'headless'

export interface Settings {
  agents: Record<AgentId, AgentSettings>
  adminAgent: AgentId
  research: boolean
  askForRanking: boolean
  timeoutMinutes: number
  runMode: RunMode
  /** Ask the panelists of a new panel for a detailed report, and save each one as a file. */
  reports: boolean
  /** Absolute path of the folder the reports are saved in. '' = the app's own reports folder. */
  reportsFolder: string
  /** Look for a newer release of the app by itself, at launch and now and then while it is open. */
  checkForUpdates: boolean
  /** A follow-up gives each panelist every panelist's earlier answers, not only its own. */
  hearEachOther: boolean
  /**
   * One effort for every model, the administrator included, whatever its seat says (#127): the lowest
   * each takes (low effort, for quick tests), medium, high or the highest. '' = each seat's own.
   */
  allEffort: AllEffort
  /**
   * Low effort, as the setting was called and stored before #127: true exactly when `allEffort` is
   * 'low'. Kept so a copy from before then that reads the same settings sees it.
   */
  developerMode: boolean
  /**
   * Quick test (#135), for trying out the app itself: every seat and the administrator run the cheapest
   * model their CLI offers at that model's lowest effort, whatever the seat and `allEffort` say, so a
   * panel answers fast and uses little of the plans. See src/shared/quickTest.ts.
   */
  quickTest: boolean
  /**
   * Rounds of discussion before the administrator sums up (0: none, at most `MAX_DISCUSS_ROUNDS`): in each,
   * every panelist reads the others' latest answers, replies and answers again. For the next question or follow-up.
   */
  discussRounds: number
  /** How that discussion is held: in rounds of new answers, or as a debate (#146). */
  discussStyle: DiscussStyle
  /**
   * Agent access (#124): agents such as Claude Code may start panels and read them through the app's socket
   * (src/main/agentApi.ts) and its bridge (src/main/bridge.ts). Off unless turned on in Settings.
   */
  agentAccess: boolean
  /** The most panels and follow-ups agents may start in a day. */
  agentDailyLimit: number
}

/**
 * The most rounds of discussion a question can be given. The slider goes to 10; past it a number is
 * typed in (#131). A discussion still ends early once a round of it changes no one's answer.
 */
export const MAX_DISCUSS_ROUNDS = 100

/** The rounds the slider offers before "10+", where a number is typed in. */
export const SLIDER_DISCUSS_ROUNDS = 10

/**
 * How a panel discusses a question before the administrator sums up:
 * - rounds (#119): in each round every panelist reads the others' latest answers, replies to them and
 *   answers the question again;
 * - debate (#146): the panelists exchange short messages in turns, all at once in each turn. Each point is
 *   addressed to one panelist, who answers it in the next turn. Nobody answers the question again until
 *   the debate is over: then each gives its final answer once, in a closing statement that the others
 *   do not see. The rounds asked for are the most turns the debate may take.
 */
export type DiscussStyle = 'rounds' | 'debate'

/** A release of the app newer than the one that is running. */
export interface AppUpdate {
  /** "0.1.0-alpha.4" */
  version: string
  /** When it was published, in ms. null: not said. */
  publishedAt: number | null
}

/**
 * What a look for a newer release found:
 * - available: `update` is the newest release, and it is newer than this app;
 * - current: no release is newer;
 * - failed: the list of releases couldn't be read (offline, or GitHub didn't answer);
 * - off: the app didn't look, because looking by itself is turned off in Settings, or because
 *   this copy was started from source.
 */
export interface UpdateCheck {
  /** The version of the app that is running. */
  current: string
  status: 'available' | 'current' | 'failed' | 'off'
  update: AppUpdate | null
}

export type AgentStatus = 'queued' | 'running' | 'done' | 'error' | 'stopped'

export type ActivityKind = 'search' | 'fetch' | 'tool' | 'note' | 'error'

export interface ActivityItem {
  at: number
  kind: ActivityKind
  text: string
}

/** The tokens one model used in an agent's conversation, as the agent's CLI recorded them. */
export interface ModelUsage {
  /** The model as the CLI names it ("claude-opus-5-5", "gpt-6.2-astra", "kimi-code/k3.1-pro"). '' = not reported. */
  model: string
  /** Input tokens that were neither read from the prompt cache nor written to it. */
  input: number
  /** Input tokens read from the prompt cache. */
  cacheRead: number
  /** Input tokens written to the prompt cache. */
  cacheWrite: number
  /** The part of `cacheWrite` kept for the longer period (an hour on Claude), which costs more. */
  cacheWriteLong?: number
  /** Output tokens, reasoning included. */
  output: number
  /** The part of `output` spent on reasoning, when the CLI says. */
  reasoning?: number
  /** What the CLI itself says these tokens cost (Claude Code does). Otherwise the cost is estimated from list prices. */
  costUsd?: number
}

export interface AgentRun {
  agentId: AgentId
  status: AgentStatus
  startedAt: number | null
  endedAt: number | null
  /** Live text while running; the final answer once done. */
  text: string
  activity: ActivityItem[]
  model: string | null
  error: string | null
  costUsd: number | null
  /**
   * Tokens the conversation has used so far, one entry per model. null: the CLI
   * recorded none. Missing: a run saved before tokens were collected.
   */
  usage?: ModelUsage[] | null
  /**
   * The reasoning effort the CLI ran with ('' = its own default). Missing: a run from before
   * efforts were recorded, which ran with its seat's effort.
   */
  effort?: string
  /**
   * The effort every model was given (`Settings.allEffort`) set `effort`, whatever the seat said. Missing:
   * the seat's own, or a run from before #127, where `developerMode` says low effort set it.
   */
  allEffort?: AllEffort
  /** Low effort set `effort`: the model ran at its lowest. Still written with `allEffort` 'low', for older copies. */
  developerMode?: boolean
  /**
   * A quick test (`Settings.quickTest`, #135) chose what the CLI ran: this model, the cheapest of its CLI,
   * at its lowest effort (`effort`), whatever the seat said. '' = the seat's own model, where the app knew
   * no cheaper one. Missing: no quick test.
   */
  quickModel?: string
  /** Terminal mode: the live terminal showing this CLI. */
  terminal?: { id: string; alive: boolean } | null
  /** Terminal mode: the CLI is waiting for you (a permission prompt, a question). */
  attention?: string | null
  /**
   * Terminal mode: this seat starts once that seat (its id) is under way. Seats of
   * one CLI in the same folder start one at a time, so each keeps its own conversation.
   */
  waitsFor?: string | null
  /** Terminal mode: the CLI's own session, so the conversation can be reopened. */
  session?: { id: string; cwd: string } | null
  /** A panel that saves reports: the file this seat's answer was saved as. */
  reportFile?: string | null
  /** A panel that saves reports: why this seat's answer could not be saved. */
  reportError?: string | null
}

export interface MatrixPosition {
  /** Anonymous panelist label ("A", "B", ...). */
  panelist: string
  /** 1 = most important. null = the panelist did not mention this factor. */
  rank: number | null
  note: string
}

export interface MatrixFactor {
  name: string
  description: string
  positions: MatrixPosition[]
}

/** One panelist's estimate of a quantity: an 80% range and a most likely value. */
export interface EstimatePosition {
  /** Anonymous panelist label ("A", "B", ...). */
  panelist: string
  /** In the quantity's unit; null = not given. All three null = no estimate. */
  low: number | null
  likely: number | null
  high: number | null
  /** The assumptions behind the estimate, or why the panelist gave none ('' = it did not address the quantity). */
  note: string
}

/** A number the question asks for, as each panelist estimated it. */
export interface EstimateQuantity {
  name: string
  /** Every value is in this unit. Quantities with the same unit share an axis. */
  unit: string
  positions: EstimatePosition[]
}

/** How far the panelists agree, as the administrator rated it on the scale in `consensus.ts`. */
export interface ConsensusRating {
  /** 0 (they contradict each other) to 100 (the same answer). null: not rated, or only one panelist answered. */
  score: number | null
  /** One sentence: the main thing the panelists agree on and the main thing they differ on. */
  reason: string
}

/**
 * One point the consensus rests on, as the administrator traced it to the panelists. The app works out
 * each panelist's share of the consensus from these (src/shared/attribution.ts).
 */
export interface ConsensusPoint {
  point: string
  /** How much the answer rests on it: 3 the bottom line or a main reason for it, 2 a supporting point, 1 a minor point or caveat. */
  weight: number
  /**
   * Anonymous labels of the panelists who brought the point to the panel: in their own answers or, after a
   * discussion, those who made it at the stage where it first appeared. A panelist that took it up only
   * after reading it from another did not raise it.
   */
  raised_by: string[]
  /** After a discussion: where it first appeared (0: the opening answers, t: round t of the discussion). */
  round?: number
  /** After a discussion: the panelists whose final answer makes the point, whoever raised it. */
  held_by?: string[]
}

export interface AdminReport {
  summary_markdown: string
  factors: MatrixFactor[]
  /** Numeric questions only. Reports saved before estimates existed have none. */
  estimates?: EstimateQuantity[]
  /** Reports saved before the consensus score existed have none. */
  consensus?: ConsensusRating
  disagreements: { topic: string; detail: string }[]
  unique_insights: { panelist: string; point: string }[]
  admin_additions: string[]
  /** The points the summary's answer rests on, with who raised each. Reports saved before #119 have none. */
  points?: ConsensusPoint[]
}

export interface AdminRun extends AgentRun {
  report: AdminReport | null
  /** Panelist labels the administrator was given. */
  panelists: string[]
}

/** The most files one question can carry, and the most they can weigh together. */
export const ATTACH_MAX_FILES = 20
export const ATTACH_MAX_BYTES = 100 * 1024 * 1024

/** A file on disk that the composer is about to attach. */
export interface FileChoice {
  /** Absolute path of the original. */
  path: string
  name: string
  /** In bytes. */
  size: number
}

/** A file attached to a run: the app's own copy, by its name in the run's `filesDir`. */
export interface AttachedFile {
  name: string
  /** In bytes. */
  size: number
}

export interface Run {
  id: string
  question: string
  createdAt: number
  research: boolean
  /** How the agents ran. Runs saved before terminal mode existed have none (headless). */
  mode?: RunMode
  /** The folder the panelists ran in and could read. None: each ran in an empty folder of the app's. */
  folder?: string
  /**
   * The panelists were asked for a detailed report, and each answer is saved as a
   * Markdown file in this folder. None: the answers stay in the app.
   */
  reportsDir?: string
  /**
   * The files attached to the question: copies the app made when the panel started, in
   * `filesDir`, a folder of its own. The panelists could read them; the originals were not touched.
   */
  files?: AttachedFile[]
  filesDir?: string
  /** Seat ids, in display order. */
  panel: string[]
  /** Seat id -> what it runs. Runs saved before seats existed have none: their seat ids are agent ids. */
  seats?: Record<string, Seat>
  /** Anonymous label -> seat id. The administrator only ever sees the labels. */
  labels: Record<string, string>
  /** Seat id -> that seat's run. */
  agents: Record<string, AgentRun>
  adminAgent: AgentId
  /** Model and effort the administrator ran with ('' = defaults). */
  adminModel?: string
  adminEffort?: string
  /** null while the administrator is still waiting for panelists. */
  admin: AdminRun | null
  /** Rounds of discussion asked for before the administrator sums up (0 or missing: none). */
  discuss?: number
  /** How the discussion is held (missing: in rounds). In a debate, `discuss` is the most turns it may take. */
  discussStyle?: DiscussStyle
  /** The rounds of discussion held so far, in order. In a debate: its turns, then its closing statements. */
  discussion?: DiscussionTurn[]
  /** Why the discussion ended before the rounds asked for. Missing: it ran them all, or none were asked for. */
  discussionEnd?: DiscussionEnd
  /** Follow-up questions, in the order they were asked: each is a round of its own after the panel's question. */
  followUps?: FollowUp[]
  /** An agent started the panel through agent access (#124). Missing: it was asked in the window. */
  startedBy?: 'agent'
}

/**
 * One round of a panel's discussion: every panelist with an answer read the others' latest answers,
 * replied to them and gave its answer again. In a debate (#146) it is one turn, in which every panelist
 * read the debate so far and wrote one short message, or passed; or, with `closing`, the closing
 * statements, each panelist's final answer.
 */
export interface DiscussionTurn {
  /** Seat ids that took part, in the panel's order: those that answered in the stage before. */
  panel: string[]
  /** Seat id -> its reply: what it makes of the others' answers, then its answer again. In a debate: its message, or its closing statement. */
  agents: Record<string, AgentRun>
  /** A debate's closing statements: its last stage. */
  closing?: true
}

/**
 * Why a discussion stopped before the rounds asked for:
 * - settled: in a round, no panelist changed its answer; in a debate, in a turn, no panelist had anything to add;
 * - too-few: fewer than two panelists had an answer to discuss;
 * - summarized: you asked for the summary (Summarize now);
 * - stopped: you stopped every agent of the panel (Stop all).
 */
export type DiscussionEnd = 'settled' | 'too-few' | 'summarized' | 'stopped'

/**
 * What a panelist answering a follow-up is given of the earlier rounds:
 * - own: the questions, and its own answers only;
 * - all: the questions and every panelist's answers, under the panel's anonymous labels.
 */
export type Hearing = 'own' | 'all'

/**
 * A follow-up question, asked once the panel had finished. The seats asked answer it in a
 * round of their own, and the administrator, chairing the panel, sums up their answers.
 */
export interface FollowUp {
  question: string
  askedAt: number
  hearing: Hearing
  /** Seat ids asked, in the panel's order. */
  panel: string[]
  /** Seat id -> that seat's answer to the follow-up. */
  agents: Record<string, AgentRun>
  adminAgent: AgentId
  adminModel?: string
  adminEffort?: string
  /** null while the administrator is still waiting for the seats asked. */
  admin: AdminRun | null
  /** Rounds of discussion asked for before the administrator sums up (0 or missing: none). */
  discuss?: number
  discussStyle?: DiscussStyle
  discussion?: DiscussionTurn[]
  discussionEnd?: DiscussionEnd
  /** An agent asked the follow-up through agent access (#124). Missing: it was asked in the window. */
  startedBy?: 'agent'
}

/**
 * One round of a panel: a question, the seats asked, their answers, the discussion that followed, if
 * any, and the administrator's report. The run itself is the first round; each follow-up is another.
 */
export type Round = Pick<
  Run,
  'question' | 'panel' | 'agents' | 'adminAgent' | 'adminModel' | 'adminEffort' | 'admin' | 'discuss' | 'discussStyle' | 'discussion' | 'discussionEnd'
>

/**
 * A stage of a round: its opening answers (stage 0), or one round of its discussion (stage t). Each
 * gives the seats that took part and their answers.
 */
export type Stage = Pick<Round, 'panel' | 'agents'>

/**
 * What a stage of a round holds: the opening answers, a round of discussion (every panelist's answer
 * again), a turn of a debate (short messages) or a debate's closing statements (#146).
 */
export type StageKind = 'opening' | 'round' | 'turn' | 'closing'

/**
 * The machine the app runs on, as the main process reads it (#143). The sidebar's foot shows it as a
 * short note (src/shared/platform.ts). The computer's name is not part of it: it often holds its
 * owner's name, and the sidebar is in the pictures of the app.
 */
export interface PlatformInfo {
  /** Node's name for the system: 'darwin', 'linux', 'win32'. */
  platform: string
  /** The system's version as it reports it: macOS's own ("15.2.0"), a Linux kernel's ("6.8.0-45-generic"). */
  version: string
  /** The architecture the app runs as: 'arm64', 'x64'. */
  arch: string
  /** The processor's name as the system gives it ("Apple M3 Max"); '' when it gives none. */
  cpu: string
  /** Its logical cores. */
  cores: number
  /** The memory installed, in bytes. */
  memory: number
}

/** One usage window of a subscription (e.g. "5 hours", "Week"). */
export interface QuotaWindow {
  label: string
  /** 0–100 */
  usedPercent: number
  /** When the window resets (ms since epoch), if known. */
  resetsAt: number | null
}

/** How much of a subscription's usage limits is used, as the CLI reports it. */
export interface AgentQuota {
  agent: AgentId
  windows: QuotaWindow[]
  /** Plan name when the CLI reports it (e.g. "plus"). */
  plan: string | null
  /** The signed-in account as the CLI itself reports it: an email, or a nickname where it has no email. */
  account?: string | null
  /** When these numbers were reported (ms since epoch). */
  asOf: number | null
  /** Where the numbers come from. */
  source: string
  /** Why there are no numbers yet, or an extra detail. */
  note: string | null
}

export type RunStatus = 'running' | 'done' | 'error'

export interface RunSummary {
  id: string
  question: string
  createdAt: number
  panel: AgentId[]
  status: RunStatus
  /** How many follow-up questions the panel was asked. */
  followUps: number
  /** An agent started the panel (#124). */
  startedBy?: 'agent'
}

export interface StartRunInput {
  question: string
  seats: SeatSpec[]
  research: boolean
  admin: SeatSpec
  mode: RunMode
  /** Absolute path of a folder for the panelists to run in and read ('' or missing: none). */
  folder?: string
  /** Ask the panelists for a detailed report, and save each one as a file in the reports folder. */
  reports?: boolean
  /** Absolute paths of files to attach: the app copies them, and the panelists read the copies. */
  files?: string[]
  /** Rounds of discussion before the administrator sums up (0 or missing: none). */
  discuss?: number
  /** How they discuss it (missing: in rounds). */
  discussStyle?: DiscussStyle
  /** Started by an agent through agent access: other panels' terminals stay open. Missing: from the window. */
  startedBy?: 'agent'
}

export interface FollowUpInput {
  question: string
  /** The seats to ask, by id: some or all of the panel's. */
  seats: string[]
  hearing: Hearing
  /** Rounds of discussion before the administrator sums up (0 or missing: none). */
  discuss?: number
  /** How they discuss it (missing: in rounds). */
  discussStyle?: DiscussStyle
  /** Asked by an agent through agent access: other panels' terminals stay open. Missing: from the window. */
  startedBy?: 'agent'
}

/** How agent access stands, for Settings (#124). */
export interface AgentAccessStatus {
  /** Turned on in Settings. */
  enabled: boolean
  /** The socket is open: agents can connect. */
  listening: boolean
  /** Why it couldn't open, if it couldn't. */
  error: string | null
  /** The command that connects Claude Code to this copy of Posterior. */
  command: string
  /** Panels and follow-ups agents have started today, and the most they may. */
  usedToday: number
  limit: number
}

export type MenuAction = 'new' | 'settings' | 'check-updates'

export interface PosteriorApi {
  detectAgents(refresh?: boolean): Promise<AgentInfo[]>
  getSettings(): Promise<Settings>
  saveSettings(settings: Settings): Promise<Settings>
  listRuns(): Promise<RunSummary[]>
  getRun(id: string): Promise<Run | null>
  deleteRun(id: string): Promise<void>
  startRun(input: StartRunInput): Promise<Run>
  /**
   * Ask a finished panel a follow-up question: the seats asked answer it, each given the earlier
   * rounds as `hearing` says, then the administrator sums up their answers.
   */
  askFollowUp(runId: string, input: FollowUpInput): Promise<Run>
  /**
   * `round`: 0 (the default) is the panel's question, n its n-th follow-up; the same below. `turn`: 0 (the
   * default) is the round's opening answers, t its t-th round of discussion.
   */
  stopAgent(runId: string, seatId: string, round?: number, turn?: number): Promise<void>
  summarizeNow(runId: string, round?: number): Promise<void>
  /**
   * Stop everything a panel has at work (Stop all): every agent still answering or replying, in any
   * round and round of discussion, and its administrator. Nothing new starts, not even the summary;
   * Run again on a round's administrator can still sum up what is there.
   */
  stopRun(runId: string): Promise<void>
  rerunAdmin(runId: string, admin: SeatSpec, round?: number): Promise<void>
  revealRunsFolder(): Promise<void>
  /** Ask the user for a folder with the system's dialog. null: cancelled. */
  chooseFolder(current?: string): Promise<string | null>
  /** Ask the user for the folder reports are saved in. null: cancelled. */
  chooseReportsFolder(current?: string): Promise<string | null>
  /**
   * Show saved reports in Finder: one seat's file, a run's folder, or, with no run,
   * the folder all reports go to (`folder`: the one being chosen in Settings, not yet saved).
   * `turn`: the seat's reply in that round of the panel's discussion (0, the default: its own answer).
   */
  revealReports(runId?: string, seatId?: string, folder?: string, turn?: number): Promise<void>
  /** Ask the user for files to attach with the system's dialog. Their paths, or null: cancelled. */
  chooseFiles(): Promise<string[] | null>
  /**
   * Check files before attaching them, and give their names and sizes. Each file comes back once.
   * Rejects with the reason when one can't be attached (a folder, a file that is gone, too many, too large).
   */
  describeFiles(paths: string[]): Promise<FileChoice[]>
  /** Where a file dropped on the window, or pasted into it, is on disk ('' when it has no place there). */
  pathForFile(file: File): string
  /** Show the copies of a run's attached files in Finder. */
  revealAttachments(runId: string): Promise<void>
  /** Plan usage per installed agent CLI (Kimi's is fetched live; refresh skips the short cache). */
  getQuotas(refresh?: boolean): Promise<AgentQuota[]>
  /**
   * Is a newer release of the app out? Without `manual` the app answers from what it last
   * found, looks again only every few hours, and not at all when that is turned off in
   * Settings. With `manual` (Check for Updates…) it looks now.
   */
  checkForUpdate(manual?: boolean): Promise<UpdateCheck>
  /** Open the download page of the newer release that was found, in the browser. */
  openUpdatePage(): Promise<void>
  /** This copy runs from source (a build of the repository), not from the download. */
  fromSource(): Promise<boolean>
  /** The machine the app runs on: its system, processor and memory (#143). */
  platform(): Promise<PlatformInfo>
  /** How agent access stands: on or off, listening, the command that connects Claude Code (#124). */
  agentStatus(): Promise<AgentAccessStatus>
  /** Close every terminal of a run (the CLIs exit; answers already collected are kept). */
  endSessions(runId: string): Promise<void>
  /** Open an agent's saved conversation again in a terminal (claude --resume, codex resume, kimi -S). */
  reopenSession(runId: string, seatId: string, round?: number, turn?: number): Promise<void>
  /** Show a terminal in a pane: the main process replies with a snapshot (reset) and then live output. */
  terminalAttach(id: string): void
  terminalDetach(id: string): void
  terminalInput(id: string, data: string): void
  terminalResize(id: string, cols: number, rows: number): void
  onTerminalData(cb: (id: string, data: string, reset: boolean) => void): () => void
  onRunUpdate(cb: (run: Run) => void): () => void
  onRunsChanged(cb: () => void): () => void
  onMenu(cb: (action: MenuAction) => void): () => void
}

/** The files attached to a run, as the paths of the app's copies (none: no files, or a run from before they existed). */
export function attachedPaths(run: Pick<Run, 'files' | 'filesDir'>): string[] {
  const dir = run.filesDir
  return dir && run.files ? run.files.map((file) => `${dir}/${file.name}`) : []
}

/** The seat behind a seat id (runs saved before seats existed: the seat id is the agent id). */
export function seatOf(run: Run, seatId: string): Seat {
  const seat = run.seats?.[seatId]
  if (seat) return seat
  const agent = (run.agents[seatId]?.agentId ?? seatId) as AgentId
  return { id: seatId, agent, model: '', effort: '' }
}

/**
 * The seat as it ran in the run (or round) given: with the effort its CLI was run with, where that was
 * recorded, and with the model a quick test ran it on in place of its own.
 */
export function seatAsRan(run: Run, seatId: string): Seat {
  const seat = seatOf(run, seatId)
  const agent = run.agents[seatId]
  const effort = agent?.effort
  const model = agent?.quickModel || seat.model
  return effort === undefined && model === seat.model ? seat : { ...seat, model, effort: effort ?? seat.effort }
}

/**
 * The effort levels a seat's model takes: the model's own list where the CLI lists the model,
 * else the CLI's default model's, or its general list for a model typed in.
 */
export function effortsFor(agent: Pick<AgentInfo, 'models' | 'efforts'> | undefined, model: string): string[] {
  if (!agent) return []
  const known = agent.models.find((m) => m.id === model)
  if (known) return known.efforts
  if (!model) return agent.models.find((m) => m.isDefault)?.efforts ?? agent.efforts
  return agent.efforts
}

/**
 * One effort for every model (`Settings.allEffort`): the lowest each takes ('low', the low effort of
 * #105), 'medium', 'high' or the highest each takes. '' = each model runs at its seat's effort.
 */
export type AllEffort = '' | 'low' | 'medium' | 'high' | 'highest'
export const ALL_EFFORTS: AllEffort[] = ['', 'low', 'medium', 'high', 'highest']

/**
 * The efforts the CLIs name, from the least thinking to the most. A level a CLI names that isn't here
 * (Codex's "persistent") is never chosen for every model.
 */
const EFFORT_LADDER = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra']

/**
 * The effort a model runs at when every model is given `level`, from the efforts its model takes:
 * low as `lowestEffort` picks it; the highest it takes on the ladder; or medium or high where it takes
 * that, otherwise the nearest level it takes on the ladder, the lower one on a tie (Kimi, which takes
 * low, high and max, runs "medium" at low). '' when it takes none.
 */
export function effortAt(efforts: string[], level: AllEffort): string {
  if (!level || efforts.length === 0) return ''
  if (level === 'low') return lowestEffort(efforts)
  const ranked = efforts.filter((e) => EFFORT_LADDER.includes(e)).sort((a, b) => EFFORT_LADDER.indexOf(a) - EFFORT_LADDER.indexOf(b))
  if (ranked.length === 0) return lowestEffort(efforts)
  if (level === 'highest') return ranked[ranked.length - 1]
  if (ranked.includes(level)) return level
  const want = EFFORT_LADDER.indexOf(level)
  let best = ranked[0]
  for (const effort of ranked) {
    // Strictly nearer only: on a tie the lower one, met first, stays.
    if (Math.abs(EFFORT_LADDER.indexOf(effort) - want) < Math.abs(EFFORT_LADDER.indexOf(best) - want)) best = effort
  }
  return best
}

/** The effort every model is given, from saved settings: `allEffort` where it is one, else low effort when the setting from before #127 is on. */
export function allEffortOf(input: { allEffort?: unknown; developerMode?: unknown }): AllEffort {
  if (typeof input.allEffort === 'string' && (ALL_EFFORTS as string[]).includes(input.allEffort)) return input.allEffort as AllEffort
  return input.developerMode === true ? 'low' : ''
}

/** Which effort for every model set an agent's effort: '' when it ran at its seat's own. */
export function effortGiven(agent: Pick<AgentRun, 'allEffort' | 'developerMode'> | null | undefined): AllEffort {
  if (!agent) return ''
  return agent.allEffort || (agent.developerMode ? 'low' : '')
}

/** A quick test chose the model and the effort an agent ran with (#135). */
export function ranQuick(agent: Pick<AgentRun, 'quickModel'> | null | undefined): boolean {
  return typeof agent?.quickModel === 'string'
}

/**
 * Why an agent ran the model and the effort it did, when that wasn't its seat's own: a quick test, or one
 * effort given to every model. For the tooltip of its model chip. '' when it ran as its seat said.
 */
export function effortGivenNote(
  agent: Pick<AgentRun, 'allEffort' | 'developerMode' | 'quickModel'> | null | undefined,
  who = 'this model'
): string {
  if (ranQuick(agent)) {
    return agent!.quickModel
      ? `Quick test was on, so ${who} ran on its CLI's cheap model at its lowest effort, whatever its seat said.`
      : `Quick test was on, so ${who} ran at its lowest effort, whatever its seat said. No cheaper model of its CLI was known, so it kept its own.`
  }
  const level = effortGiven(agent)
  if (!level) return ''
  if (level === 'low') return `Low effort was on, so ${who} ran at its lowest effort, whatever its seat said.`
  return level === 'highest'
    ? `Highest effort was on, so ${who} ran at the highest effort its model takes, whatever its seat said.`
    : `${allEffortName(level)} was on, so ${who} ran at ${level} effort, or the nearest level its model takes, whatever its seat said.`
}

/** "Low effort", "Medium effort", "High effort", "Highest effort": an effort for every model, as the window names it. */
export function allEffortName(level: AllEffort): string {
  return level ? `${level[0].toUpperCase()}${level.slice(1)} effort` : 'Effort per seat'
}

/** The effort low effort runs a model at: "low" where it takes it, else the lowest it takes; '' when it takes none. */
export function lowestEffort(efforts: string[]): string {
  return efforts.includes('low') ? 'low' : (efforts[0] ?? '')
}

/** "opus · high", or '' when the seat uses the defaults ("kimi-code/k3" shows as "k3"). */
export function seatDetail(seat: SeatSpec): string {
  return [seat.model.replace(/^[\w.-]+\//, ''), seat.effort].filter(Boolean).join(' · ')
}

/** The panel's rounds: its own question first, then each follow-up. */
export function roundsOf(run: Run): Round[] {
  return [run, ...(run.followUps ?? [])]
}

/** Round 0 is the panel's own question, round n its n-th follow-up. null: there is no such round. */
export function roundOf(run: Run, round: number): Round | null {
  return round === 0 ? run : (run.followUps?.[round - 1] ?? null)
}

/**
 * The run as one of its rounds sees it: that round's question, seats asked, answers and report,
 * with the panel's seats, labels and options, and no other round. Round 0 is the panel's question.
 */
export function roundView(run: Run, round: number): Run {
  const followUp = round === 0 ? null : run.followUps?.[round - 1]
  if (!followUp) return { ...run, followUps: undefined }
  return {
    ...run,
    question: followUp.question,
    createdAt: followUp.askedAt,
    panel: followUp.panel,
    agents: followUp.agents,
    adminAgent: followUp.adminAgent,
    adminModel: followUp.adminModel,
    adminEffort: followUp.adminEffort,
    admin: followUp.admin,
    discuss: followUp.discuss,
    discussStyle: followUp.discussStyle,
    discussion: followUp.discussion,
    discussionEnd: followUp.discussionEnd,
    // A follow-up's answers are not saved as reports.
    reportsDir: undefined,
    followUps: undefined
  }
}

/** A round's stages: its opening answers, then each round of its discussion held so far. */
export function stagesOf(round: Round): Stage[] {
  return [round, ...(round.discussion ?? [])]
}

/** Stage 0 is a round's opening answers, stage t its t-th round of discussion. null: there is no such stage. */
export function stageOf(round: Round, turn: number): Stage | null {
  return turn === 0 ? round : (round.discussion?.[turn - 1] ?? null)
}

/**
 * The run as one stage of a round sees it (`run` is the round's view, from roundView): that stage's
 * seats and answers in place of the opening ones. Stage 0 is the round's opening answers.
 */
export function stageView(run: Run, turn: number): Run {
  const stage = turn === 0 ? null : run.discussion?.[turn - 1]
  return stage ? { ...run, panel: stage.panel, agents: stage.agents } : run
}

/** The agent gave an answer: it finished, with some text. */
export function hasAnswer(agent: AgentRun | null | undefined): agent is AgentRun {
  return !!agent && agent.status === 'done' && !!agent.text.trim()
}

/** What stage `turn` of a round holds (0: its opening answers). */
export function stageKind(round: Pick<Round, 'discussStyle' | 'discussion'>, turn: number): StageKind {
  if (turn === 0) return 'opening'
  if (round.discussStyle !== 'debate') return 'round'
  return round.discussion?.[turn - 1]?.closing ? 'closing' : 'turn'
}

/** The rounds of discussion held so far; in a debate, its turns, without the closing statements. */
export function turnsHeld(round: Pick<Round, 'discussion'>): number {
  return (round.discussion ?? []).filter((turn) => !turn.closing).length
}

/**
 * Each seat's final answer in a round: its reply in the last stage it answered in (the opening
 * answers, or a round of the discussion), and that stage. In a debate the turns hold messages, not
 * answers: a seat's final answer is its closing statement, or its opening answer when it gave none.
 * Seats with no answer are left out.
 */
export function finalAnswers(round: Round): Map<string, { text: string; turn: number }> {
  const answers = new Map<string, { text: string; turn: number }>()
  stagesOf(round).forEach((stage, turn) => {
    if (stageKind(round, turn) === 'turn') return
    for (const id of stage.panel) {
      const agent = stage.agents[id]
      if (hasAnswer(agent)) answers.set(id, { text: agent.text, turn })
    }
  })
  return answers
}

function isAtWork(agent: AgentRun | null | undefined): boolean {
  return !!agent && (agent.status === 'running' || agent.status === 'queued')
}

/** How one round stands: running while a seat or the administrator works, then done or failed. */
export function roundStatus(round: Round): RunStatus {
  if (stagesOf(round).some((stage) => Object.values(stage.agents).some(isAtWork))) return 'running'
  if (!round.admin) return 'error'
  if (isAtWork(round.admin)) return 'running'
  return round.admin.status === 'done' && round.admin.report ? 'done' : 'error'
}

/** Running while any round is at work; otherwise as its last round ended. */
export function runStatus(run: Run): RunStatus {
  const rounds = roundsOf(run)
  if (rounds.some((round) => roundStatus(round) === 'running')) return 'running'
  return roundStatus(rounds[rounds.length - 1])
}
