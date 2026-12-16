import { Zap } from 'lucide-react'
import type { Settings } from '../../../shared/types'

/**
 * Shown wherever a question is asked while developer mode is on (Settings → Developer): it says
 * that every model runs at its lowest effort, and a click turns developer mode off.
 */
export function DeveloperChip({ settings, onSettingsChange }: { settings: Settings; onSettingsChange(next: Settings): void }) {
  if (!settings.developerMode) return null
  return (
    <button
      className="toggle-chip on developer-chip"
      aria-pressed
      onClick={() => onSettingsChange({ ...settings, developerMode: false })}
      title="Developer mode is on: every model, the administrator included, runs at its lowest thinking effort (low where the model takes it), so a test answers quickly. The answers are shallower than usual. Click to turn it off; Settings → Developer turns it on again."
    >
      <Zap size={14} />
      Developer mode
    </button>
  )
}
