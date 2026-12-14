# Unreleased

Changes since `v0.1.0-alpha.3` (2026-12-11).

## Added

- **Reports.** A new chip in the composer asks each agent for a detailed report in place of a short answer and saves each one as a Markdown file, in a folder per panel with a file per agent. A button on each pane, and **Show reports** above the panes, find the files in Finder. They go to the app's own reports folder unless you choose another under Settings → Reports. The agents themselves write no files. Tried with stand-in agents only, not yet in a live panel. (#95)
- **Copy answers.** A button above the panes opens every answer as one text with a Copy button: each answer word for word, under its model's name and effort ("claude-opus-5-5-high says:"), ready to paste elsewhere. Tried with stand-in agents only. (#96)
- **A notice when a new version is out.** Posterior looks for a newer release when it starts and every six hours while it is open. When one is out, a notice in the corner of the window names it, with a button that opens the release's page, where the download is. **Skip this version** silences the notice for that release, **Posterior → Check for Updates…** looks at any time, and Settings → Updates turns the automatic look off. The app asks GitHub for the list of releases and sends nothing about you; it installs nothing itself. Tried in a test copy against a made-up list of releases: the first real notice comes with the release after this one. (#98)
