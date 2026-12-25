import fs from 'node:fs'
import path from 'node:path'
import { seatAsRan, seatDetail, stageKind, type Run } from '../shared/types'

/**
 * Reports: a panel can ask its panelists for a detailed report, and the app then
 * saves each answer as a Markdown file. The app writes the files; the agents
 * themselves stay unable to write anything.
 *
 * The files go to `<reports folder>/<date and time> <start of the question>/<seat>.md`.
 * The reports folder is the one chosen in Settings, or `reports` in the app's
 * data folder.
 */

/** Lowercase words joined by dashes, safe as a file name on any disk. */
function slug(text: string, maxLength: number): string {
  const words = text
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  if (words.length <= maxLength) return words
  // Cut at a word where there is one.
  const cut = words.slice(0, maxLength + 1)
  const at = cut.lastIndexOf('-')
  return (at > maxLength / 2 ? cut.slice(0, at) : cut.slice(0, maxLength)).replace(/-+$/, '')
}

/** "2026-12-13 14:32" in local time, with the seconds on request. */
function stamp(at: number, seconds = false): string {
  const d = new Date(at)
  const two = (n: number) => String(n).padStart(2, '0')
  const time = `${two(d.getHours())}:${two(d.getMinutes())}${seconds ? `:${two(d.getSeconds())}` : ''}`
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${time}`
}

/** The folder all reports go to: the one chosen in Settings, or the app's own. */
export function reportsRoot(chosen: string, userData: string): string {
  return chosen && path.isAbsolute(chosen) ? chosen : path.join(userData, 'reports')
}

/**
 * A run's own folder inside the reports folder: when it was asked, in local time,
 * then the question's first words ("2026-12-13 143210 what-matters-most-when").
 */
export function runReportsName(run: Pick<Run, 'createdAt' | 'question'>): string {
  const words = slug(run.question, 48)
  const asked = stamp(run.createdAt, true).replace(/:/g, '')
  return words ? `${asked} ${words}` : asked
}

/** The folder for a run's reports, under a name no other panel has taken. */
export function runReportsDir(root: string, run: Pick<Run, 'id' | 'createdAt' | 'question'>): string {
  const dir = path.join(root, runReportsName(run))
  return fs.existsSync(dir) ? `${dir} ${run.id.split('-').pop()}` : dir
}

/**
 * "claude-opus-high.md", "codex-2.md": the seat's id, then its model and effort when it has them. A reply
 * in round `turn` of the panel's discussion: "claude-opus-high-discussion-1.md". A closing statement
 * of its debate: "claude-opus-high-closing.md".
 */
export function reportFileName(run: Run, seatId: string, turn = 0): string {
  const detail = slug(seatDetail(seatAsRan(run, seatId)), 40)
  const kind = stageKind(run, turn)
  const stage = kind === 'opening' ? '' : kind === 'closing' ? '-closing' : kind === 'turn' ? `-debate-${turn}` : `-discussion-${turn}`
  return `${slug(seatId, 24) || 'panelist'}${detail ? `-${detail}` : ''}${stage}.md`
}


/**
 * The file's text: who answered what and when, then the answer as the panelist wrote it.
 * `name` is the agent's name ("Claude Code"), `model` the model its CLI reported, if any, and
 * `turn` the round of the panel's discussion the answer is a reply in (0: its own answer); in a debate,
 * the stage of its closing statements.
 */
export function reportDocument(run: Run, seatId: string, name: string, answer: string, model?: string | null, turn = 0): string {
  const detail = seatDetail(seatAsRan(run, seatId)) || (model ?? '')
  const question = run.question
    .trim()
    .split('\n')
    .map((line) => (line.trim() ? `> ${line}` : '>'))
    .join('\n')
  const facts = [
    `- Panelist: ${name}${detail ? ` (${detail})` : ''}`,
    `- Asked: ${stamp(run.createdAt)}`,
    `- Web search: ${run.research ? 'on' : 'off'}`,
    ...(run.folder ? [`- Folder: ${path.basename(run.folder)}`] : []),
    ...(run.files?.length ? [`- Attached: ${run.files.map((file) => file.name).join(', ')}`] : []),
    ...(stageKind(run, turn) === 'closing'
      ? ["- Debate: the panelist's closing statement, its final answer after the panel's debate"]
      : turn > 0
        ? [`- Discussion: the panelist's reply in round ${turn}, after reading the other panelists' answers`]
        : []),
    '- Saved by Posterior, as the panelist wrote it.'
  ]
  return `${question}\n\n${facts.join('\n')}\n\n---\n\n${answer.trim()}\n`
}

/** Save one report, making the run's folder if need be. Returns the file's path. */
export function writeReport(dir: string, fileName: string, content: string): string {
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, fileName)
  const tmp = path.join(dir, `.${fileName}.${process.pid}.tmp`)
  fs.writeFileSync(tmp, content)
  fs.renameSync(tmp, file)
  return file
}
