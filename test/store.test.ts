import assert from "node:assert/strict";
import { test } from "node:test";
import { isChildProcess, isMainAgentContext } from "../src/guard.ts";
import { applyAction, emptyState, normalizeTodo, reconstructState, settleReminder } from "../src/store.ts";

test("add, start, update and clear keep one in-progress item", () => {
	let state = emptyState();
	let result = applyAction(state, { action: "add", text: "inspect\n code", activeForm: "inspecting" });
	assert.equal(result.ok, true);
	state = result.state;
	assert.equal(state.todos[0]!.text, "inspect code");
	assert.equal(state.todos[0]!.id, 1);
	result = applyAction(state, { action: "add", text: "write tests" });
	state = result.state;
	assert.equal(state.nextId, 3);
	result = applyAction(state, { action: "start", id: 1 });
	state = result.state;
	assert.equal(state.todos[0]!.status, "in_progress");
	result = applyAction(state, { action: "start", id: 2 });
	state = result.state;
	assert.equal(state.todos[0]!.status, "pending");
	assert.equal(state.todos[1]!.status, "in_progress");
	result = applyAction(state, { action: "update", id: 1, status: "completed" });
	state = result.state;
	assert.equal(state.todos[0]!.status, "completed");
	result = applyAction(state, { action: "toggle", id: 2 });
	state = result.state;
	assert.equal(state.todos[1]!.status, "completed");
	result = applyAction(state, { action: "clear" });
	assert.equal(result.ok, true);
	assert.deepEqual(result.state, { todos: [], nextId: 1 });
});

test("invalid actions fail closed without mutating input state", () => {
	const state = applyAction(emptyState(), { action: "add", text: "one" }).state;
	const missingText = applyAction(state, { action: "add" });
	assert.equal(missingText.ok, false);
	assert.equal(missingText.state, state);
	const missingId = applyAction(state, { action: "start" });
	assert.equal(missingId.ok, false);
	const unknown = applyAction(state, { action: "update", id: 99, status: "completed" });
	assert.equal(unknown.ok, false);
	assert.match(unknown.message, /not found/);
	const badUpdate = applyAction(state, { action: "update", id: 1 });
	assert.equal(badUpdate.ok, false);
	const tooLong = applyAction(state, { action: "add", text: "x".repeat(501) });
	assert.equal(tooLong.ok, false);
	assert.match(tooLong.message, /exceeds 500/);
});

test("normalizes legacy done records and reconstructs latest branch snapshot", () => {
	const legacy = normalizeTodo({ id: 1, text: "old\titem\n", status: undefined, done: true });
	assert.deepEqual(legacy, { id: 1, text: "old item", status: "completed" });
	const state = applyAction(emptyState(), { action: "add", text: "one" }).state;
	const entries = [
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "add", todos: [{ id: 1, text: "one", done: true }], nextId: 2 } } },
		{ type: "message", message: { role: "assistant" } },
		{ type: "message", message: { role: "toolResult", toolName: "other", details: { todos: [] } } },
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "add", todos: state.todos, nextId: state.nextId } } },
	];
	const reconstructed = reconstructState(entries);
	assert.deepEqual(reconstructed, state);
});

test("failed and malformed history entries do not corrupt reconstruction", () => {
	const entries = [
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "add", todos: [{ id: 2, text: "ok", status: "done" }, { id: "bad", text: "skip" }], nextId: 4 } } },
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "add", todos: "not-an-array", nextId: 9 } } },
	];
	const state = reconstructState(entries);
	assert.deepEqual(state.todos, [{ id: 2, text: "ok", status: "completed" }]);
	assert.equal(state.nextId, 4);
});

test("settle reminder lists open items and disappears when all are completed", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "finished task" }).state;
	state = applyAction(state, { action: "add", text: "n/a item" }).state;
	state = applyAction(state, { action: "add", text: "running task" }).state;
	state = applyAction(state, { action: "update", id: 1, status: "completed" }).state;
	state = applyAction(state, { action: "start", id: 3 }).state;

	const reminder = settleReminder(state.todos);
	assert.ok(reminder);
	assert.match(reminder.text, /Todo check: 2 items are still open\./);
	assert.match(reminder.text, /#2 \[pending\] n\/a item/);
	assert.match(reminder.text, /#3 \[in_progress\] running task/);
	assert.doesNotMatch(reminder.text, /finished task/);
	assert.match(reminder.signature, /2:pending:n\/a item/);

	state = applyAction(state, { action: "update", id: 2, status: "completed" }).state;
	const changed = settleReminder(state.todos);
	assert.ok(changed);
	assert.notEqual(changed.signature, reminder.signature);
	assert.match(changed.text, /1 item is still open\./);

	state = applyAction(state, { action: "update", id: 3, status: "completed" }).state;
	assert.equal(settleReminder(state.todos), undefined);
	assert.equal(settleReminder([]), undefined);
});

test("advance atomically completes one todo and starts another", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "one" }).state;
	state = applyAction(state, { action: "add", text: "two" }).state;
	state = applyAction(state, { action: "add", text: "three" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	const before = { todos: state.todos.map((todo) => ({ ...todo })), nextId: state.nextId };
	const result = applyAction(state, { action: "advance", complete: 1, start: 2, activeForm: "running two" });
	assert.equal(result.ok, true);
	assert.deepEqual(result.state.todos.map((todo) => [todo.id, todo.status]), [
		[1, "completed"],
		[2, "in_progress"],
		[3, "pending"],
	]);
	assert.equal(result.state.todos[1]!.activeForm, "running two");
	assert.equal(result.state.nextId, 4);
	assert.deepEqual(state, before);

	const switched = applyAction(result.state, { action: "start", id: 3 });
	assert.equal(switched.ok, true);
	assert.equal(switched.state.todos[1]!.status, "pending");
	assert.equal(switched.state.todos[2]!.status, "in_progress");
	assert.equal(result.state.todos[1]!.status, "in_progress");
});

test("advance rejects invalid targets and leaves state unchanged", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "one" }).state;
	state = applyAction(state, { action: "add", text: "two" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	const before = { todos: state.todos.map((todo) => ({ ...todo })), nextId: state.nextId };
	const cases: Array<{ params: Record<string, unknown>; pattern: RegExp }> = [
		{ params: { action: "advance", start: 2 }, pattern: /complete/ },
		{ params: { action: "advance", complete: 1 }, pattern: /start/ },
		{ params: { action: "advance", complete: 1, start: 1 }, pattern: /different todos.*same todo/ },
		{ params: { action: "advance", complete: 99, start: 2 }, pattern: /not found/ },
		{ params: { action: "advance", complete: 1, start: 99 }, pattern: /not found/ },
		{ params: { action: "advance", complete: 1.5, start: 2 }, pattern: /invalid complete id/ },
		{ params: { action: "advance", complete: 1, start: "2" }, pattern: /invalid start id/ },
		{ params: { action: "advance", complete: 1, start: 2, activeForm: 42 }, pattern: /activeForm/ },
	];
	for (const { params, pattern } of cases) {
		const result = applyAction(state, params as never);
		assert.equal(result.ok, false, JSON.stringify(params));
		assert.match(result.message, pattern);
		assert.equal(result.state, state);
		assert.deepEqual(result.state, before);
	}
});

test("update_many applies all status changes atomically and keeps one in-progress item", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "one" }).state;
	state = applyAction(state, { action: "add", text: "two" }).state;
	state = applyAction(state, { action: "add", text: "three" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	const before = { todos: state.todos.map((todo) => ({ ...todo })), nextId: state.nextId };
	const result = applyAction(state, {
		action: "update_many",
		updates: [
			{ id: 1, status: "completed" },
			{ id: 2, status: "done" },
			{ id: 3, status: "in_progress", activeForm: "running three" },
		],
	});
	assert.equal(result.ok, true);
	assert.deepEqual(result.state.todos.map((todo) => [todo.id, todo.status]), [
		[1, "completed"],
		[2, "completed"],
		[3, "in_progress"],
	]);
	assert.equal(result.state.todos[2]!.activeForm, "running three");
	assert.equal(result.state.nextId, 4);
	assert.deepEqual(state, before);

	const demoted = applyAction(state, { action: "update_many", updates: [{ id: 2, status: "in_progress" }] });
	assert.equal(demoted.ok, true);
	assert.equal(demoted.state.todos[0]!.status, "pending");
	assert.equal(demoted.state.todos[1]!.status, "in_progress");
	assert.equal(state.todos[0]!.status, "in_progress");
});

test("update_many fails closed on invalid, duplicate or conflicting updates", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "one" }).state;
	state = applyAction(state, { action: "add", text: "two" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	const before = { todos: state.todos.map((todo) => ({ ...todo })), nextId: state.nextId };
	const cases: Array<{ params: Record<string, unknown>; pattern: RegExp }> = [
		{ params: { action: "update_many" }, pattern: /updates array required/ },
		{ params: { action: "update_many", updates: [] }, pattern: /updates array required/ },
		{ params: { action: "update_many", updates: "bad" }, pattern: /updates array required/ },
		{ params: { action: "update_many", updates: [null] }, pattern: /must be an object/ },
		{ params: { action: "update_many", updates: [{ id: 1, status: "completed" }, { id: 1, status: "pending" }] }, pattern: /duplicate/ },
		{ params: { action: "update_many", updates: [{ id: 1, status: "completed" }, { id: 99, status: "completed" }] }, pattern: /not found/ },
		{ params: { action: "update_many", updates: [{ id: 1.5, status: "completed" }] }, pattern: /invalid todo id/ },
		{ params: { action: "update_many", updates: [{ id: "2", status: "completed" }] }, pattern: /invalid todo id/ },
		{ params: { action: "update_many", updates: [{ id: 1, status: "blocked" }] }, pattern: /unknown status/ },
		{ params: { action: "update_many", updates: [{ id: 1, status: "in_progress" }, { id: 2, status: "in_progress" }] }, pattern: /multiple in_progress/ },
		{ params: { action: "update_many", updates: [{ id: 1, status: "completed", activeForm: 7 }] }, pattern: /activeForm/ },
	];
	for (const { params, pattern } of cases) {
		const result = applyAction(state, params as never);
		assert.equal(result.ok, false, JSON.stringify(params));
		assert.match(result.message, pattern);
		assert.equal(result.state, state);
		assert.deepEqual(result.state, before);
	}
	assert.equal(state.todos.length, 2);
	assert.equal(applyAction(state, { action: "list" }).message.includes("#2"), true);
});

test("legacy snapshots and new atomic actions reconstruct cleanly", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "one" }).state;
	state = applyAction(state, { action: "add", text: "two" }).state;
	state = applyAction(state, { action: "add", text: "three" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	state = applyAction(state, { action: "advance", complete: 1, start: 2 }).state;
	state = applyAction(state, {
		action: "update_many",
		updates: [{ id: 2, status: "completed" }, { id: 3, status: "in_progress" }],
	}).state;
	const entries = [
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "add", todos: [{ id: 1, text: "one", done: true }], nextId: 2 } } },
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "advance", todos: state.todos, nextId: state.nextId } } },
		{ type: "message", message: { role: "toolResult", toolName: "todo", details: { action: "update_many", todos: state.todos, nextId: state.nextId, error: "ignored" } } },
	];
	const reconstructed = reconstructState(entries);
	assert.deepEqual(reconstructed, state);
	assert.equal(reconstructed.todos.length, 3);
	assert.equal(reconstructed.todos[0]!.status, "completed");
	assert.equal(reconstructed.todos[1]!.status, "completed");
	assert.equal(reconstructed.todos[2]!.status, "in_progress");
});

test("settle reminder follows advance and update_many results", () => {
	let state = emptyState();
	state = applyAction(state, { action: "add", text: "first" }).state;
	state = applyAction(state, { action: "add", text: "second" }).state;
	state = applyAction(state, { action: "start", id: 1 }).state;
	state = applyAction(state, { action: "advance", complete: 1, start: 2 }).state;
	const reminder = settleReminder(state.todos);
	assert.ok(reminder);
	assert.match(reminder.text, /1 item is still open\./);
	assert.match(reminder.text, /#2 \[in_progress\] second/);
	assert.doesNotMatch(reminder.text, /first/);

	state = applyAction(state, { action: "update_many", updates: [{ id: 2, status: "completed" }] }).state;
	assert.equal(settleReminder(state.todos), undefined);
});

test("guard admits only visible main sessions and blocks child processes", () => {
	assert.equal(isMainAgentContext({ hasUI: true, mode: "tui" }), true);
	assert.equal(isMainAgentContext({ hasUI: true, mode: "rpc" }), true);
	assert.equal(isMainAgentContext({ hasUI: false, mode: "tui" }), false);
	assert.equal(isMainAgentContext({ hasUI: true, mode: "print" }), false);
	assert.equal(isMainAgentContext({ hasUI: false, mode: "print" }), false);
	assert.equal(isChildProcess({ PI_SUBAGENT_CHILD: "1" }), true);
	assert.equal(isChildProcess({}), false);
});
