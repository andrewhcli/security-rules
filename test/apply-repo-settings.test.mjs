import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { REQUIRED_CHECKS, ruleset, settingsCalls } from "../skills/install-security-baseline/scripts/repo-settings.mjs";

const skill = resolve(dirname(fileURLToPath(import.meta.url)), "../skills/install-security-baseline");

// PATH is emptied so a real `gh` call would fail the run.
const applySettings = (...flags) =>
	spawnSync(process.execPath, [join(skill, "scripts/apply-repo-settings.mjs"), ...flags], {
		encoding: "utf8",
		env: { PATH: "" },
	});

test("the dry run prints every settings call and the ruleset, and calls nothing", () => {
	const run = applySettings("someone/app", "--dry-run");

	assert.equal(run.status, 0, run.stderr);
	for (const call of settingsCalls("someone/app")) assert.ok(run.stdout.includes(`gh api -X ${call.method} ${call.path}`), call.path);
	assert.ok(run.stdout.includes("gh api -X GET repos/someone/app/rulesets"));
	assert.ok(run.stdout.includes("gh api -X PUT repos/someone/app/rulesets/<id>"));
	assert.ok(run.stdout.includes('"sha_pinning_required": true'));
});

test("the settings script needs exactly one owner/name", () => {
	assert.equal(applySettings("--dry-run").status, 1);
	assert.equal(applySettings("app", "--dry-run").status, 1);
	assert.equal(applySettings("someone/app", "--yes").status, 1);
});

test("the ruleset requires the status checks that security.yml defines", () => {
	const workflow = readFileSync(join(skill, "templates/security.yml"), "utf8");
	const checks = ruleset.rules.find((rule) => rule.type === "required_status_checks").parameters.required_status_checks;

	assert.deepEqual(
		checks.map((check) => check.context),
		REQUIRED_CHECKS,
	);
	for (const name of REQUIRED_CHECKS) assert.match(workflow, new RegExp(`^ {4}name: ${name}$`, "mu"));
});

test("every action and reusable workflow in the templates is pinned to a full commit SHA", () => {
	const references = ["templates/security.yml"].flatMap((name) =>
		[...readFileSync(join(skill, name), "utf8").matchAll(/uses: (\S+)/gu)].map((match) => match[1]),
	);

	assert.ok(references.length > 0);
	for (const reference of references) assert.match(reference, /@[0-9a-f]{40}$/u, reference);
	for (const rev of readFileSync(join(skill, "templates/pre-commit-config.yaml"), "utf8").matchAll(/rev: (\S+)/gu)) {
		assert.match(rev[1], /^[0-9a-f]{40}$/u);
	}
});
