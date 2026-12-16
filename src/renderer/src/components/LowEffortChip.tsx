import { useEffect, useState } from 'react'
import { Zap } from 'lucide-react'
import type { Settings } from '../../../shared/types'
import { api } from '../lib'

/** Whether this copy runs from source, as the app is developed: asked once. */
let fromSource: Promise<boolean> | null = null

function useFromSource(): boolean {
  const [value, setValue] = useState(false)
  useEffect(() => {
    fromSource ??= api.fromSource().catch(() => false)
    let live = true
    void fromSource.then((answer) => {
      if (live) setValue(answer)
    })
    return () => {
      live = false
    }
  }, [])
  return value
}

/**
 * The switch for low effort (Settings → Developer; `Settings.developerMode`) where a question is
 * asked: in the question box and the follow-up box. It is always there in a copy run from source,
 * which is where the app is developed; in the download it shows only while low effort is on, to
 * turn it off.
 */
export function LowEffortChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const developing = useFromSource()
  const on = settings.developerMode
  if (!on && !developing) return null
  return (
    <button
      className={`toggle-chip low-effort-chip ${on ? 'on' : ''}`}
      aria-pressed={on}
      onClick={() => onSettingsChange({ ...settings, developerMode: !on })}
      title={
        on
          ? 'Low effort is on: every model, the administrator included, runs at its lowest thinking effort (low where the model takes it), so a test answers quickly. The answers are shallower than usual. Click to give each model the effort its seat says again.'
          : 'Low effort is off: each model runs at the effort its seat says. Click to run every model, the administrator included, at its lowest thinking effort, for quick tests of the app.'
      }
    >
      <Zap size={14} />
      {on ? 'Low effort on' : 'Low effort off'}
    </button>
  )
}
