# Changelog

## [Unreleased]

- `/todos` settings now persist in the Pi agent directory across restarts, projects and sessions. Set preferences once after upgrading; legacy branch settings are ignored. Tasks remain branch-local.
- README rewritten as a user guide with screenshots; contributor details moved to `DEVELOPMENT.md`.

## [0.2.0]

- `/todos` opens a menu. Choose **View tasks** for the full list or **Settings** to customize this branch.
- Show or hide the widget, move it above or below the editor, set its row limit and choose when to show completed tasks.
- Choose whether unfinished tasks should prompt the agent to continue, notify only you, or do neither. Existing sessions keep the previous defaults.
