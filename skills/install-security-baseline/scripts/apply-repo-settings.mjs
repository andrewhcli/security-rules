#!/usr/bin/env node
// Applies the security baseline's GitHub settings to one public repository through `gh api`.
//
//   node apply-repo-settings.mjs owner/name [--dry-run]
//
// --dry-run prints every call and changes nothing. Without it, each call runs in order; a failed
// call is reported and the rest still run. Needs `gh` signed in as a repository admin.
import { execFileSync } from "node:child_process";

import { RULESET_NAME, ruleset, settingsCalls } from "./repo-settings.mjs";

const argv = process.argv.slice(2);
const dryRun = argv.includes("--dry-run");
const positional = argv.filter((entry) => !entry.startsWith("--"));
const unknownFlags = argv.filter((entry) => entry.startsWith("--") && entry !== "--dry-run");
const repository = positional[0];

if (positional.length !== 1 || unknownFlags.length > 0 || !/^[\w.-]+\/[\w.-]+$/u.test(repository)) {
	console.error("Usage: apply-repo-settings.mjs owner/name [--dry-run]");
	process.exit(1);
}

const describe = (call) =>
	`gh api -X ${call.method} ${call.path}${call.body === undefined ? "" : ` --input - <<'EOF'\n${JSON.stringify(call.body, null, 2)}\nEOF`}`;

const rulesetCalls = [
	{ method: "GET", path: `repos/${repository}/rulesets`, purpose: `Look for a ruleset named ${RULESET_NAME}.` },
	{
		method: "PUT",
		path: `repos/${repository}/rulesets/<id>`,
		body: ruleset,
		purpose: `Update the ${RULESET_NAME} ruleset when it exists, else POST repos/${repository}/rulesets with the same body.`,
	},
];

if (dryRun) {
	for (const call of [...settingsCalls(repository), ...rulesetCalls]) console.log(`# ${call.purpose}\n${describe(call)}\n`);
	process.exit(0);
}

const gh = (call) =>
	execFileSync("gh", ["api", "-X", call.method, call.path, ...(call.body === undefined ? [] : ["--input", "-"])], {
		input: call.body === undefined ? undefined : JSON.stringify(call.body),
		encoding: "utf8",
		stdio: ["pipe", "pipe", "pipe"],
	});

const failures = [];
const run = (call) => {
	try {
		const output = gh(call);
		console.log(`ok   ${call.method} ${call.path}: ${call.purpose}`);
		return output;
	} catch (error) {
		failures.push(call);
		console.error(`FAIL ${call.method} ${call.path}: ${call.purpose}\n${error.stderr ?? error.message}`);
		return undefined;
	}
};

const visibility = JSON.parse(run({ method: "GET", path: `repos/${repository}`, purpose: "Read the repository." }) ?? "{}").visibility;
if (visibility !== "public") {
	console.error(`${repository} is ${visibility ?? "unreadable"}. This baseline targets public repositories only.`);
	process.exit(1);
}

for (const call of settingsCalls(repository)) run(call);

const existing = JSON.parse(run(rulesetCalls[0]) ?? "[]").find((entry) => entry.name === RULESET_NAME);
run(
	existing === undefined
		? { method: "POST", path: `repos/${repository}/rulesets`, body: ruleset, purpose: `Create the ${RULESET_NAME} ruleset.` }
		: { method: "PUT", path: `repos/${repository}/rulesets/${existing.id}`, body: ruleset, purpose: `Update the ${RULESET_NAME} ruleset.` },
);

if (failures.length > 0) {
	console.error(`\n${failures.length} call(s) failed. Fix the cause and re-run; every call is safe to repeat.`);
	process.exit(1);
}
console.log(`\nApplied the security baseline settings to ${repository}.`);
