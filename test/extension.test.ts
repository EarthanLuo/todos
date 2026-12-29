import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DEFAULT_SETTINGS } from "../src/settings.ts";
import { getAgentDir } from "./pi-agent-stub.ts";
import type { TodoListComponent, TodoWidget } from "../src/ui.ts";

registerHooks({
	resolve(specifier, context, next) {
		const stubs: Record<string, string> = {
			"@earendil-works/pi-coding-agent": "pi-agent-stub.ts",
			"@earendil-works/pi-tui": "pi-tui-stub.ts",
			typebox: "typebox-stub.ts",
		};
		const file = stubs[specifier];
		if (file) return { url: new URL(file, import.meta.url).href, shortCircuit: true };
		return next(specifier, context);
	},
});

const { default: register } = await import("../index.ts");
const theme = { fg: (_color: string, text: string) => text, strikethrough: (text: string) => text };
const tasks = {
	type: "message",
	message: { role: "toolResult", toolName: "todo", details: {
		todos: [{ id: 1, text: "finished", done: true }, { id: 2, text: "open", status: "pending" }], nextId: 3,
	} },
};

const settingsFile = () => join(getAgentDir(), "todos-settings.json");
const savedSettings = () => JSON.parse(readFileSync(settingsFile(), "utf8"));

function harness() {
	const branch: unknown[] = [tasks];
	const notifications: string[] = [];
	const events = new Map();
	const commands = new Map();
	const widgets = new Map<string, { placement: string; lines: string[] }>();
	const screens: string[][] = [];
	const script: (string | boolean | undefined)[] = [];
	const ctx = {
		mode: "tui", hasUI: true,
		sessionManager: { getBranch: () => branch },
		ui: {
			select(title: string, options: string[]) {
				assert.ok(script.length, `Unexpected dialog: ${title}`);
				const reply = script.shift();
				if (reply === undefined) return;
				const option = options.find(o => o === reply || o.startsWith(`${reply}:`));
				assert.ok(option, `${reply} missing from ${options}`);
				return option;
			},
			confirm() { return script.shift() === true; },
			notify(message: string) { notifications.push(message); },
			setWidget(key: string, create?: (tui: object, palette: typeof theme) => TodoWidget, options?: { placement: string }) {
				if (!create) return widgets.delete(key);
				assert.ok(options);
				widgets.set(key, { placement: options.placement, lines: create({}, theme).render(100) });
			},
			custom(create: (tui: object, palette: typeof theme, kb: object, done: () => void) => TodoListComponent) {
				const component = create({}, theme, {}, () => {});
				screens.push(component.render(100));
				component.dispose();
			},
		},
	};
	const api: Pick<ExtensionAPI, "registerCommand" | "registerTool" | "on" | "appendEntry"> = {
		registerCommand: (name, command) => commands.set(name, command),
		registerTool() {},
		on(name, handler) {
			events.set(name, handler);
			return () => events.delete(name);
		},
		appendEntry: (customType, data) => branch.push({ type: "custom", customType, data }),
	};
	register(api as ExtensionAPI);
	assert.deepEqual([...commands.keys()], ["todos"]);
	const emit = (name: string) => events.get(name)({ entries: [] }, ctx);
	const menu = async (...choices: typeof script) => {
		script.push(...choices);
		await commands.get("todos").handler("ignored arguments", ctx);
		assert.equal(script.length, 0);
	};
	return { branch, ctx, notifications, screens, emit, menu, widget: () => widgets.get("todo-widget") };
}

test("/todos always asks first, even with arguments; cancellation and viewing do not write", async () => {
	const h = harness();
	await h.emit("session_start");
	await h.menu(undefined);
	assert.equal(h.screens.length, 0);
	await h.menu("Settings", "Maximum visible tasks", undefined, "Unfinished tasks", undefined, "Reset to defaults", false, undefined);
	await h.menu("Settings", "Maximum visible tasks", "4", "Reset to defaults", true, "Done");
	await h.menu("View tasks");
	assert.match(h.screens[0]!.join("\n"), /#1 finished.*#2 open/s);
	assert.deepEqual(h.branch, [tasks]);
	assert.equal(existsSync(settingsFile()), false);
	h.ctx.mode = "rpc";
	await h.menu();
	assert.match(h.notifications[0]!, /main interactive session/);
});

test("global settings survive fresh sessions and branch changes without carrying tasks or importing legacy preferences", async () => {
	const h = harness();
	const legacy = { type: "custom", customType: "todos-settings", data: { ...DEFAULT_SETTINGS, showWidget: false } };
	h.branch.push(legacy);
	await h.emit("session_start");
	assert.equal(existsSync(settingsFile()), false);
	assert.equal(h.widget()?.placement, "belowEditor");
	assert.equal(h.widget()?.lines.length, 3);
	await h.menu("Settings", "Position", "Maximum visible tasks", "1", "Done");
	assert.equal(h.widget()?.placement, "aboveEditor");
	assert.deepEqual(h.widget()?.lines, [" ● Todos (1/2) · +1 more · /todos", " └ ○ open"]);
	assert.deepEqual(savedSettings(), { ...DEFAULT_SETTINGS, maxRows: 1, placement: "aboveEditor" });
	assert.deepEqual(h.branch, [tasks, legacy]);

	const fresh = harness();
	fresh.branch.length = 0;
	await fresh.emit("session_start");
	assert.equal(fresh.widget(), undefined);
	await fresh.menu("View tasks");
	assert.doesNotMatch(fresh.screens[0]!.join("\n"), /finished|#2 open/);
	fresh.branch.push(tasks, legacy);
	await fresh.emit("session_tree");
	assert.deepEqual(fresh.widget(), h.widget());
	await fresh.menu("Settings", "Show widget", undefined);
	assert.equal(fresh.widget(), undefined);
	await fresh.emit("session_compact");
	assert.equal(fresh.widget(), undefined);
	await fresh.menu("View tasks");
	assert.match(fresh.screens[1]!.join("\n"), /#1 finished.*#2 open/s);

	await h.emit("session_start");
	assert.equal(h.widget(), undefined);
	await h.menu("Settings", "Reset to defaults", true, "Done");
	assert.equal(h.widget()?.lines.length, 3);
	assert.deepEqual(savedSettings(), DEFAULT_SETTINGS);
	assert.deepEqual(h.branch, [tasks, legacy]);
	await fresh.emit("session_start");
	assert.equal(fresh.widget()?.placement, "belowEditor");
	assert.deepEqual(readdirSync(getAgentDir()), ["todos-settings.json"]);
});

test("a change preserves other preferences saved while the menu was open", async () => {
	const h = harness();
	await h.emit("session_start");
	const select = h.ctx.ui.select;
	h.ctx.ui.select = (title, options) => {
		if (title === "Maximum visible tasks") {
			writeFileSync(settingsFile(), JSON.stringify({ ...DEFAULT_SETTINGS, placement: "aboveEditor" }));
		}
		return select(title, options);
	};
	await h.menu("Settings", "Maximum visible tasks", "1", "Done");
	assert.deepEqual(savedSettings(), { ...DEFAULT_SETTINGS, placement: "aboveEditor", maxRows: 1 });
	assert.equal(h.widget()?.placement, "aboveEditor");
});

test("invalid settings warn and use defaults without overwriting the file until confirmed reset", async () => {
	for (const invalid of ["{", JSON.stringify({ ...DEFAULT_SETTINGS, maxRows: 0 })]) {
		writeFileSync(settingsFile(), invalid);
		const h = harness();
		await h.emit("session_start");
		assert.match(h.notifications[0]!, /Invalid todo settings/);
		assert.equal(h.widget()?.lines.length, 3);
		await h.menu("Settings", "Reset to defaults", false, "Done");
		assert.equal(readFileSync(settingsFile(), "utf8"), invalid);
		await h.menu("Settings", "Reset to defaults", true, "Done");
		assert.deepEqual(savedSettings(), DEFAULT_SETTINGS);
	}
});

test("a storage error reports failure and does not apply the unsaved change", async () => {
	mkdirSync(settingsFile());
	const h = harness();
	await h.emit("session_start");
	await h.menu("Settings", "Show widget", "Done");
	assert.match(h.notifications.at(-1)!, /Could not save todo settings/);
	assert.equal(h.widget()?.lines.length, 3);
	assert.deepEqual(h.branch, [tasks]);
});

test("changing completed rows leaves the reminder state and all tasks intact", async () => {
	const h = harness();
	await h.emit("session_start");
	assert.equal((await h.emit("agent_before_settle")).continue, true);
	await h.menu("Settings", "Completed tasks", "Hide completed rows", "Done");
	assert.deepEqual(h.widget()?.lines, [" ● Todos (1/2) · +1 more · /todos", " └ ○ open"]);
	assert.equal(await h.emit("agent_before_settle"), undefined);
	await h.menu("Settings", "Completed tasks", "Fill spare rows after open tasks", "Done");
	assert.equal(h.widget()?.lines.length, 3);
	assert.deepEqual(h.branch, [tasks]);
	assert.equal(savedSettings().completed, "show");
});

test("reminders can notify without injecting context, stay silent, or request a deduplicated continuation", async () => {
	const h = harness();
	const settle = () => h.emit("agent_before_settle");
	await h.emit("session_start");
	const result = await settle();
	assert.equal(result.continue, true);
	assert.equal(result.entries[0].display, false);
	assert.equal(await settle(), undefined);
	await h.menu("Settings", "Unfinished tasks", "Notify me only", "Done");
	assert.equal(await settle(), undefined);
	assert.equal(await settle(), undefined);
	assert.equal(h.notifications.length, 1);
	await h.menu("Settings", "Unfinished tasks", "Off", "Done");
	const fresh = harness();
	await fresh.emit("session_start");
	assert.equal(await fresh.emit("agent_before_settle"), undefined);
	assert.deepEqual(fresh.notifications, []);
	await h.emit("session_start");
	await h.emit("input");
	assert.equal(await settle(), undefined);
	assert.equal(h.notifications.length, 1);
	await h.menu("Settings", "Reset to defaults", true, "Done");
	assert.equal((await settle()).continue, true);
});
