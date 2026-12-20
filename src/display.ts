import type { Todo } from "./types.ts";

export interface TodoTheme {
	fg(color: string, text: string): string;
	bold(text: string): string;
	strikethrough(text: string): string;
}

const WINDOW_ROWS = 9;
const TOOL_LIST_ROWS = 5;

export interface DisplayWindow {
	headDone: number;
	visible: Todo[];
	tailDone: number;
	tailPending: number;
}

/** Pure projection for display: completed prefix, frontier window, overflow suffix. */
export function displayWindow(todos: readonly Todo[], maxRows = WINDOW_ROWS): DisplayWindow {
	const frontier = todos.findIndex((todo) => todo.status !== "completed");
	if (frontier === -1) {
		return { headDone: todos.length, visible: [], tailDone: 0, tailPending: 0 };
	}
	const tail = todos.slice(frontier + maxRows);
	let tailDone = 0;
	for (const todo of tail) if (todo.status === "completed") tailDone += 1;
	return {
		headDone: frontier,
		visible: todos.slice(frontier, frontier + maxRows),
		tailDone,
		tailPending: tail.length - tailDone,
	};
}

function sanitizeDisplayText(text: string): string {
	return text.replace(/[\r\n\t]+/g, " ").replace(/[\x00-\x1f\x7f]/g, "");
}

function statusGlyph(todo: Pick<Todo, "status">, theme: TodoTheme): string {
	if (todo.status === "completed") return theme.fg("success", "✓");
	if (todo.status === "in_progress") return theme.fg("warning", "◐");
	return theme.fg("dim", "○");
}

function formatTodoBody(todo: Todo, theme: TodoTheme): string {
	const text = sanitizeDisplayText(todo.text);
	if (todo.status === "completed") return theme.fg("dim", theme.strikethrough(text));
	let body = theme.fg("text", text);
	if (todo.status === "in_progress" && todo.activeForm) {
		body += ` ${theme.fg("dim", `(${sanitizeDisplayText(todo.activeForm)})`)}`;
	}
	return body;
}

export function todoRow(theme: TodoTheme, connector: string, todo: Todo, withId = false): string {
	const id = withId ? `${theme.fg("accent", `#${todo.id}`)} ` : "";
	return `${theme.fg("borderMuted", connector)} ${statusGlyph(todo, theme)} ${id}${formatTodoBody(todo, theme)}`;
}

function foldLine(theme: TodoTheme, connector: string, text: string): string {
	return `${theme.fg("borderMuted", connector)} ${theme.fg("dim", text)}`;
}

function headFoldText(done: number): string {
	return `✓ ${done} done`;
}

function tailFoldText(done: number, pending: number): string {
	return done === 0 ? `… +${pending} pending` : `… +${done + pending}（${pending} pending · ${done} done）`;
}

export function widgetLines(todos: readonly Todo[], theme: TodoTheme): string[] {
	const done = todos.filter((todo) => todo.status === "completed").length;
	const complete = todos.length > 0 && done === todos.length;
	const window = displayWindow(todos);
	const entries: Array<(connector: string) => string> = [];
	if (window.headDone > 0) entries.push((connector) => foldLine(theme, connector, `${headFoldText(window.headDone)} · /todos`));
	for (const todo of window.visible) entries.push((connector) => todoRow(theme, connector, todo));
	if (window.tailDone + window.tailPending > 0) {
		entries.push((connector) => foldLine(theme, connector, `${tailFoldText(window.tailDone, window.tailPending)} · /todos`));
	}
	const lines = [`${theme.fg(complete ? "success" : "accent", "●")} ${theme.fg("text", "Todos")} ${theme.fg("muted", `(${done}/${todos.length})`)}`];
	entries.forEach((entry, index) => lines.push(entry(index === entries.length - 1 ? "└" : "├")));
	return lines;
}

export function renderListText(todos: readonly Todo[], theme: TodoTheme, expanded: boolean): string {
	if (todos.length === 0) return theme.fg("dim", "No todos");
	const lines = [theme.fg("muted", `${todos.length} todo(s):`)];
	const pushTodo = (todo: Todo): void => {
		lines.push(`${statusGlyph(todo, theme)} ${theme.fg("accent", `#${todo.id}`)} ${formatTodoBody(todo, theme)}`);
	};
	if (expanded) {
		for (const todo of todos) pushTodo(todo);
	} else {
		const window = displayWindow(todos, TOOL_LIST_ROWS);
		if (window.headDone > 0) lines.push(theme.fg("dim", headFoldText(window.headDone)));
		for (const todo of window.visible) pushTodo(todo);
		if (window.tailDone + window.tailPending > 0) lines.push(theme.fg("dim", tailFoldText(window.tailDone, window.tailPending)));
	}
	return lines.join("\n");
}
