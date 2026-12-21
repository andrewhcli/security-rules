#!/usr/bin/env node
// Writes the security baseline files into the current repository.
//
//   node install.mjs [--force]
//
// 1. Writes .github/workflows/security.yml, .github/dependabot.yml and .pre-commit-config.yaml
//    when they are missing. --force replaces them.
// 2. Adds the .env entries to .gitignore.
// 3. Detects pnpm, npm and Python (uv) and adds only the matching release-age and build-script
//    settings: pnpm-workspace.yaml, .npmrc, or [tool.uv] and [tool.ruff.lint] in pyproject.toml.
//    A setting the repository already has is kept and reported, never changed.
// 4. Adds the security rules for agents to CLAUDE.md and AGENTS.md (whichever exist; AGENTS.md
//    when neither does). The block is replaced, never duplicated, on a re-run.
// GitHub settings are not touched here: apply-repo-settings.mjs does that.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const templates = resolve(dirname(fileURLToPath(import.meta.url)), "../templates");
const repo = process.cwd();
const argv = process.argv.slice(2);
const force = argv.includes("--force");
const leftForAgent = [];

const fail = (message) => {
	console.error(message);
	process.exit(1);
};

const unknownArguments = argv.filter((entry) => entry !== "--force");
if (unknownArguments.length > 0) fail(`Unknown arguments: ${unknownArguments.join(" ")}. Usage: install.mjs [--force]`);
if (!existsSync(join(repo, ".git"))) fail("Run this from the repository root: no .git here.");

const exists = (name) => existsSync(join(repo, name));
const read = (name) => (exists(name) ? readFileSync(join(repo, name), "utf8") : "");
const template = (name) => readFileSync(join(templates, name), "utf8");
const write = (name, content) => {
	mkdirSync(dirname(join(repo, name)), { recursive: true });
	writeFileSync(join(repo, name), content);
};
const withTrailingNewline = (text) => (text === "" || text.endsWith("\n") ? text : `${text}\n`);

const writeWhenMissing = (name, content) => {
	if (exists(name) && !force) {
		console.log(`Left ${name} unchanged. Re-run with --force to replace it.`);
		leftForAgent.push(`${name} existed and was kept. Compare it with the baseline version and merge what is missing.`);
		return;
	}
	write(name, content);
	console.log(`Wrote ${name}.`);
};

// Detection. The packageManager field wins, then the lockfile, then npm.
const lockfiles = [
	["pnpm-lock.yaml", "pnpm"],
	["bun.lock", "bun"],
	["bun.lockb", "bun"],
	["yarn.lock", "yarn"],
	["package-lock.json", "npm"],
];
const packageJson = exists("package.json") ? JSON.parse(read("package.json")) : undefined;
const javascriptTool =
	packageJson === undefined
		? undefined
		: (packageJson.packageManager?.split("@")[0] ?? lockfiles.find(([lockfile]) => exists(lockfile))?.[1] ?? "npm");
const python = exists("pyproject.toml");
console.log(`Detected: ${[javascriptTool, python ? "python (uv)" : undefined].filter(Boolean).join(", ") || "no package manager"}.`);

// Workflow and pre-commit config are copied as they are.
writeWhenMissing(".github/workflows/security.yml", template("security.yml"));
writeWhenMissing(".pre-commit-config.yaml", template("pre-commit-config.yaml"));

// Dependabot: one entry per detected ecosystem, plus the workflows and pre-commit hooks.
const dependabotEntry = (ecosystem, interval, extra) =>
	[
		`  - package-ecosystem: "${ecosystem}"`,
		'    directory: "/"',
		"    schedule:",
		`      interval: "${interval}"`,
		"    cooldown:",
		"      default-days: 7",
		...extra,
	].join("\n");
const javascriptEcosystem = javascriptTool === "bun" ? "bun" : "npm";
const dependabotEntries = [
	...(javascriptTool === undefined
		? []
		: [
				dependabotEntry(javascriptEcosystem, "weekly", [
					"      semver-major-days: 30",
					"    groups:",
					"      minor-and-patch:",
					'        update-types: ["minor", "patch"]',
				]),
			]),
	...(python ? [dependabotEntry("uv", "weekly", [])] : []),
	dependabotEntry("github-actions", "weekly", []),
	dependabotEntry("pre-commit", "monthly", []),
];
writeWhenMissing(
	".github/dependabot.yml",
	[
		"# Written by the install-security-baseline skill. Re-run the skill to update it.",
		"# Cooldowns delay version updates, never security updates.",
		"version: 2",
		"updates:",
		...dependabotEntries,
		"",
	].join("\n"),
);

// .gitignore: secrets stay out of git, the example file stays in.
const gitignore = read(".gitignore");
const gitignoreLines = new Set(gitignore.split("\n").map((line) => line.trim()));
const missingIgnores = [".env", ".env.*", "!.env.example"].filter((line) => !gitignoreLines.has(line));
if (missingIgnores.length > 0) {
	write(".gitignore", `${withTrailingNewline(gitignore)}${missingIgnores.join("\n")}\n`);
	console.log(`Added ${missingIgnores.join(", ")} to .gitignore.`);
}

// Settings files hold one key per line. A key that is already set is kept and reported.
const appendMissingSettings = (name, separator, settings) => {
	let text = read(name);
	for (const [key, value] of settings) {
		const current = text.split("\n").find((line) => line.split(separator)[0].trim() === key);
		if (current === undefined) {
			text = `${withTrailingNewline(text)}${key}${separator}${value}\n`;
			console.log(`Set ${key} in ${name}.`);
		} else if (current.split(separator).slice(1).join(separator).trim() !== value) {
			leftForAgent.push(`${name} already sets ${current.trim()}; the baseline uses ${value}. Kept the existing value.`);
		}
	}
	write(name, text);
};

if (javascriptTool === "pnpm") {
	appendMissingSettings("pnpm-workspace.yaml", ": ", [
		["minimumReleaseAge", "10080"],
		["trustPolicy", "no-downgrade"],
		["blockExoticSubdeps", "true"],
		["strictDepBuilds", "true"],
	]);
}
if (javascriptTool === "npm") {
	appendMissingSettings(".npmrc", "=", [["min-release-age", "7"]]);
	leftForAgent.push("npm blocks dependency install scripts by default only from npm 12. Check `npm --version`.");
}
if (javascriptTool === "yarn" || javascriptTool === "bun") {
	leftForAgent.push(`${javascriptTool} detected: no release-age or install-script settings were written. Set them by hand.`);
}

// pyproject.toml: add an entry to a table, creating the table when it is missing.
const addTomlEntry = (text, header, entry) => {
	const lines = text.split("\n");
	const key = entry.split("=")[0].trim();
	const start = lines.findIndex((line) => line.trim() === header);
	if (start < 0) return `${withTrailingNewline(text)}\n${header}\n${entry}\n`;
	const next = lines.findIndex((line, index) => index > start && line.trim().startsWith("["));
	const table = lines.slice(start + 1, next < 0 ? lines.length : next);
	const current = table.find((line) => line.split("=")[0].trim() === key);
	if (current === undefined) return [...lines.slice(0, start + 1), entry, ...lines.slice(start + 1)].join("\n");
	if (current.trim() !== entry) leftForAgent.push(`pyproject.toml ${header} already sets ${current.trim()}; the baseline uses ${entry}. Kept it.`);
	return text;
};

if (python) {
	let pyproject = addTomlEntry(read("pyproject.toml"), "[tool.uv]", 'exclude-newer = "1 week"');
	if ([".ruff.toml", "ruff.toml"].some(exists)) {
		leftForAgent.push('Ruff reads ruff.toml, not pyproject.toml, here. Add extend-select = ["S"] to its [lint] table by hand.');
	} else {
		pyproject = addTomlEntry(pyproject, "[tool.ruff.lint]", 'extend-select = ["S"]');
		pyproject = addTomlEntry(pyproject, "[tool.ruff.lint.per-file-ignores]", '"tests/**" = ["S101"]');
	}
	write("pyproject.toml", pyproject);
	console.log("Updated pyproject.toml: uv exclude-newer and Ruff S rules.");
}

// Agent instructions.
const begin = "<!-- security-baseline:begin -->";
const end = "<!-- security-baseline:end -->";
const block = `${begin}\n${template("security-block.md").trim()}\n${end}`;
// A CLAUDE.md that imports AGENTS.md already gets the block through the import.
const importsAgents = exists("AGENTS.md") && /^@AGENTS\.md\s*$/mu.test(read("CLAUDE.md"));
const instructionFiles = ["CLAUDE.md", "AGENTS.md"].filter((name) => exists(name) && !(name === "CLAUDE.md" && importsAgents));
for (const name of instructionFiles.length === 0 ? ["AGENTS.md"] : instructionFiles) {
	const current = read(name);
	const start = current.indexOf(begin);
	const stop = current.indexOf(end);
	const separator = current === "" || current.endsWith("\n\n") ? "" : current.endsWith("\n") ? "\n" : "\n\n";
	const updated =
		start >= 0 && stop > start
			? current.slice(0, start) + block + current.slice(stop + end.length)
			: `${current}${separator}${block}\n`;
	write(name, updated);
	console.log(`Added the security rules for agents to ${name}.`);
}

if (leftForAgent.length > 0) {
	console.log("\nLeft for you:");
	for (const item of leftForAgent) console.log(`- ${item}`);
}
