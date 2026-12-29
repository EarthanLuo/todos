import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { ExtensionUIContext, WidgetPlacement } from "@earendil-works/pi-coding-agent";

const ROW_LIMIT = 10;
const completedChoices = {
	auto: "Only when all tasks fit",
	show: "Fill spare rows after open tasks",
	hide: "Hide completed rows",
};
const settleChoices = {
	continue: "Remind agent and continue",
	notify: "Notify me only",
	off: "Off",
};

export interface TodoSettings {
	readonly showWidget: boolean;
	readonly maxRows: number;
	readonly placement: WidgetPlacement;
	readonly completed: keyof typeof completedChoices;
	readonly settle: keyof typeof settleChoices;
}

export const DEFAULT_SETTINGS: TodoSettings = {
	showWidget: true,
	maxRows: 4,
	placement: "belowEditor",
	completed: "auto",
	settle: "continue",
};

function isSettings(data: unknown): data is TodoSettings {
	if (!data || typeof data !== "object") return false;
	const s = data as Partial<TodoSettings>;
	return typeof s.showWidget === "boolean"
		&& typeof s.maxRows === "number" && Number.isInteger(s.maxRows) && s.maxRows >= 1 && s.maxRows <= ROW_LIMIT
		&& (s.placement === "aboveEditor" || s.placement === "belowEditor")
		&& typeof s.completed === "string" && Object.hasOwn(completedChoices, s.completed)
		&& typeof s.settle === "string" && Object.hasOwn(settleChoices, s.settle);
}

// Missing means defaults; malformed data can be repaired by an explicit change.
function readSettings(file: string): TodoSettings | undefined {
	try {
		const data: unknown = JSON.parse(readFileSync(file, "utf8"));
		return isSettings(data) ? data : undefined;
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") return DEFAULT_SETTINGS;
		if (error instanceof SyntaxError) return undefined;
		throw error;
	}
}

export function loadSettings(file: string, ui: ExtensionUIContext): TodoSettings {
	try {
		const saved = readSettings(file);
		if (saved) return saved;
		ui.notify(`Invalid todo settings in ${file}. Using defaults.`, "warning");
	} catch {
		ui.notify(`Cannot read ${file}. Using default todo settings.`, "warning");
	}
	return DEFAULT_SETTINGS;
}

function saveSettings(file: string, settings: TodoSettings): void {
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	const temp = `${file}.${randomUUID()}.tmp`;
	try {
		writeFileSync(temp, `${JSON.stringify(settings, null, 2)}\n`, { flag: "wx", mode: 0o600 });
		renameSync(temp, file);
	} catch (error) {
		rmSync(temp, { force: true });
		throw error;
	}
}

async function choose<K extends string>(ui: ExtensionUIContext, title: string, options: Record<K, string>): Promise<K | undefined> {
	const keys = Object.keys(options) as K[];
	const selected = await ui.select(title, keys.map(key => options[key]));
	return keys.find(key => options[key] === selected);
}

export async function editSettings(ui: ExtensionUIContext, file: string, apply: (next: TodoSettings) => void): Promise<void> {
	let current = loadSettings(file, ui);
	apply(current);
	while (true) {
		const choice = await choose(ui, "Todo settings · global", {
			widget: `Show widget: ${current.showWidget ? "On" : "Off"}`,
			rows: `Maximum visible tasks: ${current.maxRows}`,
			position: `Position: ${current.placement === "belowEditor" ? "Below" : "Above"} editor`,
			completed: `Completed tasks: ${completedChoices[current.completed]}`,
			settle: `Unfinished tasks: ${settleChoices[current.settle]}`,
			reset: "Reset to defaults",
			done: "Done",
		});
		let change: Partial<TodoSettings>;
		switch (choice) {
			case "widget":
				change = { showWidget: !current.showWidget };
				break;
			case "rows": {
				const value = await ui.select("Maximum visible tasks", Array.from({ length: ROW_LIMIT }, (_, i) => String(i + 1)));
				if (!value) continue;
				change = { maxRows: Number(value) };
				break;
			}
			case "position":
				change = { placement: current.placement === "belowEditor" ? "aboveEditor" : "belowEditor" };
				break;
			case "completed": {
				const completed = await choose(ui, "Completed tasks in widget", completedChoices);
				if (!completed) continue;
				change = { completed };
				break;
			}
			case "settle": {
				const settle = await choose(ui, "When the agent finishes with open tasks", settleChoices);
				if (!settle) continue;
				change = { settle };
				break;
			}
			case "reset":
				if (!await ui.confirm("Reset global todo settings?", "Restore defaults for all sessions. Tasks will not change.")) continue;
				change = DEFAULT_SETTINGS;
				break;
			default:
				return;
		}
		try {
			// Another Pi window may have changed a different setting while this menu was open.
			const saved = readSettings(file);
			const next = { ...(saved ?? DEFAULT_SETTINGS), ...change };
			if (!saved || (Object.keys(change) as (keyof TodoSettings)[]).some(key => next[key] !== saved[key])) {
				saveSettings(file, next);
			}
			current = next;
		} catch (error) {
			ui.notify(`Could not save todo settings: ${String(error)}`, "error");
			continue;
		}
		apply(current);
	}
}
