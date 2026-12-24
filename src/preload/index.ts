import { contextBridge, ipcRenderer, webUtils, type IpcRendererEvent } from 'electron'
import type { PosteriorApi, MenuAction, Run } from '../shared/types'

function subscribe<T extends unknown[]>(channel: string, cb: (...args: T) => void): () => void {
  const listener = (_event: IpcRendererEvent, ...args: unknown[]) => cb(...(args as T))
  ipcRenderer.on(channel, listener)
  return () => {
    ipcRenderer.removeListener(channel, listener)
  }
}

const api: PosteriorApi = {
  detectAgents: (refresh) => ipcRenderer.invoke('agents:detect', refresh),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),
  listRuns: () => ipcRenderer.invoke('runs:list'),
  getRun: (id) => ipcRenderer.invoke('runs:get', id),
  deleteRun: (id) => ipcRenderer.invoke('runs:delete', id),
  startRun: (input) => ipcRenderer.invoke('run:start', input),
  askFollowUp: (runId, input) => ipcRenderer.invoke('run:follow-up', runId, input),
  stopAgent: (runId, agentId, round, turn) => ipcRenderer.invoke('run:stop', runId, agentId, round, turn),
  summarizeNow: (runId, round) => ipcRenderer.invoke('run:summarize', runId, round),
  stopRun: (runId) => ipcRenderer.invoke('run:stop-all', runId),
  rerunAdmin: (runId, adminAgent, round) => ipcRenderer.invoke('run:rerun-admin', runId, adminAgent, round),
  revealRunsFolder: () => ipcRenderer.invoke('runs:reveal'),
  chooseFolder: (current) => ipcRenderer.invoke('folder:choose', current),
  chooseReportsFolder: (current) => ipcRenderer.invoke('reports:choose', current),
  revealReports: (runId, seatId, folder, turn) => ipcRenderer.invoke('reports:reveal', runId, seatId, folder, turn),
  chooseFiles: () => ipcRenderer.invoke('files:choose'),
  describeFiles: (paths) => ipcRenderer.invoke('files:describe', paths),
  // The window never sees more of the disk than this: the path of a file its user handed it.
  pathForFile: (file) => {
    try {
      return webUtils.getPathForFile(file)
    } catch {
      return ''
    }
  },
  revealAttachments: (runId) => ipcRenderer.invoke('files:reveal', runId),
  getQuotas: (refresh) => ipcRenderer.invoke('quota:get', refresh),
  checkForUpdate: (manual) => ipcRenderer.invoke('update:check', manual),
  openUpdatePage: () => ipcRenderer.invoke('update:open'),
  fromSource: () => ipcRenderer.invoke('app:from-source'),
  platform: () => ipcRenderer.invoke('app:platform'),
  agentStatus: () => ipcRenderer.invoke('agent:status'),
  endSessions: (runId) => ipcRenderer.invoke('run:end-sessions', runId),
  reopenSession: (runId, key, round, turn) => ipcRenderer.invoke('run:reopen', runId, key, round, turn),
  terminalAttach: (id) => ipcRenderer.send('term:attach', id),
  terminalDetach: (id) => ipcRenderer.send('term:detach', id),
  terminalInput: (id, data) => ipcRenderer.send('term:input', id, data),
  terminalResize: (id, cols, rows) => ipcRenderer.send('term:resize', id, cols, rows),
  onTerminalData: (cb) => subscribe<[string, string, boolean]>('term:data', cb),
  onRunUpdate: (cb) => subscribe<[Run]>('run:update', cb),
  onRunsChanged: (cb) => subscribe<[]>('runs:changed', cb),
  onMenu: (cb) => subscribe<[MenuAction]>('menu', cb)
}

contextBridge.exposeInMainWorld('api', api)
