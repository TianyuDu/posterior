import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  allEffortName,
  effortAt,
  effortsFor,
  seatAsRan,
  seatDetail,
  type AgentId,
  type AgentInfo,
  type PosteriorApi,
  type Run,
  type Seat,
  type SeatSpec,
  type Settings
} from '../../shared/types'
import { quickRun } from '../../shared/quickTest'

declare global {
  interface Window {
    api: PosteriorApi
  }
}

export const api: PosteriorApi = window.api

export const AGENT_META: Record<AgentId, { name: string; vendor: string; color: string }> = {
  claude: { name: 'Claude Code', vendor: 'Anthropic', color: '#d97757' },
  codex: { name: 'Codex', vendor: 'OpenAI', color: '#10a37f' },
  gemini: { name: 'Gemini', vendor: 'Google', color: '#4c8df6' },
  kimi: { name: 'Kimi', vendor: 'Moonshot AI', color: '#8b5cf6' }
}

export const agentName = (id: AgentId): string => AGENT_META[id]?.name ?? id

export interface SeatInfo {
  seat: Seat
  /** The CLI's name ("Claude Code"). */
  name: string
  /** "opus · high"; "#2" when the panel seats the same CLI twice with the same settings; or ''. */
  detail: string
  /** "Claude Code (opus · high)" */
  full: string
  color: string
}

/** How a seat is named in the window: with the effort it ran with (low effort can lower it). */
export function seatInfo(run: Run, seatId: string): SeatInfo {
  const seat = seatAsRan(run, seatId)
  const meta = AGENT_META[seat.agent]
  let detail = seatDetail(seat)
  // Every seat of the panel, so a seat keeps its name in a follow-up that asked only some of them.
  const all = run.seats ? Object.keys(run.seats) : run.panel
  const twins = all.filter((id) => {
    const other = seatAsRan(run, id)
    return other.agent === seat.agent && seatDetail(other) === seatDetail(seat)
  })
  if (twins.length > 1) detail = [detail, `#${twins.indexOf(seatId) + 1}`].filter(Boolean).join(' ')
  return { seat, name: meta.name, detail, full: detail ? `${meta.name} (${detail})` : meta.name, color: meta.color }
}

/**
 * A seat's name in running text, as short as tells it apart on its panel (#136): its CLI's name when it
 * is the panel's only seat of that CLI ("Gemini"); with its model where the CLI's seats run different
 * models ("Claude Code (fable)"); else its whole name ("Claude Code (opus · high #2)"). The whole name
 * at every mention ("Gemini (gemini-4-hydrogen · low)'s estimate") made replies and summaries hard to read.
 */
export function shortSeatName(run: Run, seatId: string): string {
  const info = seatInfo(run, seatId)
  const all = run.seats ? Object.keys(run.seats) : run.panel
  const model = (id: string) => seatAsRan(run, id).model.replace(/^[\w.-]+\//, '')
  const same = all.filter((id) => seatAsRan(run, id).agent === info.seat.agent)
  if (same.length <= 1) return info.name
  const mine = model(seatId)
  return mine && same.filter((id) => model(id) === mine).length === 1 ? `${info.name} (${mine})` : info.full
}

/**
 * The administrator and the panelists only see "Panelist A"; the user sees which model that was, by the
 * shortest name that tells the seat apart (`shortSeatName`), since a summary or a reply names the
 * panelists many times over. The whole name is on each pane, message, matrix column and share.
 */
export function deanonymize(text: string, run: Run): string {
  const labels = run.labels
  const name = (label: string) => (labels[label] ? shortSeatName(run, labels[label]) : `Panelist ${label}`)
  return (
    text
      // "Panelists A, B and C" -> "Claude Code, Codex and Gemini"
      .replace(/\bPanelists ([A-Z](?:(?:,\s*|,?\s+and\s+|\s*&\s*)[A-Z])+)\b/g, (_m, list: string) =>
        list.replace(/\b([A-Z])\b/g, (_l, label: string) => name(label))
      )
      // "Panelist A" -> "Claude Code"
      .replace(/\bPanelist ([A-Z])\b/g, (match, label: string) => (labels[label] ? name(label) : match))
  )
}

/** Short label for a model id: its display name when the CLI lists it. */
export function modelLabel(agent: AgentInfo | undefined, model: string): string {
  if (!model) return ''
  return agent?.models.find((m) => m.id === model)?.label ?? model
}

/** What a seat will run, when the settings and not the seat decide it. */
export interface Planned {
  /** The model it will run, as its CLI takes it ('' = the default model). */
  model: string
  /** The effort it will run at ('' = the CLI's default). */
  effort: string
  /** A quick test chose both (#135), or one effort is given to every model (#127). */
  by: 'quick' | 'effort'
  /** A quick test that knows no cheaper model of the seat's CLI: the seat keeps its own model. */
  keptModel?: boolean
}

/**
 * What a seat will run while the settings decide it, worked out as the orchestrator will when the CLI
 * starts (`runAs`), so the cards follow the chips (#129): under a quick test, the cheap model of its
 * CLI at its lowest effort; with one effort given to every model, its own model at that level as the
 * model takes it. null: the seat runs as it says.
 */
export function plannedSeat(agents: AgentInfo[], settings: Settings, seat: SeatSpec): Planned | null {
  const info = agents.find((a) => a.id === seat.agent)
  const own = seat.model || settings.agents[seat.agent]?.model.trim() || ''
  if (settings.quickTest) {
    const quick = quickRun(info, settings.agents[seat.agent]?.quickModel ?? '', own)
    return { model: quick.quickModel || seat.model, effort: quick.effort, by: 'quick', keptModel: !quick.quickModel }
  }
  const level = settings.allEffort
  if (!level) return null
  return { model: seat.model, effort: effortAt(effortsFor(info, own), level), by: 'effort' }
}

/** What a card's tooltip and a seat's menu add while the settings decide what the seat runs. '' otherwise. */
export function plannedNote(agents: AgentInfo[], settings: Settings, seat: SeatSpec, planned: Planned | null, who = 'this seat'): string {
  if (!planned) return ''
  const effort = planned.effort ? `${planned.effort} effort` : 'its default effort'
  if (planned.by === 'quick') {
    const info = agents.find((a) => a.id === seat.agent)
    if (planned.keptModel) {
      return `Quick test is on, so ${who} runs at ${effort}, its lowest. No cheaper model of ${info?.name ?? 'its CLI'} is known, so it keeps its own model; Settings can name one for quick tests.`
    }
    const which = settings.agents[seat.agent]?.quickModel
      ? `the model Settings names for quick tests of ${info?.name ?? 'its CLI'}`
      : `the cheapest model ${info?.name ?? 'its CLI'} offers`
    return `Quick test is on, so ${who} runs ${modelLabel(info, planned.model)} at ${effort}: ${which}, at its lowest effort, whatever is chosen here. Turn Quick test off to use its own model and effort again.`
  }
  const own = seat.effort && seat.effort !== planned.effort ? `, not at its own ${seat.effort}` : ''
  return `${allEffortName(settings.allEffort)} is on for every model, so ${who} runs at ${planned.effort || 'its default effort'}${own}. Choose Each seat's own on the effort chip to use its own effort again.`
}

/** Re-render every `interval` ms while `active` (for live timers). */
export function useNow(active: boolean, interval = 1000): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), interval)
    return () => clearInterval(timer)
  }, [active, interval])
  return now
}

/** Keep a scroll container pinned to the bottom while new content streams in, unless the user scrolled up. */
export function useStickToBottom<T extends HTMLElement>(dep: unknown) {
  const ref = useRef<T | null>(null)
  const pinned = useRef(true)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const onScroll = () => {
      pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40
    }
    el.addEventListener('scroll', onScroll)
    return () => el.removeEventListener('scroll', onScroll)
  }, [])
  useLayoutEffect(() => {
    const el = ref.current
    if (el && pinned.current) el.scrollTop = el.scrollHeight
  }, [dep])
  return ref
}

export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000))
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  return `${minutes}m ${String(seconds % 60).padStart(2, '0')}s`
}

export function elapsed(startedAt: number | null, endedAt: number | null, now: number): string | null {
  if (!startedAt) return null
  return formatElapsed((endedAt ?? now) - startedAt)
}

export function timeAgo(ts: number, now = Date.now()): string {
  const diff = now - ts
  const minute = 60_000
  if (diff < minute) return 'just now'
  if (diff < 60 * minute) return `${Math.floor(diff / minute)}m ago`
  if (diff < 24 * 60 * minute) return `${Math.floor(diff / (60 * minute))}h ago`
  const date = new Date(ts)
  const yesterday = new Date(now - 24 * 60 * minute)
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday'
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  return message.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
}

/** "840 B", "12 KB", "3.4 MB": a file's size, as Finder would round it. */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`
  if (bytes < 999_500) return `${Math.round(bytes / 1000)} KB`
  const mb = bytes / 1_000_000
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb)} MB`
}
