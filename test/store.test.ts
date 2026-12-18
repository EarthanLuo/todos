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

test("guard admits only visible main sessions and blocks child processes", () => {
	assert.equal(isMainAgentContext({ hasUI: true, mode: "tui" }), true);
	assert.equal(isMainAgentContext({ hasUI: true, mode: "rpc" }), true);
	assert.equal(isMainAgentContext({ hasUI: false, mode: "tui" }), false);
	assert.equal(isMainAgentContext({ hasUI: true, mode: "print" }), false);
	assert.equal(isMainAgentContext({ hasUI: false, mode: "print" }), false);
	assert.equal(isChildProcess({ PI_SUBAGENT_CHILD: "1" }), true);
	assert.equal(isChildProcess({}), false);
});
