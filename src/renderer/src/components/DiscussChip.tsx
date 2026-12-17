import { useEffect, useRef, useState } from 'react'
import { Check, ChevronDown, MessagesSquare } from 'lucide-react'
import { MAX_DISCUSS_ROUNDS, type Settings } from '../../../shared/types'

/** What each choice does, as the menu says it. */
const CHOICES: { rounds: number; label: string; note: string }[] = [
  { rounds: 0, label: 'No discussion', note: 'Each panelist answers once, on its own.' },
  { rounds: 1, label: '1 round', note: "Each reads the others' answers, replies and answers again." },
  { rounds: 2, label: '2 rounds', note: 'Then each reads those replies and replies once more.' },
  { rounds: 3, label: '3 rounds', note: 'For the hardest questions. Each round takes as long as its slowest model.' }
].filter((choice) => choice.rounds <= MAX_DISCUSS_ROUNDS)

/**
 * How long the panel discusses the next question before the administrator sums up
 * (`Settings.discussRounds`, remembered like the other chips): in the question box and the
 * follow-up box. A capsule that opens a short menu of rounds.
 */
export function DiscussChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const rounds = settings.discussRounds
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

  const choose = (n: number) => {
    setOpen(false)
    if (n !== rounds) onSettingsChange({ ...settings, discussRounds: n })
  }

  return (
    <div className="seat-wrap" ref={wrap}>
      <button
        className={`toggle-chip discuss-chip ${rounds ? 'on' : ''}`}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={
          rounds
            ? `Discussion: once they have answered on their own, the panelists read each other's answers, anonymously, reply and answer again, for up to ${rounds} round${rounds === 1 ? '' : 's'}, before the administrator sums up. It ends early once a round changes no one's answer. Each round asks every model again, so it takes longer and uses more of your plans. Click to change.`
            : "No discussion: each panelist answers once, on its own, and the administrator sums up. Click to have them discuss each other's answers first, for hard questions."
        }
      >
        <MessagesSquare size={14} />
        {rounds ? `Discuss · ${rounds} round${rounds === 1 ? '' : 's'}` : 'No discussion'}
        <ChevronDown size={12} className="caret" />
      </button>
      {open && (
        <div className="seat-menu chip-menu" role="menu" aria-label="Rounds of discussion">
          <h4>Before the administrator sums up</h4>
          {CHOICES.map((choice) => (
            <button
              key={choice.rounds}
              role="menuitemradio"
              aria-checked={choice.rounds === rounds}
              className={`chip-menu-item ${choice.rounds === rounds ? 'on' : ''}`}
              onClick={() => choose(choice.rounds)}
            >
              <span className="chip-menu-check" aria-hidden>
                {choice.rounds === rounds && <Check size={13} strokeWidth={2.5} />}
              </span>
              <span className="chip-menu-text">
                <span className="chip-menu-label">{choice.label}</span>
                <span className="chip-menu-note">{choice.note}</span>
              </span>
            </button>
          ))}
          <p className="chip-menu-foot">A discussion ends early once a round of it changes no one&rsquo;s answer.</p>
        </div>
      )}
    </div>
  )
}
