// The machine the app runs on, as a short note at the foot of the sidebar (#143): its system, its
// processor and its memory, so that whoever looks at the window can tell which machine it is on. The
// main process reads the facts (`platformInfo` in src/main/index.ts); the wording is here, as pure
// functions, so the tests can check it.

import type { PlatformInfo } from './types'

/** What a system is called, by Node's name for it. Any other name is shown as it is. */
const SYSTEMS: Record<string, string> = { darwin: 'macOS', linux: 'Linux', win32: 'Windows' }

/**
 * The system's version as the note gives it. macOS: its own version without a last ".0" ("15.2.0" is
 * macOS 15.2). Linux reports its kernel ("6.8.0-45-generic"), which the note shortens to "6.8".
 */
function shortVersion(platform: string, version: string): string {
  const given = version.trim()
  if (platform === 'darwin') return given.replace(/^(\d+\.\d+)\.0$/, '$1')
  if (platform === 'linux') return /^\d+\.\d+/.exec(given)?.[0] ?? given
  return given
}

/** "macOS 15.2", "Linux 6.8"; the system's name alone when it gave no version. */
export function systemName(info: Pick<PlatformInfo, 'platform' | 'version'>): string {
  const name = SYSTEMS[info.platform] ?? info.platform
  const version = shortVersion(info.platform, info.version)
  return version ? `${name} ${version}` : name
}

/**
 * A processor's name without what the system adds to it: "Intel(R) Core(TM) i9-9980HK CPU @ 2.40GHz"
 * is "Intel Core i9-9980HK", "AMD Ryzen 9 5950X 16-Core Processor" is "AMD Ryzen 9 5950X". An Apple
 * chip's name ("Apple M3 Max") is already the name people use. '' when the system gave none.
 */
export function cpuName(model: string): string {
  const name = model
    .replace(/\((?:R|TM|C)\)/gi, ' ')
    .replace(/@\s*[\d.]+\s*[GM]Hz/gi, ' ')
    .replace(/\b\d+-Core\b/gi, ' ')
    .replace(/\b(?:CPU|Processor)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /^unknown$/i.test(name) ? '' : name
}

/**
 * Memory as a computer's is sold and as About This Mac gives it: in units of 2^30 bytes, called GB.
 * A whole number from 10 up, and wherever the figure is within 0.05 of one (Linux reports a little
 * less than what is installed, so a 16 GB machine's 15.6 is "16 GB"); one decimal below that.
 */
export function memorySize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  const gb = bytes / 2 ** 30
  const whole = Math.round(gb)
  if (whole >= 1 && (gb >= 10 || Math.abs(gb - whole) < 0.05)) return `${whole} GB`
  return `${gb.toFixed(1)} GB`
}

/** The note's parts, in order: the system, the processor, the memory. A part the system didn't give is left out. */
export function platformParts(info: PlatformInfo): string[] {
  const cpu = cpuName(info.cpu) || (info.arch ? `${info.arch} processor` : '')
  return [systemName(info), cpu, memorySize(info.memory)].filter(Boolean)
}

/** "macOS 15.2 · Apple M3 Max · 64 GB" */
export function platformNote(info: PlatformInfo): string {
  return platformParts(info).join(' · ')
}

/**
 * The same at full length, for the note's tooltip, a fact per line: the system's version as it
 * reported it and the architecture the app runs as, the processor with its cores, the memory.
 */
export function platformDetail(info: PlatformInfo): string {
  const version = info.version.trim()
  const system =
    info.platform === 'linux' && version ? `${SYSTEMS.linux}, kernel ${version}` : [SYSTEMS[info.platform] ?? info.platform, version].filter(Boolean).join(' ')
  const cpu = cpuName(info.cpu) || 'Processor not named by the system'
  const cores = info.cores > 0 ? `, ${info.cores} core${info.cores === 1 ? '' : 's'}` : ''
  const memory = memorySize(info.memory)
  return [
    'The machine Posterior is running on:',
    info.arch ? `${system} (${info.arch})` : system,
    `${cpu}${cores}`,
    ...(memory ? [`${memory} of memory`] : [])
  ].join('\n')
}
