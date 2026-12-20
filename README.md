# todos

Minimal session-native todo list extension for Pi. See [PHILOSOPHY.md](PHILOSOPHY.md) for the design principles.

## Features

- `todo` tool with actions `list`, `add`, `start`, `update`, `toggle`, `clear`
- one canonical status model: `pending`, `in_progress`, `completed`
- at most one item is `in_progress` at a time
- before the run settles, open items trigger one hidden reminder and one continuation so the model reconciles the list; the same open state is not reminded twice
- state is reconstructed from `todo` tool result snapshots on the current session branch, so branching and resume stay correct
- live TUI widget below the editor with progress, current item and bounded list; the widget folds the completed prefix into one line, shows a 9-row window starting at the first open item, folds overflow after it into a tail line, and summarizes a fully completed list into one line
- `/todos` command opens the full list for the current branch
- main-agent only: child/subagent sessions cannot use the tool, command or widget (process guard plus `hasUI` tui/rpc guard)
- no files, database, timers, daemons or external state

## Files

| File | Responsibility |
|---|---|
| `index.ts` | Pi extension registration, tool handler, renderers and `/todos` |
| `src/store.ts` | pure state reducer, normalization and branch reconstruction |
| `src/types.ts` | shared types |
| `src/display.ts` | pure display window (completed prefix, 9-row frontier window, overflow suffix) and row formatting |
| `src/ui.ts` | widget and `/todos` components |
| `PHILOSOPHY.md` | design principles |

## Test

```bash
node --experimental-strip-types --test test/*.test.ts
```
