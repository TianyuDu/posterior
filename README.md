<div align="center">

<img src="build/icon.png" width="112" alt="The Posterior app icon">

# Posterior

### Ask every model. See what holds up.

A Mac app that asks a **panel of AI agents** the same question and has an **administrator** collect their answers.

[![Status: alpha](https://img.shields.io/badge/status-alpha-orange)](#download)
[![Platform: macOS](https://img.shields.io/badge/platform-macOS-lightgrey)](#requirements)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Website](https://tianyudu.github.io/posterior/) · [Download](#download) · [What to ask](#what-to-ask) · [Setting up a panel](#setting-up-a-panel) · [How a panel runs](#how-a-panel-runs) · [Safety](#safety) · [Terms of use](#terms-of-use)

</div>

![Five models from three agents answering one question side by side](docs/panel.png)

A single model gives you one opinion, with its own blind spots and its own sense of what matters most. Posterior asks several at once: your question goes to every agent on the panel (Claude Code, Codex, Gemini, Kimi), each answers on its own, and an administrator agent then compares the answers without knowing which model wrote which. Its report tells you:

- **how far the models agree**: a consensus score from 0 to 100, with a sentence on what they agree on and where they differ;
- **what they said**: a summary that leads with the common ground, then what only some raised, then the disagreements;
- **who said what**: a factor × model matrix, showing how each model ranked each point, or that it left it out;
- **where the consensus comes from**: each model's share of it, from the points of the summary traced to the models that raised them;
- **how sure the numbers are**: for a question that asks for quantities, each model's range and most likely value, and the panel's pooled range;
- **what stands out**: points only one model raised, and points every model missed.

The name comes from statistics: a posterior is what you believe after seeing the evidence. Here the evidence is every model's answer.

The agents are the official command-line tools running on your Mac with your own logins. There are no API keys and no server.

## What it looks like

**The matrix.** One row per factor and one column per model. A cell holds the rank that model gave the factor, and a faint dash means the model didn't mention it. Rows are grouped by how many models raised the factor.

![The administrator's factor × model matrix](docs/matrix.png)

**Estimates.** For a question that asks for numbers, each bar is one model's 80% range, with a dot at its most likely value. The shaded band marks the values inside every model's range, and the Pooled row mixes the ranges.

![Each of five models' ranges for startup cost and franchise fees, with the pooled range](docs/estimates.png)

## What to ask

Posterior suits questions where a second and a third opinion are worth having. These are the examples under the question box:

| Example | Asks for | Shown as |
|---|---|---|
| What matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even should I expect? | a ranking and numbers | the matrix and estimates |
| Rank Python, Rust, Go and TypeScript as a first language for a new backend team. | a ranking | the matrix |
| On a scale of 1 to 10, how risky is it to deploy to production on a Friday afternoon? | a number | estimates |
| How many hours of study does it take an English speaker to hold a basic conversation in Spanish, Mandarin and Japanese? | numbers | estimates |

Turn **web search** on when the answer depends on recent facts, choose a **folder** to ask about a project of your own, or **attach files** for the panel to read (see [Setting up a panel](#setting-up-a-panel)).

## Requirements

A Mac with Apple Silicon (M1 or later), and an internet connection: the agents answer from their providers' servers. The download is for Apple Silicon only. An Intel Mac can build the app from source (see [Run it](#run-it)), which hasn't been tested.

| | Minimum | Recommended |
|---|---|---|
| macOS | 13 Ventura (13.5 for Kimi Code) | the latest; Posterior is tested on macOS 27 |
| Memory | 8 GB | 16 GB, for large panels alongside your other apps |
| Free space | 1 GB: the app and one agent | 3 GB: all four agents, with room for their updates |
| Screen | any Mac screen (the window needs 1000 × 640 points) | a large or second display, to watch more agents side by side |
| Agents | one, signed in | two or more, from different companies |

Where these figures come from, checked on 2026-12-10:

- **macOS.** Posterior is built on Electron 45, which runs on macOS 13 and later. The agents set their own floors: Claude Code needs macOS 13, Kimi Code 13.5, Antigravity CLI 12 and Codex 11. Posterior is tested on macOS 27; earlier versions aren't checked.
- **Memory**, as Activity Monitor counts it. The app uses 0.4 to 1 GB, most of it to draw the window, and each agent 0.1 to 0.4 GB, more as its conversation grows. A terminal panel of seven agents, from all four CLIs, used 1.3 GB in all, and no more than 2.2 GB at its peak.
- **Disk.** The app takes 261 MB (the download is 116 MB), and each agent about 200 to 300 MB. Claude Code keeps its last few versions, about 1 GB in all. A saved panel takes well under 1 MB.
- **Node.js** isn't needed to use the download. Building from source needs Node.js 22.12 or later, and the Gemini CLI needs Node.js 20 or later.

The agents, each installed and signed in once in a terminal:

| Agent | Command | Status |
|---|---|---|
| Claude Code | `claude` | verified in terminals and in the background (web search, structured output) |
| Codex | `codex` | verified in terminals and in the background. Research mode: see below |
| Kimi Code | `kimi` | verified in terminals (its subscription is for interactive use). Install with `npm install -g @moonshot-ai/kimi-code`, then sign in with `kimi login` |
| Gemini | `agy` (or `gemini`) | beta, not yet verified end to end. Runs through Antigravity CLI (`agy`, built for 1.5.27), in terminals and in the background. agy asks you to trust each new workspace folder, and in its terminal it keeps its usual tools, so it may search the web even with web search off. Without `agy`, the Gemini CLI (`gemini`) is used instead; Google ended personal-account sign-in to it in June 2026, so it needs an API key or work licence |

## Download

An early alpha for Apple Silicon Macs with macOS 13 or later is on the [Releases](https://github.com/TianyuDu/posterior/releases) page: `v0.1.0-alpha.5`, from 2026-12-16. Open the `.dmg` and drag Posterior to Applications.

The app isn't notarised by Apple yet, so macOS blocks it the first time. Try to open it once, then go to **System Settings → Privacy & Security** and click **Open Anyway**. If macOS instead says the app is damaged, run `xattr -dr com.apple.quarantine /Applications/Posterior.app` in Terminal.

If you used the first alpha, when the app was called Consensus: Posterior keeps using the data folder that version made, so your saved panels and settings carry over, and the old app can go to the Trash. [`changelog/0.1.0-alpha.2.md`](changelog/0.1.0-alpha.2.md), [`changelog/0.1.0-alpha.3.md`](changelog/0.1.0-alpha.3.md), [`changelog/0.1.0-alpha.4.md`](changelog/0.1.0-alpha.4.md) and [`changelog/0.1.0-alpha.5.md`](changelog/0.1.0-alpha.5.md) list what has changed since.

**Updates.** The download looks for a newer release when it starts and every six hours while it is open. When one is out, a notice in the corner of the window names it, with a button that opens the release's page, where the download is; Posterior installs nothing itself. **Skip this version** silences the notice for that release, **Posterior → Check for Updates…** looks at any time, and Settings → Updates turns the automatic look off. To look, the app asks GitHub for this repository's public list of releases and sends nothing about you or your panels. `v0.1.0-alpha.3` and the versions before it don't look, so they have to be replaced by hand once.

On an Intel Mac, build it from source (below).

## Run it

With Node.js 22.12 or later:

```bash
npm install
npm run dev          # development, with hot reload
npm run check        # typecheck, unit tests and the public-repo scan, as CI runs them on every push
```

Build the app:

```bash
npm run package      # → dist/mac-arm64/Posterior.app  (drag it to /Applications)
npm run dist         # → dist/Posterior-<version>-arm64.dmg
```

The build is ad-hoc signed, so other Macs block its first launch (see Download). A Developer ID certificate and notarisation (`mac.identity` in `electron-builder.yml`) would remove that step.

## Setting up a panel

Everything is on the main panel:

- **Panel.** Click an agent to give it a seat. Click a seat to choose its **model** and **effort**, or **Add another** of the same CLI. One panel can compare, say, Claude Opus at high effort, Claude Sonnet at low effort and Kimi K3. The model lists come from each CLI: Claude Code's aliases, the models in Codex's cache and Kimi's config. Any other model id can be typed in.
- **Terminals / Background.** How the agents run (see below). Terminals is the default.
- **Knowledge / Research.** Answer from what the models know, or let them search the web and cite sources.
- **Folder.** By default the agents see none of your files. Choose a folder to ask about a project: the panelists then run in that folder and may read its files, without changing them (see Safety). Click the × on the chip to go back to no folder.
- **Attach files.** For a question about a document: a draft, a proposal, a table. Click the chip, drop the files on the question box, or paste a file copied in Finder (up to 20 files, 100 MB together). When you ask, Posterior copies them, and the panelists read the copies, so the files you attached are never touched and a later change to them doesn't change the panel. The panel shows what was attached, **Ask again** brings the files along, and deleting the panel deletes its copies. It works with or without a folder.
- **Reports.** Off by default. Turn it on when you want each panelist's work as a document: every agent is then asked for a detailed report in place of a short answer, and Posterior saves each one as a Markdown file, in a folder per panel with a file per agent (`claude-opus-high.md`, `codex.md`). Each file opens with the question, the agent and the date, then the answer as the agent wrote it. The pane's file button and **Show reports** find them in Finder. Reports go to `reports/` in the app's data folder, or to the folder you choose under Settings → Reports. The administrator reads the same answers, so the summary and the matrix work as usual.
- **Discussion.** Off by default. For a hard question, set the rounds on the chip's slider, from 1 to 10, or move it to 10+ and type a longer one (up to 100): once the panelists have answered on their own, each reads the others' answers, under the same random labels the administrator sees, replies to them and answers again, and the administrator sums up after the last round (see *How a panel runs*). Each round asks every model again, so it takes longer and uses more of your plans. The switch above the slider holds the discussion as a **Debate** instead: the panelists exchange short messages, each point addressed to one panelist, who answers it in the next turn, and each gives its final answer once, at the end. The number is then the most turns the debate may take.
- **Administrator.** Which agent, model and effort writes the summary and the matrix.
- **Effort for every model** (the effort chip in the question box and the follow-up box, or Settings → Effort for every model). Gives every model, the administrator included, one thinking effort, whatever its seat says, so you don't have to set each seat:
  - **Low effort**: the lowest each model takes (low where it offers it), for trying out Posterior itself without waiting on long thinking. The chip turns amber, since the answers are shallower; don't use it for real questions.
  - **Medium** or **High**: that level, or the nearest one a model takes, the lower one on a tie (Kimi, which takes low, high and max, runs medium at low).
  - **Highest**: the top level each model takes, such as max (for Codex, ultra). The slowest, and it uses the most of your plans.
  - **Each seat's own** (the default, *Effort per seat* on the chip): every model runs at its seat's effort again.

  It applies each time a model starts, so it holds for new panels, follow-ups, rounds of discussion and running the administrator again. While it is on, each seat's card, the administrator's and the follow-up box's show the effort that model will run at, with the seat's own struck through beside it. A panel that used it says so under its question, and each model's chip shows the effort it actually ran with.
- **Quick test** (the Quick test chip in the question box and the follow-up box, or Settings → Quick test). For trying out Posterior itself. One click, and every seat and the administrator run the cheapest model their CLI lists (for Claude Code, Haiku) at its lowest effort, whatever the seats and the effort for every model say, so a panel answers in about a minute and uses little of your plans. The chip turns amber, since the answers are shallower; don't use it for real questions.
  - The cheapest model is picked by list price, among the models each CLI lists. A model whose price the app doesn't know is never picked; Settings → Quick test shows each CLI's pick and lets you name another.
  - Your seats keep their own models and efforts. While it is on, each card shows what will run, with the seat's own struck through beside it, and the effort chip reads Low effort and is locked. Turn it off and everything is as you set it.
  - It applies each time a model starts, so it holds for new panels, follow-ups, rounds of discussion and running the administrator again. A panel that used it says so under its question, and each model's chip shows what it ran.

| CLI | Model flag | Effort |
|---|---|---|
| Claude Code | `--model` | `--effort` (low, medium, high, xhigh, max) |
| Codex | `-m` | `-c model_reasoning_effort=…` (per model, e.g. up to `ultra`) |
| Kimi Code | `-m` | `KIMI_MODEL_THINKING_EFFORT` (low, high, max) |

## How a panel runs

1. **Fan out.** Every seat gets the question at the same time.
   - **Terminals** (default): each CLI runs in its normal interactive interface, in a real terminal in the window, as if you had started it yourself. Claude Code and Codex get the question as their first message; for Kimi it is typed into its input box. You can watch each one, answer its prompts and keep chatting. Each agent's pane starts folded to its header, which shows how it is doing (status, time, tokens); click the header to see its terminal. A pane opens by itself when its agent waits for you (a trust or permission prompt), and stays open when it failed. The administrator's terminal is folded too: the terminal button in its header shows it. When an agent finishes its reply, the app reads that reply from the CLI's own session file on your Mac.
   - **Background**: each CLI runs in its non-interactive print mode (`claude -p`, `codex exec`, `kimi -p`), fully automatic, with its output streamed into the pane.
   - Agents are asked for a numbered list, most important first, when the question calls for one. That is what puts ranks in the matrix (you can turn this off in Settings).
   - When the question asks for numbers, agents give each as a low, a most likely and a high value, with its unit and assumptions. The low and high are meant as an 80% range: the true value should fall below the low about one time in ten, and above the high about one time in ten.
2. **Discuss**, when the question was given rounds of discussion. Each panelist that answered gets every panelist's answer, its own marked, under the random labels (Panelist A, B, …), and is asked to say where it agrees and disagrees and why, to change its view only where an argument convinces it, and to answer the question again in full, at about the length of its first answer, so that answers don't grow from round to round. It ends its reply by saying whether its answer changed: yes only when what it concludes changed (its recommendation, its ranking or a number it gave), no when it only added detail or reworded. The next round works from those replies. The discussion stops after the rounds asked for, after a round in which no panelist changed its answer, when fewer than two panelists are left with an answer, or when you click **Summarize now** or **Stop all**; the panel says which. In terminal mode a round runs in terminals of its own, and the round before it closes.
   - **Chat.** A round with a discussion opens as a group chat: the opening answers, then each round's replies, as messages in the order they came in, each under its model, its letter and the time. A reply shows what it said to the others in full, with "Panelist B" replaced by that model's name, as short as tells it apart ("Gemini", or "Claude Code (opus)" when the panel seats Claude Code twice), and says whether it changed its answer; its revised answer is folded away, and a long opening answer shows its start. Those still replying show as typing, with a stop button, and an agent that waits for you has a button to its terminal. **Copy conversation** copies the whole thread as text.
   - **Panes.** The switch above the chat shows a pane per agent and round instead, each with its terminal or streamed answer, and says whether each reply changed its answer. The choice is remembered.
   - **Debate.** With the chip set to Debate, the panelists argue with each other in place of answering again, as a paper is reviewed: each panelist is the author of its own answer and a reviewer of the others'. In each turn every panelist that answered reads the opening answers and the whole debate so far, and writes one short message (about 200 words in the first turn, about 250 after it), all at the same time, so no one's message is shaped by another's from the same turn.
     - A panelist puts up to three new points a turn, each to one panelist ("@Panelist B: …") or to the whole panel ("@All: …"). The app numbers every point after its author's letter, in the order raised: "B1" is Panelist B's first point. The letters are the panelists' names in the debate, one per seat, so two seats of the same model are told apart; the window shows the model behind each.
     - A message first replies to every point put to its writer, by number, with its verdict as the first words: "Re A1: Accepted.", "Partly accepted." or "Not accepted.", and the reason. The author of a point may answer a reply once, or give the point up ("Re A1: Withdrawn."). A point put to the whole panel is owed no reply, and a panelist may reply to a point put to another when it has a new argument. Nobody answers the question again during the debate.
     - Each turn's prompt ends with the panelist's own lists: the points it still owes a reply to, the replies its points got in the last turn, and the points put to the whole panel. The app reads these from the messages; no extra model run is spent on it.
     - A panelist may accept a point, or withdraw one, only for a reason it can name, an argument or a piece of evidence. That others disagree, or how many do, is not a reason; and a point it cannot defend must be accepted. A point that two panelists have each answered without moving is left standing, not argued again.
     - The review gives the debate its form, not its voice. The panelists are asked to argue as people do across a table: to speak to each other directly ("you"), each in its own voice, to lead with the claim, and to put a number, a worked case, a comparison or a pointed question behind each point. They are held to the argument (no mockery, no flattery, no summary of what was said) and to the confidence they have, and the marks the app reads ("@Panelist B:", "Re A1:", the verdict's words) stay exact. The administrator is told to weigh what an argument shows, not how forcefully it is put. The opening answers and the closing statements are answers, and are not asked for in that voice.
     - A panelist with nothing to answer and nothing to raise replies "Nothing to add." The debate ends after a turn in which every panelist says so, after the turns asked for, when fewer than two panelists are left in it, or when you click **Summarize now** or **Stop all**.
     - Then each panelist gives a **closing statement**, at the same time and without seeing the others': its revised answer, as an author revises a paper after the reviews. It says what it changed from its opening answer, with the point's number, the panelist and the argument that made it change; what it still disputes, and with whom; and its final answer, at about the length of its opening answer. A point it never replied to is handed to it once more, to weigh there. It ends by saying whether its answer changed. **Summarize now** and **Stop all** skip the closing statements, and a panelist without one keeps its opening answer.
     - The chat shows each point under its number and the panelist it was put to, named by model, with what came of it: Accepted, Partly accepted, Not accepted, Withdrawn or No reply. Each reply stands under the number of the point it answers. Click a point's state to go to the reply that decided it, and a reply's label to go back to its point. A pass is one quiet line, and each closing statement has its final answer folded away.
     - Over the chat, **Who addressed whom** draws the debate as a graph: a disc for each panelist and an arrow for each point, from the panelist who raised it to the one it was put to, or to the ring in the middle for a point put to the whole panel. How an arrow is drawn says what came of its point: the darker, the further it was accepted; dotted, it was withdrawn; dashed, it has no reply. Point at an arrow for the point and its replies, click it to read them in the chat, and pick a turn under **After turn** to see how the debate stood then. Past three points from one panelist to another, those that came to the same share one heavier arrow, marked with their number ("×3"). The graph shows whom each point was put to, and nothing about who read what: every panelist reads every message.
     - The numbers, the states and the arrows are the app's reading of the messages. A reply that does not cite its point's number may not be tied to it, so "No reply" means none the app could tie to the point; the message itself is always shown as written.
     - A panel that saves reports saves each closing statement as a file of its own (`claude-opus-high-closing.md`); the messages are not saved as files. A debate of up to T turns asks each model at most T + 2 times, against T + 1 for T rounds.
3. **Collect.** When every agent has answered (or you click **Summarize now**), the administrator receives the answers under random labels, so it can't favour a model by name. After a discussion it reads the opening answers and every round, and builds the matrix and the score from each model's final answer, its last reply. When a long discussion wouldn't fit in what a CLI takes as one message, the middle rounds are shortened, oldest first: to each reply's response to the others, then to whether it changed its answer, then left out. The opening answers and the last round, which holds every final answer, are always given in full. After a debate it reads the opening answers, every turn and the closing statements, and takes each model's final answer from its closing statement (its opening answer, less what it conceded, when it gave none); a very long debate loses its oldest turns first. What a panelist reads in a round is bounded the same way: past 300 KB of latest replies, it reads the others' revised answers without what they said to each other. In terminal mode it works in its own terminal too. In the background, Claude Code and Codex are held to a JSON schema; everything else is parsed best-effort.
4. **Review.** The app maps the labels back to model names. You can run the administrator again with another agent. In terminal mode, if you kept talking to a panelist, running the administrator again picks up that panelist's latest reply.
   - **Consensus score.** The report opens with the administrator's rating of how far the answers agree, from 0 to 100. It rates on a fixed scale of five levels (no, weak, partial, broad and strong consensus) and compares what a reader would take away from each answer: the bottom line first, then the main points and their order, then any numbers. Beside the score, the app shows counts it takes from the matrix and the estimates itself, with no model call: how many factors every model raised, how many only one raised, how many models put the same factor first, and how many quantities have a value inside every model's range. Check the score against them. A report written before the score existed shows the counts and no score, until you run the administrator again.
   - **Share of the consensus.** How much of the consensus comes from each model, as a percentage. The administrator lists the points its summary's answer rests on, gives each a weight (3 for the bottom line and its main reasons, 2 for a supporting point, 1 for a caveat) and says which models raised it; after a discussion, which models brought it up first, and which took it up later. The app then splits each point's weight equally among the models that raised it, with no model call. That split is each model's Shapley value: what it adds to the consensus, averaged over every order in which the models could have joined the panel. Hover a model for how many points it raised, how many only it raised (what the consensus would lose without it) and, after a discussion, how many of its points others took up; *Show as a table* lists the same figures, and the points themselves are listed under the chart. Like the score, the tracing is the administrator's judgement; a report written before the shares existed shows them once you run the administrator again.
   - **Estimates.** The administrator lines the numbers up by quantity and copies each model's values; it does not add its own. The app then pools them itself, with no extra model call: the pooled value and range are the median and the 10th to 90th percentile of an equal mix of the models' ranges (on a log scale when every value is positive). Quantities in the same unit share an axis, and *Show assumptions* shows what each number rests on.

**Stop all.** While a panel is at work, **Stop all** in the toolbar (and beside **Summarize now**) stops every agent still answering or replying, in any round of discussion or turn of a debate, and the administrator. Nothing new starts, not even the summary. The answers given so far are kept, and **Run again** on the administrator can still sum them up.

**Follow-up questions.** Once a panel has finished, the box under the report asks it more, the way you would question a council of advisers. The panelists you pick answer (all of them to begin with; click one to leave it out), then the administrator chairs: it reads their answers under the same random labels and sums up the round in a report of its own, with its score and matrix. A switch in the box decides what the panelists are given of the meeting so far:

- **Each hears only itself** (the default): every panelist gets the earlier questions and its own answers to them, and none of the others', so its answers stay its own.
- **Panelists hear each other**: every panelist gets the earlier questions and every panelist's answers, under the labels the administrator sees (Panelist A, B, …), so it can agree, disagree and change its mind. Their answers are then no longer independent, and the administrator is told so.

The administrator is given the earlier questions and its own summaries of them, so it can say where a view has moved. The **Discussion** chip works in the box too: the panelists asked then discuss their answers to the follow-up, or debate them, before the administrator sums up, and each recalls the earlier rounds as the switch says. A follow-up runs the way its panel did, in terminals or in the background, with the same folder and attached files, and its answers aren't saved as reports. Each follow-up sends the earlier rounds along in full, so it uses more tokens than the first question, the more so when the panelists hear each other. The sidebar counts a panel's follow-ups (↳ 2).

**Copy answers.** The button above the panes opens every answer as one text, ready to copy and paste elsewhere: each answer word for word, under the name of the model that wrote it and its effort (`claude-opus-5-5-high says:`). The model's name is the one its CLI reported, where it reported one. Each follow-up has its own.

Terminals stay open after a panel, so you can follow up with any agent. They close when you click **Close terminals**, ask the panel a follow-up (which opens terminals of its own), start a new panel or quit; a round of discussion closes the terminals of the round before it. A closed conversation can be reopened from its pane (↺).

**Minimal view.** The eye button at the right of the toolbar (⇧⌘M) hides what sits at the right of each header: status words, timers, labels, switches and buttons. Point at a header to bring its details back. Agents that wait for you and failures stay visible.

Runs are saved as JSON in `~/Library/Application Support/Posterior/runs/` (File → Show Runs Folder). Reports, for the panels that save them, are Markdown files in the reports folder (File → Show Reports Folder); deleting a panel leaves its reports where they are. The copies of attached files are in `attachments/` in the app's data folder, one folder per panel, and are deleted with their panel. A Mac that ran the app under its former name, Consensus, keeps its data in the folder with that name.

## Ask from Claude Code

Claude Code, or another agent that speaks MCP, can ask panels for you while Posterior is open. With Claude Code's [Remote Control](https://code.claude.com/docs/en/remote-control) you can then ask one from your phone: the session runs on your Mac, and the phone is a window onto it.

1. In Posterior, open **Settings → Agent access** and turn on **Let agents ask panels**.
2. Run the command shown there once in a terminal. It registers Posterior's bridge with Claude Code for all your projects; for the app in Applications it reads:
   ```bash
   claude mcp add --scope user posterior -e ELECTRON_RUN_AS_NODE=1 -- /Applications/Posterior.app/Contents/MacOS/Posterior /Applications/Posterior.app/Contents/Resources/app.asar/out/main/bridge.js mcp
   ```
   The bridge runs with Posterior's own Electron, so nothing else needs installing. Posterior doesn't change Claude Code's settings itself.
3. Ask Claude Code for a panel ("ask a Posterior panel whether …"). It has these tools:
   - `ask_panel` starts a panel with the seats, administrator, rounds of discussion, web search, files and folder you would pick in the window. It returns at once; a panel takes from one to ten minutes.
   - `wait_for_run` waits for it, then gives the report as Markdown: the consensus score, the summary, each model's share, the matrix and the pooled estimates.
   - `get_run` and `list_runs` read any saved panel, also those asked in the window; `include_answers` adds each model's final answer.
   - `ask_follow_up`, `stop_run` and `summarize_now` work on panels an agent started.
   - `list_agents` and `plan_usage` give the CLIs with their models and efforts, and how much of each plan is used.

An agent may do less than the window:

- Its panels run in the background, never seat Kimi (its plan is for interactive use only), run one at a time and are marked in the sidebar. Nobody would be at their terminals to answer prompts, so they don't use terminals.
- Agents may start 10 panels and follow-ups a day; Settings changes the number.
- An agent can read every saved panel, but stop, sum up or follow up only on panels an agent started. It can't type into a terminal, change settings, delete a panel or see who is signed in.
- Agents reach Posterior through a socket in its data folder that only your user can open. Posterior opens no network port.
- A CLI that Posterior started as a panelist can't use it, even with Posterior among its own MCP servers.

The bridge is a command line too: `ELECTRON_RUN_AS_NODE=1 <Posterior's executable> <bridge.js> ask "…" --wait` prints the report, and `help` lists the commands.

## Plan usage

Every panel uses your subscriptions' usage limits, in terminals and in the background alike. Anthropic: when signed in with a plan, `claude -p` and the Agent SDK "still draw from your subscription limits" ([help article](https://support.claude.com/en/articles/15036540-use-the-claude-agent-sdk-with-your-claude-plan)). The sidebar shows how much of each plan is used, from what the CLIs themselves report. Posterior never reads or sends your login tokens.

- **Claude Code:** the 5-hour and weekly limits Claude Code passes to its status line ([docs](https://code.claude.com/docs/en/statusline)). Claude sessions started by Posterior get a session-only status line (`--settings`) that saves them, then runs your own status line if you have one. Shows up after Claude's first answer in a Posterior terminal.
- **Codex:** the `rate_limits` Codex writes into its own session files (`~/.codex/sessions`) after each reply, wherever you use Codex.
- **Kimi Code:** Kimi's local server, used the way Kimi's protocol guide tells other apps to: `kimi web --port 0 --json`, then `GET /api/v1/oauth/usage`. Kimi makes the call with its own login.

Hover a bar for reset times and how fresh the numbers are.

Under each agent's name the sidebar also shows the account it is signed in as, again as the CLI reports it: `claude auth status`, Codex's app server (`account/read`) and Kimi's local server (a nickname, because Kimi signs in by phone). `agy` doesn't report its account. If an API key is set in your shell, Claude Code may use it instead of your plan; the usage tooltip says so.

### Tokens and estimated cost

Under each agent's name, a pane shows the tokens its conversation has used and what they would cost: for example `20.4k tokens · ≈ $0.15`. The panel's header adds up its agents, the administrator shows its own, and hovering any of them gives the breakdown (input, cached, output, reasoning).

- **The tokens** are the ones each CLI records about its own session. They keep counting while you talk to an agent. In the background, Gemini reports none.
- **The cost is an estimate, not a charge.** A plan isn't billed per token, so the app prices the tokens at the list price of the same model on its provider's API (the table in `src/shared/usage.ts`, read on 9 December 2026). Claude Code works out this figure itself when a session closes, and the app then shows Claude Code's. A model with no list price shows its tokens only.

## Terms of use

Posterior never sees or stores your logins: it runs each provider's unmodified CLI, which signs in through its own flow. What the providers say:

- **Claude Code:** signing in to the unmodified Claude Code binary with your own subscription is explicitly allowed, including where another app hosts it. Third-party apps may not offer Claude.ai login or handle Claude credentials themselves. Plan limits assume ordinary, individual use. ([Legal and compliance](https://code.claude.com/docs/en/legal-and-compliance))
- **Codex:** `codex exec` is the official way to run Codex from scripts. It reuses your saved sign-in, though OpenAI recommends API keys for automation. ([Authentication](https://learn.chatgpt.com/docs/auth), [Non-interactive mode](https://learn.chatgpt.com/docs/non-interactive-mode))
- **Kimi Code:** "Kimi Code subscriptions are for personal interactive use only", and non-interactive automation isn't allowed. Use Kimi in terminal mode; the composer warns if it is on a background panel. ([Community guidelines](https://www.kimi.com/code/docs/en/kimi-code/community-guidelines.html))

Distributing Posterior to others as a product raises further questions (for example, Anthropic's commercial terms for products that run Claude Code). Check them before you do.

## Safety

- Agents run in empty folders, never in your files, unless you choose a folder for a panel.
  - **A folder you chose:** the panelists run there and are told to read only. The administrator stays in its own empty folder.
    - Claude Code gets only its `Read`, `Glob` and `Grep` tools.
    - Codex keeps `--sandbox read-only`; its command host stays on, because Codex reads files through commands.
    - Kimi and Gemini keep their usual tools and ask before anything beyond reading.
    - Each CLI may ask whether you trust the folder, and it loads that folder's own instruction files (`CLAUDE.md`, `AGENTS.md`).
    - In terminals, two seats of Codex, of Kimi or of Gemini start one after the other there, a few seconds apart. Their conversations look alike on disk (the same question, from the same folder), so the app tells them apart by the order they start in; the waiting pane says which seat it waits for.
  - **Attached files:** the panelists read copies that Posterior makes when the panel starts, in a folder of its own per panel, with each copy marked read-only. The agents run where they otherwise would, and are given that folder as one more place they may read. The administrator is not given the files.
    - Claude Code gets its `Read`, `Glob` and `Grep` tools and the folder of copies (`--add-dir`).
    - Codex keeps `--sandbox read-only`, with its command host on, as in a folder you chose.
    - Kimi and Gemini are given the folder of copies (`--add-dir`, `--include-directories` for the Gemini CLI) and keep their usual tools in terminals. In the background Kimi has no tools, so it can't read attached files.
  - **Terminals:** one persistent, empty workspace per agent, `~/Library/Application Support/Posterior/workspaces/<agent>`. The first time, Claude Code and Kimi ask whether you trust that folder. The pane shows **Asks you to trust its folder**; answer in its terminal. The app never answers these prompts for you.
  - **Background:** a fresh temp folder per run, deleted afterwards (Kimi uses its workspace folder, because it records every folder it runs in).
- **Claude Code:** `--tools=` (no tools) in knowledge mode, or only `WebSearch,WebFetch` in research mode; with a folder or attached files, its three reading tools as well.
- **Codex:** `--sandbox read-only`, with sub-agents, browser, apps and computer use disabled.
- **Kimi in terminals:** interactive Kimi (2.8) ignores agent profiles, so it starts with its usual tools. It runs in its "manual" permission mode, though: anything beyond reading asks for your approval in its terminal, and the prompt tells it not to use tools in knowledge mode.
- **Kimi in the background:** a custom agent file (`--agent-file`) whose `tools` allowlist is empty, or only `WebSearch, FetchURL` in research mode. Kimi rejects any tool call that isn't on the list.
- When a CLI waits for you (a trust or permission prompt), its pane shows a pulsing badge.
- **Reports** are written by the app, not by the agents: a panel with reports on gives its agents no extra tools and no way to write files. The app writes only into the reports folder, which is its own unless you choose another in Settings.

## Known limitations

- **Terminal mode reads each CLI's session files** (last checked on 2026-12-16, with Claude Code 2.1.346, Codex 0.177.3, Kimi Code 2.10.1 and Antigravity CLI 1.5.32). These are internal formats, so a CLI update could break answer collection for that CLI. Background mode uses documented interfaces and is the fallback.
- **Codex research mode** uses `web_search="cached"`, because some managed (enterprise) policies block live search. On a machine where Codex's code-mode host isn't installed, its web searches time out and Codex answers from knowledge instead. To try live search where your policy allows it, add `-c web_search="live"` under Codex → Extra arguments in Settings.
- Panels use your subscriptions' usage limits. Research mode and high effort use more.
- Every model, the administrator included, can make mistakes. Hover a matrix cell, or turn on *Show notes*, to see what each model actually said.
- The pooled range treats the models as independent experts, but they learned from overlapping data. Read the spread as how far the panel disagrees, not as the probability of each value.
- The consensus score is the administrator's judgement, and two administrators can read the same answers differently. On one panel of six answers, Codex found 19 factors, 7 of them raised by every model, and rated 90; Claude Code (`sonnet`) found 14 factors, 3 raised by every model, and rated 74. On three test panels the two were between 4 and 17 points apart. Compare scores only between reports from the same administrator, and check a score against the counts beside it. The score measures agreement, not accuracy, and models that learned from overlapping data can agree on a mistake.

## Status and feedback

Posterior is an early alpha.

- [`changelog/0.1.0-alpha.5.md`](changelog/0.1.0-alpha.5.md): what the current download changed since `v0.1.0-alpha.4`.
- [`changelog/0.1.0-alpha.4.md`](changelog/0.1.0-alpha.4.md): what `v0.1.0-alpha.4` changed since `v0.1.0-alpha.3`.
- [`changelog/0.1.0-alpha.3.md`](changelog/0.1.0-alpha.3.md): what `v0.1.0-alpha.3` changed since `v0.1.0-alpha.2`.
- [`changelog/0.1.0-alpha.2.md`](changelog/0.1.0-alpha.2.md): what `v0.1.0-alpha.2` changed since the first alpha.
- [`changelog/unreleased.md`](changelog/unreleased.md): what has changed on `main` since the current download.
- [`ISSUES.md`](ISSUES.md): every request so far with its status, including what is planned.
- Found a bug, or missing something? [Open an issue](https://github.com/TianyuDu/posterior/issues).

## Project layout

```
src/main/          Electron main process
  agents.ts        one driver per CLI: interactive launch, print-mode flags + output parser
  terminals.ts     real terminals (node-pty) with a headless xterm mirror
  transcripts.ts   reads finished replies and token counts from each CLI's session files
  models.ts        model and effort lists from each CLI's local config
  orchestrator.ts  fan-out, seats, stop, administrator, follow-up rounds, discussions and debates
  prompts.ts       panelist, follow-up, discussion and debate prompts, administrator prompt + JSON schema
  reports.ts       names and writes the panelists' report files
  attachments.ts   checks and copies the files attached to a question
  env.ts           login-shell PATH, strips nested Claude Code session vars
  devWindow.ts     in development, how the window was left, for the dev server's next restart
  store.ts         runs + settings on disk
  quota.ts         plan usage and the signed-in account, as each CLI reports them
  updates.ts       asks the npm registry whether a CLI has a newer version
  release.ts       asks GitHub whether a newer release of the app is out
  agentApi.ts      agent access: the socket agents reach the open app through, and what they may do
  bridge.ts        the program Claude Code starts: an MCP server over stdio, and a command line
  validate.ts      checks on what the window and agents send
src/preload/       typed IPC bridge
src/shared/        types; version.ts compares the app's versions; answers.ts lays the answers out as one text to copy; estimates.ts pools numeric estimates; consensus.ts holds the consensus scale and the counts; attribution.ts works out each model's share of the consensus; discussion.ts reads whether a reply changed its answer, and a debate's passes and closing statements, and decides what follows each turn of a debate; debate.ts reads a debate's messages as numbered points and the replies to them, and says how each point stands; debateLayout.ts places the panelists and the arrows of a debate's graph; usage.ts adds up tokens and prices them; quickTest.ts picks each CLI's cheapest model for a quick test; digest.ts writes a run as Markdown for agents; agentProtocol.ts is what the socket and the bridge share; platform.ts words the sidebar's note on the machine the app runs on
src/renderer/      React UI (composer with seats, terminals, administrator, consensus score, shares, matrix, estimates, follow-ups, discussions, the notice about a new release)
build/             icon (icon.svg → `npm run icon` → icon.png, icon.icns)
scripts/           icon renderer; node-pty install fix
docs/              the pictures on this page
changelog/         what changed since the last release
ISSUES.md          one short issue per request
```

## License

MIT. See [LICENSE](LICENSE).
