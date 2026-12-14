# Unreleased

Changes since `v0.1.0-alpha.3` (2026-12-11).

## Added

- **Reports.** A new chip in the composer asks each agent for a detailed report in place of a short answer and saves each one as a Markdown file, in a folder per panel with a file per agent. A button on each pane, and **Show reports** above the panes, find the files in Finder. They go to the app's own reports folder unless you choose another under Settings → Reports. The agents themselves write no files. Tried with stand-in agents only, not yet in a live panel. (#95)
- **Copy answers.** A button above the panes opens every answer as one text with a Copy button: each answer word for word, under its model's name and effort ("claude-opus-5-5-high says:"), ready to paste elsewhere. Tried with stand-in agents only. (#96)
