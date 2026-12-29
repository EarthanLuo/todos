import type { ExtensionUIContext, SessionEntry, WidgetPlacement } from "@earendil-works/pi-coding-agent";

export const SETTINGS_ENTRY = "todos-settings";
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

export function restoreSettings(branch: readonly SessionEntry[]): TodoSettings {
	for (let i = branch.length - 1; i >= 0; i--) {
		const entry = branch[i];
		if (entry?.type === "custom" && entry.customType === SETTINGS_ENTRY && isSettings(entry.data)) return entry.data;
	}
	return DEFAULT_SETTINGS;
}

async function choose<K extends string>(ui: ExtensionUIContext, title: string, options: Record<K, string>): Promise<K | undefined> {
	const keys = Object.keys(options) as K[];
	const selected = await ui.select(title, keys.map(key => options[key]));
	return keys.find(key => options[key] === selected);
}

export async function editSettings(ui: ExtensionUIContext, current: TodoSettings, save: (next: TodoSettings) => void): Promise<void> {
	while (true) {
		const choice = await choose(ui, "Todo settings · current branch", {
			widget: `Show widget: ${current.showWidget ? "On" : "Off"}`,
			rows: `Maximum visible tasks: ${current.maxRows}`,
			position: `Position: ${current.placement === "belowEditor" ? "Below" : "Above"} editor`,
			completed: `Completed tasks: ${completedChoices[current.completed]}`,
			settle: `Unfinished tasks: ${settleChoices[current.settle]}`,
			reset: "Reset to defaults",
			done: "Done",
		});
		let next: TodoSettings;
		switch (choice) {
			case "widget":
				next = { ...current, showWidget: !current.showWidget };
				break;
			case "rows": {
				const value = await ui.select("Maximum visible tasks", Array.from({ length: ROW_LIMIT }, (_, i) => String(i + 1)));
				if (!value) continue;
				next = { ...current, maxRows: Number(value) };
				break;
			}
			case "position":
				next = { ...current, placement: current.placement === "belowEditor" ? "aboveEditor" : "belowEditor" };
				break;
			case "completed": {
				const completed = await choose(ui, "Completed tasks in widget", completedChoices);
				if (!completed) continue;
				next = { ...current, completed };
				break;
			}
			case "settle": {
				const settle = await choose(ui, "When the agent finishes with open tasks", settleChoices);
				if (!settle) continue;
				next = { ...current, settle };
				break;
			}
			case "reset":
				if (!await ui.confirm("Reset todo settings?", "Restore defaults on this branch. Tasks will not change.")) continue;
				next = DEFAULT_SETTINGS;
				break;
			default:
				return;
		}
		if ((Object.keys(DEFAULT_SETTINGS) as (keyof TodoSettings)[]).some(key => next[key] !== current[key])) {
			save(next);
			current = next;
		}
	}
}
