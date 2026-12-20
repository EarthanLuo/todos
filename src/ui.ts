import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import { todoRow, widgetLines, type TodoTheme } from "./display.ts";
import type { Todo, TodoStatus } from "./types.ts";

/** Persistent live widget below the editor. Caches rendered lines per width. */
export class TodoWidget {
	private readonly todos: Todo[];
	private readonly theme: TodoTheme;
	private cachedWidth?: number;
	private cachedLines?: string[];

	constructor(todos: Todo[], theme: TodoTheme) {
		this.todos = todos;
		this.theme = theme;
	}

	render(width: number): string[] {
		if (this.cachedLines && this.cachedWidth === width) return this.cachedLines;
		this.cachedWidth = width;
		this.cachedLines = widgetLines(this.todos, this.theme).map((line) => truncateToWidth(` ${line}`, width, "…"));
		return this.cachedLines;
	}

	invalidate(): void {
		this.cachedWidth = undefined;
		this.cachedLines = undefined;
	}
}

/** Live list component for the /todos command. */
export class TodoListComponent {
	private readonly getTodos: () => Todo[];
	private readonly theme: TodoTheme;
	private readonly onClose: () => void;
	private readonly requestRender: () => void;
	private readonly unsubscribe: (() => void) | undefined;

	constructor(
		getTodos: () => Todo[],
		theme: TodoTheme,
		onClose: () => void,
		subscribe?: (listener: () => void) => () => void,
		requestRender?: () => void,
	) {
		this.getTodos = getTodos;
		this.theme = theme;
		this.onClose = onClose;
		this.requestRender = requestRender ?? (() => {});
		this.unsubscribe = subscribe?.(() => this.requestRender());
	}

	handleInput(data: string): void {
		if (matchesKey(data, "escape") || matchesKey(data, "ctrl+c")) this.onClose();
	}

	dispose(): void {
		this.unsubscribe?.();
	}

	render(width: number): string[] {
		const todos = this.getTodos();
		const theme = this.theme;
		const lines: string[] = [""];
		const title = theme.fg("accent", " Todos ");
		lines.push(`${theme.fg("borderMuted", "─".repeat(3))}${title}${theme.fg("borderMuted", "─".repeat(Math.max(0, width - 10)))}`);
		lines.push("");
		if (todos.length === 0) {
			lines.push(`  ${theme.fg("dim", "No todos yet. Ask the agent to add some!")}`);
		} else {
			const done = todos.filter((todo) => todo.status === "completed").length;
			lines.push(`  ${theme.fg("muted", `(${done}/${todos.length}) completed`)}`);
			lines.push("");
			todos.forEach((todo, index) => {
				lines.push(`  ${todoRow(theme, index === todos.length - 1 ? "└" : "├", todo, true)}`);
			});
		}
		lines.push("");
		lines.push(`  ${theme.fg("dim", "Press Escape to close")}`);
		lines.push("");
		return lines.map((line) => truncateToWidth(line, width, "…"));
	}

	invalidate(): void {
		this.requestRender();
	}
}

export function statusSummaryText(todos: readonly Todo[]): string {
	const counts: Record<TodoStatus, number> = { pending: 0, in_progress: 0, completed: 0 };
	for (const todo of todos) counts[todo.status] += 1;
	return `${counts.completed}/${todos.length} done · ${counts.in_progress} in progress · ${counts.pending} pending`;
}
