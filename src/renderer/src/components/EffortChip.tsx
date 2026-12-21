import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, Gauge, Zap } from 'lucide-react'
import { allEffortName, type AllEffort, type Settings } from '../../../shared/types'

/** What each choice does, as the menu says it. */
const CHOICES: { level: AllEffort; label: string; note: string }[] = [
  { level: '', label: "Each seat's own", note: 'Each model runs at the effort its seat says.' },
  { level: 'low', label: 'Low effort', note: 'The lowest each model takes, so a test answers quickly. The answers are shallower.' },
  { level: 'medium', label: 'Medium', note: 'Medium, or the nearest level a model takes.' },
  { level: 'high', label: 'High', note: 'High, or the nearest level a model takes.' },
  { level: 'highest', label: 'Highest', note: 'The top level each model takes, such as max. The slowest, and it uses the most of your plans.' }
]

/** What a level does, for the chip's tooltip. */
const MEANING: Record<Exclude<AllEffort, ''>, string> = {
  low: 'its lowest thinking effort (low where the model takes it), so a test answers quickly; the answers are shallower',
  medium: 'medium effort, or the nearest level its model takes',
  high: 'high effort, or the nearest level its model takes',
  highest: 'the highest effort its model takes, which is the slowest and uses the most of your plans'
}

/**
 * One effort for every model (`Settings.allEffort`, #127), where a question is asked: in the question
 * box and the follow-up box. A capsule that opens a short menu: each seat's own effort, or low (the low
 * effort of #105, for quick tests of the app), medium, high or the highest for every model at once, the
 * administrator included. Low is amber, as low effort was: a state to notice, since the answers are
 * shallower.
 *
 * While a quick test is on (#135) it decides the effort, the lowest each model takes, so the chip says
 * Low effort and can't be opened; the level chosen here comes back when the quick test is turned off.
 */
export function EffortChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const quick = settings.quickTest
  const level: AllEffort = quick ? 'low' : settings.allEffort
  const [open, setOpen] = useState(false)
  const wrap = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onPointer = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const choose = (next: AllEffort) => {
    setOpen(false)
    if (next !== level) onSettingsChange({ ...settings, allEffort: next, developerMode: next === 'low' })
  }
  useEffect(() => {
    if (quick) setOpen(false)
  }, [quick])

  return (
    <div className="seat-wrap" ref={wrap}>
      <button
        className={`toggle-chip effort-chip ${level ? 'on' : ''} ${level === 'low' ? 'low' : ''} ${quick ? 'locked' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={quick}
        onClick={() => setOpen((v) => !v)}
        title={
          quick
            ? `Quick test is on, so every model, the administrator included, runs at its lowest effort.${settings.allEffort ? ` ${allEffortName(settings.allEffort)} comes back when Quick test is turned off.` : ''} Turn Quick test off to choose an effort.`
            : level
            ? `${allEffortName(level)}: every model, the administrator included, runs at ${MEANING[level]}, whatever its seat says. Each model's chip shows the effort it ran with. Click to change.`
            : 'Each model runs at the effort its seat says. Click to give every model, the administrator included, one effort instead: low for quick tests, or medium, high or the highest.'
        }
      >
        {level === 'low' ? <Zap size={14} /> : <Gauge size={14} />}
        {allEffortName(level)}
        <ChevronDown size={12} className="caret" />
      </button>
      {open && !quick && (
        <div className="seat-menu chip-menu" role="menu" aria-label="Effort for every model">
          <h4>Every model, the administrator included</h4>
          {CHOICES.map((choice) => (
            <button
              key={choice.level || 'own'}
              role="menuitemradio"
              aria-checked={choice.level === level}
              className={`chip-menu-item ${choice.level === level ? 'on' : ''}`}
              onClick={() => choose(choice.level)}
            >
              <span className="chip-menu-check" aria-hidden>
                {choice.level === level && <Check size={13} strokeWidth={2.5} />}
              </span>
              <span className="chip-menu-text">
                <span className="chip-menu-label">{choice.label}</span>
                <span className="chip-menu-note">{choice.note}</span>
              </span>
            </button>
          ))}
          <p className="chip-menu-foot">It applies whenever a model starts. Each model&rsquo;s chip shows the effort it ran with.</p>
        </div>
      )}
    </div>
  )
}
