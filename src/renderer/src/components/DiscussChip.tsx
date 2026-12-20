import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, MessagesSquare } from 'lucide-react'
import { MAX_DISCUSS_ROUNDS, SLIDER_DISCUSS_ROUNDS, type Settings } from '../../../shared/types'

/** The slider's stops: 0 is no discussion, 1 to 10 rounds, and the last is "10+", where a number is typed in. */
const MORE = SLIDER_DISCUSS_ROUNDS + 1

/** Rounds typed in past the slider, kept to whole numbers from 11 to MAX_DISCUSS_ROUNDS. */
function typedRounds(text: string, fallback: number): number {
  const n = Math.round(Number(text))
  return Number.isFinite(n) && text.trim() !== '' ? Math.min(MAX_DISCUSS_ROUNDS, Math.max(MORE, n)) : fallback
}

const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`

/** The labelled stops under the slider. */
const TICKS: [number, string][] = [
  [0, 'Off'],
  [1, '1'],
  [5, '5'],
  [SLIDER_DISCUSS_ROUNDS, String(SLIDER_DISCUSS_ROUNDS)],
  [MORE, `${SLIDER_DISCUSS_ROUNDS}+`]
]

/**
 * How long the panel discusses the next question before the administrator sums up
 * (`Settings.discussRounds`, remembered like the other chips): in the question box and the follow-up
 * box. The chip opens a slider (#131): off, 1 to 10 rounds, then 10+, where a longer discussion is
 * typed in as a number, up to MAX_DISCUSS_ROUNDS.
 */
export function DiscussChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const rounds = settings.discussRounds
  const [open, setOpen] = useState(false)
  // Where the slider is while it moves; the setting changes once it is let go.
  const [stop, setStop] = useState(Math.min(rounds, MORE))
  const [typed, setTyped] = useState(String(rounds > SLIDER_DISCUSS_ROUNDS ? rounds : 15))
  const wrap = useRef<HTMLDivElement>(null)
  const latest = useRef(settings)
  latest.current = settings

  // Another window state (Settings, another chip) can change the rounds: follow it while closed.
  useEffect(() => {
    if (open) return
    setStop(Math.min(rounds, MORE))
    if (rounds > SLIDER_DISCUSS_ROUNDS) setTyped(String(rounds))
  }, [rounds, open])

  const commit = (n: number) => {
    if (n !== latest.current.discussRounds) onSettingsChange({ ...latest.current, discussRounds: n })
  }
  const commitStop = (value: number) => commit(value === MORE ? typedRounds(typed, 15) : value)
  const commitTyped = () => {
    const n = typedRounds(typed, Math.max(MORE, rounds))
    setTyped(String(n))
    commit(n)
  }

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

  const shown = stop === MORE ? typedRounds(typed, Math.max(MORE, rounds)) : stop
  const valueText = stop === 0 ? 'No discussion' : stop === MORE ? `More than ${SLIDER_DISCUSS_ROUNDS}: ${roundsText(shown)}` : roundsText(stop)

  return (
    <div className="seat-wrap" ref={wrap}>
      <button
        className={`toggle-chip discuss-chip ${rounds ? 'on' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={
          rounds
            ? `Discussion: once they have answered on their own, the panelists read each other's answers, anonymously, reply and answer again, for up to ${roundsText(rounds)}, before the administrator sums up. It ends early once a round changes no one's answer. Each round asks every model again, so it takes longer and uses more of your plans. Click to change.`
            : "No discussion: each panelist answers once, on its own, and the administrator sums up. Click to have them discuss each other's answers first, for hard questions."
        }
      >
        <MessagesSquare size={14} />
        {rounds ? `Discuss · ${roundsText(rounds)}` : 'No discussion'}
        <ChevronDown size={12} className="caret" />
      </button>
      {open && (
        <div className="seat-menu chip-menu discuss-menu" role="dialog" aria-label="Rounds of discussion">
          <h4>Before the administrator sums up</h4>
          <div className="discuss-value">
            <span className="discuss-number">{stop === 0 ? 'Off' : shown}</span>
            <span className="discuss-unit">{stop === 0 ? 'each panelist answers once, on its own' : shown === 1 ? 'round of discussion' : 'rounds of discussion'}</span>
          </div>
          <input
            type="range"
            className="discuss-slider"
            min={0}
            max={MORE}
            step={1}
            value={stop}
            aria-label="Rounds of discussion"
            aria-valuetext={valueText}
            style={{ '--at': stop / MORE } as CSSProperties}
            onChange={(e) => setStop(Number(e.target.value))}
            onPointerUp={(e) => commitStop(Number(e.currentTarget.value))}
            onKeyUp={(e) => commitStop(Number(e.currentTarget.value))}
            onBlur={(e) => commitStop(Number(e.currentTarget.value))}
          />
          <div className="discuss-ticks" aria-hidden>
            {TICKS.map(([at, label]) => (
              <span key={at} style={{ '--at': at / MORE } as CSSProperties}>
                {label}
              </span>
            ))}
          </div>
          {stop === MORE && (
            <label className="discuss-more">
              <span>Rounds</span>
              <input
                type="number"
                min={MORE}
                max={MAX_DISCUSS_ROUNDS}
                step={1}
                value={typed}
                autoFocus
                onChange={(e) => setTyped(e.target.value)}
                onBlur={commitTyped}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    commitTyped()
                  }
                }}
              />
              <span className="discuss-more-note">
                {MORE} to {MAX_DISCUSS_ROUNDS}
              </span>
            </label>
          )}
          <p className="chip-menu-foot">
            Each round asks every model again, so it takes longer and uses more of your plans. A discussion ends early once
            a round changes no one&rsquo;s answer, and Summarize now or Stop all ends it at once.
          </p>
        </div>
      )}
    </div>
  )
}
