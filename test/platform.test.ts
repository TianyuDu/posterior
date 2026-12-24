import assert from 'node:assert/strict'
import { describe, test } from 'node:test'
import { cpuName, memorySize, platformDetail, platformNote, platformParts, systemName } from '../src/shared/platform'
import type { PlatformInfo } from '../src/shared/types'

const GB = 2 ** 30

// Made-up machines, in the shapes the systems report.
const mac: PlatformInfo = { platform: 'darwin', version: '15.2.0', arch: 'arm64', cpu: 'Apple M3 Max', cores: 16, memory: 64 * GB }
const intelMac: PlatformInfo = {
  platform: 'darwin',
  version: '13.6.7',
  arch: 'x64',
  cpu: 'Intel(R) Core(TM) i9-9980HK CPU @ 2.40GHz',
  cores: 16,
  memory: 32 * GB
}
const linux: PlatformInfo = {
  platform: 'linux',
  version: '6.8.0-45-generic',
  arch: 'x64',
  cpu: 'AMD Ryzen 9 5950X 16-Core Processor',
  cores: 32,
  memory: 16_690_000_000
}

describe('systemName', () => {
  test('macOS by its own version, without a last .0', () => {
    assert.equal(systemName({ platform: 'darwin', version: '15.2.0' }), 'macOS 15.2')
    assert.equal(systemName({ platform: 'darwin', version: '15.2.1' }), 'macOS 15.2.1')
    assert.equal(systemName({ platform: 'darwin', version: '26.0.0' }), 'macOS 26.0')
    assert.equal(systemName({ platform: 'darwin', version: '14.5' }), 'macOS 14.5')
  })

  test('Linux by the first two figures of its kernel, other systems as they report themselves', () => {
    assert.equal(systemName({ platform: 'linux', version: '6.8.0-45-generic' }), 'Linux 6.8')
    assert.equal(systemName({ platform: 'win32', version: '10.0.26100' }), 'Windows 10.0.26100')
    assert.equal(systemName({ platform: 'freebsd', version: '14.1-RELEASE' }), 'freebsd 14.1-RELEASE')
  })

  test('no version: the name alone', () => {
    assert.equal(systemName({ platform: 'darwin', version: '' }), 'macOS')
    assert.equal(systemName({ platform: 'linux', version: ' ' }), 'Linux')
  })
})

describe('cpuName', () => {
  test("an Apple chip's name stays as it is", () => {
    for (const name of ['Apple M1', 'Apple M3 Max', 'Apple M4 Pro']) assert.equal(cpuName(name), name)
  })

  test("what the system adds to a processor's name is taken out", () => {
    assert.equal(cpuName('Intel(R) Core(TM) i9-9980HK CPU @ 2.40GHz'), 'Intel Core i9-9980HK')
    assert.equal(cpuName('Intel(R) Xeon(R) CPU E5-2686 v4 @ 2.30GHz'), 'Intel Xeon E5-2686 v4')
    assert.equal(cpuName('Intel(R) Xeon(R) Processor @ 2.10GHz'), 'Intel Xeon')
    assert.equal(cpuName('12th Gen Intel(R) Core(TM) i7-12700K'), '12th Gen Intel Core i7-12700K')
    assert.equal(cpuName('AMD Ryzen 9 5950X 16-Core Processor'), 'AMD Ryzen 9 5950X')
    assert.equal(cpuName('AMD EPYC 7R13 Processor'), 'AMD EPYC 7R13')
  })

  test('no name: nothing', () => {
    for (const name of ['', '   ', 'unknown', 'Unknown']) assert.equal(cpuName(name), '', JSON.stringify(name))
  })
})

describe('memorySize', () => {
  test('in units of 2^30 bytes, as a whole number where it is one', () => {
    for (const n of [8, 16, 18, 24, 36, 64, 128]) assert.equal(memorySize(n * GB), `${n} GB`)
    assert.equal(memorySize(1 * GB), '1 GB')
  })

  test('a little less than what is installed, as Linux reports it, is the size installed', () => {
    assert.equal(memorySize(16_690_000_000), '16 GB') // 15.5 of them
    assert.equal(memorySize(16_868_499_456), '16 GB') // 15.7
    assert.equal(memorySize(66_500_000_000), '62 GB') // 61.9: from 10 up, the nearest whole number
  })

  test('below 10, one decimal unless it is a whole number', () => {
    assert.equal(memorySize(7.63 * GB), '7.6 GB')
    assert.equal(memorySize(7.97 * GB), '8 GB')
    assert.equal(memorySize(0.5 * GB), '0.5 GB')
  })

  test('no figure: nothing', () => {
    for (const bytes of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) assert.equal(memorySize(bytes), '', String(bytes))
  })
})

describe('the note at the foot of the sidebar', () => {
  test('the system, the processor and the memory, in that order', () => {
    assert.equal(platformNote(mac), 'macOS 15.2 · Apple M3 Max · 64 GB')
    assert.equal(platformNote(intelMac), 'macOS 13.6.7 · Intel Core i9-9980HK · 32 GB')
    assert.equal(platformNote(linux), 'Linux 6.8 · AMD Ryzen 9 5950X · 16 GB')
    assert.deepEqual(platformParts(mac), ['macOS 15.2', 'Apple M3 Max', '64 GB'])
  })

  test('a processor the system does not name is given by its architecture, and a missing part is left out', () => {
    assert.equal(platformNote({ ...linux, arch: 'arm64', cpu: '' }), 'Linux 6.8 · arm64 processor · 16 GB')
    assert.equal(platformNote({ ...mac, memory: 0 }), 'macOS 15.2 · Apple M3 Max')
    assert.deepEqual(platformParts({ platform: 'linux', version: '', arch: '', cpu: '', cores: 0, memory: 0 }), ['Linux'])
  })

  test('the tooltip says the same at full length, a fact per line', () => {
    assert.equal(platformDetail(mac), 'The machine Posterior is running on:\nmacOS 15.2.0 (arm64)\nApple M3 Max, 16 cores\n64 GB of memory')
    assert.equal(
      platformDetail(linux),
      'The machine Posterior is running on:\nLinux, kernel 6.8.0-45-generic (x64)\nAMD Ryzen 9 5950X, 32 cores\n16 GB of memory'
    )
    assert.equal(
      platformDetail({ platform: 'linux', version: '', arch: '', cpu: '', cores: 1, memory: 0 }),
      'The machine Posterior is running on:\nLinux\nProcessor not named by the system, 1 core'
    )
  })
})
