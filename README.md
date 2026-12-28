# todos

Minimal session-native todo list extension for Pi. See [PHILOSOPHY.md](PHILOSOPHY.md) for the design principles.

## Features

- `todo` tool with actions `list`, `add`, `start`, `update`, `advance`, `update_many`, `toggle`, `clear`
- `advance` atomically completes one item and starts another; `update_many` atomically applies a batch of status updates
- invalid, duplicate or conflicting IDs/statuses (including multiple `in_progress` items in one batch or the same target for `advance`) fail closed without changing state
- one canonical status model: `pending`, `in_progress`, `completed`, with legacy `{ done }` snapshots and `status: "done"` normalized on read
- at most one item is `in_progress` at a time
- before the run settles, open items trigger one hidden reminder and one continuation so the model reconciles the list; the same open state is not reminded twice
- state is reconstructed from `todo` tool result snapshots on the current session branch, so branching and resume stay correct
- live TUI widget below the editor with a progress header and up to 4 tasks; longer lists prioritize the current task and newest open items, with the hidden count in the header or a single summary when all tasks are complete
- `/todos` command opens the full list for the current branch
- main-agent only: child/subagent sessions cannot use the tool, command or widget (process guard plus `hasUI` tui/rpc guard)
- no files, database, timers, daemons or external state

## Files

| File | Responsibility |
|---|---|
| `index.ts` | Pi extension registration, tool handler, renderers and `/todos` |
| `src/store.ts` | pure state reducer (including atomic `advance` / `update_many`), validation, normalization and branch reconstruction |
| `src/types.ts` | shared types |
| `src/ui.ts` | widget and `/todos` components |
| `PHILOSOPHY.md` | design principles |

## Test

```bash
node --experimental-strip-types --test test/*.test.ts
```
