import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { effortsFor, type AgentId, type AgentInfo, type SeatSpec } from '../../../shared/types'
import { AGENT_META, modelLabel } from '../lib'

export { modelLabel }

/**
 * A seat's model and effort on its card: "Fable · max". While the settings decide what the seat runs,
 * what it will run, with its own struck through beside it where they differ, so the cards follow the
 * chips: with one effort for every model (#129) "Fable · max low", the effort alone; under a quick
 * test (#135) "Fable · max Haiku · low", the model too. `model` and `planned.model` are names to show.
 */
export function SeatDetail({
  model,
  effort,
  planned,
  low
}: {
  model: string
  effort: string
  planned: { model: string; effort: string } | null
  /** The planned part in amber: low effort or a quick test, where the answers are shallower. */
  low?: boolean
}) {
  const own = [model, effort].filter(Boolean).join(' · ')
  if (planned === null || (planned.model === model && planned.effort === effort)) {
    return own ? <span className="seat-detail">{own}</span> : null
  }
  const given = `effort-given ${low ? 'low' : ''}`
  if (planned.model === model) {
    return (
      <span className="seat-detail">
        {model && `${model} · `}
        {effort && <s className="effort-own">{effort}</s>}
        {effort && ' '}
        <span className={given}>{planned.effort || 'default'}</span>
      </span>
    )
  }
  return (
    <span className="seat-detail">
      {own && <s className="effort-own">{own}</s>}
      {own && ' '}
      <span className={given}>{[planned.model, planned.effort].filter(Boolean).join(' · ') || 'default'}</span>
    </span>
  )
}

interface Props {
  agents: AgentInfo[]
  value: SeatSpec
  onChange(next: SeatSpec): void
  onClose(): void
  /** Show a CLI picker (the administrator can be any CLI). */
  pickAgent?: boolean
  /** Model the seat uses when none is chosen (from Settings), shown as the default. */
  defaultModel?: (agent: AgentId) => string
  /** While the settings decide what the seat runs (a quick test, one effort for every model): what that means for it. */
  givenNote?: string
  /** That note is about the model too (a quick test), so it goes above the models. */
  givenModel?: boolean
  footer?: ReactNode
}

/** A small popover to choose a seat's model and effort (and, for the administrator, its CLI). */
export function SeatMenu({ agents, value, onChange, onClose, pickAgent, defaultModel, givenNote, givenModel, footer }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const agent = agents.find((a) => a.id === value.agent)
  const listed = agent?.models.some((m) => m.id === value.model) ?? false
  const [custom, setCustom] = useState(value.model && !listed ? value.model : '')
  const efforts = effortsFor(agent, value.model)
  const fallbackModel = defaultModel?.(value.agent) || ''
  const cliDefault = agent?.models.find((m) => m.isDefault)

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    // Defer so the click that opened the menu doesn't close it.
    const t = setTimeout(() => document.addEventListener('mousedown', onDown), 0)
    window.addEventListener('keydown', onKey)
    return () => {
      clearTimeout(t)
      document.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [onClose])

  // An effort the new model doesn't support falls back to the default.
  const setModel = (model: string) => {
    const allowed = effortsFor(agent, model)
    onChange({ ...value, model, effort: allowed.includes(value.effort) ? value.effort : '' })
  }

  return (
    <div className="seat-menu" ref={ref} role="dialog" onMouseDown={(e) => e.stopPropagation()}>
      {pickAgent && (
        <section>
          <h4>Agent</h4>
          <div className="seat-options">
            {agents.map((a) => (
              <button
                key={a.id}
                className={a.id === value.agent ? 'on' : ''}
                onClick={() => onChange({ agent: a.id, model: '', effort: '' })}
              >
                <span className="agent-dot" style={{ background: AGENT_META[a.id].color }} />
                {a.name}
              </button>
            ))}
          </div>
        </section>
      )}

      <section>
        <h4>Model</h4>
        {givenNote && givenModel && <p className="seat-given">{givenNote}</p>}
        <ul className="seat-models">
          <li>
            <button className={!value.model ? 'on' : ''} onClick={() => setModel('')}>
              <span>Default</span>
              <span className="muted small">
                {fallbackModel
                  ? `${modelLabel(agent, fallbackModel)} (from Settings)`
                  : cliDefault
                    ? cliDefault.label
                    : `${agent?.name ?? 'The CLI'}'s own default`}
              </span>
              {!value.model && <Check size={13} />}
            </button>
          </li>
          {agent?.models.map((m) => (
            <li key={m.id}>
              <button className={value.model === m.id ? 'on' : ''} onClick={() => setModel(m.id)}>
                <span>{m.label}</span>
                <span className="muted small mono">{m.id === m.label ? '' : m.id}</span>
                {value.model === m.id && <Check size={13} />}
              </button>
            </li>
          ))}
        </ul>
        <input
          className="seat-custom"
          placeholder="Other model id…"
          value={custom}
          spellCheck={false}
          onChange={(e) => setCustom(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && custom.trim()) setModel(custom.trim())
          }}
          onBlur={() => {
            if (custom.trim() && custom.trim() !== value.model) setModel(custom.trim())
          }}
        />
      </section>

      <section>
        <h4>Effort</h4>
        {givenNote && !givenModel && <p className="seat-given">{givenNote}</p>}
        {efforts.length === 0 ? (
          <p className="muted small">This model has no effort setting.</p>
        ) : (
          <div className="seat-options">
            <button className={!value.effort ? 'on' : ''} onClick={() => onChange({ ...value, effort: '' })}>
              Default
            </button>
            {efforts.map((e) => (
              <button key={e} className={value.effort === e ? 'on' : ''} onClick={() => onChange({ ...value, effort: e })}>
                {e}
              </button>
            ))}
          </div>
        )}
      </section>

      {footer && <footer>{footer}</footer>}
    </div>
  )
}
