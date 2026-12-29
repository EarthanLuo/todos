# Design Philosophy

> **A tiny, session-native task list that is explicit, branch-safe and shared by the model and the human — with no external task storage and no extra workflow machinery.**

## Core principles

### 1. Session history is the source of truth for tasks

Todo state must never live in a hidden file, database or global cache.

- Every tool result carries the complete canonical state snapshot in `details`.
- Current state is reconstructed by replaying the latest `todo` tool result on the current session branch.
- Branching, forking, undo and session resume therefore keep the correct list automatically.
- In-memory task state is only a cache of the current branch; no tasks are written outside the session.
- Personal preferences belong to the user, not the conversation. Store them in `todos-settings.json` in Pi's agent directory. Never import preferences from session history or include them in task snapshots or model context.

### 2. One canonical schema, minimal actions

The model needs a small, predictable contract.

- One status field: `pending`, `in_progress`, `completed`.
- Actions: `list`, `add`, `start`, `update`, `advance`, `update_many`, `toggle`, `clear`.
- `advance` completes one item and starts another as one atomic transition; `update_many` applies a batch of updates atomically. A batch that names duplicate or unknown IDs, requires more than one `in_progress` item, or uses an invalid status fails as a whole.
- At most one item is `in_progress` at a time; starting, updating or advancing to one demotes any other.
- No priorities, tags, due dates, owners or project-management fields unless a real need proves them necessary.
- Legacy `{ done }` records and `status: "done"` are accepted on read and normalized to the canonical status.

### 3. Pure, deterministic transitions

State changes belong in a pure reducer, not scattered through tool handlers and UI code.

- Every action maps `state + params -> new state + message + ok/error`.
- Invalid input fails closed without mutating the previous state, including invalid/duplicate IDs, the same `advance` target and conflicting batch updates. Failed batches never apply partially or silently skip an update.
- The tool handler, widget and `/todos` view all read the same state; none has its own copy.
- Text is sanitized and bounded so one malformed todo cannot corrupt the transcript or the display.

### 4. Model view and human view are the same truth

The human must see what the model sees, with no hidden bookkeeping.

- The tool returns a concise text result, plus the full state snapshot in `details`.
- By default the live widget below the editor shows progress, count, current item and a bounded list.
- The full list shows every todo on the current branch, including those omitted from the widget.
- By default, open items trigger a hidden reminder and request one continuation before the run settles. The operator can choose a notification instead, or turn reminders off. Do not repeat a reminder for the same open set until new input, branch reconstruction or a change of reminder mode.
- The widget defaults to four task rows. Keep the current task and newest open items ahead of completed items when space runs out. The hidden count shares the progress header so it never displaces a task.

### 5. Main agent only

A todo list is an operator-visible control surface, not child-agent bookkeeping.

- Child/subagent processes (`PI_SUBAGENT_CHILD=1`) do not register the extension.
- The tool requires a visible main session (`hasUI` in `tui` or `rpc` mode). The `/todos` menu and widget require the main TUI.
- Child sessions that can load extensions receive an explicit error from `todo` and cannot mutate main state.

### 6. Code size and UI surface must earn their keep

- Keep the reducer independent of the settings menu and rendering code.
- No background timers, daemons, watchers or external task storage.
- Keep the widget and `/todos` components simple and cache only rendered lines per width.
- Add features only when they improve task tracking, not because a todo app usually has them.

### 7. Fail cleanly and keep history usable

- Every `todo` result writes the complete state snapshot, including failed actions, so branch replay remains deterministic and no todo is silently dropped.
- Errors explain what was missing or unknown and preserve the previous list, including legacy `{ done }` snapshots and `status: "done"` inputs.
- Clearing resets the list and IDs deliberately; item snapshots remain inspectable in session history.

### 8. One slash command, menu first

- Register exactly one user-facing slash command: `/todos`. It must open an action menu even when only one action is available.
- Run a feature only after the user selects its menu item, such as **View tasks**. Add new features to this menu, not as separate slash commands, aliases or subcommands that bypass it.
- Opening, navigating or dismissing the menu must not change todo state.
- This rule governs human commands only. The model calls the `todo` tool directly, and the widget remains a passive view.

### 9. Make calls inspectable without granting execution

- Keep `todo` results self-contained so an optional inspector can reconstruct successes, failures and state changes from the current branch. Do not maintain a second log.
- Keep transitions reproducible with the pure reducer on a copy of the pre-call state. Inspection and simulation must never write to the live list or bypass the main-session guards.
- General debugging belongs in a separate, optional extension, not in `/todos`. `todos` must work without it. Separating extensions does not isolate process permissions.
