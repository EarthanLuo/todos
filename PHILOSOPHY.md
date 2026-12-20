# Design Philosophy

> **A tiny, session-native task list that is explicit, branch-safe and shared by the model and the human — with no external state and no extra workflow machinery.**

## Core principles

### 1. Session history is the source of truth

Todo state must never live in a hidden file, database or global cache.

- Every tool result carries the complete canonical state snapshot in `details`.
- Current state is reconstructed by replaying the latest `todo` tool result on the current session branch.
- Branching, forking, undo and session resume therefore keep the correct list automatically.
- In-memory state is only a cache of the current branch; nothing is written outside the session.

### 2. One canonical schema, minimal actions

The model needs a small, predictable contract.

- One status field: `pending`, `in_progress`, `completed`.
- Actions: `list`, `add`, `start`, `update`, `toggle`, `clear`.
- At most one item is `in_progress` at a time; starting or updating one demotes any other.
- No priorities, tags, due dates, owners or project-management fields unless a real need proves them necessary.
- Legacy `{ done }` records and `status: "done"` are accepted on read and normalized to the canonical status.

### 3. Pure, deterministic transitions

State changes belong in a pure reducer, not scattered through tool handlers and UI code.

- Every action maps `state + params -> new state + message + ok/error`.
- Invalid input fails closed without mutating the previous state.
- The tool handler, widget and `/todos` view all read the same state; none has its own copy.
- Text is sanitized and bounded so one malformed todo cannot corrupt the transcript or the display.

### 4. Model view and human view are the same truth

The human must see what the model sees, with no hidden bookkeeping.

- The tool returns a concise text result, plus the full state snapshot in `details`.
- The live widget below the editor shows progress, count, current item and bounded item list.
- `/todos` opens the full current-branch list for inspection.
- Before the run settles, open items append one hidden reminder and continue once so the model can reconcile the list. A reminder repeats only after the open set changes or a new human input arrives.
- Display truncates long lists and text instead of growing without bound; the widget folds the completed prefix into one line, shows a 9-row window from the first open item, and folds the overflow after it (reporting pending and out-of-order completed counts).

### 5. Main agent only

A todo list is an operator-visible control surface, not child-agent bookkeeping.

- Child/subagent processes (`PI_SUBAGENT_CHILD=1`) do not register the extension.
- The tool, `/todos` command and widget require the visible main session (`hasUI` in `tui` or `rpc` mode).
- Child sessions that can load extensions receive an explicit error from `todo` and cannot mutate main state.

### 6. Code size and UI surface must earn their keep

- One reducer file, one small UI file, one extension entry.
- No background timers, daemons, watchers or external storage.
- Keep the widget and `/todos` components simple and cache only rendered lines per width.
- Add features only when they improve task tracking, not because a todo app usually has them.

### 7. Fail cleanly and keep history usable

- Every `todo` result writes a state snapshot, including failed actions, so branch replay remains deterministic.
- Errors explain what was missing or unknown and preserve the previous list.
- Clearing resets the list and IDs deliberately; item snapshots remain inspectable in session history.
