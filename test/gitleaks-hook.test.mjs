import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const hook = resolve(dirname(fileURLToPath(import.meta.url)), "../skills/install-security-baseline/user-config/gitleaks-precommit.sh");
const outsideRepository = mkdtempSync(join(tmpdir(), "gitleaks-hook-"));

const runHook = (command) =>
	spawnSync(hook, { input: JSON.stringify({ tool_input: { command }, cwd: outsideRepository }), encoding: "utf8" });

test("the hook blocks commits that skip git hooks", () => {
	for (const command of ["git commit --no-verify -m x", "git commit -n -m x", "SKIP=gitleaks git commit -m x"]) {
		const run = runHook(command);
		assert.equal(run.status, 2, command);
		assert.match(run.stderr, /don't skip git hooks/u);
	}
});

test("the hook lets other commands and normal commits outside a repository through", () => {
	for (const command of ["ls -la", "echo SKIP=1", 'git commit -m "fix -next bug"']) {
		assert.equal(runHook(command).status, 0, command);
	}
});
