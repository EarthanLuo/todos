import assert from "node:assert/strict";
import { test } from "node:test";
import { displayWindow, renderListText, widgetLines, type TodoTheme } from "../src/display.ts";
import { applyAction } from "../src/store.ts";
import type { Todo, TodoStatus } from "../src/types.ts";

const plain: TodoTheme = {
	fg: (_color, text) => text,
	bold: (text) => text,
	strikethrough: (text) => text,
};

const glyphStatus: Record<string, TodoStatus> = { "✓": "completed", "◐": "in_progress", "○": "pending" };

function todosFrom(spec: string): Todo[] {
	return [...spec].map((glyph, index) => ({
		id: index + 1,
		text: `任务${index + 1}`,
		status: glyphStatus[glyph]!,
	}));
}

test("displayWindow keeps the completed prefix folded and starts the window at the first open item", () => {
	const todos = todosFrom(`${"✓".repeat(26)}◐○○`);
	const window = displayWindow(todos);
	assert.equal(window.headDone, 26);
	assert.deepEqual(window.visible.map((todo) => todo.id), [27, 28, 29]);
	assert.equal(window.tailDone, 0);
	assert.equal(window.tailPending, 0);
});

test("displayWindow folds the pending overflow after a nine-row window", () => {
	const twentyNine = displayWindow(todosFrom("○".repeat(29)));
	assert.equal(twentyNine.headDone, 0);
	assert.deepEqual(twentyNine.visible.map((todo) => todo.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	assert.equal(twentyNine.tailDone, 0);
	assert.equal(twentyNine.tailPending, 20);

	const ten = displayWindow(todosFrom("○".repeat(10)));
	assert.deepEqual(ten.visible.map((todo) => todo.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	assert.equal(ten.tailPending, 1);
	assert.equal(ten.tailDone, 0);
});

test("displayWindow folds everything when every item is completed", () => {
	const window = displayWindow(todosFrom("✓".repeat(29)));
	assert.equal(window.headDone, 29);
	assert.deepEqual(window.visible, []);
	assert.equal(window.tailDone, 0);
	assert.equal(window.tailPending, 0);
});

test("displayWindow keeps out-of-order completions inside the window at their own position", () => {
	const window = displayWindow(todosFrom("✓✓◐✓○○○"));
	assert.equal(window.headDone, 2);
	assert.deepEqual(window.visible.map((todo) => todo.id), [3, 4, 5, 6, 7]);
	assert.equal(window.visible[1]!.status, "completed");
});

test("displayWindow advances the frontier past consecutive completed items", () => {
	const before = { todos: todosFrom("✓✓◐✓○○"), nextId: 7 };
	const result = applyAction(before, { action: "update", id: 3, status: "completed" });
	assert.equal(result.ok, true);
	const window = displayWindow(result.state.todos);
	assert.equal(window.headDone, 4);
	assert.deepEqual(window.visible.map((todo) => todo.id), [5, 6]);
});

test("displayWindow counts mixed states in the tail fold", () => {
	const window = displayWindow(todosFrom(`◐${"○".repeat(13)}✓${"○".repeat(5)}`));
	assert.equal(window.headDone, 0);
	assert.deepEqual(window.visible.map((todo) => todo.id), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
	assert.equal(window.tailDone, 1);
	assert.equal(window.tailPending, 10);
});

test("displayWindow keeps nine task rows when both folds are shown", () => {
	const window = displayWindow(todosFrom(`${"✓".repeat(26)}◐${"○".repeat(12)}`));
	assert.equal(window.headDone, 26);
	assert.deepEqual(window.visible.map((todo) => todo.id), [27, 28, 29, 30, 31, 32, 33, 34, 35]);
	assert.equal(window.tailDone, 0);
	assert.equal(window.tailPending, 4);
});

test("widgetLines renders the screenshot case as a folded prefix plus the three open tasks", () => {
	assert.deepEqual(widgetLines(todosFrom(`${"✓".repeat(26)}◐○○`), plain), [
		"● Todos (26/29)",
		"├ ✓ 26 done · /todos",
		"├ ◐ 任务27",
		"├ ○ 任务28",
		"└ ○ 任务29",
	]);
});

test("widgetLines adds a tail fold past nine pending rows", () => {
	assert.deepEqual(widgetLines(todosFrom("○".repeat(10)), plain), [
		"● Todos (0/10)",
		"├ ○ 任务1",
		"├ ○ 任务2",
		"├ ○ 任务3",
		"├ ○ 任务4",
		"├ ○ 任务5",
		"├ ○ 任务6",
		"├ ○ 任务7",
		"├ ○ 任务8",
		"├ ○ 任务9",
		"└ … +1 pending · /todos",
	]);
});

test("widgetLines shows out-of-order completions in place inside the window", () => {
	assert.deepEqual(widgetLines(todosFrom("✓✓◐✓○○○"), plain), [
		"● Todos (3/7)",
		"├ ✓ 2 done · /todos",
		"├ ◐ 任务3",
		"├ ✓ 任务4",
		"├ ○ 任务5",
		"├ ○ 任务6",
		"└ ○ 任务7",
	]);
});

test("widgetLines reports mixed states in the tail fold", () => {
	assert.deepEqual(widgetLines(todosFrom(`◐${"○".repeat(13)}✓${"○".repeat(5)}`), plain), [
		"● Todos (1/20)",
		"├ ◐ 任务1",
		"├ ○ 任务2",
		"├ ○ 任务3",
		"├ ○ 任务4",
		"├ ○ 任务5",
		"├ ○ 任务6",
		"├ ○ 任务7",
		"├ ○ 任务8",
		"├ ○ 任务9",
		"└ … +11（10 pending · 1 done） · /todos",
	]);
});

test("widgetLines keeps nine task rows between both folds", () => {
	const lines = widgetLines(todosFrom(`${"✓".repeat(26)}◐${"○".repeat(12)}`), plain);
	assert.equal(lines.length, 12);
	assert.equal(lines[0], "● Todos (26/39)");
	assert.equal(lines[1], "├ ✓ 26 done · /todos");
	assert.equal(lines[2], "├ ◐ 任务27");
	assert.equal(lines[10], "├ ○ 任务35");
	assert.equal(lines[11], "└ … +4 pending · /todos");
});

test("widgetLines folds the whole completed list into one line", () => {
	assert.deepEqual(widgetLines(todosFrom("✓".repeat(29)), plain), [
		"● Todos (29/29)",
		"└ ✓ 29 done · /todos",
	]);
});

test("renderListText uses the same frontier fold for the collapsed tool list", () => {
	assert.deepEqual(renderListText(todosFrom(`${"✓".repeat(26)}◐○○`), plain, false).split("\n"), [
		"29 todo(s):",
		"✓ 26 done",
		"◐ #27 任务27",
		"○ #28 任务28",
		"○ #29 任务29",
	]);
	assert.deepEqual(renderListText(todosFrom("○".repeat(29)), plain, false).split("\n"), [
		"29 todo(s):",
		"○ #1 任务1",
		"○ #2 任务2",
		"○ #3 任务3",
		"○ #4 任务4",
		"○ #5 任务5",
		"… +24 pending",
	]);
});

test("renderListText shows the full list when expanded", () => {
	const lines = renderListText(todosFrom(`${"✓".repeat(26)}◐○○`), plain, true).split("\n");
	assert.equal(lines.length, 30);
	assert.equal(lines[0], "29 todo(s):");
	assert.equal(lines[1], "✓ #1 任务1");
	assert.equal(lines[29], "○ #29 任务29");
	assert.equal(renderListText([], plain, false), "No todos");
});
