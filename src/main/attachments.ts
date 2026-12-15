import fs from 'node:fs'
import path from 'node:path'
import { ATTACH_MAX_BYTES, ATTACH_MAX_FILES, type AttachedFile, type FileChoice } from '../shared/types'

/**
 * Attached files: a question can come with files (a draft, a proposal, a table).
 * When the panel starts, the app copies them into a folder of its own,
 * `<data folder>/attachments/<run id>/`, and the panelists read those copies:
 * each CLI is given that folder as one more place it may read, and the prompt
 * names every copy by its path. The originals are only ever read, once, to copy
 * them, so a file changed or moved later leaves the panel as it was asked.
 *
 * The copies are deleted with the run.
 */

const ID_PATTERN = /^[A-Za-z0-9_-]+$/

function megabytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`
}

/**
 * The files the window wants to attach, checked: existing, readable, regular
 * files given by absolute path, each once, within the limits. Throws with a
 * sentence the composer can show.
 */
export function describeFiles(value: unknown): FileChoice[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) throw new Error('Invalid files.')
  const seen = new Set<string>()
  const files: FileChoice[] = []
  for (const item of value) {
    if (typeof item !== 'string' || !path.isAbsolute(item) || item.length > 4000) throw new Error('Invalid file.')
    const name = path.basename(item)
    let real: string
    let stat: fs.Stats
    try {
      real = fs.realpathSync(item)
      stat = fs.statSync(real)
    } catch {
      throw new Error(`${name} can't be opened. It may have been moved or deleted.`)
    }
    if (stat.isDirectory()) {
      throw new Error(`${name} is a folder. Attach its files, or choose it with the folder chip for the agents to run in.`)
    }
    if (!stat.isFile()) throw new Error(`${name} isn't a file that can be attached.`)
    try {
      fs.accessSync(real, fs.constants.R_OK)
    } catch {
      throw new Error(`${name} can't be read.`)
    }
    if (seen.has(real)) continue
    seen.add(real)
    files.push({ path: real, name, size: stat.size })
  }
  if (files.length > ATTACH_MAX_FILES) throw new Error(`At most ${ATTACH_MAX_FILES} files can be attached to a question.`)
  const total = files.reduce((sum, file) => sum + file.size, 0)
  if (total > ATTACH_MAX_BYTES) {
    throw new Error(`The attached files come to ${megabytes(total)}. Together they can be at most ${megabytes(ATTACH_MAX_BYTES)}.`)
  }
  return files
}

/** The folder that holds a run's copies. */
export function attachmentsDir(root: string, runId: string): string {
  if (!ID_PATTERN.test(runId)) throw new Error(`Invalid run id: ${runId}`)
  return path.join(root, runId)
}

/** A file name that is safe in the app's folder: no separators, no control characters. */
function safeName(name: string): string {
  const clean = name.replace(/[/\\:\u0000-\u001f\u007f]/g, '_').trim()
  return clean && clean !== '.' && clean !== '..' ? clean.slice(0, 200) : 'file'
}

/** "draft.md", then "draft 2.md": two attached files can share a name. The disk may not tell upper from lower case. */
function freeName(name: string, taken: Set<string>): string {
  const { name: stem, ext } = path.parse(name)
  let candidate = name
  for (let n = 2; taken.has(candidate.toLowerCase()); n++) candidate = `${stem} ${n}${ext}`
  taken.add(candidate.toLowerCase())
  return candidate
}

/**
 * Copy the files into the run's folder, each marked read-only. Returns the copies,
 * in the order given. If one can't be copied, nothing is left behind.
 */
export async function copyAttachments(dir: string, files: FileChoice[]): Promise<AttachedFile[]> {
  const taken = new Set<string>()
  const copies: AttachedFile[] = []
  try {
    await fs.promises.mkdir(dir, { recursive: true })
    for (const file of files) {
      const name = freeName(safeName(file.name), taken)
      const target = path.join(dir, name)
      try {
        // A clone where the disk can make one: no second copy of the bytes until either side changes.
        await fs.promises.copyFile(file.path, target, fs.constants.COPYFILE_FICLONE)
        await fs.promises.chmod(target, 0o444)
        copies.push({ name, size: (await fs.promises.stat(target)).size })
      } catch (err) {
        throw new Error(`${file.name} couldn't be attached: ${(err as Error).message}`)
      }
    }
  } catch (err) {
    await fs.promises.rm(dir, { recursive: true, force: true }).catch(() => {})
    throw err
  }
  return copies
}

/** A run is deleted: its copies go with it. */
export function removeAttachments(root: string, runId: string): void {
  fs.rmSync(attachmentsDir(root, runId), { recursive: true, force: true })
}
