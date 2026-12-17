import { matchesKey, truncateToWidth } from "@earendil-works/pi-tui";
import type { Todo, TodoStatus } from "./types.ts";

export interface TodoTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
	strikethrough(text: string): string;
}

const WIDGET_MAX_VISIBLE = 10;

export function sanitizeDisplayText(text: string): string {
	return text.replace(/[\r\n\t]+/g, " ").replace(/[\x00-\x1f\x7f]/g, "");
}

export function statusGlyph(todo: Pick<Todo, "status">, theme: TodoTheme): string {
	if (todo.status === "completed") return theme.fg("success", "✓");
	if (todo.status === "in_progress") return theme.fg("warning", "◐");
	return theme.fg("dim", "○");
}

export function formatTodoBody(todo: Todo, theme: TodoTheme): string {
	const text = sanitizeDisplayText(todo.text);
	if (todo.status === "completed") return theme.fg("dim", theme.strikethrough(text));
	let body = theme.fg("text", text);
	if (todo.status === "in_progress" && todo.activeForm) {
		body += ` ${theme.fg("dim", `(${sanitizeDisplayText(todo.activeForm)})`)}`;
	}
	return body;
}

function row(theme: TodoTheme, connector: string, todo: Todo, withId = false): string {
	const id = withId ? `${theme.fg("accent", `#${todo.id}`)} ` : "";
	return `${theme.fg("borderMuted", connector)} ${statusGlyph(todo, theme)} ${id}${formatTodoBody(todo, theme)}`;
}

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
		const theme = this.theme;
		const total = this.todos.length;
		const done = this.todos.filter((todo) => todo.status === "completed").length;
		const complete = total > 0 && done === total;
		const lines: string[] = [
			`${theme.fg(complete ? "success" : "accent", "●")} ${theme.fg("text", "Todos")} ${theme.fg("muted", `(${done}/${total})`)}`,
		];
		const truncated = total > WIDGET_MAX_VISIBLE;
		const visibleCount = truncated ? WIDGET_MAX_VISIBLE - 1 : total;
		for (let index = 0; index < visibleCount; index++) {
			const todo = this.todos[index]!;
			const isLast = !truncated && index === visibleCount - 1;
			lines.push(row(theme, isLast ? "└" : "├", todo));
		}
		if (truncated) {
			lines.push(`${theme.fg("borderMuted", "└")} ${theme.fg("dim", `… +${total - visibleCount} more · /todos`)}`);
		}
		this.cachedWidth = width;
		this.cachedLines = lines.map((line) => truncateToWidth(` ${line}`, width, "…"));
		return this.cachedLines;
	}

	invalidate(): void {
		this.cachedWidth = undefined;
		this.cachedLines = undefined;
	}
}

/** Full-screen-ish component for the /todos command. */
export class TodoListComponent {
	private readonly todos: Todo[];
	private readonly theme: TodoTheme;
	private readonly onClose: () => void;
	private cachedWidth?: number;
	private cachedLines?: string[];

	constructor(todos: Todo[], theme: TodoTheme, onClose: () => void) {
		this.todos = todos;
		this.theme = theme;
		this.onClose = onClose;
	}

	handleInput(data: string): void {
		if (matchesKey(data, "escape") || matchesKey(data, "ctrl+c")) this.onClose();
	}

	render(width: number): string[] {
		if (this.cachedLines && this.cachedWidth === width) return this.cachedLines;
		const theme = this.theme;
		const lines: string[] = [""];
		const title = theme.fg("accent", " Todos ");
		lines.push(`${theme.fg("borderMuted", "─".repeat(3))}${title}${theme.fg("borderMuted", "─".repeat(Math.max(0, width - 10)))}`);
		lines.push("");
		if (this.todos.length === 0) {
			lines.push(`  ${theme.fg("dim", "No todos yet. Ask the agent to add some!")}`);
		} else {
			const done = this.todos.filter((todo) => todo.status === "completed").length;
			lines.push(`  ${theme.fg("muted", `(${done}/${this.todos.length}) completed`)}`);
			lines.push("");
			this.todos.forEach((todo, index) => {
				lines.push(`  ${row(theme, index === this.todos.length - 1 ? "└" : "├", todo, true)}`);
			});
		}
		lines.push("");
		lines.push(`  ${theme.fg("dim", "Press Escape to close")}`);
		lines.push("");
		this.cachedWidth = width;
		this.cachedLines = lines.map((line) => truncateToWidth(line, width, "…"));
		return this.cachedLines;
	}

	invalidate(): void {
		this.cachedWidth = undefined;
		this.cachedLines = undefined;
	}
}

export function statusSummaryText(todos: readonly Todo[]): string {
	const counts: Record<TodoStatus, number> = { pending: 0, in_progress: 0, completed: 0 };
	for (const todo of todos) counts[todo.status] += 1;
	return `${counts.completed}/${todos.length} done · ${counts.in_progress} in progress · ${counts.pending} pending`;
}
