import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  screen,
  shell,
  type MenuItemConstructorOptions,
  type Rectangle
} from 'electron'
import { AGENT_SOCKET, DEFAULT_AGENT_DAILY_LIMIT, SOCKET_ENV } from '../shared/agentProtocol'
import {
  AGENT_IDS,
  type AgentId,
  type AgentInfo,
  type AgentQuota,
  type AgentSettings,
  type MenuAction,
  type PlatformInfo,
  type Run,
  type RunMode,
  type Settings,
  type StartRunInput,
  type UpdateCheck,
  allEffortOf,
  runStatus,
  stageOf
} from '../shared/types'
import { AgentApi } from './agentApi'
import { DRIVERS, driverFor } from './agents'
import { describeFiles, removeAttachments } from './attachments'
import { openDevWindow, type DevWindow } from './devWindow'
import { agentEnv, commandVersion, which } from './env'
import { Orchestrator } from './orchestrator'
import { formerDataFolder, settleInterrupted, Store } from './store'
import { modelCatalog, validModel, agyCatalog } from './models'
import { checkRelease, releasePage } from './release'
import { reportsRoot } from './reports'
import { claudeAccount, claudeQuota, claudeStatusLineSettings, codexAccount, codexQuota, kimiQuota, type AccountInfo } from './quota'
import { TerminalManager } from './terminals'
import { backfillUsage } from './transcripts'
import { isNewer, latestVersion, updateHint } from './updates'
import {
  assertDiscuss,
  assertDiscussStyle,
  assertFolder,
  assertFollowUp,
  assertRound,
  assertRunId,
  assertSeat,
  assertSeatKey,
  assertTurn
} from './validate'

app.setName('Posterior')

// An install from before the rename keeps its data folder (see formerDataFolder). A test copy
// names its own folder with --user-data-dir, and that is left alone.
if (!app.commandLine.hasSwitch('user-data-dir')) {
  const former = formerDataFolder(app.getPath('appData'), app.getName())
  if (former) app.setPath('userData', former)
}

/**
 * `--hidden`: the window is never put on screen and the app stays out of the Dock. A copy started
 * to test the app runs this way, so it can't appear in front of someone working on the same Mac.
 * It is driven and looked at over the DevTools protocol.
 */
const startHidden = app.commandLine.hasSwitch('hidden')
if (startHidden) app.dock?.hide()

/**
 * `--update-feed=<address>`, in a copy started from source only: the list of releases is read
 * from there and not from GitHub, to try the notice about a new release in a test copy.
 */
const updateFeed = app.isPackaged ? '' : app.commandLine.getSwitchValue('update-feed')

let mainWindow: BrowserWindow | null = null
let store: Store
let orchestrator: Orchestrator
let terminals: TerminalManager
let settings: Settings
/** Agent access (#124): the socket agents such as Claude Code reach the app through. */
let agentApi: AgentApi | null = null
let agentCache: AgentInfo[] | null = null
/** Set under `electron-vite dev`: how the window was left, for the app's next restart. */
let devWindow: DevWindow | null = null
/** True after a restart that found the app in the background: the window waits out of sight. */
let quiet = false
/** Shows the window once it has painted and may be seen. */
let showWindow: (() => void) | null = null
let quitting = false

// ---------------------------------------------------------------------------
// settings

function defaultSettings(): Settings {
  const agents = {} as Record<AgentId, AgentSettings>
  for (const id of AGENT_IDS) {
    agents[id] = { enabled: id === 'claude' || id === 'codex', model: '', quickModel: '', binPath: '', extraArgs: '' }
  }
  return {
    agents,
    adminAgent: 'claude',
    research: false,
    askForRanking: true,
    timeoutMinutes: 15,
    runMode: 'terminal',
    reports: false,
    reportsFolder: '',
    checkForUpdates: true,
    hearEachOther: false,
    allEffort: '',
    developerMode: false,
    quickTest: false,
    discussRounds: 0,
    discussStyle: 'rounds',
    agentAccess: false,
    agentDailyLimit: DEFAULT_AGENT_DAILY_LIMIT
  }
}

function sanitizeSettings(input: Partial<Settings> | null | undefined): Settings {
  const base = defaultSettings()
  if (!input || typeof input !== 'object') return base
  const agents = { ...base.agents }
  for (const id of AGENT_IDS) {
    const given = (input.agents?.[id] ?? {}) as Partial<AgentSettings>
    agents[id] = {
      enabled: typeof given.enabled === 'boolean' ? given.enabled : base.agents[id].enabled,
      model: typeof given.model === 'string' && validModel(given.model.trim()) ? given.model.trim() : '',
      quickModel: typeof given.quickModel === 'string' && validModel(given.quickModel.trim()) ? given.quickModel.trim() : '',
      binPath: typeof given.binPath === 'string' ? given.binPath.trim() : '',
      extraArgs: typeof given.extraArgs === 'string' ? given.extraArgs.trim() : ''
    }
  }
  const timeout = Number(input.timeoutMinutes)
  // An effort for every model; a settings file from before #127 says low effort as developerMode.
  const allEffort = allEffortOf(input)
  return {
    agents,
    adminAgent: AGENT_IDS.includes(input.adminAgent as AgentId) ? (input.adminAgent as AgentId) : base.adminAgent,
    research: typeof input.research === 'boolean' ? input.research : base.research,
    askForRanking: typeof input.askForRanking === 'boolean' ? input.askForRanking : base.askForRanking,
    timeoutMinutes: Number.isFinite(timeout) ? Math.min(120, Math.max(1, Math.round(timeout))) : base.timeoutMinutes,
    runMode: (['terminal', 'headless'] as RunMode[]).includes(input.runMode as RunMode) ? (input.runMode as RunMode) : base.runMode,
    reports: typeof input.reports === 'boolean' ? input.reports : base.reports,
    reportsFolder: reportsFolderOf(input.reportsFolder),
    checkForUpdates: typeof input.checkForUpdates === 'boolean' ? input.checkForUpdates : base.checkForUpdates,
    hearEachOther: typeof input.hearEachOther === 'boolean' ? input.hearEachOther : base.hearEachOther,
    allEffort,
    developerMode: allEffort === 'low',
    quickTest: input.quickTest === true,
    discussRounds: assertDiscuss(input.discussRounds),
    discussStyle: assertDiscussStyle(input.discussStyle),
    agentAccess: typeof input.agentAccess === 'boolean' ? input.agentAccess : base.agentAccess,
    agentDailyLimit: Number.isFinite(Number(input.agentDailyLimit))
      ? Math.min(100, Math.max(1, Math.round(Number(input.agentDailyLimit))))
      : base.agentDailyLimit
  }
}

/** The reports folder as given in Settings: an absolute path, or '' for the app's own. */
function reportsFolderOf(value: unknown): string {
  const folder = typeof value === 'string' ? value.trim() : ''
  return folder && path.isAbsolute(folder) && folder.length < 2000 ? path.normalize(folder) : ''
}

/** The folder reports are saved in now. */
function reportsDir(): string {
  return reportsRoot(settings.reportsFolder, app.getPath('userData'))
}

/**
 * Show saved reports in Finder: a seat's file, a run's folder, or the folder all
 * reports go to. The paths come from the saved run and the settings; the one
 * path the window may give is the folder being chosen in Settings.
 */
async function revealReports(runId: unknown, key: unknown, folder: unknown, turn?: unknown): Promise<void> {
  if (runId === undefined || runId === null) {
    const root = reportsFolderOf(folder) || reportsDir()
    // The app's own folder is made on demand; a chosen one that has gone is reported, not made.
    if (root === reportsRoot('', app.getPath('userData'))) fs.mkdirSync(root, { recursive: true })
    if (!fs.existsSync(root)) throw new Error(`The reports folder ${root} isn't there. Choose another one in Settings.`)
    const failed = await shell.openPath(root)
    if (failed) throw new Error(failed)
    return
  }
  const run = await loadRun(assertRunId(runId))
  if (!run?.reportsDir) throw new Error('This panel saved no reports.')
  // A reply in the panel's discussion has a file of its own.
  const stage = stageOf(run, assertTurn(turn))
  const file = key === undefined || key === null ? null : (stage?.agents[assertSeatKey(key)]?.reportFile ?? null)
  if (file && fs.existsSync(file)) {
    shell.showItemInFolder(file)
    return
  }
  if (!fs.existsSync(run.reportsDir)) {
    throw new Error(`The reports are no longer in ${run.reportsDir}. They may have been moved or deleted.`)
  }
  if (file) throw new Error(`The report is no longer at ${file}. It may have been moved or deleted.`)
  const failed = await shell.openPath(run.reportsDir)
  if (failed) throw new Error(failed)
}

/** The folder that holds the copies of attached files, one folder per run. */
function attachmentsRoot(): string {
  return path.join(app.getPath('userData'), 'attachments')
}

/** Show the copies of a run's attached files in Finder. The path comes from the saved run, never from the window. */
async function revealAttachments(runId: unknown): Promise<void> {
  const id = assertRunId(runId)
  const run = orchestrator.get(id) ?? store.readRun(id)
  if (!run?.filesDir || !run.files?.length) throw new Error('This panel has no attached files.')
  if (!fs.existsSync(run.filesDir)) throw new Error('The copies of the attached files are no longer there.')
  const only = run.files.length === 1 ? path.join(run.filesDir, path.basename(run.files[0].name)) : null
  if (only && fs.existsSync(only)) {
    shell.showItemInFolder(only)
    return
  }
  const failed = await shell.openPath(run.filesDir)
  if (failed) throw new Error(failed)
}

// ---------------------------------------------------------------------------
// a newer release of the app

/**
 * Looks for a newer release. By itself the app looks only in the download (a copy started
 * from source is updated with git) and only while that is on in Settings; Check for Updates…
 * always looks.
 */
async function checkForUpdate(manual: boolean): Promise<UpdateCheck> {
  const current = app.getVersion()
  const byItself = settings.checkForUpdates && (app.isPackaged || !!updateFeed)
  if (!manual && !byItself) return { current, status: 'off', update: null }
  return checkRelease(current, process.arch, manual, updateFeed || undefined)
}

// ---------------------------------------------------------------------------
// agents

async function resolveBin(id: AgentId): Promise<string | null> {
  const env = await agentEnv()
  const override = settings.agents[id].binPath
  const { bin, fallbackBin } = DRIVERS[id]
  if (override) return which(override, env)
  return which(bin, env) ?? (fallbackBin ? which(fallbackBin, env) : null)
}

async function detectAgents(refresh = false): Promise<AgentInfo[]> {
  if (agentCache && !refresh) return agentCache
  const env = await agentEnv()
  agentCache = await Promise.all(
    AGENT_IDS.map(async (id) => {
      const file = await resolveBin(id)
      const driver = driverFor(id, file)
      // Gemini through agy has no local model list: agy reports it.
      const catalog =
        id === 'gemini' && file && path.basename(file) === 'agy' ? await agyCatalog(file, env) : modelCatalog(id, env)
      const [version, latest] = file ? await Promise.all([commandVersion(file, env), latestVersion(driver.bin)]) : [null, null]
      const newer = version && latest && isNewer(latest, version) ? latest : null
      return {
        id,
        name: driver.name,
        vendor: driver.vendor,
        bin: driver.bin,
        path: file,
        version,
        update: newer && file ? { version: newer, command: updateHint(driver.bin, file) } : null,
        installed: !!file,
        verified: driver.verified,
        note: driver.note,
        terminal: !!driver.interactive,
        models: catalog.models,
        efforts: catalog.efforts
      }
    })
  )
  return agentCache!
}

// ---------------------------------------------------------------------------
// platform

/**
 * The machine this copy runs on, for the note at the foot of the sidebar (#143): the system and its
 * version (macOS's own, not its kernel's, which is what `os.release()` gives), the processor and the
 * memory installed. Nothing that names the machine or its user.
 */
function platformInfo(): PlatformInfo {
  const cpus = os.cpus()
  return {
    platform: process.platform,
    version: process.getSystemVersion(),
    arch: process.arch,
    cpu: cpus[0]?.model ?? '',
    cores: cpus.length,
    memory: os.totalmem()
  }
}

// ---------------------------------------------------------------------------
// agent access

/**
 * The command that connects Claude Code to this copy of the app (#124): it registers the bridge, run by
 * the app's own Electron as plain Node, as an MCP server for all of the user's projects. The socket is
 * named only when the data folder isn't one the bridge looks in by itself (a test copy's).
 */
function agentCommand(socket: string): string {
  const quote = (value: string) => (/^[\w@%+=:,./-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`)
  const usual = ['Posterior', 'Consensus'].map((name) => path.join(app.getPath('appData'), name, AGENT_SOCKET))
  const env = ['-e ELECTRON_RUN_AS_NODE=1', ...(usual.includes(socket) ? [] : [`-e ${SOCKET_ENV}=${quote(socket)}`])]
  return `claude mcp add --scope user posterior ${env.join(' ')} -- ${quote(process.execPath)} ${quote(path.join(__dirname, 'bridge.js'))} mcp`
}

// ---------------------------------------------------------------------------
// window + menu

function send(channel: string, ...args: unknown[]): void {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send(channel, ...args)
}

/** A remembered place for the window, unless no screen shows it any more. */
function onScreen(bounds: Rectangle | undefined): Rectangle | undefined {
  if (!bounds) return undefined
  const area = screen.getDisplayMatching(bounds).workArea
  const across = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x)
  const down = Math.min(bounds.y + bounds.height, area.y + area.height) - Math.max(bounds.y, area.y)
  return across >= 200 && down >= 100 ? bounds : undefined
}

/** Notes how the window is now, for the app that replaces this one when the dev server restarts it. */
function noteWindow(): void {
  if (!devWindow || quitting) return
  const win = mainWindow && !mainWindow.isDestroyed() ? mainWindow : null
  devWindow.save({ active: app.isActive(), bounds: win?.getNormalBounds() })
}

/** The app's user has switched to it: a window that waited out of sight may show. */
function reveal(): void {
  if (!quiet) return
  quiet = false
  showWindow?.()
}

function createWindow(): void {
  // A restart by the dev server puts the window back where it was.
  const before = devWindow?.before
  if (devWindow) devWindow.before = null
  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    ...onScreen(before?.bounds),
    minWidth: 1000,
    minHeight: 640,
    show: false,
    title: 'Posterior',
    titleBarStyle: 'hiddenInset',
    trafficLightPosition: { x: 18, y: 20 },
    vibrancy: 'sidebar',
    // The window is glass (styles.css). 'active' keeps the desktop blurred behind it while another
    // app is in front; left to follow the window, macOS draws an inactive window's blur flat.
    visualEffectState: 'active',
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  mainWindow = win

  let painted = false
  showWindow = () => {
    if (painted && !startHidden && !quiet && !win.isDestroyed()) win.show()
  }
  win.once('ready-to-show', () => {
    painted = true
    showWindow?.()
    noteWindow()
  })
  win.on('moved', noteWindow)
  win.on('resized', noteWindow)
  win.on('closed', () => {
    mainWindow = null
    noteWindow()
  })

  // Links in answers open in the default browser, never inside the app.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url !== mainWindow?.webContents.getURL()) {
      event.preventDefault()
      if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    }
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }
}

function buildMenu(): void {
  const menuAction = (action: MenuAction) => () => {
    if (!mainWindow) createWindow()
    send('menu', action)
  }
  const template: MenuItemConstructorOptions[] = [
    {
      label: 'Posterior',
      submenu: [
        { role: 'about' },
        { label: 'Check for Updates…', click: menuAction('check-updates') },
        { type: 'separator' },
        { label: 'Settings…', accelerator: 'Cmd+,', click: menuAction('settings') },
        { type: 'separator' },
        { role: 'services' },
        { type: 'separator' },
        { role: 'hide' },
        { role: 'hideOthers' },
        { role: 'unhide' },
        { type: 'separator' },
        { role: 'quit' }
      ]
    },
    {
      label: 'File',
      submenu: [
        { label: 'New Panel', accelerator: 'Cmd+N', click: menuAction('new') },
        {
          label: 'Show Runs Folder',
          click: () => void shell.openPath(store.runsDir)
        },
        {
          label: 'Show Reports Folder',
          click: () => void revealReports(undefined, undefined, undefined).catch((err) => dialog.showErrorBox('Reports folder', (err as Error).message))
        },
        { type: 'separator' },
        { role: 'close' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---------------------------------------------------------------------------
// IPC

// Kimi's usage is fetched live (it starts its local server for a moment), so keep it briefly.
let kimiCache: { at: number; value: AgentQuota } | null = null
let kimiPending: Promise<AgentQuota> | null = null

// Who is signed in changes rarely, and asking starts each CLI for a moment, so keep the answers longer.
const accountCache = new Map<AgentId, { at: number; value: AccountInfo }>()
const accountPending = new Map<AgentId, Promise<AccountInfo>>()

async function accountOf(id: 'claude' | 'codex', bin: string, env: NodeJS.ProcessEnv, refresh: boolean): Promise<AccountInfo> {
  const cached = accountCache.get(id)
  if (cached && !refresh && Date.now() - cached.at < 600_000) return cached.value
  let pending = accountPending.get(id)
  if (!pending) {
    pending = (id === 'claude' ? claudeAccount(bin, env) : codexAccount(bin, env)).finally(() => accountPending.delete(id))
    accountPending.set(id, pending)
  }
  const value = await pending
  accountCache.set(id, { at: Date.now(), value })
  return value
}

function withAccount(quota: AgentQuota, info: AccountInfo): AgentQuota {
  return {
    ...quota,
    account: info.account,
    plan: quota.plan ?? info.plan,
    note: [quota.note, info.note].filter(Boolean).join('\n') || null
  }
}

async function readQuotas(refresh: boolean): Promise<AgentQuota[]> {
  const agents = await detectAgents()
  const env = await agentEnv()
  const quotaDir = path.join(app.getPath('userData'), 'quota')
  const out: AgentQuota[] = []
  for (const agent of agents) {
    if (!agent.installed || !agent.path) continue
    if (agent.id === 'claude') out.push(withAccount(claudeQuota(quotaDir), await accountOf('claude', agent.path, env, refresh)))
    else if (agent.id === 'codex') out.push(withAccount(codexQuota(env), await accountOf('codex', agent.path, env, refresh)))
    else if (agent.id === 'kimi') {
      if (refresh || !kimiCache || Date.now() - kimiCache.at > 120_000) {
        kimiPending ??= kimiQuota(agent.path, path.join(app.getPath('userData'), 'workspaces', 'kimi'), env).finally(() => {
          kimiPending = null
        })
        kimiCache = { at: Date.now(), value: await kimiPending }
      }
      out.push(kimiCache.value)
    }
  }
  return out
}

async function loadRun(id: string): Promise<Run | null> {
  const env = await agentEnv()
  const live = orchestrator.get(id)
  if (live) return live
  const stored = store.readRun(id)
  if (!stored) return null
  // A run saved before the app collected tokens: read them once from the sessions it recorded.
  try {
    if (backfillUsage(stored, env)) store.writeRun(stored)
  } catch (err) {
    console.error('Could not read the tokens of a saved run', err)
  }
  return settleInterrupted(stored)
}

function registerIpc(): void {
  ipcMain.handle('agents:detect', (_e, refresh?: boolean) => detectAgents(!!refresh))
  ipcMain.handle('settings:get', () => settings)
  ipcMain.handle('settings:save', async (_e, next: Settings) => {
    settings = sanitizeSettings(next)
    store.writeSettings(settings)
    await detectAgents(true) // binary paths may have changed
    await agentApi?.sync() // agent access may have been turned on or off
    return settings
  })
  ipcMain.handle('agent:status', () => agentApi?.status())
  ipcMain.handle('runs:list', () => store.listRuns())
  ipcMain.handle('runs:get', (_e, id: unknown) => loadRun(assertRunId(id)))
  ipcMain.handle('runs:delete', (_e, id: unknown) => {
    const runId = assertRunId(id)
    const live = orchestrator.get(runId)
    if (live && runStatus(live) === 'running') throw new Error('Stop the run before deleting it.')
    orchestrator.discard(runId) // closes its terminals
    store.deleteRun(runId)
    // The copies of its attached files are the app's own, and go with it.
    try {
      removeAttachments(attachmentsRoot(), runId)
    } catch (err) {
      console.error('Could not delete the attached files of a run', err)
    }
    send('runs:changed')
  })
  ipcMain.handle('runs:reveal', () => shell.openPath(store.runsDir).then(() => undefined))
  ipcMain.handle('folder:choose', async (_e, current?: unknown) => {
    const options = {
      title: 'Choose the folder the agents run in',
      buttonLabel: 'Choose',
      defaultPath: typeof current === 'string' && current ? current : undefined,
      properties: ['openDirectory' as const]
    }
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options)
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0]
  })
  ipcMain.handle('reports:choose', async (_e, current?: unknown) => {
    const options = {
      title: 'Choose the folder reports are saved in',
      buttonLabel: 'Choose',
      defaultPath: reportsFolderOf(current) || undefined,
      properties: ['openDirectory' as const, 'createDirectory' as const]
    }
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options)
    return result.canceled || !result.filePaths[0] ? null : result.filePaths[0]
  })
  ipcMain.handle('files:choose', async () => {
    const options = {
      title: 'Attach files to the question',
      buttonLabel: 'Attach',
      properties: ['openFile' as const, 'multiSelections' as const]
    }
    const result = mainWindow ? await dialog.showOpenDialog(mainWindow, options) : await dialog.showOpenDialog(options)
    return result.canceled || result.filePaths.length === 0 ? null : result.filePaths
  })
  ipcMain.handle('files:describe', (_e, paths?: unknown) => describeFiles(paths))
  ipcMain.handle('files:reveal', (_e, runId?: unknown) => revealAttachments(runId))
  ipcMain.handle('reports:reveal', (_e, runId?: unknown, key?: unknown, folder?: unknown, turn?: unknown) =>
    revealReports(runId, key, folder, turn)
  )
  ipcMain.handle('quota:get', (_e, refresh?: boolean) => readQuotas(!!refresh))
  ipcMain.handle('update:check', (_e, manual?: unknown) => checkForUpdate(manual === true))
  // The address is the one the app worked out from the release it found, never one from the window.
  ipcMain.handle('update:open', async () => {
    const page = releasePage()
    if (!page) throw new Error('No newer release has been found.')
    await shell.openExternal(page)
  })
  ipcMain.handle('app:from-source', () => !app.isPackaged)
  ipcMain.handle('app:platform', () => platformInfo())
  ipcMain.handle('run:start', (_e, input: StartRunInput) =>
    orchestrator.start({
      question: String(input?.question ?? ''),
      seats: Array.isArray(input?.seats) ? input.seats.map(assertSeat) : [],
      research: !!input?.research,
      admin: assertSeat(input?.admin),
      mode: input?.mode === 'headless' ? 'headless' : 'terminal',
      folder: assertFolder(input?.folder),
      reports: !!input?.reports,
      // Checked again where the panel starts (describeFiles), just before they are copied.
      files: Array.isArray(input?.files) ? input.files : undefined,
      discuss: assertDiscuss(input?.discuss),
      discussStyle: assertDiscussStyle(input?.discussStyle)
    })
  )
  ipcMain.handle('run:follow-up', (_e, runId: unknown, input: unknown) =>
    orchestrator.askFollowUp(assertRunId(runId), assertFollowUp(input))
  )
  ipcMain.handle('run:stop', (_e, runId: unknown, key: unknown, round?: unknown, turn?: unknown) =>
    orchestrator.stopAgent(assertRunId(runId), assertSeatKey(key), assertRound(round), assertTurn(turn))
  )
  ipcMain.handle('run:stop-all', (_e, runId: unknown) => orchestrator.stopRun(assertRunId(runId)))
  ipcMain.handle('run:summarize', (_e, runId: unknown, round?: unknown) =>
    orchestrator.summarizeNow(assertRunId(runId), assertRound(round))
  )
  ipcMain.handle('run:rerun-admin', (_e, runId: unknown, admin: unknown, round?: unknown) =>
    orchestrator.rerunAdmin(assertRunId(runId), assertSeat(admin), assertRound(round))
  )
  ipcMain.handle('run:end-sessions', (_e, runId: unknown) => orchestrator.endSessions(assertRunId(runId)))
  ipcMain.handle('run:reopen', (_e, runId: unknown, key: unknown, round?: unknown, turn?: unknown) =>
    orchestrator.reopenSession(assertRunId(runId), assertSeatKey(key), assertRound(round), assertTurn(turn))
  )

  // Terminals (fire-and-forget; unknown ids are ignored).
  const termId = (id: unknown) => (typeof id === 'string' && id.length < 200 ? id : '')
  ipcMain.on('term:attach', (_e, id: unknown) => terminals.attach(termId(id)))
  ipcMain.on('term:detach', (_e, id: unknown) => terminals.detach(termId(id)))
  ipcMain.on('term:input', (_e, id: unknown, data: unknown) => {
    if (typeof data === 'string' && data.length <= 1_000_000) terminals.write(termId(id), data)
  })
  ipcMain.on('term:resize', (_e, id: unknown, cols: unknown, rows: unknown) => {
    const c = Math.floor(Number(cols))
    const r = Math.floor(Number(rows))
    if (Number.isFinite(c) && Number.isFinite(r) && c <= 1000 && r <= 500) terminals.resize(termId(id), c, r)
  })
}

// ---------------------------------------------------------------------------
// lifecycle

app.whenReady().then(() => {
  store = new Store(app.getPath('userData'))
  settings = sanitizeSettings(store.readSettings())
  terminals = new TerminalManager((id, data, reset) => send('term:data', id, data, reset))
  orchestrator = new Orchestrator({
    store,
    tempRoot: path.join(app.getPath('temp'), 'posterior-runs'),
    workspaceRoot: path.join(app.getPath('userData'), 'workspaces'),
    terminals,
    reportsRoot: reportsDir,
    attachmentsRoot: attachmentsRoot(),
    claudeSettings: () => claudeStatusLineSettings(path.join(app.getPath('userData'), 'quota')),
    settings: () => settings,
    catalog: () => detectAgents(),
    resolveBin,
    emit: (run) => send('run:update', run),
    runsChanged: () => send('runs:changed'),
    idle: (run) => agentApi?.runIdle(run)
  })
  agentApi = new AgentApi({
    orchestrator,
    store,
    settings: () => settings,
    catalog: () => detectAgents(),
    loadRun,
    quotas: () => readQuotas(false),
    dataFolder: app.getPath('userData'),
    version: app.getVersion(),
    command: agentCommand
  })
  void agentApi.sync()

  app.setAboutPanelOptions({
    applicationName: 'Posterior',
    applicationVersion: app.getVersion(),
    credits: 'Ask a panel of AI agents. An administrator collects their answers.'
  })

  const devIcon = path.join(__dirname, '../../build/icon.png')
  if (!app.isPackaged && process.platform === 'darwin' && fs.existsSync(devIcon)) {
    app.dock?.setIcon(devIcon)
  }

  // Restarted by the dev server while its developer was in another app: the window comes back
  // out of sight, and shows when they switch to this app.
  devWindow = openDevWindow(app.getPath('temp'))
  quiet = !!devWindow?.before && !devWindow.before.active
  app.on('did-become-active', () => {
    reveal()
    noteWindow()
  })
  app.on('did-resign-active', noteWindow)

  registerIpc()
  buildMenu()
  createWindow()
  void detectAgents()

  app.on('activate', () => {
    reveal()
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('before-quit', () => {
  // The windows close next; the note keeps how they were before that.
  quitting = true
  orchestrator?.stopAll()
  agentApi?.close()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
