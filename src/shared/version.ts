// Comparing the app's versions ("0.1.0-alpha.3", "0.1.0", "1.2.0-beta.1"), by the rules of
// semantic versioning. Pure functions, so offline scripts can check them.

export interface Version {
  /** Major, minor and patch. */
  core: [number, number, number]
  /** What follows the hyphen, split at the dots: ["alpha", 3]. Empty for a full release. */
  pre: (string | number)[]
}

const VERSION = /^v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z.-]+)?$/

/** Reads "0.1.0-alpha.3" or "v0.1.0-alpha.3". null: not a version. */
export function parseVersion(text: string): Version | null {
  const m = VERSION.exec(text.trim())
  if (!m) return null
  const pre = m[4] ? m[4].split('.').map((part) => (/^\d+$/.test(part) ? Number(part) : part)) : []
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre }
}

/** Whether the version is a pre-release ("0.1.0-alpha.3"). False for text that is no version. */
export function isPrerelease(text: string): boolean {
  return (parseVersion(text)?.pre.length ?? 0) > 0
}

/**
 * Below zero when `a` is older than `b`, above when it is newer, zero when they rank the same
 * or either is not a version. A pre-release is older than its full release, and its parts
 * compare one by one: numbers as numbers and below words, words by their letters, and the
 * shorter of two that otherwise match is the older ("alpha" < "alpha.1" < "alpha.2" < "beta").
 */
export function compareVersions(a: string, b: string): number {
  const x = parseVersion(a)
  const y = parseVersion(b)
  if (!x || !y) return 0
  for (let i = 0; i < 3; i++) {
    if (x.core[i] !== y.core[i]) return x.core[i] - y.core[i]
  }
  if (!x.pre.length || !y.pre.length) return (x.pre.length ? 0 : 1) - (y.pre.length ? 0 : 1)
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i]
    const q = y.pre[i]
    if (p === undefined) return -1
    if (q === undefined) return 1
    if (p === q) continue
    if (typeof p === 'number' && typeof q === 'number') return p - q
    if (typeof p === 'number') return -1
    if (typeof q === 'number') return 1
    return p < q ? -1 : 1
  }
  return 0
}
