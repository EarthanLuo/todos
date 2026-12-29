import { join } from "node:path";
import { Type } from "typebox";
import { getAgentDir, type ExtensionAPI, type ExtensionContext } from "@earendil-works/pi-coding-agent";
import { Text } from "@earendil-works/pi-tui";
import { isChildProcess, isMainAgentContext } from "./src/guard.ts";
import { DEFAULT_SETTINGS, editSettings, loadSettings } from "./src/settings.ts";
import { applyAction, emptyState, normalizeTodo, reconstructState, settleReminder } from "./src/store.ts";
import type { Todo, TodoActionName, TodoDetails, TodoParams, TodoState } from "./src/types.ts";
import { formatTodoBody, statusGlyph, TodoListComponent, TodoWidget, type TodoTheme } from "./src/ui.ts";

const WIDGET_KEY = "todo-widget";

const TodoParamsSchema = Type.Object({
	action: Type.String({
		enum: ["list", "add", "start", "update", "advance", "update_many", "toggle", "clear"],
		description: "list, add, start, update, advance, update_many, toggle or clear",
	}),
	text: Type.Optional(Type.String({ description: "Todo text (for add)" })),
	id: Type.Optional(Type.Number({ description: "Todo ID (for start/update/toggle)" })),
	status: Type.Optional(Type.String({
		enum: ["pending", "in_progress", "completed", "done"],
		description: "New status (for update). 'done' is accepted as 'completed'.",
	})),
	activeForm: Type.Optional(Type.String({ description: "Short present-continuous label shown while in progress" })),
	complete: Type.Optional(Type.Number({ description: "Todo ID to complete (for advance)" })),
	start: Type.Optional(Type.Number({ description: "Todo ID to start as in_progress (for advance)" })),
	updates: Type.Optional(Type.Array(
		Type.Object({
			id: Type.Number({ description: "Todo ID" }),
			status: Type.String({
				enum: ["pending", "in_progress", "completed", "done"],
				description: "New status. 'done' is accepted as 'completed'.",
			}),
			activeForm: Type.Optional(Type.String({ description: "Short present-continuous label shown while in progress" })),
		}, { additionalProperties: false }),
		{ description: "Batch of updates (for update_many): [{ id, status, activeForm? }, ...]" },
	)),
}, { additionalProperties: false });

function trimForDisplay(text: string, max: number): string {
	const normalized = text.replace(/\s+/g, " ").trim();
	return normalized.length <= max ? normalized : `${normalized.slice(0, max - 1)}…`;
}

function renderListText(todos: readonly Todo[], theme: TodoTheme, expanded: boolean): string {
	if (todos.length === 0) return theme.fg("dim", "No todos");
	let text = theme.fg("muted", `${todos.length} todo(s):`);
	const display = expanded ? todos : todos.slice(0, 5);
	for (const todo of display) {
		text += `\n${statusGlyph(todo, theme)} ${theme.fg("accent", `#${todo.id}`)} ${formatTodoBody(todo, theme)}`;
	}
	if (!expanded && todos.length > 5) text += `\n${theme.fg("dim", `... ${todos.length - 5} more`)}`;
	return text;
}

function detailsFor(action: TodoActionName, result: ReturnType<typeof applyAction>): TodoDetails {
	return {
		action,
		todos: result.state.todos.map((todo) => ({ ...todo })),
		nextId: result.state.nextId,
		...(result.error ? { error: result.error } : {}),
	};
}

export default function registerTodoExtension(pi: ExtensionAPI): void {
	// Subagent/runner processes must not expose or write the todo UI.
	if (isChildProcess()) return;
	const settingsFile = join(getAgentDir(), "todos-settings.json");
	let state: TodoState = emptyState();
	let settings = DEFAULT_SETTINGS;
	let lastTuiContext: ExtensionContext | undefined;
	let lastSettleReminderSignature: string | undefined;
	const stateListeners = new Set<() => void>();

	const subscribe = (listener: () => void): (() => void) => {
		stateListeners.add(listener);
		return () => stateListeners.delete(listener);
	};

	const tuiContext = (ctx: ExtensionContext | undefined): ExtensionContext | undefined => {
		if (ctx?.mode === "tui" && ctx.hasUI) {
			lastTuiContext = ctx;
			return ctx;
		}
		return lastTuiContext;
	};

	const syncWidget = (ctx: ExtensionContext | undefined): void => {
		const ui = tuiContext(ctx);
		if (!ui) return;
		if (!settings.showWidget || state.todos.length === 0) {
			ui.ui.setWidget(WIDGET_KEY, undefined);
			return;
		}
		const snapshot = state.todos.map((todo) => ({ ...todo }));
		const options = settings;
		ui.ui.setWidget(WIDGET_KEY, (_tui, theme) => new TodoWidget(snapshot, theme as unknown as TodoTheme, options), {
			placement: options.placement,
		});
	};

	const setState = (next: TodoState, ctx?: ExtensionContext): void => {
		state = next;
		syncWidget(ctx);
		for (const listener of stateListeners) listener();
	};

	const reconstruct = (ctx: ExtensionContext): void => {
		if (!isMainAgentContext(ctx)) return;
		settings = loadSettings(settingsFile, ctx.ui);
		lastSettleReminderSignature = undefined;
		setState(reconstructState(ctx.sessionManager.getBranch()), ctx);
	};

	pi.on("session_start", async (_event, ctx) => reconstruct(ctx));
	pi.on("session_tree", async (_event, ctx) => reconstruct(ctx));
	pi.on("session_compact", async (_event, ctx) => reconstruct(ctx));
	pi.on("input", async () => {
		lastSettleReminderSignature = undefined;
	});

	pi.on("agent_before_settle", async (event, ctx) => {
		if (!isMainAgentContext(ctx) || settings.settle === "off") return;
		const reminder = settleReminder(state.todos);
		if (!reminder) {
			lastSettleReminderSignature = undefined;
			return;
		}
		if (reminder.signature === lastSettleReminderSignature) return;
		lastSettleReminderSignature = reminder.signature;
		if (settings.settle === "notify") {
			const hint = ctx.mode === "tui" ? " Open /todos to review them." : "";
			ctx.ui.notify(`You have unfinished todos.${hint}`, "info");
			return;
		}
		return {
			entries: [
				...event.entries,
				{
					type: "custom_message" as const,
					customType: "todo-settle-reminder",
					content: reminder.text,
					display: false,
				},
			],
			continue: true,
		};
	});

	pi.registerTool({
		name: "todo",
		label: "Todo",
		description:
			"Manage a session todo list. Actions: list, add (text, optional activeForm), start (id, optional activeForm), update (id, status: pending|in_progress|completed, optional activeForm), advance (complete id, start id, optional activeForm: atomically completes one todo and starts another), update_many (updates: [{ id, status, optional activeForm }, ...]: atomically updates several todos), toggle (id), clear",
		promptSnippet: "Manage a session todo list for planning and tracking tasks",
		promptGuidelines: [
			"Use the todo tool to break multi-step work into tasks. Keep the list current while you work: mark the current task in_progress before starting it (start or update), and mark each item completed immediately after it is done (update with status completed, toggle, or advance when starting the next task). Use advance to atomically complete the current task and start the next one, and update_many to apply several status changes in one call without leaving a mixed intermediate state. Items that do not apply still count as finished work; mark them completed. Before sending your final reply, verify every item matches reality and none is left pending or in_progress unless you are intentionally handing it back to the user.",
		],
		executionMode: "sequential",
		parameters: TodoParamsSchema,

		async execute(_toolCallId, rawParams, _signal, _onUpdate, ctx) {
			const params = rawParams as TodoParams;
			if (!isMainAgentContext(ctx)) {
				return {
					content: [{ type: "text", text: "Error: todo is available only to the main agent, not child or subagent sessions." }],
					details: { action: params.action, todos: [], nextId: 1, error: "main agent only" },
					isError: true,
				};
			}
			const result = applyAction(state, params);
			setState(result.state, ctx);
			return {
				content: [{ type: "text", text: result.message }],
				details: detailsFor(params.action, result),
				...(result.ok ? {} : { isError: true }),
			};
		},

		renderCall(args, theme) {
			let text = theme.fg("toolTitle", theme.bold("todo ")) + theme.fg("muted", String(args.action ?? ""));
			if (args.text) text += ` ${theme.fg("dim", `"${trimForDisplay(String(args.text), 60)}"`)}`;
			if (args.complete !== undefined) text += ` ${theme.fg("accent", `#${args.complete}`)}`;
			if (args.start !== undefined) {
				text += ` ${theme.fg("dim", "→")} ${theme.fg("accent", `#${args.start}`)}`;
			}
			if (Array.isArray(args.updates)) {
				const summary = args.updates.map((update) => `#${update?.id ?? "?"} ${update?.status ?? "?"}`).join(", ");
				if (summary) text += ` ${theme.fg("dim", trimForDisplay(summary, 60))}`;
			}
			if (args.id !== undefined) text += ` ${theme.fg("accent", `#${args.id}`)}`;
			return new Text(text, 0, 0);
		},

		renderResult(result, { expanded }, theme) {
			const details = result.details as TodoDetails | undefined;
			if (!details) {
				const first = result.content[0];
				return new Text(first?.type === "text" ? first.text : "", 0, 0);
			}
			if (details.error) return new Text(theme.fg("error", `Error: ${details.error}`), 0, 0);
			const todos = details.todos.map(normalizeTodo).filter((todo): todo is Todo => todo !== null);
			const first = result.content[0];
			const message = first?.type === "text" ? first.text : "";
			const t = theme as unknown as TodoTheme;
			switch (details.action) {
				case "list":
					return new Text(renderListText(todos, t, expanded), 0, 0);
				case "add": {
					const added = todos[todos.length - 1];
					return new Text(
						theme.fg("success", "✓ Added ") + (added ? `${theme.fg("accent", `#${added.id}`)} ${theme.fg("muted", added.text)}` : ""),
						0,
						0,
					);
				}
				case "clear":
					return new Text(theme.fg("success", "✓ ") + theme.fg("muted", "Cleared all todos"), 0, 0);
				case "start":
				case "update":
				case "advance":
					return new Text(theme.fg("warning", "◐ ") + theme.fg("muted", message), 0, 0);
				case "update_many":
				case "toggle":
					return new Text(theme.fg("success", "✓ ") + theme.fg("muted", message), 0, 0);
				default:
					return new Text(theme.fg("error", message), 0, 0);
			}
		},
	});

	pi.registerCommand("todos", {
		description: "View tasks on this branch or change global todo settings",
		handler: async (_args, ctx) => {
			if (!isMainAgentContext(ctx) || ctx.mode !== "tui") {
				ctx.ui.notify("/todos is available only in the main interactive session", "error");
				return;
			}
			const choice = await ctx.ui.select("Todos", ["View tasks", "Settings"]);
			if (choice === "Settings") {
				await editSettings(ctx.ui, settingsFile, (next) => {
					if (settings.settle !== next.settle) lastSettleReminderSignature = undefined;
					settings = next;
					syncWidget(ctx);
				});
				return;
			}
			if (choice !== "View tasks") return;
			await ctx.ui.custom<void>((tui, theme, _kb, done) => new TodoListComponent(
				() => state.todos.map((todo) => ({ ...todo })),
				theme as unknown as TodoTheme,
				() => done(),
				subscribe,
				() => tui.requestRender(),
			));
		},
	});
}
