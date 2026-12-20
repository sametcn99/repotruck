# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.1.0] - 2026-12-20

### Added

- Find recent local work with `repotruck resume`, including inactive branches, stashes and dirty worktrees. Pick an editor with `--open`, use `--json`, expand Status Matrix rows or request `resume: true` via MCP.

### Fixed

- Fail `status --check` when a tracked directory is not a repository or Git cannot read its status.

## [1.0.12] - 2026-12-06

### Changed

- Remember a confirmed GitHub star locally for the current credentials. The terminal dashboard and Omarchy widget share the result across launches.

## [1.0.11] - 2026-12-06

### Added

- Integrate with [repotruck-omarchy](https://github.com/sametcn99/repotruck-omarchy). The widget can check and star the main project through repotruck’s authenticated GitHub session.
- Include repository-relative paths and aliases in `repotruck status --json` so integrations can display and search local checkouts.
- Document creating and syncing a first workspace in the README.

### Fixed

- Retry transient Windows file locks during installer directory moves and workspace deletion.
- Give interrupted Windows Git clone and process-tree shutdown tests enough time to finish.


## [1.0.10] - 2026-12-03

### Added

- Press `o` on a repository or Gist to open the same searchable application picker. Search by app name or enter an executable on PATH.
- Recognize Antigravity IDE, Windsurf, CLion, GoLand, and PhpStorm alongside Cursor and the existing editors when their launchers are on PATH. List the standalone Antigravity app and CLI separately.

### Fixed

- Show the checkout path and explain why a system or custom launcher is unavailable. Use the resolved executable and pass the exact checkout path to the app.
- Open a valid local Gist regardless of the active filter. Offer to clone a missing Gist from the picker.
- Give terminal apps control of the terminal for both repositories and Gists. Restore the TUI after exit and preserve the Gist search and cursor.

## [1.0.9] - 2026-12-03

### Added

- A Dashboard opens when you run `repotruck`. It summarizes tracked and untracked repositories, local Git status, Gists, and workspace issues, with shortcuts to act on them.
- See pinned repositories, the latest inventory snapshot, workspace tools, and recent session activity from the Dashboard. Give Repotruck a GitHub star from the header by clicking the button or pressing `s`.
- Open repositories from the TUI or CLI in more editors and Git clients, the system file manager, or a terminal rooted at the checkout.

### Changed

- Store workspace-specific application state under the global Repotruck configuration directory. Backups, trash, locks, journals, and caches use separate storage for each workspace.
- Run `repotruck workspaces migrate [path]` to migrate legacy state for a workspace and move old Gist checkouts to `gists/<id>`. Existing backups with colliding filenames are retained, and conflicting moves are reported for review.

## [1.0.8] - 2026-11-29

### Added

- The generated workspace `AGENTS.md` links to tracked Gist checkouts. The index refreshes when Gists are cloned or moved and is added to existing workspace maps on regeneration.

### Fixed

- Store GitHub Gists in `gists/<id>/` at the workspace root. The next Gist sync moves existing checkouts from `.repotruck/gists/<id>/` with their Git history and uncommitted changes. If a destination already exists, Repotruck preserves both paths and reports the conflict.
- Recover interrupted Gist index updates on the next workspace load. Repository scans skip Gist checkouts, and general MCP workspace resources omit the generated Gist index and checkout identifiers.

### Tests and documentation

- Exercise concurrent Gist migration, dirty checkouts, destination conflicts, linked worktrees, and workspace map recovery with local Git repositories. Cover CLI and MCP sync scopes, index regeneration, and privacy.
- Verify the terminal loading animation and offline fallback during delayed authentication. Wait for workspace registration and default-root changes before checking the resulting terminal state.
- Refresh the README and website screenshot galleries with Gist browsing, details, creation, and editing.

## [1.0.7] - 2026-11-27

### Added

- Install Repotruck with one command on Linux, macOS, Windows PowerShell or Git Bash.
- Download standalone x64 and ARM64 archives from GitHub Releases. Each archive includes the terminal dashboard, CLI, MCP server, and offline code-search assets.
- Install and upgrade through the Repotruck Homebrew tap and Scoop bucket.

## [1.0.6] - 2026-11-27

### Added

- Manage GitHub Gists from the Gists dashboard page, the `repotruck gist` command group, and nine MCP tools.
- Sync public and secret account Gists by default during personal and all workspace syncs. Use `repotruck sync --no-gists` for a repository-only run.
- Clone Gists by link, open local checkouts in editors, and push committed changes to their upstream branches.
- Create public or secret multi-file Gists, edit descriptions and remote text files, and confirm deletion from GitHub while keeping tracked local clones.

## [1.0.5] - 2026-11-24

### Added

- An About page in the terminal dashboard and matching `repotruck about` / `repotruck --about` commands with a short description and the project GitHub link.
- An explicit **Give star** action in About, available by mouse or `s` / Enter through the existing github.com session. Repotruck checks the account's current star status, hides the action when already starred, prevents duplicate submissions, and verifies the result after starring.

### Fixed

- Keep background dashboard work tied to its workspace/session so stale results from initialization, authentication, search, maintenance, and other page operations do not overwrite newer state.
- Preserve input focus, typed values, selection, and navigation through terminal resizing; improve modal/global shortcut boundaries and Unicode-aware terminal text clipping.
- Stage clones before final placement and preserve existing repositories when clone or placement fails.
- Make move undo restore the original inventory path and matching aliases while preserving later alias edits; refuse undo against a repository whose recorded path has changed.
- Reconcile interrupted reorganizations using recorded directory identity and durable completion state. Preserve journals for ambiguous destinations and collisions, and recover completed cross-device moves without treating unrelated directories as moved repositories.
- Strengthen stale-lock recovery so a previous observation cannot remove a newer lock owner; serialize backup naming/retention and improve workspace inventory recovery after interrupted writes.
- Write critical atomic files through exclusive temporary files, sync and close them before replacement, and clean up failed writes.
- Resolve Windows executable extensions before command quoting, preserve arguments and UTF-8 output, cap captured output, and wait for child process/stdio closure.
- Close MCP-owned process trees and incomplete HTTP connections during bounded shutdown, including waiting for Windows `taskkill` and child reaping.
- Honor GitHub rate-limit headers and configured retry settings, recognize transient network failures wrapped by Octokit, and cancel delayed star retries when their workspace/session is no longer current.
- Make clean-install package smoke paths independent of the invocation directory and canonicalize temporary workspace paths on macOS and Windows.
- Preserve public `.well-known` discovery assets with the updated Pages action and validate Open Graph assets by source/output hashes instead of file timestamps.
- Replace timing-based acceptance assertions with editor readiness, completed operations, and persisted-state checks; drain pending fixture writers before cleanup and observe completed cache persistence.

### Security

- Reject invalid inventory-relative paths, traversal, symlinked path components, and paths escaping the workspace in repository filesystem operations.
- Run regular-expression search in an isolated worker with an execution deadline so pathological patterns do not block the dashboard or MCP event loop.
- Reject empty MCP HTTP tokens, require authentication for non-local binds, and limit request bodies to 1 MiB.
- Keep project-star requests restricted to github.com sessions and return sanitized authentication, permission, network, and rate-limit errors.

### Validation and maintenance

- Expand real keyboard/mouse acceptance coverage for dashboard pages, dialogs, worktrees, search, settings, profiles, trash/restore, and About.
- Add real PTY suspend/resume coverage with two child exit/resume cycles, move undo, and persisted path/alias checks; retain isolated real-editor smoke coverage for VS Code and Cursor.
- Enforce a separate 80% TUI function-coverage gate alongside the aggregate 85% line / 75% function gates, without excluding source files to improve results.
- Validate Linux, macOS, Windows, minimum headless Node versions, minimum TUI runtimes, clean npm installs, six offline grammars, and MCP tools in hosted CI.
- Isolate test configuration, add reproducible randomized repeats and selected mutation checks, and update five pinned GitHub Actions across CI, Pages, and release workflows.

## [1.0.4] - 2026-11-21

### Fixed

- Open the selected repository folder when launching VS Code or Cursor from Repotruck.

## [1.0.3] - 2026-11-21

### Fixed

- Recognize forks found by disk scan and group them by their upstream account when applying the categorized layout.
- Preserve fork metadata when adopting an existing checkout or resuming an interrupted reorganization.

## [1.0.2] - 2026-11-21

### Added

- Register multiple workspaces and choose a default from the CLI or the terminal dashboard.
- Record GitHub descriptions and topics in the workspace inventory and generated `AGENTS.md`.
- Detect missing or unregistered Git checkouts and apply inventory repairs from Doctor.

### Changed

- Store settings and workspace records in a per-user directory on Linux, Windows, and macOS, with automatic migration of legacy data.
- Open the default workspace from any working directory. Commands with `--dir` can select a different workspace for one invocation.
- Group forks by their source owner in the categorized layout.

### Fixed

- Make the terminal cockpit reflect the existing workspace layout and move existing checkouts when reorganizing.
- Show the full preset preview tree with keyboard scrolling.

## [1.0.1] - 2026-11-21

### Added

- A keyboard-accessible Views menu and page-specific shortcuts in the terminal dashboard.
- CLI and MCP usage guides in generated `AGENTS.md` files.
- A web command builder with copy controls and an expanded screenshot viewer.

### Fixed

- Keyboard access to command forms, worktree controls, search filters and repository setup.
- Background startup update checks and visible `repotruck update` instructions on compact terminals.
- Offline symbol search with the current Web Tree-sitter runtime. The npm package includes the six compatible WebAssembly grammars.
- Workspace registry reads during concurrent updates.

### Changed

- Updated CLI and website dependencies and aligned the CI and release runtimes.
- Simplified the website header.
- Moved the built command and examples above the Command Builder settings.

## [1.0.0] - 2026-11-20

### Added

- **TUI v2 — full CLI parity surface (tuiv2)**:
  - Persistent nav rail + 17 full-screen pages reachable with `v`+letter, `[`/`]` cycling, the command palette and the repo context menu (`→` or right-click): Sync Center, Discover, Scan & Adopt, Conflicts, Status Matrix, Code Search, Stats, Changelog, Run Console, Presets, Profiles, Trash & Backups, Worktrees, Agents & MCP, Settings, Log — every page maps a CLI command's full flag set (scope/limit/depth/blobless/stash/divergence/globs/watch, search modes and filters, run scopes, remote PR/CI, scorecards, MCP HTTP controls, …).
  - Command registry (`src/commands/registry.ts`) as the single source of truth: the palette (now fuzzy), the auto-generated Command Form modal with a live `repotruck …` CLI line, help sections and a strict CLI↔registry parity test that fails CI when a CLI flag lacks a TUI surface binding.
  - Repo context menu covering every repo-targeted action including confirm-guarded permanent delete; thin confirmation dialogs layered above pages and modals; OSC 52 clipboard (`J` copy-as-JSON on data pages) with temp-file fallback; background task model beside the sync runner.
  - Every view is reachable from the omnibar command palette: a `[Go]` section derived from the view registry leads the list with `v`-prefix shortcuts and an active-view marker.
  - Transient result toasts: full-page views have no activity panel, so every action result (copies, restores, scans, MCP start/stop, …) surfaces as an auto-dismissing phase-colored toast above the footer; failures linger longer.
  - Central diagnostics log with a Log page (`v l`): a process-wide ring buffer captures runtime unhandled rejections/exceptions, Octokit request failures, swallowed `warnQuiet` warnings and FAILED activity statuses; background errors raise an instant toast on every view.
  - Website docs generated from the same sources: `bun run docs:gen` renders the command/flag and shortcut tables from the registry and the in-app help rows, and `docs:check` fails CI when the checked-in copies drift.
  - Auto-captured TUI screenshots: `bun run shots:gen` renders every page, modal and dialog (38 scenes) against a deterministic mock workspace — real git fixtures, mocked services — and writes colored SVGs plus the website gallery manifest and the README's collapsible gallery; `docs:check` keeps them in sync.
  - All existing keyboard shortcuts, modals and mouse behaviors preserved.

### Fixed

- Octokit's request-log plugin no longer `console.warn`s failed API requests straight onto the TUI's alternate screen (repos with issues/PRs disabled answer 404 for the pulls endpoint and flooded the render); remote health now skips the pulls request when `has_pull_requests` is false and degrades a 404 to zero open PRs instead of failing the check.

## [0.4.1] - 2026-10-28

### Added

- **Interactive Worktree Manager (TUI + CLI)**:
  - CLI subcommands `repotruck worktree <list|scan|create|remove>` with JSON envelope output and human-readable formatting.
  - Interactive TUI `WorktreeModal` (`Shift+W` / `W` shortcut, and `:worktree` Omnibar command) to list, scan orphaned, create linked, and safely remove git worktrees across the workspace.
- **Advanced Sync & Rebase Resolution Guide**:
  - `repotruck sync resolve [repo]` inspecting in-progress git rebase, merge, cherry-pick, and conflicted files.
  - Actionable step-by-step resolution guidance with automated `--action continue` and `--action abort` helpers.
- **Smart AGENTS.md / CursorRules Multi-Export**:
  - `repotruck instructions export --format <cursor|claude|copilot|agents>` targeting `.cursorrules`, `CLAUDE.md`, `.github/copilot-instructions.md`, and `AGENTS.md`.
- **Cross-Repository Conventional Changelog**:
  - `repotruck changelog` synthesizing git commits across all tracked repositories, grouped by conventional commit categories (`feat`, `fix`, `docs`, `refactor`, `chore`, `other`) with markdown and JSON export options.
- **Workspace Health Scoreboard**:
  - Automated health scoring algorithm evaluating cleanliness (30%), synchronization (25%), focus pinning (15%), hygiene & backups (15%), and doctor checks (15%).
  - Detailed letter grade (`A+` to `F`) and actionable remediation tips surfaced via `repotruck stats --health` and TUI `[3]Health` panel.
- **GPG / SSH Commit Verification & Health Analysis**:
  - Commit signature inspection using `git log -1 --pretty=format:%G?|%GK|%GS` for valid, bad, untrusted, expired, and unsigned commits.
  - Doctor diagnostic check #8 inspecting git commit signing configuration (`commit.gpgsign` and `user.signingkey`).
  - Signature status badge rendered in TUI `[2]Inspector` status panel.
- **Sparse & Monorepo Subdirectory Clone**:
  - `repotruck clone <url> --sparse <dirs...>` flag with `--no-checkout` initial clone and `git sparse-checkout set` handling.
  - Preserved `sparse?: string[]` array across repository inventory and background syncs.

## [0.4.0] - 2026-10-27

### Added

- **TUI v2 Multi-Repo Cockpit**:
  - Live inline filtering (`/`), background git health hydration (`dirty`, `↑ahead`/`↓behind`, `missing`, linked `worktree` badges), and multi-filter toggles (`F` cycles `all → dirty → unpushed → unpulled → missing → pinned`).
  - Vim navigation (`j`/`k`, `g`/`G`, `Ctrl+d`/`Ctrl+u`) and live runtime theme switching (`T` cycles `default`, `light`, `contrast`, persisted to `settings.json`).
  - Tabbed right-hand `StatusPanel` (`[1] Activity`, `[2] Inspector` with branch, ahead/behind, outgoing commits, and per-file diff bars, `[3] Health` running live `doctor` checks with `f` auto-fix) plus a visual batch progress bar.
  - Multi-mode **Omnibar** (`Ctrl+K` / `:` Command Palette, `@` Cross-Repo Symbol Search jumping directly to editor `file:line`, `#` GitHub Repository Discovery & Clone, `!` Parallel Command Runner across selected or tracked repos).
  - Bulk lifecycle actions (`u` untrack/forget, `A` archive on GitHub, `D` soft-delete to trash) over multi-selected repositories, repository pinning (`P`), and offline local mode (`L` when unauthenticated or offline).
- **CLI Commands & Flags**:
  - `repotruck discover <query>`: structured GitHub repository discovery (`--org`, `--lang`, `--min-stars`, `--topic`, `--include-archived`, `--include-forks`, `--limit`, `--clone`).
  - `repotruck trash [list|restore|empty]`: manage soft-deleted repositories in `<root>/.repotruck/trash` with `--older-than <days>` cleanup.
  - `repotruck profile <list|pin|unpin|save|delete>`: manage pinned focus repositories (surfaced in `AGENTS.md`) and named repository profiles reusable via `--pinned` and `--profile <name>` across `status`, `sync`, and `run`.
  - `repotruck status --remote`: query GitHub for open PR counts and default-branch CI check/status rollups.
  - `repotruck search-code --text`: fast cross-repository full-text line search powered by `git ls-files` discovery.
- **Git Worktree Awareness**: linked worktrees (`.git` files pointing to a parent gitdir) are detected across `scanner`, `reorganizer`, `stats`, `status`, and surfaced in `AGENTS.md` without double-counting disk usage or moving worktree directories.
- **Modular TUI Store & Zero Size Exceptions**: decomposed `src/components/store.ts` into `src/components/store/*` modules and removed all `scripts/size-check.ts` exceptions (`<= 600` lines across every file in `src/`).

### Fixed

- Preserved TUI `Store` state across editor/agent suspend-and-resume cycles (`src/index.tsx`) and refreshed local git state on return.
- Validated repository names immediately on Step 1 of `CreateModal` before advancing to visibility/org steps.
- Excluded `.repotruck` metadata/trash directories from `repotruck stats` disk calculations and added a `doctor` warning when `.repotruck/trash` is non-empty.
- Dynamic theme propagation across every modal in the TUI dashboard.

## [0.3.0] - 2026-10-25

### Added

- `scan` CLI command: remote repository discovery and search across user or organization accounts without cloning (`repotruck scan [--limit <n>] [--min-stars <n>] [--archived] [--forks] [--topics <list>] [--sort <criteria>]`).
- `status -D, --detail` flag: per-repository diff statistics for dirty repositories detailing insertions, deletions, modified files, and untracked status.
- MCP prompts: added `daily-sync` and `triage-changes` prompts for agentic orchestration.
- Modular CLI architecture: the monolithic `cli.ts` is split into `cli/` (program setup, shared helpers, one file per command), each command registering via `register(program, ctx)`.
- `core/` use-case layer unifying repeated flows across CLI, MCP, and TUI: typed alias operations (`setWorkspaceAlias`, `removeWorkspaceAlias`), lifecycle operations (`moveRepo`, `forgetRepo`, `deleteRepo`, `archiveRepo`, `pruneRepos`), and workspace status (`getWorkspaceStatus`), all built on the atomic `updateWorkspace` pattern.
- Modular MCP server: `mcp/server.ts` is split into `mcp/tools/*` (workspace, repos, sync, lifecycle, aliases, github, search, prompts) over a shared `ToolContext`.
- `scripts/size-check.ts` enforcing a 600-line budget per source file, wired into CI.
- Clean CLI exit semantics: `CliExit` control-flow signal replaces direct `process.exit` in commands, letting `finally` blocks run and stdout flush; a 2s watchdog in the CLI entry guarantees termination. Documented exceptions remain only in signal handlers.
- Doctor "TUI runtime" warning check and a headless-vs-dashboard runtime table in the README.
- On-demand, SHA-256-verified tree-sitter grammar downloads (`grammarStore`): embedded manifest with real computed hashes, resolution order `REPOTRUCK_GRAMMARS_DIR` → app cache → vendored → download, atomic cache writes, `search-code --offline`, and a doctor grammar-cache status check. Grammar assets ship via the manually-triggered `release-grammars` workflow; until it runs, resolution stays local and offline-clean.

### Changed

- Package size reduced from ~7.5 MB to ~592 kB unpacked (14 → 7 files): bundled grammars removed from the npm package in favor of on-demand downloads.
- MCP tools for aliases, lifecycle, status, move, and prune are thin adapters over the `core/` layer.

## [0.2.0] - 2026-10-25

### Added

- Multi-process atomic workspace locking (`workspaceLock.ts`) with reentrant acquisition, heartbeat liveness, tokenized ownership checks, and concurrency protection.
- Case-insensitive repository alias map persistence with synchronous and multi-process integrity guarantees.
- Windows shell quoting security hardening (`shellQuote.ts`) defending against command injection (`%VAR%`, `!VAR!`, `&`, `|`, `<`, `>`, `^`, delimiters, parentheses, and wildcards) with non-backtracking MSVCRT backslash doubling before quotes and closing bounds.
- Double caret escaping for Windows `.cmd` and `.bat` shims (`npm.cmd`) in runner, launcher, and update services.
- Strict rejection of carriage return (`\r`) and newline (`\n`) characters in command tokens and arguments on Windows with `ShellQuoteError`.
- GitHub Actions OIDC Trusted Publishing with automated provenance attestation on npm releases.
- Grouped Dependabot configuration for Bun and GitHub Actions ecosystems with WebAssembly ABI pinning.
- Crash-safe reorganizer journal (`.repotruck/reorganize-journal.json`) with `reorganize --resume` reconciliation, `doctor` detection, `doctor --fix` repair, and two-phase case-only renames on case-insensitive filesystems.
- Injectable `fs` dependency for directory moves (EXDEV fallback and failure cleanup testable) and an aggregate coverage gate (`scripts/check-coverage.ts`) in CI, backed by new auth, single-clone, and CLI-support test suites (hermetic, local-git only).

### Changed

- Replaced custom spawn escaping on Windows with cross-spawn-derived logic featuring corrected MSVCRT backslash sequence handling.
- Pinned all GitHub Actions steps across CI, Release, and Pages workflows to full commit SHAs with version annotations.
- Streamlined MCP server node dependency documentation with permanent interoperability notes.

### Security

- Hardened child-process shell execution fallback mechanisms across CLI run, launch, update, and MCP detached tools.
- Removed long-lived `NPM_TOKEN` publishing credentials from workflow definitions in favor of short-lived OIDC tokens.

## [0.1.0] - 2026-10-24

### Added

- Initial open-source release of repotruck: workspace management, repository cloning, fast-forward updating, and AGENTS.md map generation.
- Interactive terminal dashboard built on OpenTUI.
- Built-in Model Context Protocol (MCP) server supporting stdio and HTTP transports.
- 16 built-in directory layout presets and custom path placement workflows.
