# Unreleased

Changes since `v0.1.0-alpha.4` (2026-12-14).

## Added

- **Attach files:** a question can come with files (a draft, a proposal, a table). Use the **Attach files** chip, drop the files on the question box, or paste a file copied in Finder. Posterior copies them when you ask, and the agents read the copies, so your own files are never touched. **Ask again** brings the files along, and deleting a panel deletes its copies. Tried with Claude Code and Codex in the background; not yet tried in terminals, or with Kimi and Gemini. In the background Kimi can't read attached files. (#101)
- **Follow-up questions:** once a panel has finished, ask it more from the box under the report. Pick which panelists answer, and whether each hears only its own earlier answers or every panelist's (under the labels Panelist A, B, …). The administrator then chairs and sums up the follow-up in a report of its own, in the light of the earlier rounds. It works in terminals and in the background, and the sidebar counts each panel's follow-ups. Tried with Claude Code in the background; not yet with Codex, Kimi or Gemini, or live in terminals. (#103)
- **Low effort**, for quick tests: every model, the administrator included, runs at its lowest thinking effort (low where it offers it), whatever its seat says, in new panels, follow-ups and re-runs. The **Low effort** chip in the question box and the follow-up box switches it and turns amber while it is on; it is always there in a copy run from source, and in the download it shows while low effort is on. Settings → Developer has the switch too. Panels that used it say so, and each model's chip shows the effort it ran with. Tried with stand-in agents only. (#105, #109, #113)

## Changed

- **Terminals start folded:** in terminal mode each agent's pane starts folded to its header, which shows its status, time and tokens, while it works too; click the header to see its terminal. A pane opens by itself when its agent waits for you (a trust or permission prompt) or has failed. The administrator's terminal is folded as well, behind the terminal button in its header. Tried with stand-in agents only. (#116)

- **The matrix's key:** the line above the factor × model matrix now reads as a key: three sample cells, "ranked 1st, 2nd, 3rd… by that model", and "— not mentioned by that model". Pointing at it explains that a darker cell means the model ranked the factor higher. (#117)

## Fixed

- **Copy answers:** the note above the text no longer says that answers are still to come once every panelist has answered and only the administrator is working. (#100)
