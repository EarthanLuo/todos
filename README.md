# todos

Minimal session-native todo list extension for Pi. See [PHILOSOPHY.md](PHILOSOPHY.md) for the design principles.

## Install and try it

Target: Pi 1.12.0 with Node.js 22.24.0 on Windows. Pi supplies the runtime dependencies. From this checkout, use `pi -e .` for one launch or `pi install .` for a persistent local install. Skip installation if the checkout is already registered. Run `/reload` in an existing interactive session after updating.

Open `/todos` in the main terminal session. **View tasks** shows the full live list. **Settings** changes the current branch only. Arguments never skip the menu. Escape closes the current dialog. Merely browsing does not change tasks or settings.

## Branch settings

| Setting | Default | Other choices |
|---|---|---|
| Show widget | On | Off, without hiding the full list |
| Maximum visible tasks | 4 | 1 to 10 task rows, excluding the header |
| Position | Below editor | Above editor |
| Completed tasks | Only when all tasks fit | Fill spare rows after open tasks, or hide completed rows |
| Unfinished tasks | Remind agent and continue | Notify me only, or Off |

Changes apply immediately. **Reset to defaults** asks for confirmation and leaves tasks intact. Preferences follow the active branch on resume, fork and tree navigation. New sessions start with defaults. Pi saves these `todos-settings` entries with the conversation, outside model context. An unsaved session has no durable preferences.

When open tasks exceed the row limit, the widget keeps the running task and newest pending tasks in list order. If all completed rows are hidden, a summary still shows completion. The full list and the model's `todo` tool ignore widget filters.

The default reminder requests another model turn when tasks remain open. **Notify me only** shows a notification without inserting a model message or requesting another turn. **Off** does neither. These choices do not disable the `todo` tool or affect other extensions' requests.

To verify, ask the agent to add two tasks, change the row limit to one, and check that **View tasks** still shows both. Resume the conversation to check the limit, then reset it.

## Features

- `todo` tool with actions `list`, `add`, `start`, `update`, `advance`, `update_many`, `toggle`, `clear`
- `advance` atomically completes one item and starts another; `update_many` atomically applies a batch of status updates
- invalid, duplicate or conflicting IDs/statuses (including multiple `in_progress` items in one batch or the same target for `advance`) fail closed without changing state
- one canonical status model: `pending`, `in_progress`, `completed`, with legacy `{ done }` snapshots and `status: "done"` normalized on read
- at most one item is `in_progress` at a time
- reminder deduplication for unchanged open tasks until new input, state reconstruction or a reminder mode change
- state is reconstructed from `todo` tool result snapshots on the current session branch, so branching and resume stay correct
- main-agent only: the tool requires a visible TUI or RPC session; the menu and widget require the main TUI
- no files, database, timers, daemons or external state

## Files

| File | Responsibility |
|---|---|
| `index.ts` | Pi extension registration, tool handler, renderers and `/todos` |
| `src/store.ts` | pure state reducer (including atomic `advance` / `update_many`), validation, normalization and branch reconstruction |
| `src/types.ts` | shared types |
| `src/ui.ts` | widget and full task list |
| `src/settings.ts` | settings menu, defaults and branch restoration |
| `src/guard.ts` | main-session and child-process guards |
| `PHILOSOPHY.md` | design principles |

## Test

```bash
node --experimental-strip-types --test test/*.test.ts
```
