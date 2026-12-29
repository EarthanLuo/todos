export class Text {}

export function matchesKey(data: string, key: string): boolean {
	if (key === "escape") return data === "\x1b";
	if (key === "ctrl+c") return data === "\x03";
	return data === key;
}

export function truncateToWidth(text: string, width: number, ellipsis = "…"): string {
	if (text.length <= width) return text;
	if (width <= 0) return "";
	const suffix = ellipsis.length < width ? ellipsis : ellipsis.slice(0, width);
	return text.slice(0, width - suffix.length) + suffix;
}
