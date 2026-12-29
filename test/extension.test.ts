import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { test } from "node:test";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { DEFAULT_SETTINGS, SETTINGS_ENTRY } from "../src/settings.ts";
import type { TodoListComponent, TodoWidget } from "../src/ui.ts";

registerHooks({
	resolve(specifier, context, next) {
		if (specifier === "@earendil-works/pi-tui" || specifier === "typebox") {
			const file = specifier === "typebox" ? "typebox-stub.ts" : "pi-tui-stub.ts";
			return { url: new URL(file, import.meta.url).href, shortCircuit: true };
		}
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
	h.ctx.mode = "rpc";
	await h.menu();
	assert.match(h.notifications[0]!, /main interactive session/);
});

test("settings refresh the widget, restore per branch and never change the full list", async () => {
	const h = harness();
	await h.emit("session_start");
	assert.equal(h.widget()?.placement, "belowEditor");
	assert.equal(h.widget()?.lines.length, 3);
	await h.menu("Settings", "Position", "Maximum visible tasks", "1", "Done");
	assert.equal(h.widget()?.placement, "aboveEditor");
	assert.deepEqual(h.widget()?.lines, [" ● Todos (1/2) · +1 more · /todos", " └ ○ open"]);
	const saved = h.branch.at(-1);
	assert.deepEqual(saved, { type: "custom", customType: SETTINGS_ENTRY, data: { ...DEFAULT_SETTINGS, maxRows: 1, placement: "aboveEditor" } });
	await h.menu("Settings", "Show widget", "Done");
	assert.equal(h.widget(), undefined);
	await h.emit("session_compact");
	assert.equal(h.widget(), undefined);
	await h.menu("View tasks");
	assert.match(h.screens[0]!.join("\n"), /#1 finished.*#2 open/s);
	h.branch.splice(1);
	await h.emit("session_tree");
	assert.equal(h.widget()?.placement, "belowEditor");
	h.branch.push(saved, { type: "custom", customType: SETTINGS_ENTRY, data: { ...DEFAULT_SETTINGS, maxRows: 0 } });
	await h.emit("session_start");
	assert.equal(h.widget()?.placement, "aboveEditor");
	await h.menu("Settings", "Reset to defaults", true, "Done");
	assert.equal(h.widget()?.lines.length, 3);
	assert.deepEqual(h.branch.at(-1), { type: "custom", customType: SETTINGS_ENTRY, data: DEFAULT_SETTINGS });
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
	assert.equal(h.branch.length, 3);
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
	await h.emit("session_start");
	await h.emit("input");
	assert.equal(await settle(), undefined);
	assert.equal(h.notifications.length, 1);
	await h.menu("Settings", "Reset to defaults", true, "Done");
	assert.equal((await settle()).continue, true);
});
