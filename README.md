# Worktree Atlas

**English** | [中文](README.zh-CN.md)

A local-first web console that automatically discovers git repositories and worktrees on your machine, visualizes the relationship between **base branch → worktree/branch → agent sessions → delivery**, and safely handles branch cleanup, worktree cleanup, and MR/delivery workflows.

Built for parallel development with Codex, Claude Code, Orca, JoyCode, and other agents: once worktrees start piling up, stop guessing from `git branch` and IDE branch graphs which branch belongs to whom, how far along it is, and whether it is safe to delete.

> Landing page: https://dukegod.github.io/worktree-atlas/

![Worktree Atlas relationship view](site/screenshots/overview.png)

## Features

- **Auto-discovery**: scans only the configured root directories (the home directory is no longer scanned by default; on first launch with no cached roots, the UI prompts you to choose folders) to find all git repositories and their worktrees; skips large directories such as `node_modules`, `Library`, and `dist`, and does not descend into submodules.
- **View modes**: switch between List (branch table), Relationship (base branch → worktree/branch → delivery graph), Board (status columns: needs attention / active / delivery / merged / abandoned), and Sessions (unassigned sessions). The switcher is placed in the panel header; the selected view is persisted, and the content panel fills the remaining viewport height.
- **Header & stats**: repository statistics sit beside the title (title area max 300px). Click a stats card to filter the content below (click again to clear); cards that no longer fit in one row collapse into a "More +N" dropdown. Warning/settings/refresh icons show custom hover tooltips. Repository settings (gear icon) displays basic repository info and remotes and hosts the base-branch selector; refresh-remote is an icon-only button. The project sidebar can be collapsed, and the UI supports a persisted dark/light theme toggle.
- **Relationship view**: shows relationships in three columns — base branch → worktree/branch → delivery — with one connector per worktree/branch.
  - ahead / behind relative to the base branch
  - whether the worktree is dirty or has an in-progress operation such as rebase/merge/chain-pick
  - merged (ancestor relationship) and landed (squash-merged via patch-equivalence detection)
  - latest commit, worktree path, delivery status, and MR link
- **Agent session linking**: reads local session metadata from Claude Code, Codex, Orca, and JoyCode, and attaches task titles, agent types, and activity times to the matching worktree/branch.
  - Claude Code: `~/.claude/projects/*/*.jsonl` (main sessions; nested subagents are counted only)
  - Codex: `session_meta` from `~/.codex/sessions/**/rollout-*.jsonl` plus titles from `session_index.jsonl`; subagent sessions retain their parent thread id
  - JoyCode CLI and desktop share `~/.joycode/sessions/` and `~/.joycode/session_index.jsonl`. Each child uses its own thread ID.
  - Orca: `agent_session_records` in `Application Support/Orca/agent-session-domain.db`
  - Orca sessions linked to Codex threads are merged into a single "Orca · Codex" session to avoid duplicates
  - Matching prefers the longest worktree path for the session cwd; Codex often records the main repository cwd, in which case the session is routed to the worktree for its branch; sessions whose branch has been deleted appear in the "unassigned sessions" panel
  - Only metadata such as cwd, branch, title, and timestamps is read; session files are never modified or uploaded, and each source can be toggled in settings
  - Session cards are labelled **Main session** / **Sub-session** with main sessions sorted first. In the detail drawer, sub-sessions can be expanded and jumped to: Codex and JoyCode main sessions open via `codex://threads/<id>` and `joycode-cli://threads/<id>` respectively; sub-sessions open the parent main thread first and then the sub-session thread.
- **Branch table (List view)**: lists all local branches with filters for active / merged / marked for delivery / has sessions; click any row to open the detail drawer.
- **Safe operations**:
  - `Rebase`: replays the branch onto the latest base commit (requires a clean worktree)
  - `Merge`: runs `git merge --no-ff` into a clean worktree that has the base branch checked out
  - `Clean up`: removes the worktree and deletes the branch after a full preflight; the main worktree and base branch are refused, while dirty/unmerged/in-progress states require an explicit force checkbox
  - `Abort`: keeps the conflict scene intact and offers one-click `rebase --abort` / `merge --abort`
  - `Fetch remotes`: runs `git fetch --prune --all`
  - Set the base reference (local branch or remote ref) in Repository settings
- **Delivery workflow**: records pending/delivered/merged/abandoned status along with MR links and notes; provides remote compare links, GitHub/GitLab-style MR creation pages, and branch push. Merged state is detected automatically.
- **Operation log**: keeps the latest 100 git operations with results and git output for troubleshooting.
- **Progressive scanning**: streams results while scanning 96 repositories, so the UI stays responsive.

![Conflicts and in-progress rebase](site/screenshots/conflict.png)

![Worktree details and sessions](site/screenshots/sessions.png)

![Scanning and agent session source settings](site/screenshots/settings.png)

![Cleanup confirmation](site/screenshots/cleanup.png)

## Quick Start

Requires Node.js 22.5+ (uses built-in `node:sqlite` to read Orca sessions, built-in `fetch`, and ESM). No dependencies to install.

```bash
# 1. Start the console (the first launch asks you to choose scan folders)
npm start
# Open http://127.0.0.1:4317

# 2. Or try the bundled demo data first (does not touch your real repositories)
npm run demo
npm run start:demo
```

The first launch does not scan the home directory automatically. If there are no cached scan roots yet, the UI prompts you to choose scan folders; once configured, subsequent launches scan those roots. You can adjust scan roots and depth in "Scan settings" in the top-right corner. Clicking "Add" with an empty input opens the native folder picker (macOS `osascript`, Linux `zenity` / `kdialog`, Windows PowerShell), and you can still paste an absolute path manually.

Environment variables:

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `4317` | HTTP port |
| `HOST` | `127.0.0.1` | Listen address (local-only by default) |
| `ATLAS_DATA_DIR` | `<project>/data` | Storage directory for config, delivery records, and operation logs |
| `ATLAS_CLAUDE_DIR` | `~/.claude/projects` | Claude Code session directory (overridable for demo/tests) |
| `ATLAS_CODEX_HOME` | `~/.codex` | Codex data directory (reads `sessions/` and `session_index.jsonl`) |
| `ATLAS_JOYCODE_HOME` | `JOYCODE_HOME` or `~/.joycode` | JoyCode data directory for the CLI and desktop app |
| `ATLAS_ORCA_DIR` | macOS `~/Library/Application Support/Orca` | Orca data directory (reads `agent-session-domain.db`) |

## Documentation

Detailed documentation lives in [`docs/`](docs/) (written in Chinese):

| Document | Contents |
| --- | --- |
| [Architecture & layout](docs/architecture.md) | Directory map, backend layering, request flow, state and concurrency |
| [HTTP API](docs/api.md) | Endpoints, payloads, status codes, action error codes |
| [Data model & relationship rules](docs/data-model.md) | `data/store.json` schema, base / merged / landed / session association rules |
| [Safety design](docs/safety.md) | Network exposure, git operation guards, read-only session access |
| [Decisions (ADR)](docs/adr/) | Zero dependency & no build, Pages from `site/` via Actions, git as source of truth, frontend modularization plan |
| [AGENTS.md](AGENTS.md) | Working agreement for AI agents |

The landing page source is [`site/`](site/) and is published to <https://dukegod.github.io/worktree-atlas/> by GitHub Actions.

## Tests

```bash
npm test
```

Covers: auto-discovery and worktree relationships; Claude Code / Codex / Orca / JoyCode session parsing and worktree linking (including Codex cwd branch fallback, Orca-Codex merging, subagent counts and attachment, orphan sessions for deleted branches); session source toggles; squash merge detection; cleanup of unmerged/merged/stale worktrees; main worktree and base branch protection; successful rebase and conflict abort; successful merge and dirty-state blocking; delivery record validation; local bare remote push; branch association during rebase conflicts; native folder picker; HTTP smoke tests (health, state, static files and traversal guard, input validation, config persistence).

## Current Boundaries & Roadmap

- **Agent sessions**: supports Claude Code main sessions, Codex and JoyCode rollouts under `sessions/` (excluding archived sessions), and Orca's `agent_session_records`. Session titles come from each tool's local metadata; empty Codex and JoyCode titles are shown as "untitled session". Codex and JoyCode support native thread links (sub-sessions open the parent thread first and then the sub-session thread); Claude Code / Orca have no native session deep link yet. A worktree can currently have multiple sessions, but there is no explicit grouping for one task spanning worktrees in multiple repositories.
- **Git platform MRs**: generates GitHub / GitLab-style compare and MR creation links, and supports manually entering MR links and pushing; it does not yet integrate MR APIs such as coding.jd.com, so review status is not read and merges are not automated.
- **Branch and worktree cleanup suggestions**: identifies merged, patch-equivalent, stale worktrees, dirty worktrees, and in-progress conflicts; no age-based expiry policy or automatic GC yet.
- **Auto refresh**: currently relies on manual "Rescan"; to keep interactions unblocked by full scans, there is no periodic forced full scan.
- **Scale**: scanning 96 local repositories and 108 worktrees takes a few dozen seconds on a development machine (mostly `git status` per worktree), with progressive UI updates. Narrow scan roots or reduce scan depth to speed it up.
