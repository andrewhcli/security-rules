// Installs the security baseline into a scratch pnpm + uv repository, then runs zizmor (pedantic
// persona) over the written workflow and dependabot.yml. Any finding fails the check.
// zizmor is run at a pinned version through uvx or pipx, whichever is installed.
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ZIZMOR_VERSION = "1.33.1";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const repository = mkdtempSync(join(tmpdir(), "security-baseline-check-"));
mkdirSync(join(repository, ".git"));
writeFileSync(join(repository, "package.json"), JSON.stringify({ name: "scratch", packageManager: "pnpm@12.30.1" }));
writeFileSync(join(repository, "pyproject.toml"), '[project]\nname = "scratch"\n');

const install = spawnSync(process.execPath, [join(root, "skills/install-security-baseline/scripts/install.mjs")], {
	cwd: repository,
	encoding: "utf8",
});
if (install.status !== 0) {
	console.error(install.stdout, install.stderr);
	process.exit(1);
}

const runners = [
	["uvx", [`zizmor@${ZIZMOR_VERSION}`]],
	["pipx", ["run", `zizmor==${ZIZMOR_VERSION}`]],
];
const zizmorArguments = ["--offline", "--persona", "pedantic", "--no-progress", "."];
const runner = runners.find(([command]) => spawnSync(command, ["--version"]).status === 0);
if (runner === undefined) {
	console.error("Install uv or pipx so this check can run zizmor.");
	process.exit(1);
}
const [command, prefix] = runner;
const zizmor = spawnSync(command, [...prefix, ...zizmorArguments], { cwd: repository, encoding: "utf8" });
if (zizmor.status !== 0) {
	console.error(`zizmor ${ZIZMOR_VERSION} reported findings in the baseline files:\n${zizmor.stdout}${zizmor.stderr}`);
	process.exit(1);
}
console.log(`zizmor ${ZIZMOR_VERSION} (pedantic) found nothing in the baseline workflow and dependabot.yml.`);
