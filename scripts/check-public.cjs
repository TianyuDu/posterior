// The repository is public (rule 6 of the handoff note): no file may hold an
// email address, a local path or, on the developer's own Mac, their account
// name. This reads every file git tracks, and every new file it doesn't
// ignore, and fails with the place of each one it finds. CI runs it on every
// push, and `npm run check` runs it before a commit.
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const root = path.join(__dirname, '..')
const onCI = Boolean(process.env.CI)

// Addresses that belong to no person: the SSH user in GitHub's clone addresses.
const allowedEmails = new Set(['git@github.com'])
// package-lock.json copies npm's deprecation notices, which may name the
// maintainer of a dependency: an address from the registry, not from us.
const emailExempt = new Set(['package-lock.json'])

const rules = [
  {
    what: 'an email address',
    re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
    skip: (file, match) => emailExempt.has(file) || allowedEmails.has(match.toLowerCase()),
  },
  {
    // A home folder (macOS, Linux, Windows) or macOS's per-user temp folder.
    // Not after a letter, dot or hyphen, so that a web address ending in
    // /home/... doesn't count; a placeholder such as /Users/<you> doesn't either.
    what: 'a local path',
    re: /(?<![\w.-])(?:\/(?:Users|home)\/(?![<{$.*])[\w.-]+|\/(?:private\/)?var\/folders\/[\w+-]+|[A-Za-z]:\\Users\\[\w.-]+)/g,
  },
]

// On the developer's Mac, look for their account name too (CI's is a
// throwaway). In a GitHub address (github.com/<name>, <name>.github.io) or an
// owner/repository pair it is the public owner's name, so those don't count.
const account = os.userInfo().username
if (!onCI && account.length >= 3 && account !== 'root') {
  const name = account.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  rules.push({
    what: 'your account name',
    re: new RegExp(`(?<![\\w-])${name}(?![\\w-])`, 'gi'),
    skip: (file, match, text, index) =>
      /github\.com[/:]$/i.test(text.slice(Math.max(0, index - 11), index)) ||
      /^(?:\.github\.io|\/[\w.-])/i.test(text.slice(index + match.length, index + match.length + 11)),
  })
}

function findings(file, text) {
  const found = []
  for (const rule of rules) {
    for (const m of text.matchAll(rule.re)) {
      if (rule.skip && rule.skip(file, m[0], text, m.index)) continue
      const line = text.slice(0, m.index).split('\n').length
      found.push({ file, line, what: rule.what, match: m[0] })
    }
  }
  return found
}

const files = execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], {
  cwd: root,
  encoding: 'utf8',
})
  .split('\0')
  .filter(Boolean)

const found = []
let read = 0
for (const file of new Set(files)) {
  const full = path.join(root, file)
  let stat
  try {
    stat = fs.lstatSync(full)
  } catch {
    continue // tracked but deleted in the working tree
  }
  if (stat.isSymbolicLink()) {
    // A link's target is a path of its own (#80: a link to node_modules put a
    // local path into a commit).
    found.push(...findings(file, fs.readlinkSync(full)))
    read++
    continue
  }
  if (!stat.isFile()) continue
  const bytes = fs.readFileSync(full)
  if (bytes.subarray(0, 8000).includes(0)) continue // a picture or another binary file
  found.push(...findings(file, bytes.toString('utf8')))
  read++
}

if (found.length === 0) {
  console.log(`check-public: no email address or local path in ${read} files.`)
  process.exit(0)
}

// CI's log is public, so it names the kind and the place, not the text.
for (const f of found) {
  const shown = onCI ? `${f.match.slice(0, 3)}…` : f.match
  console.error(`${f.file}:${f.line}: ${f.what} (${shown})`)
}
console.error(
  `\ncheck-public: ${found.length} found. The repository is public: replace them with a placeholder ` +
    `such as <you> or ~/, or see rule 6 in agent_memory/2026-12-08-handoff.md.`,
)
process.exit(1)
