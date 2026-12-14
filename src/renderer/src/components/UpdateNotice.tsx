import { useCallback, useEffect, useRef, useState } from 'react'
import { X } from 'lucide-react'
import type { UpdateCheck } from '../../../shared/types'
import { api, errorMessage } from '../lib'
import { Logo } from './Logo'

/** The release its user chose not to be told about again, remembered on this Mac. */
const SKIP_KEY = 'posterior.update.skipped'
/** How often the window asks. The app itself looks at most every few hours (release.ts). */
const ASK_EVERY_MS = 60 * 60_000

/** What the notice says: a look that is under way, or what a look found. */
export type UpdateNoticeState = { kind: 'checking' } | { kind: 'result'; check: UpdateCheck; error?: string }

/**
 * Looks for a newer release of the app: by itself at launch and every hour after, and at once
 * when `checkNow` is called (Check for Updates…). By itself it speaks up only about a newer
 * release, and not about one its user skipped or has put off since the app started. Asked, it
 * always answers.
 */
export function useUpdateNotice() {
  const [notice, setNotice] = useState<UpdateNoticeState | null>(null)
  const shown = useRef(notice)
  shown.current = notice
  // The release put off with the close button: not shown again until the app is next started.
  const later = useRef<string | null>(null)
  // A look that was asked for is under way, or its answer is on screen: a look by itself keeps quiet.
  const asked = useRef(false)

  const look = useCallback(async (manual: boolean) => {
    if (manual) {
      asked.current = true
      setNotice({ kind: 'checking' })
    }
    let check: UpdateCheck
    let error: string | undefined
    try {
      check = await api.checkForUpdate(manual)
    } catch (err) {
      check = { current: '', status: 'failed', update: null }
      error = errorMessage(err)
    }
    if (manual) {
      setNotice({ kind: 'result', check, error })
      return
    }
    const version = check.update?.version
    if (!version || asked.current) return
    if (version === localStorage.getItem(SKIP_KEY) || version === later.current) return
    setNotice({ kind: 'result', check })
  }, [])

  useEffect(() => {
    void look(false)
    const timer = setInterval(() => void look(false), ASK_EVERY_MS)
    return () => clearInterval(timer)
  }, [look])

  /** The newer release the notice is about, if it is about one. */
  const offered = () => (shown.current?.kind === 'result' ? (shown.current.check.update?.version ?? null) : null)

  const close = useCallback(() => {
    later.current = offered() ?? later.current
    asked.current = false
    setNotice(null)
  }, [])

  const skip = useCallback(() => {
    const version = offered()
    if (version) localStorage.setItem(SKIP_KEY, version)
    close()
  }, [close])

  const checkNow = useCallback(() => void look(true), [look])

  return { notice, checkNow, close, skip }
}

interface Props {
  notice: UpdateNoticeState
  onClose(): void
  onSkip(): void
}

/** A card of glass in the window's corner: a newer release is out, or the answer to Check for Updates…. */
export function UpdateNotice({ notice, onClose, onSkip }: Props) {
  const [error, setError] = useState<string | null>(null)
  const check = notice.kind === 'result' ? notice.check : null
  const update = check?.update ?? null

  const open = () => {
    setError(null)
    api
      .openUpdatePage()
      .then(onClose)
      .catch((err) => setError(errorMessage(err)))
  }

  let title: string
  let detail: string
  if (notice.kind === 'checking') {
    title = 'Looking for a newer version…'
    detail = ''
  } else if (update) {
    title = `Posterior ${update.version} is out`
    detail = [
      check?.current ? `You have ${check.current}.` : '',
      update.publishedAt ? `Released ${released(update.publishedAt)}.` : '',
      'Its page says what is new and how to install it.'
    ]
      .filter(Boolean)
      .join(' ')
  } else if (check?.status === 'failed') {
    title = "Couldn't look for a newer version"
    detail = notice.error ?? "GitHub, where the releases are, didn't answer. Check your internet connection and try again."
  } else {
    title = 'Posterior is up to date'
    detail = check?.current ? `${check.current} is the newest version.` : ''
  }

  return (
    <div className="update-notice" role="status" aria-live="polite">
      <Logo size={30} />
      <div className="update-notice-text">
        <strong>{title}</strong>
        {detail && <span>{detail}</span>}
        {error && <span className="update-notice-error">{error}</span>}
        {update && (
          <div className="update-notice-actions">
            <button className="btn small ghost" onClick={onSkip} title={`Don't tell me about ${update.version} again`}>
              Skip this version
            </button>
            <button className="btn small primary" onClick={open} title="Opens the release's page on GitHub in your browser">
              Open download page
            </button>
          </div>
        )}
      </div>
      {notice.kind === 'result' && (
        <button
          className="icon-btn"
          onClick={onClose}
          title={update ? 'Later: tell me again the next time Posterior starts' : 'Close'}
          aria-label={update ? 'Later' : 'Close'}
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}

/** "today", "yesterday", "5 days ago", or the date. */
function released(at: number): string {
  const days = Math.floor((Date.now() - at) / 86_400_000)
  if (days < 1) return 'today'
  if (days < 2) return 'yesterday'
  if (days < 30) return `${days} days ago`
  return `on ${new Date(at).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}`
}
