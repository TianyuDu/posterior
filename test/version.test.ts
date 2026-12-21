import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { newestRelease } from '../src/main/release'
import { compareVersions, isPrerelease, parseVersion } from '../src/shared/version'

describe('parseVersion', () => {
  test('reads a release and a pre-release, with or without the v', () => {
    assert.deepEqual(parseVersion('0.1.0'), { core: [0, 1, 0], pre: [] })
    assert.deepEqual(parseVersion('v0.1.0-alpha.5'), { core: [0, 1, 0], pre: ['alpha', 5] })
    assert.deepEqual(parseVersion(' 1.2.3-rc.1+build.7 '), { core: [1, 2, 3], pre: ['rc', 1] })
  })

  test('refuses what is not a version', () => {
    for (const text of ['', '1.2', '1.2.3.4', 'latest', '1.2.3-', 'v.1.2.3']) assert.equal(parseVersion(text), null, text)
  })

  test('isPrerelease', () => {
    assert.equal(isPrerelease('0.1.0-alpha.5'), true)
    assert.equal(isPrerelease('0.1.0'), false)
    assert.equal(isPrerelease('nonsense'), false)
  })
})

describe('compareVersions', () => {
  // Semantic versioning's own example of the order, plus the app's versions.
  const ordered = [
    '0.1.0-alpha',
    '0.1.0-alpha.1',
    '0.1.0-alpha.2',
    '0.1.0-alpha.10',
    '0.1.0-alpha.beta',
    '0.1.0-beta',
    '0.1.0-beta.2',
    '0.1.0-rc.1',
    '0.1.0',
    '0.1.1',
    '0.2.0',
    '1.0.0',
  ]

  test('ranks every pair in semantic-versioning order', () => {
    for (let i = 0; i < ordered.length; i++) {
      for (let j = 0; j < ordered.length; j++) {
        const sign = Math.sign(compareVersions(ordered[i], ordered[j]))
        assert.equal(sign, Math.sign(i - j), `${ordered[i]} against ${ordered[j]}`)
      }
    }
  })

  test('the v and build metadata change nothing; text that is no version ranks the same', () => {
    assert.equal(compareVersions('v0.1.0-alpha.5', '0.1.0-alpha.5+mac'), 0)
    assert.equal(compareVersions('latest', '0.1.0'), 0)
  })
})

describe('newestRelease', () => {
  const dmg = (version: string, arch = 'arm64') => ({ name: `Posterior-${version}-${arch}.dmg` })
  const release = (tag: string, extra: Record<string, unknown> = {}) => ({
    tag_name: tag,
    draft: false,
    prerelease: tag.includes('-'),
    published_at: '2026-12-16T10:00:00Z',
    assets: [dmg(tag.replace(/^v/, ''))],
    ...extra,
  })

  test('finds the highest newer release with a download for this Mac', () => {
    const list = [release('v0.1.0-alpha.4'), release('v0.1.0-alpha.6'), release('v0.1.0-alpha.5')]
    const found = newestRelease(list, '0.1.0-alpha.4', 'arm64')
    assert.equal(found?.tag, 'v0.1.0-alpha.6')
    assert.deepEqual(found?.update, { version: '0.1.0-alpha.6', publishedAt: Date.parse('2026-12-16T10:00:00Z') })
  })

  test('nothing newer: null', () => {
    assert.equal(newestRelease([release('v0.1.0-alpha.4')], '0.1.0-alpha.4', 'arm64'), null)
    assert.equal(newestRelease([], '0.1.0-alpha.4', 'arm64'), null)
  })

  test('skips drafts, releases without a fitting disk image, and malformed tags', () => {
    const list = [
      release('v0.2.0', { draft: true }),
      release('v0.1.9', { assets: [dmg('0.1.9', 'x64')] }),
      release('v0.1.8', { assets: [{ name: 'Posterior-0.1.8-arm64.zip' }] }),
      release('v0.1.7', { assets: [] }),
      release('../../evil', { prerelease: false }),
      release('v0.1.5'),
    ]
    assert.equal(newestRelease(list, '0.1.0', 'arm64')?.tag, 'v0.1.5')
  })

  test('a universal disk image fits every Mac', () => {
    const list = [release('v0.1.5', { assets: [{ name: 'Posterior-0.1.5-universal.dmg' }] })]
    assert.equal(newestRelease(list, '0.1.0', 'x64')?.tag, 'v0.1.5')
  })

  test('a full release is told only about full releases; a pre-release about both', () => {
    const list = [release('v0.3.0-beta.1'), release('v0.2.0')]
    assert.equal(newestRelease(list, '0.1.0', 'arm64')?.tag, 'v0.2.0')
    assert.equal(newestRelease(list, '0.1.0-alpha.5', 'arm64')?.tag, 'v0.3.0-beta.1')
  })

  test('a missing date gives null, and an answer that is no list gives nothing', () => {
    assert.equal(newestRelease([release('v0.2.0', { published_at: undefined })], '0.1.0', 'arm64')?.update.publishedAt, null)
    assert.equal(newestRelease({ message: 'rate limited' }, '0.1.0', 'arm64'), null)
    assert.equal(newestRelease([null, 7, 'x'], '0.1.0', 'arm64'), null)
    assert.equal(newestRelease([release('v0.2.0')], 'not a version', 'arm64'), null)
  })
})
