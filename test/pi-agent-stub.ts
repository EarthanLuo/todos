import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach } from "node:test";

let agentDir: string;

beforeEach(t => {
	const dir = mkdtempSync(join(tmpdir(), "pi-todos-"));
	t.after(() => rmSync(dir, { recursive: true, force: true }));
	agentDir = dir;
});

export function getAgentDir(): string {
	return agentDir;
}
