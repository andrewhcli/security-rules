import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const scripts = resolve(dirname(fileURLToPath(import.meta.url)), "../skills/install-security-baseline/scripts");

const scratchRepository = (files) => {
	const directory = mkdtempSync(join(tmpdir(), "security-baseline-"));
	mkdirSync(join(directory, ".git"));
	for (const [name, content] of Object.entries(files)) {
		mkdirSync(dirname(join(directory, name)), { recursive: true });
		writeFileSync(join(directory, name), content);
	}
	return directory;
};

const install = (directory, ...flags) => {
	const run = spawnSync(process.execPath, [join(scripts, "install.mjs"), ...flags], { cwd: directory, encoding: "utf8" });
	assert.equal(run.status, 0, run.stderr);
	return run.stdout;
};

const contents = (directory, name) => readFileSync(join(directory, name), "utf8");

test("a pnpm repository gets the workflow, dependabot, pnpm settings and the agent block", () => {
	const directory = scratchRepository({
		"package.json": JSON.stringify({ name: "app", packageManager: "pnpm@12.30.1" }),
		"CLAUDE.md": "# App\n",
	});
	install(directory);

	assert.match(contents(directory, ".github/workflows/security.yml"), /gitleaks/u);
	assert.ok(existsSync(join(directory, ".pre-commit-config.yaml")));
	const dependabot = contents(directory, ".github/dependabot.yml");
	assert.match(dependabot, /package-ecosystem: "npm"/u);
	assert.doesNotMatch(dependabot, /package-ecosystem: "uv"/u);
	assert.equal(
		contents(directory, "pnpm-workspace.yaml"),
		"minimumReleaseAge: 10080\ntrustPolicy: no-downgrade\nblockExoticSubdeps: true\nstrictDepBuilds: true\n",
	);
	assert.ok(!existsSync(join(directory, ".npmrc")));
	assert.ok(!existsSync(join(directory, "pyproject.toml")));
	assert.ok(!existsSync(join(directory, "AGENTS.md")));
	assert.match(contents(directory, "CLAUDE.md"), /^# App\n\n<!-- security-baseline:begin -->\n## Security\n/u);
	assert.equal(contents(directory, ".gitignore"), ".env\n.env.*\n!.env.example\n");
});

test("a uv repository gets uv and Ruff settings and no JavaScript settings", () => {
	const directory = scratchRepository({
		"pyproject.toml": '[project]\nname = "app"\n\n[tool.ruff.lint]\nselect = ["E"]\n',
	});
	install(directory);

	assert.equal(
		contents(directory, "pyproject.toml"),
		'[project]\nname = "app"\n\n[tool.ruff.lint]\nextend-select = ["S"]\nselect = ["E"]\n\n[tool.uv]\nexclude-newer = "1 week"\n\n[tool.ruff.lint.per-file-ignores]\n"tests/**" = ["S101"]\n',
	);
	const dependabot = contents(directory, ".github/dependabot.yml");
	assert.match(dependabot, /package-ecosystem: "uv"/u);
	assert.doesNotMatch(dependabot, /package-ecosystem: "npm"/u);
	assert.ok(!existsSync(join(directory, "pnpm-workspace.yaml")));
	assert.match(contents(directory, "AGENTS.md"), /<!-- security-baseline:end -->\n$/u);
});

test("an npm repository gets min-release-age in .npmrc", () => {
	const directory = scratchRepository({ "package.json": "{}", "package-lock.json": "{}", ".npmrc": "fund=false" });
	install(directory);

	assert.equal(contents(directory, ".npmrc"), "fund=false\nmin-release-age=7\n");
	assert.ok(!existsSync(join(directory, "pnpm-workspace.yaml")));
});

test("existing settings are kept and reported", () => {
	const directory = scratchRepository({
		"package.json": "{}",
		"pnpm-lock.yaml": "",
		"pnpm-workspace.yaml": "packages:\n  - app\nminimumReleaseAge: 1440",
		"pyproject.toml": '[tool.uv]\nexclude-newer = "3 days"\n',
	});
	const output = install(directory);

	assert.match(contents(directory, "pnpm-workspace.yaml"), /^packages:\n {2}- app\nminimumReleaseAge: 1440\ntrustPolicy/u);
	assert.match(output, /already sets minimumReleaseAge: 1440/u);
	assert.match(contents(directory, "pyproject.toml"), /^\[tool\.uv\]\nexclude-newer = "3 days"\n/u);
	assert.match(output, /already sets exclude-newer = "3 days"/u);
});

test("a re-run replaces the agent block and keeps files unless --force", () => {
	const directory = scratchRepository({ "AGENTS.md": "# Repo\n", ".github/workflows/security.yml": "custom\n" });
	install(directory);
	const firstRun = contents(directory, "AGENTS.md");
	const output = install(directory);

	assert.equal(contents(directory, "AGENTS.md"), firstRun);
	assert.equal(firstRun.match(/security-baseline:begin/gu)?.length, 1);
	assert.equal(contents(directory, ".github/workflows/security.yml"), "custom\n");
	assert.match(output, /Left \.github\/workflows\/security\.yml unchanged/u);

	install(directory, "--force");
	assert.match(contents(directory, ".github/workflows/security.yml"), /^# Written by the install-security-baseline skill/u);
});

test("a CLAUDE.md that imports AGENTS.md is left alone", () => {
	const directory = scratchRepository({ "CLAUDE.md": "@AGENTS.md\n", "AGENTS.md": "# Repo\n" });
	install(directory);

	assert.equal(contents(directory, "CLAUDE.md"), "@AGENTS.md\n");
	assert.match(contents(directory, "AGENTS.md"), /<!-- security-baseline:begin -->/u);
});

test("the installer refuses to run outside a repository root", () => {
	const directory = mkdtempSync(join(tmpdir(), "security-baseline-"));
	const run = spawnSync(process.execPath, [join(scripts, "install.mjs")], { cwd: directory, encoding: "utf8" });

	assert.equal(run.status, 1);
	assert.match(run.stderr, /no \.git here/u);
});
