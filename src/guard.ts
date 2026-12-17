/** Only the visible main session may use the todo tool and UI. */
export function isMainAgentContext(ctx: { hasUI?: boolean; mode?: string } | undefined): boolean {
	return ctx?.hasUI === true && (ctx.mode === "tui" || ctx.mode === "rpc");
}

export function isChildProcess(env: Record<string, string | undefined> = process.env): boolean {
	return env.PI_SUBAGENT_CHILD === "1";
}
