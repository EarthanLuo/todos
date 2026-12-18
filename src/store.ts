import type { Todo, TodoActionName, TodoActionResult, TodoParams, TodoState, TodoStatus } from "./types.ts";

export const MAX_TEXT_CHARS = 500;
export const MAX_ACTIVE_FORM_CHARS = 120;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: string): string {
	return value
		.replace(/[\x00-\x1f\x7f]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

function normalizeStatus(value: unknown, done?: unknown): TodoStatus {
	if (value === "completed" || value === "done") return "completed";
	if (value === "in_progress") return "in_progress";
	if (value === "pending") return "pending";
	return done === true ? "completed" : "pending";
}

/** Canonicalize current and legacy `{ done }` records. */
export function normalizeTodo(raw: unknown): Todo | null {
	if (!isRecord(raw)) return null;
	const id = raw.id;
	const text = raw.text;
	if (typeof id !== "number" || !Number.isFinite(id) || typeof text !== "string") return null;
	const status = normalizeStatus(raw.status, raw.done);
	const activeForm = typeof raw.activeForm === "string" ? cleanText(raw.activeForm).slice(0, MAX_ACTIVE_FORM_CHARS) : "";
	return {
		id,
		text: cleanText(text),
		status,
		...(activeForm ? { activeForm } : {}),
	};
}

export function emptyState(): TodoState {
	return { todos: [], nextId: 1 };
}

function cloneState(state: TodoState): TodoState {
	return { todos: state.todos.map((todo) => ({ ...todo })), nextId: state.nextId };
}

function deriveNextId(todos: readonly Todo[]): number {
	return todos.reduce((max, todo) => Math.max(max, todo.id), 0) + 1;
}

function sanitizeActiveForm(value: string | undefined): string | undefined {
	if (value === undefined) return undefined;
	const cleaned = cleanText(value);
	return cleaned ? cleaned.slice(0, MAX_ACTIVE_FORM_CHARS) : undefined;
}

function fail(state: TodoState, error: string): TodoActionResult {
	return { ok: false, message: `Error: ${error}`, state, error };
}

function ok(state: TodoState, message: string): TodoActionResult {
	return { ok: true, message, state };
}

function findByPosition(state: TodoState, id: number): number {
	return state.todos.findIndex((todo) => todo.id === id);
}

function demoteOtherInProgress(todos: Todo[], keepId: number): void {
	for (const todo of todos) {
		if (todo.id !== keepId && todo.status === "in_progress") todo.status = "pending";
	}
}

/** Pure transition: every action returns a new state plus a concise message. */
export function applyAction(state: TodoState, params: TodoParams): TodoActionResult {
	const action = params.action as TodoActionName;
	switch (action) {
		case "list": {
			const message = state.todos.length
				? state.todos.map((todo) => `[${todo.status === "completed" ? "x" : todo.status === "in_progress" ? "~" : " "}] #${todo.id}: ${todo.text}`).join("\n")
				: "No todos";
			return ok(state, message);
		}

		case "add": {
			if (params.text === undefined || !cleanText(params.text)) return fail(state, "text required for add");
			const text = cleanText(params.text);
			if (text.length > MAX_TEXT_CHARS) return fail(state, `text exceeds ${MAX_TEXT_CHARS} characters`);
			const next = cloneState(state);
			const todo: Todo = { id: next.nextId, text, status: "pending" };
			const activeForm = sanitizeActiveForm(params.activeForm);
			if (activeForm) todo.activeForm = activeForm;
			next.todos.push(todo);
			next.nextId += 1;
			return ok(next, `Added todo #${todo.id}: ${todo.text}`);
		}

		case "start": {
			if (params.id === undefined) return fail(state, "id required for start");
			const position = findByPosition(state, params.id);
			if (position === -1) return fail(state, `Todo #${params.id} not found`);
			const next = cloneState(state);
			const todo = next.todos[position]!;
			demoteOtherInProgress(next.todos, todo.id);
			todo.status = "in_progress";
			const activeForm = sanitizeActiveForm(params.activeForm);
			if (activeForm) todo.activeForm = activeForm;
			return ok(next, `Todo #${todo.id} in progress: ${todo.text}`);
		}

		case "update": {
			if (params.id === undefined || params.status === undefined) return fail(state, "id and status required for update");
			const status = normalizeStatus(params.status);
			if (params.status !== "done" && params.status !== status) return fail(state, `unknown status: ${String(params.status)}`);
			const position = findByPosition(state, params.id);
			if (position === -1) return fail(state, `Todo #${params.id} not found`);
			const next = cloneState(state);
			const todo = next.todos[position]!;
			if (status === "in_progress") {
				demoteOtherInProgress(next.todos, todo.id);
				const activeForm = sanitizeActiveForm(params.activeForm);
				if (activeForm) todo.activeForm = activeForm;
			}
			todo.status = status;
			return ok(next, `Todo #${todo.id} set to ${status}: ${todo.text}`);
		}

		case "toggle": {
			if (params.id === undefined) return fail(state, "id required for toggle");
			const position = findByPosition(state, params.id);
			if (position === -1) return fail(state, `Todo #${params.id} not found`);
			const next = cloneState(state);
			const todo = next.todos[position]!;
			todo.status = todo.status === "completed" ? "pending" : "completed";
			return ok(next, `Todo #${todo.id} ${todo.status === "completed" ? "completed" : "uncompleted"}`);
		}

		case "clear": {
			const count = state.todos.length;
			return ok(emptyState(), `Cleared ${count} todos`);
		}

		default:
			return fail(state, `unknown action: ${String(action)}`);
	}
}

export interface TodoSettleReminder {
	signature: string;
	text: string;
}

/** Build the settle-time reminder for open todos, or undefined when every item is completed. */
export function settleReminder(todos: readonly Todo[]): TodoSettleReminder | undefined {
	const open = todos.filter((todo) => todo.status !== "completed");
	if (open.length === 0) return undefined;
	const lines = open.map((todo) => `#${todo.id} [${todo.status}] ${todo.text}`);
	const verb = open.length === 1 ? "item is" : "items are";
	return {
		signature: open.map((todo) => `${todo.id}:${todo.status}:${todo.text}`).join("\n"),
		text: [
			`Todo check: ${open.length} ${verb} still open.`,
			...lines,
			"Before you finish, call the todo tool to make the list match reality.",
			"Mark finished work and items that do not apply completed.",
			"Leave open only work you are intentionally handing back to the user.",
			"Never mark unfinished work completed.",
		].join("\n"),
	};
}

/** Rebuild state by replaying todo tool results on the current session branch. */
export function reconstructState(entries: readonly unknown[]): TodoState {
	let state = emptyState();
	for (const entry of entries) {
		if (!isRecord(entry) || entry.type !== "message") continue;
		const message = entry.message;
		if (!isRecord(message) || message.role !== "toolResult" || message.toolName !== "todo") continue;
		const details = message.details;
		if (!isRecord(details) || !Array.isArray(details.todos)) continue;
		const todos = details.todos.map(normalizeTodo).filter((todo): todo is Todo => todo !== null);
		const nextId = typeof details.nextId === "number" && Number.isInteger(details.nextId) && details.nextId > 0
			? details.nextId
			: deriveNextId(todos);
		state = { todos, nextId };
	}
	return state;
}
