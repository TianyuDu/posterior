// Is a newer release of the app out? Asks GitHub for the repository's public list of
// releases. The request names the repository and nothing else: no account, no identifier,
// nothing about the user or their panels. The app only tells its user about the release and
// opens its page in the browser. It downloads and installs nothing itself: the build carries
// an ad-hoc signature, and macOS lets an app replace itself only when it is signed with a
// Developer ID.

import type { AppUpdate, UpdateCheck } from '../shared/types'
import { compareVersions, isPrerelease, parseVersion } from '../shared/version'

const REPO = 'TianyuDu/posterior'
const FEED = `https://api.github.com/repos/${REPO}/releases?per_page=30`

/** A good answer is kept for six hours, a failed lookup for ten minutes. */
const KEEP_MS = 6 * 60 * 60 * 1000
const RETRY_MS = 10 * 60 * 1000

/** A release's tag: "v0.1.0-alpha.4". Nothing else goes into the address of its page. */
const TAG = /^v?\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/

interface Found {
  update: AppUpdate
  tag: string
}

/**
 * The newest release in GitHub's list that is newer than `current` and has a download for
 * this Mac, or null. A full release is never told about a pre-release; a pre-release is told
 * about both. Drafts are skipped, and so is a release whose disk image isn't uploaded yet.
 */
export function newestRelease(list: unknown, current: string, arch: string): Found | null {
  if (!Array.isArray(list) || !parseVersion(current)) return null
  const early = isPrerelease(current)
  let best: Found | null = null
  for (const item of list) {
    const release = (item ?? {}) as { tag_name?: unknown; draft?: unknown; prerelease?: unknown; published_at?: unknown; assets?: unknown }
    const tag = typeof release.tag_name === 'string' ? release.tag_name : ''
    if (!TAG.test(tag) || release.draft === true) continue
    const version = tag.replace(/^v/, '')
    if (!early && (release.prerelease === true || isPrerelease(version))) continue
    if (compareVersions(version, current) <= 0) continue
    if (best && compareVersions(version, best.update.version) <= 0) continue
    const assets = Array.isArray(release.assets) ? release.assets : []
    const fits = assets.some((asset) => {
      const name = (asset as { name?: unknown } | null)?.name
      return typeof name === 'string' && /\.dmg$/i.test(name) && (name.includes(`-${arch}.`) || name.includes('universal'))
    })
    if (!fits) continue
    const at = typeof release.published_at === 'string' ? Date.parse(release.published_at) : NaN
    best = { update: { version, publishedAt: Number.isFinite(at) ? at : null }, tag }
  }
  return best
}

let kept: { at: number; current: string; ok: boolean; found: Found | null } | null = null
let pending: Promise<{ ok: boolean; found: Found | null }> | null = null

async function look(current: string, arch: string, feed: string): Promise<{ ok: boolean; found: Found | null }> {
  try {
    const res = await fetch(feed, {
      headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'Posterior' },
      signal: AbortSignal.timeout(8000)
    })
    if (!res.ok) return { ok: false, found: null }
    return { ok: true, found: newestRelease(await res.json(), current, arch) }
  } catch {
    // offline, slow, or not JSON: no answer this time
    return { ok: false, found: null }
  }
}

/**
 * Whether a release newer than `current` is out. `force` looks now; without it the last answer
 * is given while it is fresh. `feed` replaces GitHub's address, to try the notice in a test copy.
 */
export async function checkRelease(current: string, arch: string, force: boolean, feed = FEED): Promise<UpdateCheck> {
  const fresh = kept && kept.current === current && Date.now() - kept.at < (kept.ok ? KEEP_MS : RETRY_MS)
  if (!fresh || force) {
    pending ??= look(current, arch, feed).finally(() => {
      pending = null
    })
    const { ok, found } = await pending
    // A lookup that failed doesn't hide a release that was found earlier.
    kept = { at: Date.now(), current, ok, found: ok ? found : (kept?.current === current ? kept.found : null) }
  }
  const { ok, found } = kept!
  return { current, status: found ? 'available' : ok ? 'current' : 'failed', update: found?.update ?? null }
}

/** The page of the newer release that was last found, or null. */
export function releasePage(): string | null {
  return kept?.found ? `https://github.com/${REPO}/releases/tag/${encodeURIComponent(kept.found.tag)}` : null
}
