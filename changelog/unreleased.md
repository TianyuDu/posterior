# Unreleased

Changes since `v0.1.0-alpha.4` (2026-12-14).

## Added

- **Attach files:** a question can come with files (a draft, a proposal, a table). Use the **Attach files** chip, drop the files on the question box, or paste a file copied in Finder. Posterior copies them when you ask, and the agents read the copies, so your own files are never touched. **Ask again** brings the files along, and deleting a panel deletes its copies. Tried with Claude Code and Codex in the background; not yet tried in terminals, or with Kimi and Gemini. In the background Kimi can't read attached files. (#101)

## Fixed

- **Copy answers:** the note above the text no longer says that answers are still to come once every panelist has answered and only the administrator is working. (#100)
