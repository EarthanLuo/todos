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

function render(todos: Todo[], width = 120): string[] {
	return new TodoWidget(todos, plainTheme).render(width);
}

test("screenshot case folds the completed prefix and shows the three open tasks", () => {
	const todos: Todo[] = [
		...Array.from({ length: 26 }, (_, index) => todo(index + 1, `old-${index + 1}`, "completed")),
		todo(27, "current", "in_progress"),
		todo(28, "later open", "pending"),
		todo(29, "newest open", "pending"),
	];
	assert.deepEqual(render(todos), [
		" ● Todos (26/29)",
		" ├ ✓ 26 done · /todos",
		" ├ ◐ current",
		" ├ ○ later open",
		" └ ○ newest open",
	]);
});

test("bulk pending tasks show nine rows and a pending tail fold", () => {
	const todos = Array.from({ length: 29 }, (_, index) => todo(index + 1, `task-${index + 1}`, "pending"));
	const lines = render(todos);
	assert.equal(lines.length, 11);
	assert.equal(lines[0], " ● Todos (0/29)");
	assert.deepEqual(lines.slice(1, 10), Array.from({ length: 9 }, (_, index) => ` ├ ○ task-${index + 1}`));
	assert.equal(lines[10], " └ … +20 pending · /todos");
});

test("out-of-order completions stay inside the window and mixed tail states are counted", () => {
	const mixed: Todo[] = [
		todo(1, "running", "in_progress"),
		...Array.from({ length: 13 }, (_, index) => todo(index + 2, `p-${index + 2}`, "pending")),
		todo(15, "early done", "completed"),
		...Array.from({ length: 5 }, (_, index) => todo(index + 16, `p-${index + 16}`, "pending")),
	];
	assert.deepEqual(render(mixed), [
		" ● Todos (1/20)",
		" ├ ◐ running",
		...Array.from({ length: 8 }, (_, index) => ` ├ ○ p-${index + 2}`),
		" └ … +11（10 pending · 1 done） · /todos",
	]);

	const outOfOrder = [
		todo(1, "done-1", "completed"),
		todo(2, "done-2", "completed"),
		todo(3, "running", "in_progress"),
		todo(4, "parallel done", "completed"),
		todo(5, "p-5", "pending"),
	];
	assert.deepEqual(render(outOfOrder), [
		" ● Todos (3/5)",
		" ├ ✓ 2 done · /todos",
		" ├ ◐ running",
		" ├ ✓ parallel done",
		" └ ○ p-5",
	]);
});

test("all-completed lists collapse to one line", () => {
	const todos = Array.from({ length: 29 }, (_, index) => todo(index + 1, `done-${index + 1}`, "completed"));
	assert.deepEqual(render(todos), [
		" ● Todos (29/29)",
		" └ ✓ 29 done · /todos",
	]);
});

test("widget keeps nine task rows between both folds and truncates long lines to the width", () => {
	const todos: Todo[] = [
		...Array.from({ length: 26 }, (_, index) => todo(index + 1, `done-${index + 1}`, "completed")),
		todo(27, "running", "in_progress"),
		...Array.from({ length: 12 }, (_, index) => todo(index + 28, `p-${index + 28}`, "pending")),
	];
	const lines = render(todos);
	assert.equal(lines.length, 12);
	assert.equal(lines[1], " ├ ✓ 26 done · /todos");
	assert.equal(lines[2], " ├ ◐ running");
	assert.equal(lines[10], " ├ ○ p-35");
	assert.equal(lines[11], " └ … +4 pending · /todos");
	const narrow = render(todos, 20);
	assert.ok(narrow.every((line) => line.length <= 20));
	assert.ok(narrow[1].endsWith("…"));
});
