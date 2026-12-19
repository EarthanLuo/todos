import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { Todo, TodoStatus } from "../src/types.ts";

const stubUrl = new URL("./pi-tui-stub.ts", import.meta.url).href;

registerHooks({
	resolve(specifier, context, nextResolve) {
		if (specifier === "@earendil-works/pi-tui") {
			return { url: stubUrl, shortCircuit: true };
		}
		return nextResolve(specifier, context);
	},
});

const { TodoWidget } = await import("../src/ui.ts");

const plainTheme = {
	fg: (_color: string, text: string) => text,
	bold: (text: string) => text,
	strikethrough: (text: string) => text,
};

function todo(id: number, text: string, status: TodoStatus): Todo {
	return { id, text, status };
}

function render(todos: Todo[]): string[] {
	return new TodoWidget(todos, plainTheme).render(120);
}

test("13-item repro shows open tasks and hides old completed ones", () => {
	const todos: Todo[] = [
		...Array.from({ length: 9 }, (_, index) => todo(index + 1, `old-${index + 1}`, "completed")),
		todo(10, "current", "in_progress"),
		todo(11, "later open", "pending"),
		todo(12, "later done", "completed"),
		todo(13, "newest open", "pending"),
	];
	const lines = render(todos);
	assert.deepEqual(lines, [
		" ● Todos (10/13)",
		" ├ ◐ current",
		" ├ ○ later open",
		" ├ ○ newest open",
		" └ … +10 more · /todos",
	]);
});

test("open tasks over 9 rows keep the in-progress item and newest open items", () => {
	const todos: Todo[] = [
		todo(1, "running", "in_progress"),
		...Array.from({ length: 4 }, (_, index) => todo(index + 2, `old-${index + 2}`, "pending")),
		...Array.from({ length: 8 }, (_, index) => todo(index + 6, `new-${index + 6}`, "pending")),
	];
	const lines = render(todos);
	assert.equal(lines.length, 11);
	assert.equal(lines[0], " ● Todos (0/13)");
	assert.deepEqual(lines.slice(1, 10), [
		" ├ ◐ running",
		...Array.from({ length: 8 }, (_, index) => ` ├ ○ new-${index + 6}`),
	]);
	assert.equal(lines[10], " └ … +4 more · /todos");
});

test("lists of 10 or fewer show every item with no overflow", () => {
	const todos: Todo[] = [
		...Array.from({ length: 5 }, (_, index) => todo(index + 1, `done-${index + 1}`, "completed")),
		...Array.from({ length: 5 }, (_, index) => todo(index + 6, `open-${index + 6}`, "pending")),
	];
	const lines = render(todos);
	assert.equal(lines.length, 11);
	assert.equal(lines[0], " ● Todos (5/10)");
	assert.equal(lines[10], " └ ○ open-10");
	assert.ok(!lines.some((line) => line.includes("more") || line.includes("/todos")));
});

test("13 completed items show the all-completed line with no item rows", () => {
	const todos = Array.from({ length: 13 }, (_, index) => todo(index + 1, `done-${index + 1}`, "completed"));
	const lines = render(todos);
	assert.deepEqual(lines, [
		" ● Todos (13/13)",
		" └ ✓ All 13 completed · /todos",
	]);
});
