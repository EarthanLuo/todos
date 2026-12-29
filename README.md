# todos

**A todo list your Pi agent actually uses — and you can watch in real time.**

Ask Pi to plan its work and it breaks the job into todos with the `todo` tool. A compact live widget shows progress while it works, and `/todos` gives you the full list and a few preferences. Everything stays in your conversation, so branching, undoing and resuming never mix up your lists.

![Pi session with the todos widget below the editor](assets/widget.png)

*Captured from Pi 1.12.0 with a sample session and the built-in `dark` theme. Colors follow your Pi theme and terminal.*

## Install

Requires **Pi 1.12.0** (tested on Windows with Node.js 22.24.0). Pi supplies the runtime dependencies.

Install it once:

```bash
pi install git:github.com/EarthanLuo/todos
```

Or try it for one session without changing your settings:

```bash
pi -e git:github.com/EarthanLuo/todos
```

Run `/reload` in an already-open Pi session after installing or updating.

- Update: `pi update git:github.com/EarthanLuo/todos` (or `pi update --extensions`)
- Remove: `pi remove git:github.com/EarthanLuo/todos`
- Check what is installed: `pi list`

## Try it

Ask Pi to plan something, then let it work:

> Break this task into todos and keep the list updated as you go.

> Track these steps while you fix the bug, and only mark a task done once you have verified it.

> Show me the task list and start the first item.

Pi adds tasks with the `todo` tool and updates them as work progresses. The extension also asks the agent to keep the list matching reality before it finishes, so finished tasks get closed and work it hands back to you stays open.

### Reading the widget

The live widget sits below the editor by default (you can move it above the editor in Settings) and appears as soon as there is at least one task:

- `● Todos (1/4)` — number of completed tasks out of the total
- `✓` completed · `◐` in progress with a short active label · `○` pending
- When open tasks do not all fit, the widget keeps the running task and the newest pending tasks, and adds `· +N more · /todos` to the header. Your progress count still covers the whole list.
- Completed rows are shown when everything fits; you can also choose to fill spare rows with them or hide them completely.

The widget is only a summary. The full list and the agent's tool always include every task.

## Open the full list with `/todos`

Run `/todos` and choose **View tasks** to see every task on the current branch. The list updates live while the agent works, and `Escape` closes it.

![The /todos full task list](assets/task-list.png)

## Customize it with `/todos` → Settings

Choose **Settings** in the same menu to make the list yours:

![The global /todos settings menu](assets/settings.png)

| Setting | Default | Other choices |
|---|---|---|
| Show widget | On | Off — `/todos` still shows the full list |
| Maximum visible tasks | 4 rows | 1 to 10 task rows (the header is extra) |
| Position | Below editor | Above editor |
| Completed tasks | Only when all tasks fit | Fill spare rows after open tasks, or hide completed rows |
| Unfinished tasks | Remind agent and continue | Notify me only, or Off |

Your preferences are saved immediately to `todos-settings.json` in Pi's agent directory (normally `~/.pi/agent`, or the directory chosen by `PI_CODING_AGENT_DIR` / `--agent-dir`). They follow you across projects, new sessions, resumed sessions and restarts — no configuration needed. **Reset to defaults** asks for confirmation and restores defaults everywhere without touching your tasks.

If another Pi window is already open, open `/todos` → **Settings** or run `/reload` there to pick up changes. If the settings file is malformed, the extension warns you and uses defaults until you change or reset a setting; if a save fails, it reports an error and leaves the change unapplied.

Upgrading from an older version that stored settings per branch? Those old `todos-settings` entries are ignored, and opening an old conversation will not overwrite your new global preferences. Set your preferred values once in Settings.

### When the agent tries to finish with open tasks

With the default **Remind agent and continue**, Pi gets one reminder with the remaining items and continues working. **Notify me only** shows a notification without asking the model for another turn, and **Off** does neither. These modes never disable the `todo` tool or affect other extensions' requests. The reminder is not repeated for an unchanged open list; new input or a changed list resets it.

## Tasks follow your conversation, not a hidden database

Task state is reconstructed from the `todo` tool results in the current session branch. That means:

- Resuming, forking, navigating the session tree or undoing keeps the right list for that conversation.
- Different branches keep their own lists; a new conversation starts empty.
- No task files, database, timers or daemons are involved. The only file the extension writes is your `todos-settings.json` preference file.

The widget and `/todos` belong to the main interactive Pi session. Subagents do not see or modify your list.

## Good to know

- **Nothing shows up yet:** the widget stays hidden until the first task is added. Ask Pi to plan its work with todos.
- **Widget is missing with tasks present:** open `/todos` → **Settings** and check that **Show widget** is on.
- **`/todos` says it is unavailable:** the menu needs the main interactive Pi session; it is not available in child agents or non-interactive runs.
- **Pi keeps taking extra turns at the end:** set **Unfinished tasks** to **Notify me only** or **Off**.

## Development and contributing

Want to build on `todos` or send a pull request? The developer guide covers local setup, architecture, tests and the PR checklist: **[DEVELOPMENT.md](DEVELOPMENT.md)**.

- Design principles: [PHILOSOPHY.md](PHILOSOPHY.md)
- Release history: [CHANGELOG.md](CHANGELOG.md)
- Questions, ideas or bug reports: open an issue on GitHub.
