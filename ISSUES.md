# Issues

One short issue per request, newest last. Status: **done**, **in progress** or **planned**.

## #1 Mac app: a panel of agent CLIs and an administrator (done, 2026-12-01)

Send one question to the local agent CLIs (Claude Code, Codex, Gemini, Kimi), each signed in with the user's own account. An administrator agent merges the anonymised answers into a summary, a list of disagreements and a factor × model matrix: each cell is the rank that model gave the factor, or "missing". Built as a Mac app (Electron + React).

## #2 Research mode with web search (done, 2026-12-01)

Panelists can search the web and cite sources. Limitation: under some managed (enterprise) Codex policies, search is limited to cached results, and those searches can time out.

## #3 Integrate Kimi Code (done, 2026-12-01)

Kimi driver, verified live as panelist and administrator. As administrator it uses "high" thinking effort: about 1 minute instead of 8 at the default "max".

## #4 Run the agents interactively in terminals, like Orca (done, 2026-12-01)

Kimi Code's guidelines say subscriptions are for interactive use only. Each CLI will run in its normal interactive interface in a real terminal pane (node-pty + xterm.js), and the administrator will too. Answers are read from each CLI's own session files. The background (print-mode) runner stays as an option. Trust and permission prompts are flagged in the pane and never answered by the app. Verified live with Claude, Codex and Kimi.

## #5 Git repository with a README (done, 2026-12-01)

`git init -b main`. The first commit contains only `README.md`.

## #6 Keep an issue log (done, 2026-12-01)

This file. Every new request gets a short issue here.

## #7 Several models and efforts from the same provider (done, 2026-12-01)

Let one panel include, for example, Claude Opus at high effort alongside Claude Sonnet at low effort, or Kimi K2.8 alongside K3. Each panelist becomes a slot: CLI + model + effort, and the matrix columns name the model and effort.

| CLI | Model | Effort |
|---|---|---|
| Claude Code | `--model` | `--effort` (low, medium, high, xhigh, max) |
| Codex | `-m` | `-c model_reasoning_effort=…` |
| Kimi Code | `-m` | `KIMI_MODEL_THINKING_EFFORT` (low, high, max) |

Two slots of the same CLI need separate workspace folders, so the app can tell their session files apart.

## #8 Choose models, efforts and run mode on the main panel (done, 2026-12-01)

Make #7's choices available directly in the composer, not hidden in Settings. Each agent chip shows its model and effort and opens a small menu, and "Add another" puts a second seat from the same CLI on the panel. The administrator gets the same control. A Terminals / Background switch sits next to Research / Knowledge (#4).

## #9 Clearer administrator control (done, 2026-12-01)

The gavel icon doesn't explain what the administrator is. Label the composer control in words ("Administrator: Claude Code"), give it a tooltip that says what it does, and use a header icon that suggests "collects answers into a report".

## #10 Show each provider's plan quota (done, 2026-12-01)

Every panel draws on your subscription limits (Claude, ChatGPT/Codex, Kimi Code). Show how much of each plan's quota is used, and when it resets, next to the agents. Sources, without touching login tokens: Claude Code's status-line `rate_limits` (session-only `--settings`), Codex's session files, and Kimi's local protocol server (`kimi web --port 0 --json` → `/api/v1/oauth/usage`). Shown under each agent in the sidebar.

## #11 Check the repository is safe to make public (done, 2026-12-01)

Audited the 47 files a push would include, plus the commit metadata. No API keys, tokens, credentials or local paths. Hardened `.gitignore` (env files, keys, signing certificates, local Claude settings). Left for the owner to decide: their name as author/copyright, and the author email and session link in the first commit.

## #12 Publish on GitHub (done, 2026-12-07)

Published the repository on GitHub with an MIT `LICENSE`. Retook the README screenshots first, from a fresh profile in background mode (so no terminal shows an account or folders) with explicitly chosen models. There is no `.dmg` release yet: the app is ad-hoc signed and not notarised, so other Macs would block it until the user allows it in System Settings.

## #13 Alpha release (done, 2026-12-07)

Publish a downloadable build as a GitHub pre-release, `v0.1.0-alpha.1`: an ad-hoc signed `.dmg` for Apple Silicon, with steps for getting past Gatekeeper in the README and the release notes. The app now leaves out node-pty's Windows binaries (58 MB), which a Mac never loads.

## #14 Handoff note for another machine (done, 2026-12-08)

A single dated note, `agent_memory/2026-12-08-handoff.md`, lets an agent on another machine continue the work. It covers where things stand, the owner's rules, setup, how the code fits together, how to check changes, the release steps, lessons learned and the feature ideas still waiting for a decision.

## #15 Run Gemini in terminal mode (in progress, 2026-12-08)

Gemini could only join a panel in Background mode, so the Terminals default greyed it out. It now starts interactively with the question as its first message (`--session-id`, `--prompt-interactive`), and its answer is read from its session file once its screen shows it has finished. Built from Gemini CLI 0.46's source and checked offline; a live run is still to come. Since #22 this is the fallback for machines without `agy`.

## #16 Make research mode more reliable (planned, 2026-12-08)

Codex's web searches can time out, for example when its code-mode host isn't installed, and it then answers from knowledge without saying so. A TODO marks the spot in `src/main/agents.ts`.

## #17 Say plainly what the Research chip does (done, 2026-12-08)

The chip under the question box read "Research" or "Knowledge". It now reads "Web search on" or "Web search off".

## #18 Remember configurations (planned, 2026-12-08)

Requested by the owner; the scope is still to be defined. The composer already restores the last seats and administrator.

## #19 Improve the app's look (done, 2026-12-09)

A visual design pass: black, white and grey chrome so the four agent colours are the only hues, a serif face for the question and the administrator's report, a matrix ruled like a printed table and grouped by how many models raised each factor, fewer boxes and pills, and a two-column report on wide windows. Checked in the app in light and dark, at the smallest and at wide window sizes, with hand-made panels and one live terminal pane. The owner approved the look; the README screenshots predate it.

## #20 Log every request in ISSUES.md (done, 2026-12-08)

Every request the developer makes is logged here, even small ones. A new `CLAUDE.md` tells every agent session to do so.

## #21 Set up and build the app on this Mac (done, 2026-12-08)

Installed the dependencies from the lockfile and checked that typecheck and build pass and that node-pty spawns under Electron. Then packaged `dist/mac-arm64/Consensus.app` for the owner to test.

## #22 Run Gemini through `agy` (in progress, 2026-12-08)

On this Mac the owner uses Gemini through `agy` (Google's Antigravity CLI, 1.5.27), not the `gemini` CLI that #15 was built for. The Gemini seat now runs `agy` and falls back to `gemini` only when `agy` isn't installed. Its reply is read from agy's transcript, and that reader was checked against a real agy run; a full run in the app is still to come.

## #23 Fix Codex hanging (done, 2026-12-09)

Codex's pane kept running after Codex had answered (23 s in the LoRA panel, 4 s in a "testing" panel). Codex 0.174 records the owner's `AGENTS.md` instructions as the first user message in its session file; the reader compared only that message with the question, so it never recognised the file. It now checks every user message. Checked against the real session file of the failed run; a new panel in the app is still to come.

## #24 Default to a full panel across providers (planned, 2026-12-08)

With no saved setup, the composer should start with a full panel: each installed provider's agent offerings (for example several models per provider), not one seat per CLI.

## #25 Show numeric answers as a distribution (done, 2026-12-09)

For a question that asks for numbers (speeds, times, costs), the consensus is now a spread rather than one number: each panelist gives a low, likely and high value with its assumptions, or says it has none, and the administrator lines them up by quantity, copying the panelists' numbers. The app pools them itself (no model call) and draws each model's range, the values inside every range and the pooled range, above the matrix. Checked offline, with a hand-made run and with one live background panel (Claude Code and Codex); terminal mode parses the same way but hasn't had a live run.

## #26 List the open issues (done, 2026-12-09)

The owner asked for the issues still to do. Listed the seven open ones (#15, #16, #18, #19, #22, #23, #24) and the one TODO in the code, which belongs to #16.

## #27 Prefer `agy` for the Gemini seat (done, 2026-12-09)

The owner confirmed `agy` as the preferred Gemini command. This is how #22 already works: the seat runs `agy` whenever it is installed and uses `gemini` only when it is not, unless a command path is set for Gemini in Settings. No code change was needed.

## #28 Run the app locally with live updates (done, 2026-12-09)

The owner wants a copy running on this Mac that picks up new code without a manual restart. Started it in development mode with `npm run dev -- --watch`: screen changes appear at once, and changes to the main process restart the app by themselves.

## #29 Keep the BETA tag on a seated agent (done, 2026-12-09)

The BETA tag on Gemini disappeared once it was given a seat, because only unseated chips drew it. Seat chips now show it too, and their tooltip carries the agent's caveat.

## #30 Show Claude Code's weekly limit for one model (in progress, 2026-12-09)

The owner wants the sidebar to show Claude Code's weekly limit for a single model next to the overall week. Claude Code 2.1 passes only the 5-hour and 7-day limits to its status line, with no per-model limit, and the app may not read login tokens to ask for it. The reader now shows any extra window Claude Code passes (for example `seven_day_opus` as "Week (Opus)"); getting the number today needs another source, such as reading `/usage` from a Claude terminal, which is the owner's call. Tried on 2026-12-09: `/usage` lists "Current session" and "Current week (all models)" only; no line for a single model. Its per-model breakdown was unavailable at the time (rate limited), so one more look is needed before building a reader.

## #31 Choose the folder the agents run in (done, 2026-12-09)

A folder chip on the composer opens the system's folder dialog, like the picker in Claude Code and Codex. The panelists then run in that folder and may read its files, without changing them; with no folder they run in empty folders, as before. Checked with live background panels (Claude Code and Codex each read a test file and left the folder unchanged); the dialog itself and terminal mode haven't been tried by hand.

## #32 Show each agent's signed-in account in the sidebar (done, 2026-12-09)

The sidebar now shows who each CLI is signed in as, under its name, asked from the CLI itself: `claude auth status`, Codex's app server (`account/read`) and Kimi's local server (a nickname, since Kimi signs in by phone). `agy` has no command that reports its account, so Gemini shows none. Checked from a script and in the app on a test profile.

## #33 Keep a changelog for release notes (done, 2026-12-09)

A new `changelog/` folder logs what changed in the app, for writing release notes. `unreleased.md` lists everything since `v0.1.0-alpha.1` under Added, Changed and Fixed, with issue numbers; `README.md` there says how to add an entry and what to do at a release. `CLAUDE.md` now tells every session to add an entry when a change lands.

## #34 Link `AGENT.md` to `CLAUDE.md` (done, 2026-12-09)

`AGENT.md` is now a symbolic link to `CLAUDE.md`, so agents that look for that name read the same rules.

## #35 Delete a panel from the history list (done, 2026-12-09)

The owner asked for a way to delete previous conversations and where they are stored. Each history entry now shows a delete button on hover; it asks first, then removes the saved panel. Typechecked, not yet tried in the app.

## #36 Collapse agent panes (done, 2026-12-09)

Each agent pane can fold down to its header, and "Collapse all" folds them together. Panes of agents that answered fold by themselves once the panel has finished, so the summary comes first. Checked in the app with a finished panel only.

## #37 Flag agents that wait for the owner (done, 2026-12-09)

When an agent shows a trust or permission prompt, a banner at the top of the panel now names it and jumps to its terminal, and its pane gets a highlighted border and never folds. The detection itself is unchanged. Seen working with Claude Code's folder-trust prompt.

## #38 Hide the sidebar and the History list (done, 2026-12-09)

The owner wants the side panel hideable, and the History list inside it hideable on its own. The sidebar now hides with a button at its top or ⌘B and comes back from a toolbar button; clicking "History" folds the list. Both are remembered. Typecheck passes; not yet tried in the app.

## #39 More varied example questions (done, 2026-12-09)

The three example questions under the question box all asked for ranked factors. They are now one factors question, one that asks for numbers (which shows the estimates view) and one judgement call where models may disagree.

## #40 List Gemini's models in the seat menu (done, 2026-12-09)

Gemini's seat menu offered only "Default" and a text box, because the app had no model list for it. It now asks `agy` (`agy models`) and lists what it reports; the effort is part of each model's name. Checked that the list reaches the app, not yet by running a panel with a chosen model.

## #41 Choose Gemini's model and effort separately (done, 2026-12-09)

Gemini's seat menu listed every model and effort pair as one entry (20 rows). It now lists each model once, with its efforts in the Effort section, like the other agents; `agy` takes the two as separate flags. Checked the grouping and the flags with `agy`; the menu has not been looked at in the window.

## #42 Examples: some rankings, some numbers (done, 2026-12-09)

The owner wants the example questions split between ones that ask for a ranking and ones that ask for a number or score. There are now four: two rankings, a 1-to-10 score and a time estimate.

## #43 Tag agents that have an update (done, 2026-12-09)

The sidebar now shows an "update" tag next to an agent's version when a newer one is published; its tooltip gives the new version and the command to install it. The latest versions come from the public npm registry (package name only), so Gemini through `agy`, which isn't on npm, is never tagged. Checked the lookup and comparison; the tag has not been looked at in the window.

## #44 Reword the update tag (done, 2026-12-09)

The tag now reads "Update available" and carries a question mark; hovering it says the update has to be run in a terminal and gives the command. Not yet looked at in the window.

## #45 Keep the changelog rule in `CLAUDE.md` (done, 2026-12-09)

The owner asked that `CLAUDE.md` tell every session to record added features in a changelog. The rule was already there, added with #33, so nothing changed.

## #46 Link `AGENTS.md` to `CLAUDE.md` too (done, 2026-12-09)

The owner asked again for an `AGENT.md` that links to `CLAUDE.md`; that link exists since #34. Added `AGENTS.md` as a second link, because Codex and several other agents read that name.

## #47 Commit and push finished work automatically (done, 2026-12-09)

The owner wants finished work committed, pushed and merged into `main` without being asked each time. Rule 4 in the handoff note and `CLAUDE.md` now say so, and everything done on 2026-12-09 was committed and pushed.

## #48 Say what the app's motivation headline is (done, 2026-12-09)

The owner asked for the app's motivation headline. Nothing carries that name: the composer's headline is "Ask the panel", and the README makes the case with "Any single model has blind spots". Nothing changed.

## #49 Furnish the GitHub page and publish it (done, 2026-12-10)

The owner wanted the repository's page on GitHub furnished a bit more, then published. The README got a header with the icon, badges and links, pictures of the panel, the whole matrix and the estimates chart, the example questions and a status section; the About box got topics. The page became public with the repository on 2026-12-10 (#75), and it answers without a login at the repository's new address (#73).

## #50 A minimal view (done, 2026-12-09)

The owner wanted a small toggle for a minimalist view that hides the details at the top right. An eye button at the right of the toolbar (⇧⌘M) now hides what sits at the right of each header (status words, timers, labels, switches and buttons) until the pointer or keyboard focus reaches that header; waiting agents and failures stay visible. Checked in the app with hand-made panels.

## #51 Put the motivation headline on the GitHub page (done, 2026-12-09)

The owner wants the motivation headline from #48 on the repository's page. The README now carries it right under the title: "Any single model has blind spots. Ask the panel." The header that #49 is building has the same line; the About box is unchanged.

## #52 Tokens used and estimated cost on the panel (done, 2026-12-09)

The owner wanted each agent's card in the folded panel to show the tokens it used and what they would cost. A line under each agent's name now shows both, the panel's header adds up its agents, and the administrator shows its own; the counts are the ones each CLI records about its own session, and runs saved earlier get theirs when they are opened. The cost is an estimate at the providers' API list prices (`src/shared/usage.ts`, read on 2026-12-09), since a plan isn't billed per token; where Claude Code gives its own figure, that one is shown, and the table matches it to the cent. Checked against the session files of three saved panels, with a live Terminals panel run on a stand-in for Claude Code, and with one real print-mode call each to Claude Code and Codex; Kimi in the background is untried, and Gemini reports no tokens there.

## #53 A consensus score on the administrator's report (done, 2026-12-09)

The owner wanted a consensus score that tells the user how far the panel agrees, perhaps reported by the administrator. The administrator now rates agreement from 0 to 100 on a fixed scale of five levels and gives its reason in a sentence, and the report opens with that score beside counts the app takes from the matrix and the estimates itself, as a check on it. Checked offline, with hand-made panels in the app, and with ten live administrator runs in the background: Claude Code rated a panel that agrees 92 and one that splits 8, while on one saved panel of six answers it gave 74 and Codex 91, so scores compare only within one administrator; terminal mode, Kimi and Gemini as administrator are untried.

## #54 Lead the About box with the motivation headline (done, 2026-12-09)

The owner approved putting the headline from #51 in the repository's About box too. Its description now reads "Any single model has blind spots. Ask the panel. A Mac app that asks a panel of AI agents the same question and has an administrator collect their answers." This is a setting on GitHub, so no file changed.

## #55 Seats of one CLI that share a folder follow their own conversation (done, 2026-12-09)

Found while checking #52: when two Codex, Kimi or Gemini seats run in a folder the owner chose, they send the same prompt from the same folder, so the app could attach a seat to the other seat's conversation and credit its answer and tokens to the wrong model; a second Gemini seat could be left without an answer. The owner asked for the fix. In terminals those seats now start one at a time: the next one starts once the one ahead has been matched to its conversation, and its pane says which seat it waits for. Reproduced, then checked, with stand-ins for Codex and Kimi in a test copy of the app, and for Gemini against made-up session files; no real panel has been run with it yet.

## #56 Keep windows off the screen the owner is looking at (done, 2026-12-09)

The owner works on the same Mac while agents test, and asked that every agent be told: the app's window must not pop up on the screen they are looking at, because it pulls them out of their other work. Two things did that today: test copies of the app, which agents launched in front of them dozens of times, and the dev app, which came back in front each time a change to the main process landed. `CLAUDE.md` and rule 8 of the handoff note now tell agents to start test copies with `--hidden`, a new switch that keeps the window off screen and the app out of the Dock, and to open nothing else on the owner's screen; the eight sessions open in this repo were sent the rule (one will read it once its question to the owner is answered), and a dev app restarted while the owner is in another app now waits out of sight until they switch to it. Checked with hidden copies driven through Playwright and the DevTools protocol, under a throwaway dev server with the calls that show a window recorded instead of made, and by the owner's own dev app restarting out of sight when this landed; really switching back to a restarted app is untried, since it would have taken the owner's keyboard.

## #57 A liquid glass look (done, 2026-12-09)

The owner wanted the app restyled in the liquid glass style of recent macOS. The window is now a sheet of frosted glass over the desktop: the sidebar floats in it as a pane of clearer glass, the toolbar's controls sit in glass capsules that the page scrolls under and fades behind, and the question box, chips, buttons, menus and the settings sheet are panes of glass; the report stays on paper, and the look from #19 keeps its three voices, its ink accent and its printed-table rules. Checked in a hidden test copy on hand-made panels, in light and dark and with Reduce Transparency and Increase Contrast. A hidden window has no desktop behind it, so how the system's blur shows through was judged over a stand-in picture, and neither that nor how smoothly the page scrolls has been seen in a window on screen. The README's picture of the whole window still shows the look before this.

## #58 Keep the glass see-through in the background (done, 2026-12-09)

After #57 the owner asked that the window stay see-through while another app is in front. macOS otherwise draws the blur behind an inactive window flat, so the glass would show the desktop only while Consensus is the active app; the window now keeps its blur either way (`visualEffectState: 'active'`). Checked that the app starts and draws with it in a hidden test copy, which shows no blur, so the effect itself is still to be seen in a window on screen. Landing it restarted the owner's dev app once, after checking that no agent was running.

## #59 Retake the README pictures in the glass look (done, 2026-12-09)

After #57 the README still showed the look before it. The owner asked for its three pictures (the whole window, the matrix, the estimates) to be retaken in the glass look, from live panels. They come from two Background panels (Claude Code `opus` and `sonnet`, and Codex) run in a hidden test copy, flattened onto white and converted to sRGB as the handoff note says. On white the glass shows its shapes, rims and shadows but nothing shows through it. The owner was also shown the first picture over a made-up desktop, which shows the glass better but guesses at the system's blur, and chose to keep the white one.

## #60 Launch the latest version for the owner to review (done, 2026-12-09)

The owner asked to have the latest version launched so they can review the glass look of #57 and #58 on screen, which no agent has seen: test copies run hidden. Their dev server was not running, so the current `main` was built and opened in a normal window, on their own data rather than a test profile, and left for them to use; the agent only checked that the window came up and does not drive it. It is a plain build with no hot reload. The owner reviewed it and said the glass looks right.

## #61 A new app icon (done, 2026-12-09)

With the glass look in place the owner felt the app needed a new icon. Three candidates in the same style were drawn (lenses that overlap, drops that run together, a round table seen from above) and the owner chose the first: four lenses of glass in the agents' colours on a tile of ink, white where all four overlap, with a check. It is now the app icon and the mark in the window; the icon script leaves the check out of the 16 and 32 px sizes, and the drawing's filters work in sRGB, which removes the steps the old icon had in its dark gradient. Checked in a hidden test copy in light and dark; the Dock icon itself has not been seen on screen. In the README's first picture the mark was replaced by pasting the new one, captured from the app, over the old, with no new live panel. At the owner's request the copy of the app open on their screen was then quit, with no agent running, and the new build opened in its place.

## #62 The check on the small mark (done, 2026-12-10)

Looking at the relaunched app, the owner asked why the mark on the New panel page has the check in its middle and the one in the sidebar does not. The small one leaves it out on purpose, as the icon does at 16 and 32 px, because the check is too fine to read there; side by side the two look inconsistent. The owner chose to have it on both, so the small mark now carries the check too, drawn larger and heavier so it can be read; the icon's 16 and 32 px sizes stay without it.

## #63 Whether the app has a public website (done, 2026-12-10)

The owner asked whether there is a public-facing website. There is none: no site in the repository, no GitHub Pages site and no homepage link, and the repository itself is still private on GitHub, so its README is the only page and nobody else can see it. Nothing changed.

## #64 A public website (done, 2026-12-10)

The owner asked for a simple public website for the app. It is one static page, `docs/index.html`, with no scripts: the headline, how a panel runs, what the report gives, the README's three pictures, what you need and links to the download and the source, in the app's glass look, light and dark. Checked by rendering it off screen; not seen in a browser, and not online: that needs the repository made public (GitHub Pages can then serve the `docs` folder) or other hosting, which stays the owner's decision.

## #65 What to change before the repository goes public (done, 2026-12-10)

The owner asked whether anything needs changing before they make the repository public. Checked: the 66 tracked files, every version of every file in all 39 commits, the commit metadata, every picture ever committed, the release and its notes, and the GitHub settings. No secret, email address, local path or account appears in any file or picture. What the owner has to decide is in the commits themselves, which editing can't change: each carries the owner's university email address, and their trailers name the Claude models that co-wrote them. A few texts also need fixing (a remark about the owner's Codex policy, a sidebar feature the README describes but the code never drew), the released download could not be inspected because it was built on another Mac, and the README's own warning about the providers' terms and the name shared with an existing product are the owner's call. Nothing was changed.

## #66 Clean the notes before going public (done, 2026-12-10)

After the check in #65 the owner decided: the university email address on the commits and the trailers that name the co-writing model are fine as they are, and so are the plan-usage figures in the pictures and the notes being public. The notes themselves no longer say which Claude models the owner uses (#19, #30 and an idea in the handoff note), nor anything about the owner's Codex policy. Earlier versions of these files, with the old wording, remain in the git history.

## #67 Draw the signed-in account in the sidebar (done, 2026-12-10)

The check in #65 found that the sidebar never drew the account line that #32, the README and the changelog describe: the main process asked each CLI for it, but the part of the sidebar that shows it was never committed. The owner asked for it to be fixed. Each agent's signed-in account now shows under its name, as #32 said. A README picture must not show it; the handoff note says how to leave it out.

## #68 A better name for the app (done, 2026-12-10)

Consensus is also the name of an existing AI search engine for research, whose company filed a trademark for it, so the owner asked for a better name. Candidates were researched for products that already use them and put to the owner; nothing is renamed until they choose. A first round offered Triangulate, Wideband, Plenum and Conclave. The owner then asked for names drawn from the economics literature: Condorcet, Focal Point, Borda, Common Prior, Tâtonnement and Representative Agent. A third round followed the owner's own idea, names about belief: Posterior, Credence, Posteriori, Priors, Sufficient Statistic and Martingale. The owner ruled Martingale out, since a panel's belief is formed in one update and not along a path, and chose Posterior: the belief held after one update on all the evidence.

## #69 Rebuild the download on this Mac (done, 2026-12-10)

The released `.dmg` was built on another Mac and could not be inspected, so the owner wanted it rebuilt. After the rename (#70) the version was set to `0.1.0-alpha.2` and `npm run dist` built `Posterior-0.1.0-alpha.2-arm64.dmg` on the owner's Mac (116 MB, SHA-256 `4ec5064547ed6bef0c99aa4c1d43badd402ee2647be13ba2acadfc7153160272`). Tested from the disk image, hidden and on a fresh profile: the app starts as Posterior 0.1.0-alpha.2 with the bundle id `dev.posterior.app`, finds the four agents, starts a terminal from its main process, carries the new icon and a valid ad-hoc signature, and holds no user name or home path of the Mac it was built on. It is not published: the file is in `dist/`, which is not committed, and the release on GitHub is still `v0.1.0-alpha.1` under the old name until the owner says to publish.

## #70 Rename the app to Posterior (done, 2026-12-10)

The owner chose the name Posterior (#68). The app's name changed everywhere it is shown or built: the window, the menus, the bundle and its id, the download's file name, the README, the website and the notes. The report's consensus score keeps its name, since it measures consensus. Saved panels and settings stay reachable: a Mac that ran the app as Consensus keeps using that data folder, because moving it would leave the agents' saved conversations unable to be reopened; a new install uses a folder named Posterior. Checked in hidden copies with made-up home folders, one holding an old data folder and one empty. The README's first picture shows the sidebar, so the name in it was replaced from a capture of the renamed app, together with the mark, which in the picture still lacked the check of #62. The repository on GitHub still has the old name, which is the owner's to change, and the published download is still the one built as Consensus until #69.

## #71 Publish 0.1.0-alpha.2 (done, 2026-12-10)

The owner said to publish the download rebuilt in #69 as the pre-release `v0.1.0-alpha.2`. The README's Download section now describes it, and the changelog's unreleased list became `changelog/0.1.0-alpha.2.md`. Published as "Posterior 0.1.0-alpha.2" with its tag on commit `ed00d1a`; the size and the SHA-256 that GitHub reports for the file match the tested one. The first release, made under the old name on another Mac, is still on GitHub: removing it is the owner's decision.

## #72 Remove the first release from GitHub (done, 2026-12-10)

The owner said to remove the release made under the old name, "Consensus 0.1.0-alpha.1", whose file was built on another Mac and could not be inspected. It was first turned into a draft, which took it off the Releases page and could still be reversed, because deleting it cannot be undone and no copy of its file was on the owner's Mac. The owner then confirmed, and the release and its file were deleted. The tag `v0.1.0-alpha.1` stays, and the only release is now `v0.1.0-alpha.2`.

## #73 Rename the repository on GitHub (done, 2026-12-10)

The owner said to rename the repository from `consensus` to `posterior`, the last place that showed the old name. It is now `TianyuDu/posterior`: the release and both tags came along, and GitHub redirects the old address. The links in the README, on the website, in the release notes and in the handoff note use the new address, and the owner's checkout fetches and pushes through it. The checkout's folder keeps the old name.

## #74 Relaunch the app under its new name (done, 2026-12-10)

The owner asked for their open copy to be relaunched after the rename. No agent was mid-run, so the old copy was quit and the current build started on screen; its window shows the name Posterior. The owner also asked whether the project is public and where the website is: the repository is still private, and the website is the page in `docs/`, which is not online until GitHub Pages is turned on.

## #75 Make the repository public (done, 2026-12-10)

The owner said to make the repository public. Before the switch the tracked files and the commits made since the check in #65 were scanned again for user names, local paths and email addresses, and none were found. The repository is public: without a login its page, the release and the download answer, the download with the size of the tested file, and the old address redirects. The website is not online yet.

## #76 An icon that reflects the name Posterior (done, 2026-12-10)

The owner asked whether the icon should reflect the new name: the mark of four lenses meeting at a check was drawn for the name Consensus. Three candidates were shown beside it and the owner chose A: the four answers as wide curves of coloured glass, with one narrow white curve rising where they overlap. It is the app icon, the mark in the window, the website's icon and the mark in the README's first picture. The published download, 0.1.0-alpha.2, still carries the old icon.

## #77 A more general opening and a nicer website headline (done, 2026-12-10)

The owner found the README's opening too specific and asked for a nicer headline on the website. The opening no longer leans on one example or on details of the matrix: it says what a panel is, lists what the report tells you in five short points, and explains the name. The headline, on the website and in the README, is now "Ask every model. See what holds up.", with the second line set in the four agent colours on the website. Looked at in an off-screen render, light and dark; not yet seen in a browser.

## #78 Put the website online (done, 2026-12-10)

The owner said to turn on GitHub Pages. It serves the `docs/` folder of `main` at https://tianyudu.github.io/posterior/, over HTTPS. Checked without a login: the page and its four pictures answer, and the page carries the new headline. The README links to it.

## #79 Update the description and website on GitHub (done, 2026-12-10)

The owner asked for the two fields on the repository's page to be updated. The description now opens with the new headline, "Ask every model. See what holds up.", followed by one sentence on what the app does, and the website field points at https://tianyudu.github.io/posterior/.

## #80 A better example for the pictures (done, 2026-12-10)

The owner found the GPU training-time example too narrow and the matrix example not applicable enough, and suggested a bubble tea shop. One question now serves all three pictures: what matters most when opening a bubble tea shop near a US university campus, and what startup cost, monthly revenue and months to break even to expect. It is the first example under the question box; the GPU example gave way to one about learning languages. The pictures were retaken from one live background panel in a hidden copy, with the account lines hidden. The estimates picture shows the first two groups of quantities, since the whole section runs to eight. A slip while landing it: the commit took in a worktree's link to `node_modules`, whose target is a local path, and merging it replaced the checkout's dependencies with that link. The link was removed in the next commit, the dependencies were reinstalled and `.gitignore` now ignores such a link; the owner then had the commits since rewritten and force-pushed, so the path is in no commit on `main`. The earlier commits can still be fetched from GitHub by their ids until GitHub clears them.

## #81 Say on the website that there is no extra cost (done, 2026-12-10)

The owner asked that the website's card "It uses your plans" say there is no extra cost. It is now headed "No extra cost": the app is free and runs on the subscriptions you already pay for, with no API keys and no fee per question, and a panel still counts against those plans' usage limits.

## #82 Show many models in the pictures (done, 2026-12-10)

The owner wants the pictures to show a wide range of models on one panel, naming Fable, Opus, GPT-6.2-astra, Carbon, Neon and Kimi 3.1 pro. Kimi's plan is for interactive use and its terminal asks to trust its folder, so the owner chose five seats without it. The three pictures were retaken from one live background panel with Claude Code (`fable`, `opus`), Codex (`gpt-6.2-astra`) and Gemini (`gemini-4-carbon`, `gemini-4-neon`): the first full panel run with Gemini in the app, and all five answered. In the window picture the five panes wrap onto two rows and the second is cut off, and long model names are shortened in places.

## #83 Keep the headline's colours when it is selected (done, 2026-12-10)

On the website, selecting the headline's second line turned it black, because a selection paints the text in a solid colour over the gradient. Selected, the line now keeps its text see-through under a light highlight, so the four colours stay. Not yet seen in a browser.

## #84 Calibrate the consensus score between administrators (done, 2026-12-10)

The owner approved calibrating the consensus scale of #53, where Claude Code and Codex rated the same six answers 74 and 91. Reference panels in the administrator's prompt (made-up answers with a fixed score each) were tried and not kept: they did not bring the two closer on the test panels, because the gap comes from how each administrator merges the answers into factors, not from how it uses the scale. One fix came out of the test and was kept: Codex had rated a panel with one dissenter among four 18, as if it had split, and now rates it 55. Checked with 16 administrator runs in the background; the final wording was run on the one-dissenter panel and on a true split only.

## #85 Launch the latest version from the local source (done, 2026-12-10)

The owner asked to have the latest version launched from the local source code. No copy of the app was running, so the current `main` (21 commits after 0.1.0-alpha.2) was built in the checkout and opened in a normal window, on their own data, and left for them to use; the agent only checked that the app came up. It is a plain build with no hot reload.

## #86 Is the panel set-up saved each time? (done, 2026-12-10)

Looking at the launched app, the owner asked whether the set-up in the question box is saved. It is: the seats (agent, model and effort), the administrator and the folder are saved on every change and come back at the next launch, and the Terminals or Background choice is kept with the settings. The web search chip is the exception: it starts each new panel from the default in Settings. No code change.

## #87 Remember the web search choice (done, 2026-12-10)

After #86 the owner asked that the web search chip be remembered like the rest of the set-up. The chip now writes to the settings, as the Terminals chip does, so the choice comes back with the next panel and the next launch, and the checkbox in Settings shows the same value. Checked in a hidden copy with a fresh profile: the choice held through a reload, a new panel and a relaunch, both on and off. At the owner's word their open copy was then rebuilt and relaunched: its last panel had finished, so only that panel's idle terminals were closed.

## #88 Why does Gemini show as waiting for you? (done, 2026-12-10)

During a live panel the owner asked why both Gemini seats were flagged "Waiting for you" while they were plainly still working. It is a false alarm: while agy works, its footer reads "esc to cancel" on a line of its own, and `DIALOG_FOOTER` in `terminals.ts` takes "Esc to cancel" for a dialog's footer unless a comma and a number follow, which is the Gemini CLI's form, "(esc to cancel, 12s)". No trust or permission wording is on screen, so the label falls back to "Waiting for you". Nothing else is affected: Gemini takes its question as an argument, and the notice clears when the reply ends. No code change yet; the fix waits for the owner's word.

## #89 Stop flagging a working Gemini as waiting for you (done, 2026-12-10)

After #88 the owner asked for the false alarm to be fixed. `dialogOnScreen` in `terminals.ts` no longer counts agy's footer while it works, "esc to cancel" followed by a gap and its mode and model at the right of the line, unless trust or permission wording is on screen too: agy starts on the question while its trust prompt is still up, and that notice is kept. Checked offline against the screen text from the owner's panel and against the dialogs of the other CLIs; not yet seen in a live panel. At the owner's word their open copy was then rebuilt and relaunched: its last panel had finished, so only that panel's idle terminals were closed.

## #90 How are results gathered from the CLI runs? (done, 2026-12-10)

The owner asked how the app now gathers each CLI's result. In terminal mode it polls each CLI's own session file once a second (`transcripts.ts`) and takes the final text of the latest finished turn; in background mode it parses the CLI's output stream (`agents.ts`). When every seat has ended, the administrator is given the answers under shuffled labels and its JSON is repaired by `normalizeReport()`. No code change.

## #91 Why TypeScript and not Python? (done, 2026-12-10)

The owner asked why the app is written in TypeScript. The record holds no decision on the language: #1 only says it was built as a Mac app with Electron and React. The choice follows from that one: the window is a web page, the terminals in it are xterm.js fed by node-pty, and one language then covers the window, the main process and the types they share. A Python core is possible, but the app would need a bundled interpreter and a second process behind the window. No code change.

## #92 Recommended system requirements on the website (done, 2026-12-10)

The owner asked whether the app has recommended system requirements, and to write some and publish them on the website; none were written down beyond a Mac, Node.js 20+ and the agents. The website and the README now have a Minimum and Recommended table: Apple Silicon, macOS 13 (13.5 for Kimi Code) with the latest recommended, 8 GB of memory and 16 GB recommended, 1 GB of free space and 3 GB recommended, one agent and two or more from different companies recommended, and an internet connection; the README no longer asks for Node.js, which the download doesn't need. The figures come from the minimum macOS of Electron 45 and of each agent, and from the memory of a running seven-agent panel (1.3 GB in all), and the page was checked in off-screen renders, light and dark, at desktop, tablet and phone widths.

## #93 What is built but not yet released? (done, 2026-12-11)

The owner asked what has landed since the last release. Since `v0.1.0-alpha.2` (2026-12-10), `changelog/unreleased.md` holds five changes to the app: the Gemini waiting notice (#89), the consensus score with one dissenter (#84), the remembered web search choice (#87), the new example questions (#80) and the new icon (#76). The other commits since the tag touch only the website, the README, the pictures and the record. No code change.

## #94 Publish 0.1.0-alpha.3 (done, 2026-12-11)

After #93 the owner said to release what has landed since `v0.1.0-alpha.2`: the five changes in the changelog (#76, #80, #84, #87, #89). `Posterior-0.1.0-alpha.3-arm64.dmg` (121 MB, SHA-256 `0dc6eb6ea589b9af402a0609379a41dd14f5529dc3be4571967d316761066c27`) was built on this Mac, smoke-tested from its disk image on a fresh profile, and published as the pre-release "Posterior 0.1.0-alpha.3" with its tag on `2b7e642`; GitHub reports the same size and hash. During the smoke test a check sent to the test copy's main process threw an uncaught error, which put an error dialog on the owner's screen; the copy was closed at once, and the handoff note now says how to write that check so it cannot throw.

## #95 Panelists' detailed reports on disk (done, 2026-12-13)

The owner asked that, for some panels, each panelist write out a detailed report somewhere on disk. Asked who should write the file and where, they chose that the app saves it, into a reports folder set in Settings. The composer has a Reports chip: with it on, each agent is asked for a detailed report as its answer, and the app saves each one as a Markdown file, in a folder per panel inside the reports folder (the app's own unless another is chosen under Settings → Reports), with buttons that show the files in Finder. Checked in a hidden copy with stand-in CLIs, in the background and in terminals (a later reply in a terminal replaces the file until the administrator starts; a folder that can't be written shows an error and the panel carries on); no live panel has been run with it.

## #96 A copy-ready text of every answer (done, 2026-12-13)

After #95 the owner asked for a text field with every panelist's answer ready to copy and paste, each one as the model's name, "says", and the answer word for word. **Copy answers**, above the panes, opens that text in a read-only field with a Copy button: the model's name as its CLI reported it, then the effort, then "says:" and the answer on the lines below, so an answer that opens with a heading keeps its form; the owner's example had the answer on the same line as "says", and asked on 2026-12-14 they chose to keep it on its own line. Checked offline and in a hidden copy on saved stand-in panels, with the clipboard replaced by a recorder; not tried with real model names.

## #97 A GitHub issue for Copy answers (done, 2026-12-14)

The owner asked whether #96 had been tested and for a feature issue to be opened for it. It was tested offline and in a hidden copy with stand-in agents only. The repository's first GitHub issue now tracks it: https://github.com/TianyuDu/posterior/issues/1, labelled enhancement, with the feature, what was tested, and what is still to check (a live panel with real model names, the real clipboard, a panel still running, the look on screen). GitHub numbers its issues apart from this file, so its 1 is not #1 here. No code change.

## #98 Tell the user when a new release is out (done, 2026-12-14)

The owner asked whether the app can prompt its user to update whenever there is a new release. The download now asks GitHub for the list of releases when it starts and every six hours, and shows a notice in the corner of the window with **Open download page** and **Skip this version**; **Posterior → Check for Updates…** looks at any time, and Settings → Updates turns the automatic look off. It installs nothing itself: that needs a build signed with an Apple Developer ID, which the ad-hoc signed download is not, and copies up to `v0.1.0-alpha.3` don't look at all. Checked offline against GitHub's real list and in a hidden copy against a made-up one (the notice, later, skip, the menu item, the button with the browser replaced by a recorder, the setting); not tried in a packaged build.

## #99 Publish 0.1.0-alpha.4 (done, 2026-12-14)

After #98 the owner said to release, so that downloaded copies start looking for updates. The release holds what has landed since `v0.1.0-alpha.3`: reports on disk (#95), Copy answers (#96) and the notice about a new release (#98). `Posterior-0.1.0-alpha.4-arm64.dmg` (121 MB, SHA-256 `e5fc1a8d10c083976ce32dbb2f7456778a7adf97c7dfc658937131ec80c6b232`) was built in a separate worktree, because the owner's open copy runs from this checkout's `out/`, smoke-tested from its disk image on a fresh profile, and published as the pre-release "Posterior 0.1.0-alpha.4" with its tag on `1b6aa5d`; GitHub reports the same size and hash. In the smoke test the packaged app's own check answered "up to date" from GitHub's list, and after publishing the same check, run as version 0.1.0-alpha.3, was offered 0.1.0-alpha.4. The list prices in `src/shared/usage.ts` were not read again for this release.

## #100 A live panel to check Copy answers (done, 2026-12-14)

Asked whether to run one live background panel to check Copy answers (#96) with real model names, the owner said to run it. One panel in a hidden copy on a fresh profile, in Background mode with reports off: Claude Code `sonnet` at low effort, Codex on its default model and Gemini `gemini-4-carbon`, with Claude Code `sonnet` as administrator, asked a short question. The field named each answer by its real model (`claude-sonnet-5-5-low`, the model Codex was left to choose, `gemini-4-carbon`), held each one word for word, grew as the answers arrived, and looked right in pictures of the hidden copy in light, dark and the minimal view; **Copy** handed on the same text to a recorder put in place of the clipboard. It showed one slip, now fixed: the note kept saying "Answers still to come are added as they arrive" after the last panelist had answered, while the administrator was still working (checked with stand-in agents and a slow administrator). Still untried: a live panel in terminals, Kimi, the real clipboard, and a window on screen.

## #101 Attach files to a question (done, 2026-12-14)

The owner asked for a way to attach files. The composer has an **Attach files** chip, and takes files dropped on the question box or pasted into it (up to 20 files, 100 MB together); when the panel starts, the app copies them into a folder of its own, and the panelists read those copies wherever they run, so the originals are never touched. A panel shows what was attached, **Ask again** brings the files along, and deleting a panel deletes its copies. Checked in a hidden copy with a stand-in agent (drop, remove, a folder refused, a chosen folder alongside, Ask again, delete) and with one live background panel, in which Claude Code and Codex each read the attached file and answered from it. Not tried: the file dialog, pasting, a live panel in terminals, Kimi and Gemini; in the background Kimi has no tool to read files with. This is the first half of idea 7: the table of issues by reviewer is not built.

## #102 Open the new build for the owner to try attaching (done, 2026-12-14)

The owner asked to see the build with file attaching. Their open copy runs from the checkout, so `main` was built into a scratch folder (the checkout's `out/` left alone) and opened in a normal window on a trial data folder that holds a copy of their settings and none of their saved panels.

## #103 Follow-up questions to the panel, summed up by a chair (done, 2026-12-15)

The owner wants to work a panel like a president with a council: ask, hear each expert, get one summary of what the panel thinks, then ask follow-ups that go back to the experts, with a toggle for whether each expert sees only its own earlier answers or hears every expert's. A finished panel now has a follow-up box under its report: pick the panelists to ask (all to begin with) and switch between "Each hears only itself" (the default) and "Panelists hear each other" (every earlier answer, under the labels Panelist A, B, …); the administrator acts as the chair and sums up each follow-up in a report of its own, given the earlier questions and its own summaries. Checked in hidden copies with stand-in agents in the background and in terminals, and with one live background panel of Claude Code `sonnet` and `haiku`, in which the two answered each other by letter; Codex, Kimi, Gemini and a live follow-up in terminals are untried, and the owner was not asked about the administrator as chair or the default.

## #104 Open the new build for the owner to try follow-ups (done, 2026-12-16)

The owner asked to have the build with follow-up questions (#103) opened for them to try. Their open copy runs from the checkout, so `main` was built into a scratch folder (the checkout's `out/` left alone) and opened in a normal window on a new trial data folder that holds a copy of their settings and none of their saved panels. The trial copy opened for #102 was left running.

## #105 A developer mode that runs every model at low effort (done, 2026-12-16)

The owner wants a developer mode, a fast mode for testing the app: when it is on, every model on the panel, the administrator included, runs at low thinking effort, so a test doesn't wait on long thinking. Settings → Developer now has the switch: while it is on, every model runs at its lowest effort ("low" where it offers it, else its lowest level) each time it starts, in new panels, follow-ups and re-runs, and an amber chip in the question box and the follow-up box says so and turns it off. Each answer records the effort it ran with, so panes, Copy answers and report names show it, and a panel that used developer mode says so under its question. Checked with the stand-in Claude Code in a hidden copy; the owner was not asked where the switch goes or whether it should apply to follow-ups of earlier panels.

## #106 Restart the trial window with developer mode (done, 2026-12-16)

The owner asked to restart the trial window opened in #104 with the build that has developer mode (#105). No panel had been asked in it, so it was closed, `main` was built into its scratch folder again, and it was reopened in a normal window on the same trial data folder, with developer mode left off. The owner's own copy and the trial copy from #102 were left running.

## #107 Close the old trial window from #102 (done, 2026-12-16)

The owner asked to close the trial window opened in #102 for trying file attaching, now that the trial window from #104 runs a newer build. It held no panels and no agent terminals, so the app was quit; its trial data folder was left as it was, and the owner's own copy and the trial window from #106 kept running. The owner also asked what "#106" meant: it is the entry's number in this file, not a GitHub issue.

## #108 Where is the developer mode switch? (done, 2026-12-16)

The owner couldn't find the switch for developer mode (#105). It is only in the trial window from #106: the owner's usual copy still runs a build from 2026-12-14, from before follow-ups and developer mode. In the trial window it is the last section of Settings, Developer, and the amber chip in the question box shows only once it is on. The mode keeps each seat's model and lowers only the effort. No code change.

## #109 A developer mode switch in the question box (done, 2026-12-16)

After looking for the developer mode switch (#108), the owner asked for it in the question box itself, so it can be switched there and not only in Settings, and said it is mainly for developing the app quickly. The question box and the follow-up box now have a **Developer mode off / on** chip next to the other options, amber while on. It is always there in a copy run from source, as the owner develops; in the download it shows only while the mode is on, so other people's question box doesn't gain it. Checked in a hidden copy: the chip in both boxes, switching both ways, and the setting saved.

## #110 Restart the trial window with the developer mode chip (done, 2026-12-16)

The owner asked to restart the trial window with the build that has the Developer mode chip in the question box (#109). No panel had been asked in it, so it was closed, `main` was built into its scratch folder again, and it was reopened on the same trial data folder, with developer mode left off. The owner's own copy was left running.

## #111 What are the numbers like #110? (done, 2026-12-16)

The owner asked whether "#110" and the like are issues. They are the numbers of the entries in this file, which logs every request, one entry each, as CLAUDE.md asks; they are not GitHub issues, which the repository numbers on its own (its issue 1 is #97 here). No code change.

## #112 Open the latest version for the owner to check (done, 2026-12-16)

The owner asked to open the latest version of the app to check it. Neither their own copy nor the trial window was running, so, as in #85, `main` (with follow-ups and developer mode) was built in the checkout and opened in a normal window on their own data, with their saved panels, and left for them to use.

## #113 A less awkward name for the Developer mode chip (done, 2026-12-16)

Looking at the chip in the question box, the owner found "Developer mode off" a bit awkward as a name. Offered Fast mode, Low effort and Quick test, they chose **Low effort**: the chip now reads "Low effort off" / "Low effort on", the chip under a panel that used it and the Settings switch say Low effort, and Settings keeps its Developer section. The setting is still stored as `developerMode`, so nothing saved changes.

## #114 Why ask before restarting the app? (done, 2026-12-16)

The owner asked why the agent asks before rebuilding and restarting their open copy. The copy runs a build of the checkout, not a dev server, so a change only shows once it is rebuilt and relaunched; relaunching closes the window in front of the owner and ends any agents running in it, and the owner's rules keep windows off their screen unless they ask, so each restart so far waited for their word. No code change.

## #115 Restart the owner's app with the Low effort chip (done, 2026-12-16)

The owner asked to restart their open copy now so it shows the chip renamed in #113. Nothing was running in it, so it was quit, `main` was built in the checkout and it was opened again on their own data. Asked in #114 whether to restart it by itself after each change, the owner chose this once only.

## #116 Collapse the agents' terminals by default (done, 2026-12-16)

Watching a follow-up of seven agents in terminals, the owner asked for the terminals to be collapsed by default. In terminal mode each pane now starts folded to its header (status, time, tokens), while its agent works too, and a click on the header shows its terminal; a pane opens by itself when its agent waits for the owner (a trust or permission prompt) and stays open when it failed. The administrator's terminal is folded the same way, behind the terminal button in its header. Checked in a hidden copy with stand-in agents, one of which showed a trust prompt.

## #117 A clearer legend for the matrix (done, 2026-12-16)

Looking at the matrix's legend ("1 the rank each model gave the factor", "— not mentioned"), the owner found it a bit confusing. It is now a key: three sample cells in their own shades with "ranked 1st, 2nd, 3rd… by that model", then "— not mentioned by that model"; its tooltip says that each row is a factor and each column a model, and that a darker cell ranked higher. Checked on a saved panel in a hidden copy, with the estimates legend, which shares its styles, unchanged. The README's `docs/matrix.png` still shows the old legend.

## #118 Publish 0.1.0-alpha.5 (done, 2026-12-16)

The owner asked to publish a new version. It holds what has landed since `v0.1.0-alpha.4`: attaching files (#101), follow-up questions (#103), low effort (#105, #109, #113), terminals that start folded (#116), the matrix's key (#117) and the fix to Copy answers' note (#100). `Posterior-0.1.0-alpha.5-arm64.dmg` (121 MB, SHA-256 `b8a66cec0ec8927720021fe3af125e43b09c14ded0e465ef8a21d0408a92af27`) was built in a separate worktree, because the owner's open copy runs from the checkout and was mid-follow-up, smoke-tested from its disk image on a fresh profile (four agents detected, node-pty, ad-hoc signature, its own update check up to date, no Low effort chip while off), and published as the pre-release "Posterior 0.1.0-alpha.5" with its tag on `72f7b42`; GitHub reports the same size and hash, and a copy of 0.1.0-alpha.4 is now offered it. The changelog's entries for follow-ups and low effort say they were tried live in terminals with all four CLIs, from the owner's own panel that day. The list prices in `src/shared/usage.ts` were not read again for this release.

## #119 A panel discussion before the consensus, and each panelist's share of it (done, 2026-12-16)

The owner asked whether the panelists can discuss a hard question among themselves before the consensus is presented, and, with the consensus, for a measure like variable importance: a distribution saying how much of the consensus comes from each panelist. A Discussion chip (none, or 1 to 3 rounds, in the question box and the follow-up box) now has every panelist read the others' answers under their letters, reply and answer again before the administrator sums up, stopping early once a round changes no one's answer; and each report shows each model's share of the consensus, the Shapley value the app computes from the points the administrator traced to the models that raised them, with those points and a table view. Checked offline, in hidden copies with stand-in CLIs in the background and in terminals, and in one live background panel of Claude Code and Codex at low effort.

## #120 Restart the owner's app with discussions and shares (done, 2026-12-17)

The owner asked to restart their open copy so it shows the discussion and the share of the consensus from #119, along with the folded terminals (#116) and the matrix's key (#117), which their copy also predates. No agent was at work and no run had been saved for about 32 hours, so it was quit (its eight open terminals from the last follow-up closed with it; their answers are kept and the conversations can be reopened), `main` was built in the checkout and it was opened again on their own data.

## #121 How to choose the number of rounds of discussion (done, 2026-12-17)

The owner asked how to control how many rounds of discussion are allowed. Answered: the Discussion chip in the question box (and the same chip in the follow-up box) opens a menu of no discussion, 1, 2 or 3 rounds; the choice is remembered for the next question, the number is a ceiling (a round in which nobody changes their answer ends it, and Summarize now ends it at once), and a panel keeps the number it was asked with. No code change.

## #122 Whether the app has a remote-control feature (done, 2026-12-19)

The owner asked whether Posterior has a remote-control feature. Answered: no; the app has no server of its own, so nothing on another device can reach it, and it is used only from its window on the Mac it runs on. The only handles from outside are for testing on that same Mac: the `--hidden`, `--user-data-dir` and `--update-feed` switches, and Electron's own `--remote-debugging-port` and `--inspect`, over which agents drive hidden test copies. No code change.

## #123 Let Claude Code drive the app through a programming interface (done, 2026-12-19)

The owner asked whether Claude Code could remote-control Posterior, and whether the app needs a programming interface for agents. Answered: today Claude Code can only read the saved runs or drive a hidden test copy over the DevTools protocol, so an opt-in agent interface is worth building: the open app would offer a safe part of its own operations (start a panel, follow up, stop, read runs) on a Unix socket in its data folder, a small script shipped with the app would give Claude Code an MCP server and a CLI, and Claude Code's Remote Control would be the remote part. Panels started by an agent would run in the background without Kimi, one at a time, never type into a terminal and be marked in the window; no code change yet, and the owner was asked whether to build it.

## #124 An agent interface, so Claude Code can run panels (done, 2026-12-19)

The owner asked to build v1 of the agent interface from #123, with the defaults proposed there: panels an agent starts run in the background without Kimi (an exception to terminals first that the owner approved), the bridge reports an error when the app isn't open, and agents may start 10 panels a day. Settings → Agent access now lets Claude Code, or another agent that speaks MCP, start panels, wait for them, read any saved panel as Markdown and ask follow-ups on its own, through a socket in the app's data folder and a bridge shipped with the app that one `claude mcp add` command registers; such panels are marked in the window. Checked in a hidden copy with a stand-in Gemini CLI, and with real Claude Code asking a stand-in panel through the bridge; not yet tried with a live panel of real models or in the download.

## #125 Restart the owner's app with agent access (done, 2026-12-20)

The owner asked to restart their open copy so it has Settings → Agent access from #124, which their copy, opened again for #120, predates. No agent was at work, no terminal was open and no run had been saved for about 50 hours, so `main` was built in the checkout, the old copy was quit and it was opened again on their own data. Agent access stays off until it is turned on in Settings.

## #126 Where the multi-round discussion was talked over (done, 2026-12-20)

The owner asked where the earlier conversation about multiple rounds of panel discussion is. Pointed them to the Claude Code session "Expert panel discussion feature" (16–18 December), where the discussion was designed, built and checked (#119) and the question of how many rounds to allow was answered (#121); the design is also written down in #119 and #121 here, in the handoff note's state section and its "Second round" idea, and in the README's Discuss step. No code change.

## #127 One effort level for every model at once (done, 2026-12-20)

The owner asked whether there is a direct switch for a fast mode, where they pick one effort level and every model takes it. The Low effort chip is now a menu in the question box and the follow-up box (and Settings → Effort for every model): each seat's own, or low, medium, high or the highest for every model, the administrator included, each model taking the nearest level it has; it applies whenever a CLI starts, low effort works as before, and the chip now shows in the download too. Checked offline and in a hidden copy with a stand-in Claude Code; no live model was run.

## #128 Restart the owner's app with the effort menu, and restart without asking (done, 2026-12-20)

The owner asked to restart their open copy so it has the effort menu from #127, and said agents need not ask before restarting it, which replaces the "this once only" of #115. No agent was at work, no terminal was open and no run had been saved for about 52 hours, so `main` was built in the checkout, the copy was quit and it was opened again on their own data. The handoff note's rule 8 now says restarts need no asking, as long as no panel is at work.

## #129 Seat cards show the effort every model is given (done, 2026-12-20)

Looking at the question box with Low effort on, the owner pointed out that the seat cards still showed each seat's own effort (Fable · max, Codex · ultra): when the effort for every model is set from the top, the cards should show it too. While an effort is given to every model, the seat cards, the administrator's card and the follow-up box's cards now show the effort each model will run at, with the seat's own struck through beside it, and a seat's menu says why; the follow-up box's cards now always show what the follow-up will run, which before #129 was the effort of the first round. Checked in a hidden copy with a stand-in Claude Code.

## #130 Stop every running agent of a panel at once (done, 2026-12-20)

The owner asked for a way to kill all the agents running in a discussion. While a panel is at work, Stop all in the toolbar, and beside Summarize now, stops every panelist still answering or replying, in any round of discussion, and the administrator, using the stop the agent interface added in #124: nothing new starts, not even the summary, a discussion it cuts short says so, and Run again can still sum up what is there. Checked in a hidden copy with a stand-in Gemini CLI.

## #131 Choose the rounds of discussion on a slider, up to 10 and beyond (done, 2026-12-20)

The owner asked for the rounds of discussion as a slider from 1 to 10, with a 10+ setting where a longer discussion is typed in as a number. The Discussion chip now opens a slider (off, 1 to 10, 10+) with a number field past 10, up to 100 rounds; panels an agent starts stay at 3. So that a long discussion still fits the administrator's prompt (a CLI argument of at most 1 MB in a terminal, and the models' context), its middle rounds are shortened, oldest first, keeping the opening answers and the last round whole. Checked offline and in a hidden copy with a stand-in Gemini CLI: 12 rounds of 50 KB replies gave a 477 KB prompt that went through.

## #132 CI testing for the build (in progress, 2026-12-20)

The owner said the project needs CI testing for the build and asked for good practices. Recommended a staged plan that fits this repo: typecheck and build on a macOS runner for every push that touches code, unit tests on the pure functions and the CLI output parsers with recorded fixtures, a smoke test of the packaged app, an end-to-end panel with stand-in CLIs, and no live model runs or secrets in CI. The first two stages are done (#134, #137); the other three are still planned.

## #133 A group-chat view of the discussion (done, 2026-12-20)

Watching a panel of seven in its second round of discussion, the owner asked for a view of the discussion itself, like a group chat. A round with a discussion now opens as a chat: the opening answers and every reply as messages, round by round in the order they came in, each with its model, letter and time, the reply's response to the others in full with "Panelist B" named by its model, whether it changed its answer, its revised answer folded away, and those still replying shown as typing, with a stop button. A Chat / Panes switch, remembered on the Mac, goes back to the panes, which an agent waiting for you also opens; Copy conversation copies the thread. Checked in a hidden copy with a stand-in Gemini CLI.

## #134 CI stage 1: typecheck and build on every push, and a public-repo check (done, 2026-12-20)

The owner chose to start #132 with its first stage. The CI workflow installs from the lockfile and runs `npm run check` and `npm run build` on an Apple Silicon macOS runner under Node 22.12 (the README's minimum) and 26, on every push to `main` or pull request that changes more than notes and docs; the Public repo check runs `scripts/check-public.cjs` on every push and fails on an email address, a local path or a link to one (rule 6). `npm run check`, the typecheck plus that scan, is now what CLAUDE.md asks agents to run before committing. The first run on GitHub passed in under a minute per job; no secret, sign-in or model call is involved.

## #135 Quick test: every CLI's cheapest model at its lowest effort (done, 2026-12-20)

The owner asked for a quick development toggle that runs the cheapest model of each provider at its lowest thinking effort, so the app can be tested and changed quickly. A Quick test chip in the question box and the follow-up box (and Settings → Quick test) now does that with one click: every seat and the administrator run the cheapest model their CLI lists, by list price, at that model's lowest effort, whatever the seats and the effort for every model say; the cards show what will run with the seat's own struck through, the effort chip is locked at Low effort meanwhile, and Settings can name another model per CLI. Checked offline, in hidden copies with stand-in CLIs, and with one live panel in the background (Claude Code, Codex and Gemini ran Haiku, GPT-6-Luna and Gemini Hydrogen at low and finished in 75 seconds); Kimi's pick has not been run with the real CLI.

## #136 Try the discussion with real example questions (done, 2026-12-21)

The owner asked whether the app had been tested with some example discussions; until then a discussion had run with real models only twice, one round each. Their own seven-seat, three-round panel was read for its structure (all 21 replies said they had changed their answer, and every answer grew about a fifth a round), and 25 panels were run with the real CLIs in the background, on small and mid-size models: rankings, an estimate and a probability puzzle over two or three rounds, Summarize now, Stop all, Run again and a follow-up with a discussion. All 182 replies kept the format and the controls worked. Five things were fixed from what the runs showed: the prompt now says what counts as a changed answer, holds each revised answer to the length of the opening one (a range, said of the revised answer alone, after four other wordings made models cut their answers), asks for "Panelist B" in full, and keeps what a panelist reads within 300 KB; replies and summaries name the models by short names; and a stray "Changed my answer" line and a heading-only preview no longer show in the chat. Not tried: terminals with real CLIs, Kimi, more than three real rounds, and the owner's largest models under the new prompt.

## #137 CI stage 2: unit tests on the pure logic and the CLI output parsers (done, 2026-12-21)

The owner asked for the second stage of #132. `npm test` runs 154 tests with Node's own test runner and no new dependency: the shared pure functions (shares of the consensus against a brute-force Shapley value, pooled estimates, the consensus scale, costs, versions, effort levels, discussion replies), the report repair and the prompts' invariants, the IPC checks, every CLI's background-mode parser and the session-file readers, on made-up fixtures in temporary folders. `npm run check` runs them, and so does CI on Node 26 (Node 22.12, too old for them, still builds); planting a bug in the shares or in the readers' prompt match makes them fail. The first run on GitHub passed in about 40 seconds.

## #138 Start the new version, and whether it is published (done, 2026-12-21)

The owner asked to start the new version, and then whether this version had been published. Their open copy already ran the newest build of `main`, started after #136 landed, but its window was off screen, so it was brought to the front without a restart. It is not published: the latest release is v0.1.0-alpha.5 of 16 December, and everything from #119 to #136 is on `main` only; the owner was asked whether to publish 0.1.0-alpha.6. No code change.

## #139 A good question for a quick test (done, 2026-12-21)

The owner asked what a good question for a quick test is. Suggested the three that showed the most in #136's real runs: a ranking with a recommendation (should a fully remote company of 40 require two office days), which fills the matrix and gives a discussion that moves; an estimate with a range (piano tuners in Chicago), which fills the estimates chart; and a puzzle with one right answer (the boy born on a Tuesday), where the discussion ends after a round. Asked next for questions on things they know, suggested the same three shapes on combining several models' answers (what the app itself does), reading a hazard ratio, the replications a Monte Carlo study needs, and PubMed's MeSH indexing. No code change.

## #140 Whether everything is synced to the remote (done, 2026-12-24)

The owner asked whether everything was synced to the remote repository. It was: `main` and `origin/main` were at the same commit (`8179b02`) and are the only branch on either side, the five tags match, and the checkout had no uncommitted or untracked files, no stashes, no other worktrees and no open pull requests; the last runs on GitHub had passed. No code change.

## #141 Which directions the project is moving in (done, 2026-12-24)

The owner asked which directions the project is moving in. Answered from the notes and the open issues: publishing 0.1.0-alpha.6 with everything since #119, the last three stages of CI (#132), live checks still owed (terminals, Kimi, Gemini through `agy`), the open requests (#16, #18, #24, #30) and the idea list that awaits the owner's choice. No code change.

## #142 How the panel discussion stands now (done, 2026-12-24)

The owner asked how the panel discussion is doing now. Answered from the code, the record of #119 to #136 and a fresh check of `main` in a cloud session, where `npm run check` passes and a three-seat panel with a stand-in Gemini CLI ran end to end in a hidden copy on Linux (two rounds of the three asked for, the early end once nobody changed, the report, the chat, and shares that matched a hand count): it is complete on `main` and not in a release yet, and still owed are a live discussion in terminals, Kimi, more than three real rounds, the owner's largest models under the prompt of #136, and a question that is not in English, where a model that translates the reply's two headings or its last line loses the Changed tag, the early end and the folded revised answer. No code change.

## #143 A note on the platform in the sidebar's footer (done, 2026-12-24)

The owner asked for a short note of the platform (the system, its processor and its memory) in the footer, to see which machine the app is running on. The sidebar's last line, under Settings, now reads like "macOS 15.2 · Apple M3 Max · 64 GB", with the system's full version, the cores and the architecture in its tooltip; the main process reads the facts and leaves out the computer's name, which often holds its owner's. Checked with unit tests and in a hidden copy in a Linux container ("Linux 6.18 · Intel Xeon · 16 GB"); not yet seen on a Mac. Asked then whether those specs were made up: the line in the picture was what the test container itself reported (its 15.7 units of memory shown as 16 GB, its processor named no further than "Intel Xeon"), the macOS line was an example, and nothing in the note is written into the code.

## #144 How the panel discussion works (done, 2026-12-24)

The owner asked how the panel discussion works now. Explained from the code and the README's Discuss step: the chip sets a ceiling of rounds; in each round every panelist that answered reads all the latest answers under the panel's letters and gives a response, a revised answer held to the length of its first, and whether its conclusions changed; the discussion ends at the ceiling, after a round that changes no answer, with fewer than two answers left, or on Summarize now or Stop all; and the administrator builds the report and the shares from the final answers. Asked then whether the agents of a round think at the same time, and whether each then reads the replies of all agents from the round before: yes to both, since a round starts all its panelists at once, each in a session of its own and each given the whole replies of the stage before (its own among them, from every panelist that replied in it, and nothing older), so none reads another's reply of the same round, and the next round waits until all of them have replied. No code change.

## #145 A debate among the panelists, as in a chat room (done, 2026-12-24)

The owner asked whether the panelists could debate each other as in a chat room, what the best design would be, and whether to prompt them to be a bit stubborn so that they do not settle too fast on a bad answer. Proposed a Debate style for the Discussion chip: short messages addressed by letter, still in turns taken all at once, with no answer restated until one closing statement, written unseen as changes to the opening answer, each naming the message that caused it; the turns end once no one has more to add, a panel that agrees at once is challenged once, and the report sets the answers before the debate beside those after it. On stubbornness, proposed a burden of proof on changing (a named argument, never the number who disagree) over a stubborn character, as a setting of three steps to be tried on questions with known answers; nothing is built, and it waits for the owner's word. No code change.

## #146 A Debate style for the discussion: the panelists answer each other (done, 2026-12-25)

The owner found the design of #145 reasonable and confirmed that the agents should debate each other. Built as a second style of the Discussion chip: short messages in turns taken all at once, each point addressed to one panelist, who must answer it in the next turn, and conceded only for a named reason; the debate ends once no one has anything to add, or at the turns set, and each panelist then gives one closing statement, unseen by the others, from which the administrator sums up. Checked with unit tests and with stand-in CLIs in hidden copies in the background; not yet with real models, in terminals or on a Mac, and the owner's own message box, a stance setting and a before-and-after view are left for later.

## #147 Is the debate like a human panel's, and the graph of who addresses whom (done, 2026-12-25)

The owner asked whether the addressed points form a directed graph, and whether this is how human panelists debate. Answered: yes, a directed multigraph over the panelists with an edge per point and turn, which the app does not build (it keeps the text only, and nothing checks that a point was answered); and no, a debate runs like an exchange of written rebuttals, not like talk in a room, with no back-and-forth inside a turn, one addressee a point and no chair. Proposed and not built: read the graph from the messages to hand each panelist the points it owes an answer to and to mark the unanswered ones, let a point go to the whole panel, and a chair between turns.

## #148 The debate as a paper's reviews and rebuttals, and the graph of who addressed whom (done, 2026-12-25)

The owner accepted that a debate runs like an exchange of written rebuttals and asked to make it like an academic paper's rebuttal, agreed to reading the graph from the messages and to "@All:", noted that each agent needs a unique name to address, and asked for the edges to be drawn: the targeted flow among the agents, as a visualization only, since every panelist still reads the whole room. Built: the panelists keep their letters as names, the app numbers each point after its author's letter (B1, B2), replies cite the number and open with a verdict, a point can go to the whole panel, each panelist is handed the points it owes a reply to, the closing statement is the revised answer, and the chat shows each point with what came of it under a graph with an arrow per point. Checked with unit tests and with stand-in CLIs in hidden copies in the background; not yet with real models, in terminals or on a Mac.

## #149 Livelier panelists in a debate (done, 2026-12-26)

The owner asked to make them more lively ("让他们更生动"), after seeing a debate held as a paper's reviews and rebuttals. Read as the panelists' voice in the debate's messages, which the review form makes dry, not as the graph. A turn's prompt now asks each panelist to argue as a person would across a table (direct, in its own voice, with a number, a case or a comparison behind each point), held to the argument and to the confidence it has, with the marks the app reads kept exact; the administrator weighs what an argument shows, not how it is put. Checked with unit tests and a stand-in CLI; not yet with real models.

## #150 Where this session runs (done, 2026-12-30)

The owner asked whether this session runs in the cloud. Answered: yes, in a cloud container (Linux, 4 cores, 16 GB) with the repository cloned from GitHub, not on the owner's Mac. That is why the work since #142 was checked there in hidden copies with a stand-in CLI, and why nothing was tried with a signed-in CLI or on a Mac. Nothing in the app changed.

## #151 What the discussion panel is now, with research use in mind (done, 2026-12-31)

The owner asked what the discussion panel currently is, with a view to using it in research. Answered from the code: the protocol of both styles, what the app works out itself (the shares, the pooled estimates), what a run file records, and what a study should know first: the debate has not yet run with a real model, the score and the tracing are one administrator call's judgement, and a run file records neither the app's version nor the prompts sent. Nothing in the app changed.
