# Unreleased

Changes since `v0.1.0-alpha.5` (2026-12-16).

## Added

- **Discussion before the summary.** A Discussion chip in the question box and the follow-up box: for a hard question, once the panelists have answered on their own, they read each other's answers (anonymously, under the administrator's labels), reply and answer again, for 1 to 3 rounds, before the administrator sums up. A discussion stops early once a round changes no one's answer, and **Summarize now** ends it. Each round has its own panes, each reply says whether the model changed its answer, and the administrator builds its report from the final answers (#119).
- **Share of the consensus.** Each report now shows how much of the consensus comes from each model, as a percentage: the administrator traces each point of its summary to the models that raised it, and the app splits each point's weight equally among them (each model's Shapley value). The points behind the shares, and a table view, are under the chart. After a discussion, a point counts for the models that brought it up first. Reports written before this show the shares once the administrator runs again (#119).
- **Ask from Claude Code.** With **Settings → Agent access** on, Claude Code, or another agent that speaks MCP, can ask panels for you: start one, wait for it, read its report as Markdown and ask follow-ups. Settings shows the one `claude mcp add` command that connects it. With Claude Code's Remote Control this works from your phone. Panels an agent starts run in the background without Kimi, one at a time and up to 10 a day, and are marked in the sidebar. Not yet tried in the download (#124).

## Changed

- **One effort for every model.** The Low effort chip is now a menu, in the question box and the follow-up box: keep each seat's own effort, or give every model, the administrator included, low, medium, high or the highest effort it takes; a model without that level takes the nearest one. Low effort works as before. The chip is now in the download too, and Settings → Effort for every model has the same choice (#127).
