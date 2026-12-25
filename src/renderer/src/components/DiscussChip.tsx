import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ChevronDown, MessagesSquare, Repeat2, Swords } from 'lucide-react'
import { MAX_DISCUSS_ROUNDS, SLIDER_DISCUSS_ROUNDS, type DiscussStyle, type Settings } from '../../../shared/types'

/** The slider's stops: 0 is no discussion, 1 to 10 rounds, and the last is "10+", where a number is typed in. */
const MORE = SLIDER_DISCUSS_ROUNDS + 1

/** Rounds typed in past the slider, kept to whole numbers from 11 to MAX_DISCUSS_ROUNDS. */
function typedRounds(text: string, fallback: number): number {
  const n = Math.round(Number(text))
  return Number.isFinite(n) && text.trim() !== '' ? Math.min(MAX_DISCUSS_ROUNDS, Math.max(MORE, n)) : fallback
}

const roundsText = (n: number) => `${n} round${n === 1 ? '' : 's'}`
const turnsText = (n: number) => `${n} turn${n === 1 ? '' : 's'}`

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
 * typed in as a number, up to MAX_DISCUSS_ROUNDS. Above it, how the discussion is held
 * (`Settings.discussStyle`, #146): in rounds of new answers, or as a debate, where the number is the
 * most turns it may take.
 */
export function DiscussChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const rounds = settings.discussRounds
  const debate = settings.discussStyle === 'debate'
  const countText = debate ? turnsText : roundsText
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
  const chooseStyle = (style: DiscussStyle) => {
    if (style !== latest.current.discussStyle) onSettingsChange({ ...latest.current, discussStyle: style })
  }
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
  const valueText = stop === 0 ? 'No discussion' : stop === MORE ? `More than ${SLIDER_DISCUSS_ROUNDS}: ${countText(shown)}` : countText(stop)
  const unit =
    stop === 0
      ? 'each panelist answers once, on its own'
      : debate
        ? `${shown === 1 ? 'turn' : 'turns'} of debate at most`
        : `${shown === 1 ? 'round' : 'rounds'} of discussion`
  const sliderName = debate ? 'Turns of debate, at most' : 'Rounds of discussion'

  return (
    <div className="seat-wrap" ref={wrap}>
      <button
        className={`toggle-chip discuss-chip ${rounds ? 'on' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        title={
          !rounds
            ? "No discussion: each panelist answers once, on its own, and the administrator sums up. Click to have them discuss or debate each other's answers first, for hard questions."
            : debate
              ? `Debate: once they have answered on their own, the panelists debate, anonymously, for up to ${turnsText(rounds)}, as a paper is reviewed. In each turn every panelist writes one short message at the same time: it replies to the points put to its answer, accepting each or not, and puts its own to the others, each to one panelist or to all, without answering the question again. The app numbers the points, and the replies cite them. It ends once no one has anything to add. Then each gives its revised answer once, in a closing statement, and the administrator sums up. Each turn asks every model again, and the closing statements once more, so it takes longer and uses more of your plans. Click to change.`
              : `Discussion: once they have answered on their own, the panelists read each other's answers, anonymously, reply and answer again, for up to ${roundsText(rounds)}, before the administrator sums up. It ends early once a round changes no one's answer. Each round asks every model again, so it takes longer and uses more of your plans. Click to change.`
        }
      >
        <MessagesSquare size={14} />
        {!rounds ? 'No discussion' : debate ? `Debate · up to ${turnsText(rounds)}` : `Discuss · ${roundsText(rounds)}`}
        <ChevronDown size={12} className="caret" />
      </button>
      {open && (
        <div className="seat-menu chip-menu discuss-menu" role="dialog" aria-label="Discussion before the summary">
          <h4>Before the administrator sums up</h4>
          <div className="segmented compact discuss-style" role="radiogroup" aria-label="How the panel discusses">
            <button
              role="radio"
              aria-checked={!debate}
              className={!debate ? 'on' : ''}
              title="In each round every panelist reads the others' latest answers, replies to them and answers the question again"
              onClick={() => chooseStyle('rounds')}
            >
              <Repeat2 size={13} /> Rounds
            </button>
            <button
              role="radio"
              aria-checked={debate}
              className={debate ? 'on' : ''}
              title="As a paper is reviewed: the panelists put numbered points to each other's answers, and each replies to the points put to it, accepting them or not. Each gives its revised answer once, at the end."
              onClick={() => chooseStyle('debate')}
            >
              <Swords size={13} /> Debate
            </button>
          </div>
          <p className="discuss-style-note">
            {debate
              ? 'As a paper is reviewed: numbered points, a reply to each, and revised answers at the end.'
              : "In each round every panelist reads the others' latest answers, replies and answers again."}
          </p>
          <div className="discuss-value">
            <span className="discuss-number">{stop === 0 ? 'Off' : shown}</span>
            <span className="discuss-unit">{unit}</span>
          </div>
          <input
            type="range"
            className="discuss-slider"
            min={0}
            max={MORE}
            step={1}
            value={stop}
            aria-label={sliderName}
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
              <span>{debate ? 'Turns' : 'Rounds'}</span>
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
            {debate
              ? 'Each turn asks every model again, as do the closing statements. It ends once no one has more to add.'
              : 'Each round asks every model again, so it uses more of your plans. It ends early once no answer changes.'}
          </p>
        </div>
      )}
    </div>
  )
}
