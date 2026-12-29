# Development

Developer guide for `todos`, a Pi extension. For the user-facing guide, see [README.md](README.md); for design principles, see [PHILOSOPHY.md](PHILOSOPHY.md).

## Requirements

- Pi 1.12.0 and Node.js 22.24.0 (tested on Windows; Pi supplies the runtime dependencies)
- Pi host packages are declared as `peerDependencies` with `"*"`: `@earendil-works/pi-coding-agent`, `@earendil-works/pi-tui`, `typebox`. Do not add them as dependencies or bundle them.

## Local development

From this checkout:

```bash
pi -e .                    # one launch
pi install .               # persistent local install
```

Skip installation if the checkout is already registered. After editing extension code, run `/reload` in an interactive Pi session (or restart Pi). `package.json` exposes `index.ts` through the `pi.extensions` field.

### Tests

```bash
npm test
# equivalent:
node --experimental-strip-types --test test/*.test.ts
```

Tests use `node:test` and no `node_modules` are needed: `registerHooks` in the test files redirects the Pi packages and `typebox` to small stubs:

- `test/pi-agent-stub.ts` — agent directory for settings persistence
- `test/pi-tui-stub.ts` — key matching and width truncation
- `test/typebox-stub.ts` — `Type` schema helpers

Run the tests before every commit. If you change persistence, state transitions, row selection or rendering, add or update tests.

## How it works

### Registration and UI surface

`index.ts` is the extension entry point. It:

- returns immediately in child processes (`src/guard.ts`) so subagents and runners never load the UI or write files
- registers the `todo` tool and the `/todos` command
- keeps an in-memory `TodoState` cache for the current branch and mirrors it into the widget
- reacts to `session_start`, `session_tree` and `session_compact` by reconstructing tasks and reloading settings
- reacts to `input` and `agent_before_settle` for the unfinished-task reminder

The `/todos` menu and widget require the main interactive TUI session. The tool requires the main agent context; child or subagent sessions receive an error.

### Task state is session-native

Task state lives only in session history. Every `todo` tool result includes the complete canonical snapshot in `details.todos` and `details.nextId`. `reconstructState` replays the latest `todo` result on the current session branch, so resume, fork, undo/tree navigation and compaction rebuild the correct list. The in-memory state is only a cache.

Invariants:

- Canonical statuses are `pending`, `in_progress` and `completed`; legacy `{ done: true }` snapshots and `status: "done"` are normalized on read.
- At most one task is `in_progress`; starting or updating another task demotes the previous one.
- Inputs are validated before mutation: unknown or duplicate IDs, conflicting statuses, invalid `advance` pairs (same source and target) and multiple `in_progress` items in one `update_many` fail closed without changing state.
- `advance` completes one task and starts another atomically; `update_many` applies a batch atomically.
- Empty text, length limits and control characters are cleaned (`src/store.ts`).

### Settings are global

`src/settings.ts` stores preferences in `todos-settings.json` under `getAgentDir()` (an absolute path resolved at extension load). The file contains preferences only, never tasks.

- `loadSettings` reads and validates the file on reconstruction and when Settings opens. Missing file → defaults; malformed data → warning and defaults until the user changes or resets a setting; other read errors → warning and defaults.
- `editSettings` always re-reads the file before saving so another open Pi window cannot be overwritten with stale values. It saves only when the value actually changes.
- `saveSettings` writes a uniquely named temp file with mode `0o600` and renames it into place after creating the directory with mode `0o700`. A failed write removes the temp file, reports an error, and does not apply the change.
- Legacy branch-scoped `todos-settings` custom entries are intentionally ignored.

### Widget rendering and filtering

`src/ui.ts` contains pure rendering helpers:

- `TodoWidget` renders the header `● Todos (done/total)` and up to `maxRows` rows. `selectVisibleTodos` chooses the running task first, then the newest pending tasks, then completed tasks only when the `completed` setting allows (`show`) and when the whole list did not fit. If the list fits, all rows show unless completed rows are hidden.
- When rows are omitted, the header gets `· +N more · /todos`. When all tasks are completed and no item rows are shown, a completion summary line replaces them.
- The full `/todos` list and the agent's `todo list` ignore widget filters; `/todos` shows every task on the branch with IDs.
- `TodoListComponent` subscribes to state changes and re-renders live; `Escape` closes it.

### Unfinished-task reminder

`agent_before_settle` builds a reminder from open tasks only. The default mode appends a hidden custom message and asks Pi to continue for another turn; `notify` shows a notification without continuing; `off` does nothing. The reminder signature is the open tasks' ids, statuses and texts. It is deduplicated until the user provides input, state is reconstructed, or the reminder mode changes.

## Files

| File | Responsibility |
|---|---|
| `index.ts` | Extension registration, `todo` tool handler and renderers, `/todos` menu |
| `src/store.ts` | Pure state reducer (`advance`, `update_many`, etc.), validation, normalization and branch reconstruction |
| `src/types.ts` | Shared types |
| `src/ui.ts` | Widget and full task list rendering |
| `src/settings.ts` | Global settings menu, defaults, validation and atomic persistence |
| `src/guard.ts` | Main-session and child-process guards |
| `test/extension.test.ts` | Tool, menu, settings persistence and reminder integration tests |
| `test/widget.test.ts` | Widget rendering and row-selection tests |
| `test/*-stub.ts` | Minimal stubs for Pi host packages and `typebox` |
| `assets/` | Screenshots used in the README |
| `README.md` | User guide |
| `DEVELOPMENT.md` | This guide |
| `PHILOSOPHY.md` | Design principles and non-goals |
| `CHANGELOG.md` | Version history |

## Tool actions

The model calls the `todo` tool with `action` and action-specific fields:

| Action | Fields | Behavior |
|---|---|---|
| `list` | — | Return the full list |
| `add` | `text`, optional `activeForm` | Append a pending task |
| `start` | `id`, optional `activeForm` | Mark one task in progress; demote others |
| `update` | `id`, `status`, optional `activeForm` | Change one task's status; `done` is accepted as `completed` |
| `advance` | `complete`, `start`, optional `activeForm` | Complete one task and start another atomically |
| `update_many` | `updates: [{ id, status, activeForm? }]` | Apply a validated batch atomically |
| `toggle` | `id` | Toggle between completed and pending |
| `clear` | — | Remove all tasks |

## Change checklist

1. Run `npm test`.
2. Update `CHANGELOG.md` under `[Unreleased]` for user-visible changes.
3. Update `README.md` and, if the UI changes, the screenshots in `assets/` (use invented example tasks; keep personal paths and data out).
4. Update this guide if architecture, commands, files or invariants change.
5. Manually verify in a real Pi session:

   - Ask the agent to add two tasks; both appear in the widget and `/todos` → **View tasks**.
   - Set **Maximum visible tasks** to 1 and confirm the widget summarizes the rest while the full list still shows everything.
   - Run `/new`: the task list is empty, but `/todos` → **Settings** still shows your preferences.
   - Resume or fork the original conversation and confirm its tasks return on the right branch.
   - Set **Unfinished tasks** to each mode and confirm the behavior when the agent finishes with open tasks.

## Contributing

Issues and pull requests are welcome. Keep changes small and aligned with [PHILOSOPHY.md](PHILOSOPHY.md): minimal surface, no extra workflow machinery, and no external task storage. Before opening a pull request, describe the user-visible change, note the Pi and Node.js versions you tested, and list the tests you ran. Do not commit credentials, personal paths, usernames, email addresses or local configuration.
