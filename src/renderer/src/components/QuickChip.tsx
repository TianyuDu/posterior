import { FlaskConical } from 'lucide-react'
import type { Settings } from '../../../shared/types'

/**
 * Quick test (`Settings.quickTest`, #135), where a question is asked: in the question box and the
 * follow-up box. One click, for trying out the app itself: while it is on, every seat and the
 * administrator run the cheapest model their CLI offers at its lowest effort, whatever the seats and the
 * effort chip say, and the cards show what will run. Amber while on, as low effort is: a state to
 * notice, since the answers are shallower.
 */
export function QuickChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  const on = settings.quickTest
  return (
    <button
      className={`toggle-chip quick-chip ${on ? 'on' : ''}`}
      aria-pressed={on}
      onClick={() => onSettingsChange({ ...settings, quickTest: !on })}
      title={
        on
          ? 'Quick test is on: every seat and the administrator run the cheapest model their CLI offers at its lowest effort, whatever the seats say, so a panel answers fast and uses little of your plans. The answers are shallower. The cards show what will run. Click to turn off.'
          : 'Quick test, for trying out Posterior itself: run every seat and the administrator on the cheapest model their CLI offers at its lowest effort, so a panel answers fast and uses little of your plans. Your seats keep their own models and efforts for when it is off. Click to turn on.'
      }
    >
      <FlaskConical size={14} />
      {on ? 'Quick test on' : 'Quick test off'}
    </button>
  )
}
