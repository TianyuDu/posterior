# Unreleased

Changes since `v0.1.0-alpha.5` (2026-12-16).

## Added

- **Discussion before the summary.** A Discussion chip in the question box and the follow-up box: for a hard question, once the panelists have answered on their own, they read each other's answers (anonymously, under the administrator's labels), reply and answer again, before the administrator sums up. The chip's slider sets 1 to 10 rounds; at 10+ a longer discussion is typed in, up to 100 rounds. A discussion stops early once a round changes no one's answer, and **Summarize now** ends it. Each round has its own panes, each reply says whether the model changed its answer, and the administrator builds its report from the final answers; a long discussion is shortened in what it reads, so the summary still fits (#119, #131).
- **Share of the consensus.** Each report now shows how much of the consensus comes from each model, as a percentage: the administrator traces each point of its summary to the models that raised it, and the app splits each point's weight equally among them (each model's Shapley value). The points behind the shares, and a table view, are under the chart. After a discussion, a point counts for the models that brought it up first. Reports written before this show the shares once the administrator runs again (#119).
- **Stop all.** While a panel is at work, **Stop all** in the toolbar stops every agent still answering or replying, in any round of discussion, and the administrator, without a summary; the answers so far are kept, and Run again can still sum them up (#130).
- **Ask from Claude Code.** With **Settings → Agent access** on, Claude Code, or another agent that speaks MCP, can ask panels for you: start one, wait for it, read its report as Markdown and ask follow-ups. Settings shows the one `claude mcp add` command that connects it. With Claude Code's Remote Control this works from your phone. Panels an agent starts run in the background without Kimi, one at a time and up to 10 a day, and are marked in the sidebar. Not yet tried in the download (#124).

## Changed

- **The cards follow the effort for every model.** While one effort is given to every model, each seat's card, the administrator's and the follow-up box's show the effort that model will run at, with the seat's own struck through beside it (#129).
- **One effort for every model.** The Low effort chip is now a menu, in the question box and the follow-up box: keep each seat's own effort, or give every model, the administrator included, low, medium, high or the highest effort it takes; a model without that level takes the nearest one. Low effort works as before. The chip is now in the download too, and Settings → Effort for every model has the same choice (#127).
