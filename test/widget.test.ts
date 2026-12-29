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
		" ● Todos (10/13) · +10 more · /todos",
		" ├ ◐ current",
		" ├ ○ later open",
		" └ ○ newest open",
	]);
});

test("five open items keep the running item and three newest tasks with overflow in the header", () => {
	const lines = render([
		todo(1, "running", "in_progress"),
		todo(2, "oldest pending", "pending"),
		todo(3, "third", "pending"),
		todo(4, "fourth", "pending"),
		todo(5, "fifth", "pending"),
	]);
	assert.deepEqual(lines, [
		" ● Todos (0/5) · +1 more · /todos",
		" ├ ◐ running",
		" ├ ○ third",
		" ├ ○ fourth",
		" └ ○ fifth",
	]);
});

test("four items show every task with no overflow", () => {
	const lines = render([
		todo(1, "first", "completed"),
		todo(2, "second", "completed"),
		todo(3, "third", "pending"),
		todo(4, "fourth", "pending"),
	]);
	assert.deepEqual(lines, [
		" ● Todos (2/4)",
		" ├ ✓ first",
		" ├ ✓ second",
		" ├ ○ third",
		" └ ○ fourth",
	]);
});

test("completed rows can fill spare space but never displace open work", () => {
	const todos = [todo(1, "old", "completed"), todo(2, "working", "in_progress"), todo(3, "recent", "completed"), todo(4, "next", "pending")];
	const widget = (maxRows: number) => new TodoWidget(todos, plainTheme, { maxRows, completed: "show" }).render(120);
	assert.deepEqual(widget(1), [" ● Todos (2/4) · +3 more · /todos", " └ ◐ working"]);
	assert.deepEqual(widget(3), [" ● Todos (2/4) · +1 more · /todos", " ├ ◐ working", " ├ ✓ recent", " └ ○ next"]);
});

test("hiding completed rows keeps progress and a completion summary for short lists", () => {
	const options = { maxRows: 4, completed: "hide" } as const;
	const done = todo(1, "finished", "completed");
	assert.deepEqual(new TodoWidget([done, todo(2, "next", "pending")], plainTheme, options).render(120), [
		" ● Todos (1/2) · +1 more · /todos", " └ ○ next",
	]);
	assert.deepEqual(new TodoWidget([done], plainTheme, options).render(120), [
		" ● Todos (1/1)", " └ ✓ All 1 completed · /todos",
	]);
});

test("13 completed items show the all-completed line with no item rows", () => {
	const todos = Array.from({ length: 13 }, (_, index) => todo(index + 1, `done-${index + 1}`, "completed"));
	const lines = render(todos);
	assert.deepEqual(lines, [
		" ● Todos (13/13)",
		" └ ✓ All 13 completed · /todos",
	]);
});
