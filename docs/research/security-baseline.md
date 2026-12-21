# Security baseline for solo public projects

Researched 2026-12-20 from primary sources: vendor docs, READMEs, source code and changelogs. A link follows each factual claim. "Unverified" marks a claim I could not confirm on a primary page. Snippets marked "composed" combine documented keys but were not copied whole from one page. On 2026-12-20 the snippets were run and tested while building `skills/install-security-baseline/`. Snippets the tests proved wrong are corrected in place and marked "tested". The results are in [Open questions](#open-questions-to-test-before-building-the-skill).

## Recommendation

Deliver the baseline in three layers, each covering what the others can't. First, a one-time account setup on GitHub: keep "push protection for yourself" on, turn on the account defaults for Dependabot, and add a public `.github` repository that holds `SECURITY.md`. GitHub cannot default the remaining per-repo settings for a personal account. Second, a new install skill, `install-security-baseline`, built like `install-lint-rules`. It copies a pinned `security.yml` workflow (gitleaks, zizmor, OSV-Scanner), `dependabot.yml` with cooldowns, package-manager cooldown and install-script settings, a pre-commit config and a `## Security` block for `CLAUDE.md`, then runs a `gh api` script that turns on CodeQL default setup, push protection, private vulnerability reporting, required SHA pinning and a ruleset. Third, user-level Claude Code config: a PreToolUse hook that runs gitleaks before Claude's `git commit`, Read deny rules for `.env` and credential files, and the same security rules in `~/.claude/CLAUDE.md`. CI and GitHub's server-side push protection are the gates that actually block. The hook and the CLAUDE.md rules catch problems earlier, but Claude can get around both. Skip template repos, reusable workflows, Semgrep, Scorecard chasing and the Best Practices badge for now. The reasons are in [Not worth it](#not-worth-it-for-a-solo-developer).

The five items with the most risk reduction per hour of effort:

1. **Keep secrets out of git.** Push protection at account and repo level, gitleaks before commit and in CI, `.env*` in `.gitignore`, and Read deny rules so Claude never opens `.env`.
2. **Delay new package versions and block install scripts.** Set a 7-day `minimumReleaseAge` in pnpm and `exclude-newer` in uv, set Dependabot cooldowns, and keep pnpm's build-script allowlist strict. Most npm malware of the last two years ran from fresh versions with install scripts.
3. **Turn on CodeQL default setup.** It is free on public repos, scans JS/TS, Python and the workflow files themselves, and Copilot Autofix proposes fixes with no subscription.
4. **Harden GitHub Actions.** Use top-level `permissions: {}`, SHA-pinned actions with SHA pinning required in settings, `persist-credentials: false`, and zizmor in CI.
5. **Keep LLM keys and auth on the server.** No secret gets a `NEXT_PUBLIC_` prefix, nothing sets `dangerouslyAllowBrowser`, every Server Action checks the session itself, and each app gets its own provider workspace with a hard spend limit.

## Minimum baseline checklist

Ranked by risk reduction per effort. "Where" says which layer delivers it: **A** is one-time account setup, **S** is the install skill (files plus settings script), **C** is user-level Claude Code config.

| # | Item | Why | Effort | Where |
|---|---|---|---|---|
| 1 | Push protection for yourself stays on | It blocks your pushes of supported secrets to any public repo on GitHub. It is on by default. ([GitHub docs][gh-push-protection]) | None, just check it | A |
| 2 | Repo push protection and secret scanning set explicitly | The docs and a changelog disagree on whether repo push protection defaults on for new personal public repos ([docs][gh-push-protection], [2024 changelog][gh-pp-default-2024]), so set it through the API. Anthropic and OpenAI keys are partner patterns with push protection, and both providers deactivate keys exposed in public repos ([GitHub pattern data][gh-patterns], [Anthropic][anthropic-keys], [OpenAI][openai-secure]). | Scripted | S |
| 3 | `.env*` gitignored, gitleaks in pre-commit and CI | GitHub's free push protection only covers provider patterns. Generic passwords need the paid AI detection ([GHAS table][gh-ghas]). gitleaks scans locally before anything leaves the machine. | Small | S |
| 4 | Claude Code Read deny rules and gitleaks commit hook | Read deny rules block Claude's file tools and recognized Bash readers such as `cat` and `head` ([permissions docs][cc-permissions]). A PreToolUse deny blocks even in `bypassPermissions` mode ([hooks guide][cc-hooks-guide]). | One-time | C |
| 5 | pnpm `minimumReleaseAge`, strict builds and trust policy; uv `exclude-newer` | pnpm says a 24h delay "will most likely" stop a bad version, because malware is usually caught fast ([pnpm][pnpm-supply-chain]). pnpm 11+ already defaults to 1 day with `strictDepBuilds` and `blockExoticSubdeps` on ([pnpm][pnpm-supply-chain]). | Config file | S |
| 6 | Dependabot alerts, security updates, version updates with cooldown | Free on all plans ([GHAS table][gh-ghas]). Version updates have used a 3-day default cooldown since 2026-07-14 ([changelog][dependabot-cooldown-default]). | Config file plus account toggle | A, S |
| 7 | CodeQL default setup | Free on public repos. It covers `javascript-typescript`, `python` and `actions` ([code scanning][gh-codeql-about], [REST][gh-rest-codeql]), and Copilot Autofix needs no Copilot subscription ([Autofix][gh-autofix]). | One API call | S |
| 8 | Actions hardening plus zizmor | GitHub's secure-use guide asks for SHA pins, a least-privilege `GITHUB_TOKEN` and no untrusted input in `run:` ([secure use][gh-actions-secure-use]). Since v1.20, zizmor requires every action to be hash-pinned, `actions/*` included ([zizmor audits][zizmor-audits]). | Small | S |
| 9 | Ruleset on the default branch | Blocks force pushes and deletion, and requires a PR. Rulesets are free on public repos ([about rulesets][gh-rulesets]). | Scripted | S |
| 10 | Private vulnerability reporting plus `SECURITY.md` | A public `.github` repo supplies `SECURITY.md` to every repo that lacks one ([community health files][gh-community-health]). Private reporting is per repo ([docs][gh-pvr]). | Scripted, one-time file | A, S |
| 11 | OSV-Scanner on PRs and weekly | One scanner reads both `pnpm-lock.yaml` and `uv.lock` ([supported lockfiles][osv-lockfiles]). The PR workflow only fails on newly introduced vulns ([action docs][osv-action]). | Copied workflow | S |
| 12 | Ruff `S` rules for Python | 58 stable flake8-bandit rules (shell, pickle, `yaml.load`, SQL strings, `verify=False`) that run inside the linter you already run ([ruff rules][ruff-rules]). | One config line | S |
| 13 | Next.js security headers, Server Action auth, no secrets in `NEXT_PUBLIC_` | `NEXT_PUBLIC_` values are inlined into the client bundle at build time ([env vars][next-env]). Server Actions can be called with a direct POST ([data security][next-data-security]). | Per app | S (CLAUDE.md), app code |
| 14 | LLM app rules: server-side keys, spend caps, approval for side effects | The SDKs refuse browser use unless you set `dangerouslyAllowBrowser` ([Anthropic SDK][anthropic-sdk-ts]). A spend limit on Anthropic's default workspace may not stop all usage, so give each app its own workspace ([workspaces][anthropic-workspaces]). OWASP LLM 2026 asks for human approval on high-impact actions ([LLM03:2026][owasp-llm03]). | Per app | S (CLAUDE.md), app code |

## Recommended delivery setup

### Layer A: one-time account setup

Do this once on github.com while signed in as `andrewhcli`.

1. **Settings → Code security → User → "Push protection for yourself"** must show as enabled. It is on by default and covers every public repo you push to, including other people's ([GitHub docs][gh-user-push-protection]).
2. **Settings → Code security → Repositories:** enable dependency graph, Dependabot alerts and Dependabot security updates for new repositories, and click "Enable all" for existing ones. These are the only features the personal-account docs list there ([personal account reference][gh-personal-account-ref]). If the live page also offers secret scanning, push protection or private vulnerability reporting defaults, turn those on too. Unverified: the docs don't list them.
3. **Create a public repo named `.github`** with a `SECURITY.md` that says "Report vulnerabilities through GitHub's private vulnerability reporting (the Security tab → Report a vulnerability). Don't open a public issue." GitHub shows it on every public repo of the account that has no `SECURITY.md` of its own. It is not copied into each repo's tree ([community health files][gh-community-health]). Unverified: whether Scorecard's Security-Policy check counts the inherited file.

Organization-only features you can't use on a personal account: security configurations ([docs][gh-security-configs]), account-wide rulesets ([REST rules][gh-rest-rules]), the "require workflows to pass" rule ([available rules][gh-available-rules]) and workflow templates ([workflow templates][gh-workflow-templates]). Moving the repos into a free organization would unlock some of these. Whether a GitHub Free org gets "require workflows" is unverified.

### Layer S: the `install-security-baseline` skill

This is a sibling of `install-lint-rules`, either in this repo under `skills/` or as a `--tier=security` flag on the same installer. It follows the same rules: write files only when missing (unless `--force`), replace a marked block in `CLAUDE.md` and `AGENTS.md` on re-run, and pin every version. Updating a repo means re-running the skill. That is the drift story, and it matches how lint-rules already updates.

Files it writes:

| File | Condition |
|---|---|
| `.github/workflows/security.yml` | always |
| `.github/dependabot.yml` | always, with the ecosystems it detects |
| `.pre-commit-config.yaml` | always |
| `.gitignore` entries for `.env*` with `!.env.example` | always |
| `pnpm-workspace.yaml` security keys | pnpm repos |
| `[tool.uv]` and `[tool.ruff.lint]` in `pyproject.toml` | Python repos |
| `## Security` block in `CLAUDE.md` and `AGENTS.md` | always |
| Next.js `headers()` | Next.js repos, with Claude merging it into `next.config.*` |

Then it runs `scripts/apply-repo-settings.sh` when the repo has a GitHub remote.

#### `.github/workflows/security.yml` (tested)

The skill ships this file as `skills/install-security-baseline/templates/security.yml`. zizmor 1.33.1 reports no findings in it, including with `--persona pedantic`. Changes from the first draft:

- `zizmor-action` defaults to `version: latest`, so the draft never pinned zizmor itself. The template sets `version: 1.33.1`.
- `advanced-security: false` makes zizmor exit non-zero on findings (exit code 14 on a test workflow), so the job fails and a ruleset can require it. With the default `true`, findings only reach the Security tab.
- The gitleaks image is pinned by digest, and the OSV-Scanner reusable workflows are pinned by commit SHA instead of a tag.
- OSV-Scanner is pinned at v2.7.1, not v2.8.0. v2.8.0 was 3 days old, inside the baseline's own 7-day cooldown, and v2.7.1 reads the same lockfiles (see open question 1).
- PRs use `osv-scanner-reusable-pr.yml`, which fails only on new vulnerabilities. Pushes and the weekly run use the full scan.
- The pedantic persona asked for `concurrency`, job names and comments on permissions. The template has all three.

```yaml
name: security

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "17 6 * * 1"

permissions: {}

concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}

jobs:
  gitleaks:
    name: gitleaks
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          fetch-depth: 0
          persist-credentials: false
      - name: Scan git history for secrets
        run: >-
          docker run --rm -v "$PWD:/repo"
          ghcr.io/gitleaks/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f
          git /repo --redact --verbose --exit-code 1

  zizmor:
    name: zizmor
    runs-on: ubuntu-latest
    permissions:
      contents: read
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          persist-credentials: false
      - uses: zizmorcore/zizmor-action@1b4550e929643b8b26a62303c6bd64814271a4f1 # v0.9.2
        with:
          version: 1.33.1
          advanced-security: false
          annotations: true

  osv-scanner:
    if: github.event_name != 'pull_request'
    permissions:
      actions: read # the reusable workflow downloads its own artifacts
      contents: read # check out the repository
      security-events: write # upload SARIF to the Security tab
    uses: google/osv-scanner-action/.github/workflows/osv-scanner-reusable.yml@32d3cd482bdadfb38b186c0ad1b031902d55d932 # v2.7.1

  osv-scanner-pr:
    if: github.event_name == 'pull_request'
    permissions:
      actions: read # the reusable workflow downloads its own artifacts
      contents: read # check out the repository
      security-events: write # upload SARIF to the Security tab
    uses: google/osv-scanner-action/.github/workflows/osv-scanner-reusable-pr.yml@32d3cd482bdadfb38b186c0ad1b031902d55d932 # v2.7.1
```

Notes:

- gitleaks runs as a binary in Docker, so no action license question comes up. The v8.30.1 image runs as root and sets `safe.directory '*'`, so `git` works on the mounted checkout. gitleaks-action also needs no license on a personal account ([gitleaks-action][gitleaks-action]).
- With `advanced-security: true` (the action's default), zizmor uploads SARIF and then exits 0 even when it has findings ([zizmor usage][zizmor-usage]). The template turns that off so the job fails instead.
- `osv-scanner-reusable.yml` scans the whole repo on push and schedule. For PRs, `osv-scanner-reusable-pr.yml` fails only on new vulnerabilities ([action docs][osv-action]). Both reusable workflows pin their inner actions by SHA, so they pass when SHA pinning is required.
- CodeQL is not in this file. Default setup runs it with no workflow file, and switching to default setup disables any CodeQL workflow ([default setup][gh-codeql-default]).
- Dependabot opens PRs that bump these SHAs ([keeping actions up to date][gh-dependabot-actions]). It does not raise alerts for SHA-pinned actions ([secure use][gh-actions-secure-use]), but zizmor's online `known-vulnerable-actions` audit does when a token is available ([zizmor audits][zizmor-audits]).

#### `.github/dependabot.yml` (tested)

The installer writes only the entries for the ecosystems it detects. Generated files for a pnpm repo and a uv repo validate against the SchemaStore `dependabot-2.0` schema, and zizmor's `dependabot-cooldown` audit passes on them. The `npm` ecosystem covers pnpm v7 to v12 lockfiles. `github-actions` and `pre-commit` accept only `default-days` for cooldown ([options reference][dependabot-options]).

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    cooldown:
      default-days: 7
      semver-major-days: 30
    groups:
      minor-and-patch:
        update-types: ["minor", "patch"]
  - package-ecosystem: "uv"
    directory: "/"
    schedule:
      interval: "weekly"
    cooldown:
      default-days: 7
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
    cooldown:
      default-days: 7
  - package-ecosystem: "pre-commit"
    directory: "/"
    schedule:
      interval: "monthly"
    cooldown:
      default-days: 7
```

Cooldown never delays security updates ([options reference][dependabot-options]).

#### `pnpm-workspace.yaml` security keys (tested)

pnpm v11 and later keep these settings in `pnpm-workspace.yaml`. `.npmrc` only holds auth and registry settings ([pnpm settings][pnpm-settings]). Version 11 replaced `onlyBuiltDependencies` with the `allowBuilds` map ([build settings][pnpm-build]).

```yaml
minimumReleaseAge: 10080       # 7 days. pnpm's docs suggest 10080 for a week.
trustPolicy: no-downgrade      # fail if a version has weaker provenance than earlier ones
blockExoticSubdeps: true       # default in v11+, explicit here
strictDepBuilds: true          # default in v11+, explicit here
```

Tested with pnpm 12.30.1 and 10.28.1. Both read all four keys from `pnpm-workspace.yaml` without a `packages:` key. With them set, `pnpm add typescript` resolved `^7.0.2` instead of the 3-day-old 7.1.2, and `pnpm add core-js` failed with `ERR_PNPM_IGNORED_BUILDS` until the build was approved. The draft also allowed `esbuild` builds and set an empty `minimumReleaseAgeExclude`. Both are dropped: each repo approves its own builds, through `allowBuilds` on pnpm 11+ or `onlyBuiltDependencies` on pnpm 10.

Setting `minimumReleaseAge` explicitly also makes `minimumReleaseAgeStrict` true ([pnpm][pnpm-supply-chain]). `trustPolicy: no-downgrade` would have caught a compromised release published without the provenance its predecessors had ([dependency resolution settings][pnpm-resolution]). CI uses `pnpm install --frozen-lockfile`.

For npm repos, npm 12 blocks dependency install scripts by default and has `min-release-age` ([npm 12 changelog][npm12], [npm config definitions][npm-config]). Tested: `min-release-age=7` in `.npmrc` works on npm 11.21.3 and 12.2.3, and npm 12.2.3 printed an `install-scripts` warning instead of running a dependency's postinstall.

#### `pyproject.toml` additions (tested)

```toml
[tool.uv]
exclude-newer = "1 week"

[tool.ruff.lint]
extend-select = ["S"]

[tool.ruff.lint.per-file-ignores]
"tests/**" = ["S101"]
```

`exclude-newer` accepts durations like `"1 week"` ([uv cooldowns][uv-cooldown]). Tested with uv 0.12.18: `uv.lock` records `exclude-newer-span = "P1W"` plus a placeholder timestamp, not a resolved date, so the window moves with each lock. With `S` selected, Ruff flagged a planted `subprocess.run(x, shell=True)` and `pickle.loads(x)`. Ruff's `S` rules are off until selected ([ruff rules][ruff-rules]). S101 (`assert`) is noise in tests. S311 (`random`) and S603/S607 (subprocess without shell) also fire often in data scripts, so add per-file ignores there only after reading the finding.

#### `.pre-commit-config.yaml` (tested)

The `gitleaks` hook runs `gitleaks git --pre-commit --redact --staged --verbose` ([hook definition][gitleaks-hooks]). Its `golang` language makes pre-commit bootstrap Go when it's missing ([pre-commit][pre-commit]). `pre-commit autoupdate --freeze` replaces the tags with SHAs ([pre-commit][pre-commit]).

```yaml
default_install_hook_types: [pre-commit]
repos:
  - repo: https://github.com/gitleaks/gitleaks
    rev: 83d9cd684c87d95d656c1458ef04895a7f1cbd8e # frozen: v8.30.1
    hooks:
      - id: gitleaks
  - repo: https://github.com/zizmorcore/zizmor-pre-commit
    rev: c7d31dc612dffdd4d3b2f2b88b9660d3ab057ee8 # frozen: v1.33.1
    hooks:
      - id: zizmor
  - repo: https://github.com/pre-commit/pre-commit-hooks
    rev: 3e8a8703264a2f4a69428a0aa4dcb512790b2c8c # frozen: v6.0.0
    hooks:
      - id: detect-private-key
      - id: check-added-large-files
```

Tested with pre-commit 4.7.0 on a machine without Go: `validate-config` passes, pre-commit bootstrapped Go for the gitleaks hook, and the hook failed the commit on a staged fake Anthropic key. v6.0.0 is the latest pre-commit-hooks tag. Ruff and oxlint already run through the repo's own lint command, so they are not repeated here.

prek is a Rust reimplementation that reads the same config and is used by CPython, FastAPI and Ruff, but it is still 0.x (v0.6.1) ([prek][prek]). Either tool works with this file.

#### Repository settings script (tested against the REST schema)

The skill ships this as `scripts/apply-repo-settings.mjs` (Node, with `--dry-run`) instead of a bash script. Every request body below validates against the `api.github.com` OpenAPI description (github/rest-api-description, 2026-12-18), and the validator rejects a deliberately bad body. The script has not run against a live repository yet. Changes from the draft: `delete_branch_on_merge` is dropped because it is not a security setting. zizmor is removed from the `code_scanning` rule because the workflow no longer uploads zizmor SARIF. A `required_status_checks` rule requires the `gitleaks` and `zizmor` jobs instead. The script updates an existing `security-baseline` ruleset with `PUT` rather than creating a second one.

The draft:

Endpoints and fields come from the [repos REST docs][gh-rest-repos], [code scanning REST][gh-rest-codeql], [rules REST][gh-rest-rules] and [Actions permissions REST][gh-rest-actions-perms]. All of them need repo admin. A token with `public_repo` scope is enough for public repos.

```bash
#!/usr/bin/env bash
set -euo pipefail
R="${1:?usage: apply-repo-settings.sh owner/repo}"

gh api -X PATCH "repos/$R" --input - <<'EOF'
{"delete_branch_on_merge": true,
 "security_and_analysis": {
	"secret_scanning": {"status": "enabled"},
	"secret_scanning_push_protection": {"status": "enabled"}}}
EOF

gh api -X PUT "repos/$R/vulnerability-alerts"
gh api -X PUT "repos/$R/automated-security-fixes"
gh api -X PUT "repos/$R/private-vulnerability-reporting"

gh api -X PATCH "repos/$R/code-scanning/default-setup" \
	-f state=configured -f query_suite=default

gh api -X PUT "repos/$R/actions/permissions" \
	-F enabled=true -f allowed_actions=all -F sha_pinning_required=true
gh api -X PUT "repos/$R/actions/permissions/workflow" \
	-f default_workflow_permissions=read -F can_approve_pull_request_reviews=false

gh api -X POST "repos/$R/rulesets" --input - <<'EOF'
{"name": "main", "target": "branch", "enforcement": "active",
 "conditions": {"ref_name": {"include": ["~DEFAULT_BRANCH"], "exclude": []}},
 "rules": [
	{"type": "deletion"},
	{"type": "non_fast_forward"},
	{"type": "pull_request", "parameters": {
		"required_approving_review_count": 0,
		"dismiss_stale_reviews_on_push": false,
		"require_code_owner_review": false,
		"require_last_push_approval": false,
		"required_review_thread_resolution": false}},
	{"type": "code_scanning", "parameters": {"code_scanning_tools": [
		{"tool": "CodeQL", "security_alerts_threshold": "high_or_higher", "alerts_threshold": "errors"},
		{"tool": "zizmor", "security_alerts_threshold": "high_or_higher", "alerts_threshold": "errors"}]}}]}
EOF
```

Notes:

- The `pull_request` rule with zero approvals matches the rule in your global CLAUDE.md that nothing goes straight to `main`. A required approval would block you, because you can't approve your own PR ([Scorecard checks][scorecard-checks]).
- The `code_scanning` rule type exists on repo rulesets ([available rules][gh-available-rules]). Its `parameters` shape matches the REST schema (see open question 3).
- `sha_pinning_required` was added to repo-level Actions settings in August 2025 ([changelog][gh-sha-pinning]). It also applies to GitHub-authored actions. Once it's on, an unpinned `uses:` fails the run.
- New personal repos already default to a read-only `GITHUB_TOKEN` ([Actions settings][gh-actions-settings]). The script sets it anyway so older repos match.
- The draft's ruleset POST creates a second ruleset on re-run. The shipped script runs `GET repos/$R/rulesets` first and `PUT`s the existing one.

#### `## Security` block for `CLAUDE.md` and `AGENTS.md`

Write each rule so a command or a grep can check it, and name the check. Anthropic's memory docs say CLAUDE.md instructions "aren't enforced configuration" and that specific, concise rules are followed more consistently ([memory docs][cc-memory]). So every rule here has a CI or hook backstop.

```markdown
## Security

- Secrets live only in `.env*` files, which `.gitignore` lists. Never put a key, token or password in code, tests, fixtures, docs or commit messages. Check: `gitleaks git --staged --redact` exits 0.
- Only variables named `NEXT_PUBLIC_*` reach the browser. Never give a secret that prefix. Check: no `NEXT_PUBLIC_` name contains KEY, SECRET, TOKEN or PASSWORD.
- Call LLM provider APIs only from server code: route handlers, Server Actions, or modules that `import "server-only"`. Never set `dangerouslyAllowBrowser`.
- Every Server Action and route handler checks the session and that the user may touch the record, inside the function. Proxy (middleware) checks don't count.
- Treat model output, fetched pages and user input as untrusted. Never pass them to `dangerouslySetInnerHTML`, `eval`, `new Function`, a shell, or a SQL string. Render Markdown with react-markdown and no `rehype-raw`.
- A tool that an LLM can call and that writes, sends, spends or deletes needs a confirmation step that shows the user the exact action.
- Python: no `shell=True`, `pickle`, `yaml.load` or `verify=False` on untrusted data. Check: `ruff check` passes with the `S` rules on.
- Before adding a dependency, confirm the package name on the registry page. Never add to `allowBuilds`, lower `minimumReleaseAge` or `exclude-newer`, or add a cooldown exclusion without asking.
- Workflows: top-level `permissions: {}`, each action pinned to a full SHA with a version comment, `persist-credentials: false` on checkout, and no `${{ github.event.* }}` inside `run:`. Check: `zizmor .github/workflows` exits 0.
- Never get past a security finding by adding `.gitleaksignore` entries, `gitleaks:allow`, `# noqa: S`, `# nosec`, `zizmor: ignore`, `--no-verify` or `SKIP=`. Fix the code. If the finding is a false positive, stop and ask.
```

Copy the generic rules (secrets, untrusted input, dependencies, no bypasses) into `~/.claude/CLAUDE.md` so they also apply in repos without the baseline. Keep the file under about 200 lines, which the memory docs recommend ([memory docs][cc-memory]).

#### Next.js headers (from the Next.js docs)

`next.config.ts` `headers()` with the values the [Next.js headers docs][next-headers] use, plus the static CSP from the [CSP guide][next-csp]:

```ts
const securityHeaders = [
	{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
	{ key: "X-Content-Type-Options", value: "nosniff" },
	{ key: "Referrer-Policy", value: "origin-when-cross-origin" },
	{ key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), browsing-topics=()" },
	{ key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; font-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests" },
];
```

The static CSP needs `'unsafe-inline'` for scripts. A nonce-based CSP is stronger but forces dynamic rendering and disables static optimization ([CSP guide][next-csp]). Use the nonce version in `proxy.ts` only for apps with auth or user content. A personal static site can keep the static one. The OWASP Secure Headers list is stricter: `Cross-Origin-Embedder-Policy: require-corp` and `Cache-Control: no-store` will break an ordinary site ([OWASP headers_add.json][owasp-headers]).

### Layer C: user-level Claude Code config

Put this in `~/.claude/settings.json` by hand. A plugin can ship hooks and skills but not `permissions` or `sandbox` settings ([plugins reference][cc-plugins-ref]), so the deny rules have to live in user settings either way.

#### Read deny rules

Path rules use gitignore syntax, and a bare name like `.env` matches at any depth ([permissions][cc-permissions]). A Read deny also blocks Edit and Write on that path, and covers Bash commands Claude Code recognizes as readers, such as `cat`, `head`, `tail`, `sed` and `tee`. It does not cover `grep -r` or a script that opens the file itself ([permissions][cc-permissions]).

```json
{
	"permissions": {
		"deny": [
			"Read(.env)",
			"Read(.env.local)",
			"Read(.env.development.local)",
			"Read(.env.production)",
			"Read(.env.production.local)",
			"Read(**/*.pem)",
			"Read(**/*.key)",
			"Read(~/.ssh/**)",
			"Read(~/.aws/**)",
			"Read(~/.config/gh/**)",
			"Read(~/.npmrc)",
			"Read(~/.netrc)"
		]
	}
}
```

The concrete `.env` names avoid `Read(.env.*)`, which would also hide `.env.example`. Deny beats allow, so an allow rule can't carve the example file back out ([permissions][cc-permissions]).

#### PreToolUse gitleaks hook

The `if` field takes one permission rule, such as `Bash(git commit *)`. It checks each subcommand of an `&&` chain, so `git add . && git commit -m x` matches ([hooks][cc-hooks]). Exit code 2 blocks the call and passes stderr to Claude as the reason ([hooks][cc-hooks]).

```json
{
	"hooks": {
		"PreToolUse": [
			{
				"matcher": "Bash",
				"hooks": [
					{
						"type": "command",
						"if": "Bash(git commit *)",
						"command": "\"$HOME\"/.claude/hooks/gitleaks-precommit.sh",
						"timeout": 60
					}
				]
			}
		]
	}
}
```

`~/.claude/hooks/gitleaks-precommit.sh` (composed draft, needs `jq` and `gitleaks`). The tested version is `skills/install-security-baseline/user-config/gitleaks-precommit.sh`. It also scans untracked files that git doesn't ignore, and it exits early unless the command is a `git commit`, because Claude Code runs the hook without the `if` filter when it can't split a command ([hooks][cc-hooks]).

```bash
#!/usr/bin/env bash
# Blocks Claude's `git commit` when gitleaks finds secrets, or when the commit skips hooks.
set -u
input=$(cat)
cmd=$(jq -r '.tool_input.command // empty' <<<"$input")
cwd=$(jq -r '.cwd // empty' <<<"$input")

if grep -Eq -- '--no-verify|(^|[[:space:]])-n([[:space:]]|$)|SKIP=' <<<"$cmd"; then
	echo "Blocked: don't skip git hooks. Fix whatever the hook reports." >&2
	exit 2
fi

cd "$cwd" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
command -v gitleaks >/dev/null || { echo "Blocked: gitleaks is not installed (brew install gitleaks)." >&2; exit 2; }

# The hook runs before the whole Bash command, so in `git add -A && git commit`
# nothing is staged yet. Scan the index and the working-tree diff.
if ! out=$({ gitleaks git --pre-commit --staged --redact --no-banner . && gitleaks git --pre-commit --redact --no-banner . ; } 2>&1); then
	echo "Blocked: gitleaks found possible secrets. Move them to a gitignored .env file and rotate any real key." >&2
	echo "$out" >&2
	exit 2
fi
exit 0
```

What this hook misses ([permissions][cc-permissions], [hooks][cc-hooks]):

- It only fires on Claude's Bash tool calls. Your own commits from a terminal or IDE go through the repo's pre-commit hook and push protection instead.
- In this draft, brand-new untracked files added in the same command are in neither diff. The tested version scans them.
- `git -C dir commit` (unverified whether the `if` rule matches it), `sh -c 'git commit'`, a script or npm task that commits, and commits made through an MCP server don't match the `if` rule.
- The `-n` pattern also matches `-n` in a commit message. Loosen it if that gets in the way.

These gaps are why CI and push protection are the real gate, and the hook is an early warning.

#### Optional extras

- **SessionStart nudge.** A SessionStart hook's stdout is added to Claude's context ([hooks][cc-hooks]). A script that greps `CLAUDE.md` for the security block's start marker, and prints "This repo has no security baseline; offer to run install-security-baseline" when it's missing, gets new repos set up without you having to remember. It should offer, not install, because your global CLAUDE.md asks for a plan first.
- **Anthropic's security-guidance plugin** has Claude review its own edits for security issues, and fix them, during the session ([security guidance][cc-security-guidance]). It is worth a trial. It adds model calls, and nothing here measures its catch rate.
- **`/security-review`** reviews the branch diff against `origin`'s default branch ([commands][cc-commands]). Run it by hand before merging anything that touches auth or LLM tool calls.
- **Sandbox.** Off by default, and the docs say Bash sandboxing "isn't a security boundary" unless unsandboxed commands are disallowed ([sandboxing][cc-sandboxing]). Worth trying later with `allowUnsandboxedCommands: false`, but it will need a network allowlist per stack.

## Delivery mechanisms compared

| Mechanism | What it delivers | How updates reach repos | Failure mode | Verdict |
|---|---|---|---|---|
| Install skill (lint-rules pattern) | Files, CLAUDE.md block, and settings through the `gh api` script | Re-run the skill. Dependabot bumps pins in between. | Forgetting to run it. The SessionStart nudge covers that. | **Use** |
| Account defaults and `.github` repo | Dependabot defaults, `SECURITY.md`, push protection for yourself | Live, nothing to copy | Can be turned off per repo. Adds no CI. | **Use** |
| User-level Claude Code settings | Agent-time blocking: hook, deny rules, rules in CLAUDE.md | One file on your machine | Only covers Claude's tool calls, and Bash patterns can be bypassed | **Use** |
| CI plus push protection | The checks that actually block a merge or a push | Pinned per repo | Findings only block a merge when a ruleset requires them | **Use** (delivered by the skill) |
| Template repo | Files only. The docs say nothing about copying settings, rulesets or secrets ([templates][gh-template]). | Never. A child starts as one commit with no link back ([creating from a template][gh-template-create]). | Useless when a project starts from `create-next-app` or `uv init` | Skip |
| Reusable workflow | CI logic in one place | Caller pins a SHA, so every repo still needs a bump PR | Every repo still needs a caller file. A tag pin means a compromise of the baseline repo reaches every repo. `secrets: inherit` between two repos of one personal account is unverified ([reusing workflows][gh-reusable]). | Skip for now, revisit past about 10 active repos |
| Global git hook (`core.hooksPath`) | gitleaks on every commit on this machine | One file | Replaces per-repo hooks. pre-commit refuses to install while it's set ([pre-commit source][pre-commit-install]). Husky's local hooks path silently overrides it ([husky][husky]). | Skip. Git's config-based `hook.<name>.event` hooks run alongside repo hooks ([git-hook][git-hook]), but which Git release made `git commit` run them is unverified. |
| Plugin bundling skill and hooks | Install skill, hooks and a `bin/` helper, versioned through a marketplace ([plugins][cc-plugins-ref], [marketplaces][cc-marketplaces]) | Bump the plugin version | Can't carry permissions or sandbox settings | Later, if you want the setup on a second machine |

The install skill wins because it is the only mechanism that covers files, per-repo settings and agent instructions together, and you already maintain one. Templates and reusable workflows each cover one slice and still need a per-repo step. GitHub reserves the features that would remove the per-repo step (security configurations, account-wide rulesets, required workflows) for organizations.

## Standards and what they mean here

**OWASP Top 10:2025 (web).** It is the current edition. A03 Software Supply Chain Failures and A10 Mishandling of Exceptional Conditions are new, and SSRF merged into A01 Broken Access Control ([OWASP Top 10:2025][owasp-top10]). For a small Next.js or Python app the practical items are: an ownership check in every handler (A01), headers and no debug output in production (A02), lockfiles, cooldowns and pinned actions (A03), a maintained auth library (A04, A07), parameterized queries and no raw HTML (A05), and failing closed when an exception hits an auth path (A10).

**OWASP Top 10 for LLM Applications 2026.** It was announced 2026-09-01 and replaces the 2025 list ([announcement][owasp-llm-2026-announce], [list][owasp-llm-2026]). The order is LLM01 Prompt Injection, LLM02 Sensitive Information Disclosure, LLM03 Excessive Agency, LLM04 Supply Chain, LLM05 Data and Model Poisoning, LLM06 Unbounded Consumption, LLM07 Misinformation, LLM08 Hidden Context Exposure, LLM09 Vector and Embedding Weaknesses, LLM10 Improper Output Handling. The mitigations that apply to a solo LLM app:

- Keep credentials and state-changing logic in app code, and check each tool call in code at the moment it runs, not by asking the model ([LLM01:2026][owasp-llm01]).
- Strip invisible Unicode (tag-block, zero-width and variation-selector characters) from content as it comes in ([LLM01:2026][owasp-llm01]).
- The "Rule of Two": an agent that has untrusted input, sensitive data, and the ability to change state or communicate externally needs approval for each action ([LLM01:2026][owasp-llm01]).
- Give agents the fewest tools with strict input schemas, and no open-ended shell ([LLM03:2026][owasp-llm03]).
- Set hard spend caps and limits on agent steps, recursion depth and time ([LLM06:2026][owasp-llm06]).
- Don't auto-render Markdown images or link previews from model output, because image URLs can carry data out ([LLM10:2026][owasp-llm10]).
- Keep secrets out of system prompts ([LLM02:2026][owasp-llm02]).

Anthropic's guidance adds three habits: put third-party content only in `tool_result` blocks, say where it came from, and tell the model in the system prompt that tool content is data ([Anthropic, mitigate jailbreaks][anthropic-injection]).

**OpenSSF Scorecard.** Free for public repos through `ossf/scorecard-action` ([scorecard-action][scorecard-action]). A solo repo can pass most checks: Dangerous-Workflow, Token-Permissions, Pinned-Dependencies, Dependency-Update-Tool, SAST, Security-Policy, Vulnerabilities, License. It can't pass Code-Review, which needs a reviewer other than the committer, or Contributors, which needs people from several organizations. Branch-Protection stops at 3/10 without required reviewers ([checks][scorecard-checks]). The baseline gets you most of the reachable score without running Scorecard. Whether Pinned-Dependencies accepts GitHub's new workflow lockfile is unverified.

**OpenSSF Best Practices badge.** The passing level has 67 criteria, mostly self-attested, many answerable "N/A" ([criteria][bestpractices]). The baseline already covers its security items. It only adds value for a package you want strangers to depend on.

**SLSA.** v1.2 is current ([SLSA spec][slsa-spec]). GitHub artifact attestations (`actions/attest@v4`) give Build L2, or L3 when the build runs in a reusable workflow, and they're free for public repos ([attestations][gh-attestations]). npm trusted publishing generates provenance automatically for public packages ([npm trusted publishers][npm-trusted]). This matters only for things you publish, such as an npm package or a release binary. A deployed site gains nothing from it.

**GitHub Actions hardening.** The [secure-use reference][gh-actions-secure-use] boils down to four rules: pin full SHAs from the action's own repo, give the token least privilege per job, pass untrusted values through `env:` instead of inlining `${{ }}` in `run:`, and never check out PR code in `pull_request_target` or `workflow_run`. Since 2026-12-02, `pull_request_target` is blocked by default in public repos unless an event policy allows it ([changelog][gh-prt-blocked]). I found no post confirming that enforcement went live on schedule. GitHub also shipped a workflow lockfile (`.github/workflows/actions.lock`, generated by `gh actions-lock`), GA in October 2026. Its docs say SHA pinning in the workflow files is "no longer necessary" once a repo adopts it ([lockfile concept][gh-lockfile]). I'd stay on SHA pins for now: zizmor, CodeQL's `actions-unpinned-tag` query and Scorecard all read SHA pins, and whether they accept the lockfile is unverified.

## Tools comparison

Speed and false-positive rates have no primary benchmarks. Those cells are judgments from how each tool works, marked "est.".

| Layer | Tool | Catches | Noise | Cost on public repos | Speed | Fit | Pick |
|---|---|---|---|---|---|---|---|
| Secrets | GitHub secret scanning and push protection | Partner patterns, incl. Anthropic and OpenAI. Providers revoke leaked keys. ([patterns][gh-patterns]) | Low | Free. Validity checks and AI-detected passwords are not free ([GHAS][gh-ghas], [validity checks][gh-validity]). | Server-side, at push | Always on | Yes |
| Secrets | gitleaks 8.30.1 | Regex and entropy over diffs and history | Medium, no live verification (est.) | Free, MIT. The action needs no license on personal accounts. ([gitleaks][gitleaks]) | Fast, offline (est.) | Pre-commit and CI | Yes. It is feature-complete and gets security patches only ([README][gitleaks]). |
| Secrets | Betterleaks 2.0.3 | gitleaks successor that adds validate and revoke ([betterleaks][betterleaks]) | Not assessed | Free, MIT | Not assessed | Pre-commit and CI | Watch. The repo started in 2026-02. |
| Secrets | TruffleHog 3.100 | 700+ detectors with live verification ([trufflehog][trufflehog]) | Low with `--results=verified` | Free, AGPL-3.0 | Slower, calls provider APIs | CI. Use `--fail --fail-on-scan-errors`. | Optional |
| Deps | Dependabot | Version and security updates. 3-day default cooldown. | PR volume unless grouped | Free | n/a | Server-side | Yes |
| Deps | Renovate | Same, plus digest pinning and `minimumReleaseAge` ([best-practices preset][renovate-preset]) | Configurable | Free hosted app ([Mend][renovate-mend]) | Runs every 4h | Server-side | No. Dependabot is enough, and Renovate adds another app to manage. |
| Deps | OSV-Scanner 2.8 | Known vulns in pnpm and uv lockfiles | Low in PR-diff mode | Free, Apache-2.0 | Fast (est.) | CI | Yes |
| Deps | `pnpm audit` / `uv audit` | Known vulns, GHSA and OSV respectively ([pnpm audit][pnpm-audit], [uv CLI][uv-cli]) | Low | Free | Fast | Local | Manual. `uv audit` is still listed under preview features. |
| Deps | pip-audit 2.10 | Known Python vulns | Low | Free | Network-bound | CI | No. It can't read `uv.lock` directly ([pip-audit][pip-audit]), and OSV-Scanner can. |
| Deps | Socket | Malware, typosquats, install scripts ([Socket for GitHub][socket-gh]) | Medium on install-script alerts (est.) | Free tier: 1 seat, 1,000 scans a month ([pricing][socket-pricing]) | PR app | PR app, plus `sfw` as an install wrapper ([sfw][socket-sfw]) | Optional. Cooldowns cover most of the same risk. |
| Deps | pnpm / npm / uv cooldown and script blocking | Fresh malicious versions, postinstall payloads | Low | Free | n/a | Repo config | Yes, the most value per line of config |
| SAST | CodeQL default setup | Cross-function taint for JS/TS and Python, plus 26 Actions queries ([Actions queries][codeql-actions]) | Low on the `default` suite ([suites][gh-codeql-suites]) | Free, plus Autofix | Minutes per run (est.) | CI only | Yes |
| SAST | Semgrep CE | Pattern rules, taint within one function only ([Pro vs OSS][semgrep-pro-oss]) | Medium | Free, but registry rules are licensed for internal use and may not be redistributed ([rules license][semgrep-license]) | Fast | CI and pre-commit | No. `p/nextjs` has 0 rules and `p/react` has 4 ([registry][semgrep-registry]). |
| SAST | Semgrep AppSec Platform free | Adds cross-file Pro rules and SCA | Lower | Free for unlimited public repos, but needs an account and `SEMGREP_APP_TOKEN` ([pricing][semgrep-pricing]) | n/a | CI | Optional second opinion |
| Lint | Oxlint built-ins | `no-eval` (on by default), `no-implied-eval`, `no-new-func`, `react/no-danger`, `react/jsx-no-script-url` (off by default) ([oxlint rules][oxlint-rules]) | Low | Free | Very fast | Pre-commit and CI | Yes: add these to a lint-rules security tier |
| Lint | eslint-plugin-no-unsanitized via Oxlint jsPlugins | `innerHTML`, `insertAdjacentHTML`, `document.write` ([no-unsanitized][no-unsanitized]) | Low to medium | Free | Fast | Pre-commit | Try. Oxlint JS plugins are alpha and can't run rules that need type info ([jsPlugins][oxlint-jsplugins]). Loading this plugin is untested. |
| Lint | eslint-plugin-security | Child process, unsafe regex, bidi characters | High. Its README warns of many false positives, and `detect-object-injection` flags every `obj[key]`. ([README][eslint-security]) | Free | Fast | Pre-commit | Subset only: bidi and invisible characters, `detect-eval-with-expression`, `detect-child-process`, `detect-unsafe-regex` |
| Actions | zizmor 1.33 | 42 audits: template injection, dangerous triggers, excessive permissions, unpinned uses, cache poisoning ([audits][zizmor-audits]) | Low in the default persona | Free | Seconds | Pre-commit and CI | Yes |
| Actions | actionlint 1.7 | Workflow syntax and shellcheck ([actionlint][actionlint]) | Low | Free | Seconds | Pre-commit | Optional, for correctness rather than security |
| Actions | harden-runner | Runtime egress monitoring ([harden-runner][harden-runner]) | n/a | Free tier on public repos with GitHub-hosted runners | Small overhead | CI | No. It sends runner telemetry to a third party. |
| Python | Ruff `S` | Bandit checks inside Ruff | Medium (S101, S311, S603) | Free | Very fast | Pre-commit and CI | Yes |
| Python | Bandit 1.9 | Same checks | Medium | Free | Slower than Ruff | CI | No. It duplicates Ruff `S`. |
| Review | `claude-code-security-review` Action | LLM review of PR diffs ([repo][cc-security-review-action]) | Filtered by the model | Paid per run through your API key | Up to 20 min | CI | No for public PRs. Its README says it is "not hardened against prompt injection attacks" and should only review trusted PRs. |

For lint-rules specifically: a security tier could turn on the Oxlint built-ins above and add two custom rules. One bans `dangerouslyAllowBrowser: true`. The other flags `process.env.NEXT_PUBLIC_*` names containing KEY, SECRET or TOKEN. Both are proposals, not existing rules.

## Not worth it for a solo developer

- **Required PR approvals and code owners.** You can't approve your own PR, so a required approval blocks every merge or forces a bypass, which Scorecard then counts against you ([Scorecard checks][scorecard-checks]).
- **Chasing a full Scorecard score.** Code-Review and Contributors can't pass with one person, and Fuzzing makes little sense for a web app ([checks][scorecard-checks]).
- **The Best Practices badge.** It is mostly self-attestation of things the baseline already does ([criteria][bestpractices]).
- **SLSA L3 or provenance for deployed apps.** Use attestations only for things other people install.
- **Semgrep alongside CodeQL by default.** CodeQL covers the same languages with deeper free analysis. The useful Semgrep packs for this stack are thin, and the rules license forbids vendoring them into the baseline ([rules license][semgrep-license]).
- **TruffleHog in pre-commit.** Verification makes a network call on every commit. gitleaks plus push protection already covers that point.
- **Paid secret features.** Validity checks need an org with Secret Protection ([validity checks][gh-validity]). AI-detected generic secrets are billed ([GHAS][gh-ghas]).
- **Dependency review action.** The current GHAS table lists it as unavailable on public repos without Code Security ([GHAS][gh-ghas]). That contradicts its long-standing free availability, so it is unverified. OSV-Scanner's PR mode does the same job either way.
- **Safety CLI.** It requires an account, and its free plan is for non-commercial use ([safety][safety]).
- **Bandit next to Ruff, `@microsoft/eslint-plugin-sdl`** (archived, [repo][ms-sdl]), and **the full eslint-plugin-security set** (noisy).
- **harden-runner and Socket paid tiers.** They add third-party services, and cooldowns already handle most of the risk they target.
- **Template repos and a global `core.hooksPath`.** See the delivery comparison.
- **`claude-code-security-review` on public PRs.** It is paid and exposed to prompt injection. Use `/security-review` locally instead.

## Open questions to test before building the skill

Answered 2026-12-20. "Tested" means run locally. "Confirmed" means read in primary docs or source, without a live run.

1. **pnpm's two-document lockfile. Tested: both tools read it.** pnpm 12.30.1 writes a boot document first when `package.json` has a `packageManager` field ([lockfile docs][pnpm-lockfile]). On that file, OSV-Scanner 2.7.1 and 2.8.0 both found 19 packages, including pnpm's own binaries from the boot document, and reported the 5 known vulnerabilities in the planted `lodash@4.17.20` and `minimist@1.2.5`. Dependabot's parser has a test that decodes only the project document of a multi-document lockfile, added with pnpm 11 support on 2026-07-28, and it lists pnpm 7 to 12 as supported ([dependabot-core pnpm_lock_spec.rb][dependabot-pnpm-spec], [pnpm_package_manager.rb][dependabot-pnpm-versions]). Dependabot was not run live.
2. **Repo push protection default. Answered from existing repos.** `andrewhcli/lint-rules` was created public on 2026-12-21 UTC and has secret scanning and push protection on. `andrewhcli/personal-site` was created private, transferred, then made public, and has both off. So a repo created public gets them, and a repo that turns public later does not. The settings script turns both on either way.
3. **`code_scanning` ruleset parameters. Confirmed against the REST schema.** `code_scanning_tools` items take `tool`, `security_alerts_threshold` (`none`, `critical`, `high_or_higher`, `medium_or_higher`, `all`) and `alerts_threshold` (`none`, `errors`, `errors_and_warnings`, `all`). The full ruleset body, and every other request body in the settings script, validates against `api.github.com.json` from github/rest-api-description. The rule requires code scanning results for both the commit and the target ref. The script has not run against a live repo yet.
4. **Oxlint loading `eslint-plugin-no-unsanitized`. Tested: it works.** Oxlint 1.98.0 loaded `eslint-plugin-no-unsanitized` 4.1.5 through `jsPlugins`. It flagged `el.innerHTML = html`, `insertAdjacentHTML` and `document.write` with a parameter. It did not flag `textContent` or an `innerHTML` assignment of a string literal.
5. **`pull_request_target` enforcement. Confirmed live.** A changelog post on 2026-12-02 announced the start ([changelog][gh-prt-live]). A github/docs commit on 2026-12-15 changed the docs to say "By default, GitHub blocks the `pull_request_target` event in public repositories". The block covers public repos that were on the default policy. A repo allows the event again under Settings, Actions, Policies, or through `POST /repos/{owner}/{repo}/actions/policies` with a `restrict_action_events` rule whose `allowed_events` includes `pull_request_target`. The same policies offer `require_lockfile` and `restrict_actions_actors` rules. Not tested on a repo.
6. **Workflow lockfile in place of SHA pins. Confirmed: partly accepted.** zizmor accepts it experimentally since v1.32.0 for `unpinned-uses` and related audits, but still flags reusable workflow calls, composite actions and Docker images. CodeQL's `actions/unpinned-tag` skips lockfile-pinned references since CodeQL CLI 2.27.1. GitHub's `sha_pinning_required` accepts the lockfile for onboarded workflows ([lockfile concept][gh-lockfile]). OpenSSF Scorecard v5.7.0 does not: lockfile support is an open PR ([scorecard#5247][scorecard-lockfile-pr]), and issue [scorecard#5533][scorecard-lockfile-issue] reports lockfile-pinned actions still flagged. The baseline stays on SHA pins.
7. **Account Code security defaults. Confirmed from docs, not the live page.** The docs show new-repo defaults on a personal account for the dependency graph, Dependabot alerts and Dependabot security updates only. Secret scanning, private vulnerability reporting and CodeQL default setup are per repository, or through organization security configurations. Push protection for yourself is a user setting and is on by default. Andrew should glance at the live page once while doing the account checklist.

## Sources

Standards

- [OWASP Top 10:2025][owasp-top10]
- [OWASP Top 10 for LLM Applications 2026][owasp-llm-2026], [announcement][owasp-llm-2026-announce], [LLM01][owasp-llm01], [LLM02][owasp-llm02], [LLM03][owasp-llm03], [LLM06][owasp-llm06], [LLM10][owasp-llm10]
- [OpenSSF Scorecard checks][scorecard-checks], [scorecard-action][scorecard-action]
- [OpenSSF Best Practices criteria][bestpractices]
- [SLSA spec][slsa-spec]
- [OWASP Secure Headers headers_add.json][owasp-headers]

GitHub

- [Push protection][gh-push-protection], [push protection for users][gh-user-push-protection], [2024 default changelog][gh-pp-default-2024]
- [Supported secret scanning patterns data][gh-patterns], [validity checks gating][gh-validity]
- [About GitHub Advanced Security (feature table)][gh-ghas]
- [Personal account security settings reference][gh-personal-account-ref], [security configurations][gh-security-configs]
- [Default community health files][gh-community-health], [private vulnerability reporting][gh-pvr]
- [About rulesets][gh-rulesets], [available rules][gh-available-rules], [rules REST][gh-rest-rules]
- [Repos REST][gh-rest-repos], [code scanning REST][gh-rest-codeql], [Actions permissions REST][gh-rest-actions-perms]
- [About CodeQL code scanning][gh-codeql-about], [default setup][gh-codeql-default], [query suites][gh-codeql-suites], [Copilot Autofix][gh-autofix], [CodeQL Actions queries][codeql-actions]
- [Actions secure use reference][gh-actions-secure-use], [Actions repo settings][gh-actions-settings], [SHA pinning policy changelog][gh-sha-pinning], [pull_request_target default block][gh-prt-blocked], [workflow lockfiles][gh-lockfile]
- [Artifact attestations][gh-attestations]
- [Template repos][gh-template], [creating from a template][gh-template-create], [reusing workflows][gh-reusable], [workflow templates][gh-workflow-templates]
- [Dependabot options reference][dependabot-options], [default cooldown changelog][dependabot-cooldown-default], [Dependabot for actions][gh-dependabot-actions]
- [npm 12 breaking changes changelog][npm12]

Tools

- [gitleaks][gitleaks], [gitleaks hooks][gitleaks-hooks], [gitleaks-action][gitleaks-action], [Betterleaks][betterleaks], [TruffleHog][trufflehog]
- [OSV-Scanner lockfiles][osv-lockfiles], [OSV-Scanner action][osv-action]
- [pnpm supply chain security][pnpm-supply-chain], [pnpm settings][pnpm-settings], [pnpm build settings][pnpm-build], [pnpm resolution settings][pnpm-resolution], [pnpm audit][pnpm-audit]
- [npm config definitions][npm-config], [npm trusted publishers][npm-trusted]
- [uv dependency cooldowns][uv-cooldown], [uv CLI][uv-cli], [pip-audit][pip-audit], [Ruff rules][ruff-rules], [Safety][safety]
- [Renovate best-practices preset][renovate-preset], [Mend hosted Renovate][renovate-mend]
- [Socket pricing][socket-pricing], [Socket for GitHub][socket-gh], [sfw][socket-sfw]
- [Semgrep pricing][semgrep-pricing], [Semgrep Pro vs OSS][semgrep-pro-oss], [Semgrep rules license][semgrep-license], [Semgrep registry][semgrep-registry]
- [zizmor audits][zizmor-audits], [zizmor usage][zizmor-usage], [zizmor integrations][zizmor-integrations], [actionlint][actionlint], [harden-runner][harden-runner]
- [Oxlint rules][oxlint-rules], [Oxlint JS plugins][oxlint-jsplugins], [eslint-plugin-security][eslint-security], [eslint-plugin-no-unsanitized][no-unsanitized], [@microsoft/eslint-plugin-sdl][ms-sdl]
- [pre-commit][pre-commit], [pre-commit install source][pre-commit-install], [prek][prek], [husky][husky], [git-hook][git-hook]

Next.js and LLM providers

- [Next.js env vars][next-env], [data security][next-data-security], [CSP][next-csp], [headers][next-headers]
- [Anthropic API key safety][anthropic-keys], [Anthropic workspaces][anthropic-workspaces], [Anthropic prompt injection guidance][anthropic-injection], [Anthropic TS SDK][anthropic-sdk-ts], [OpenAI account security][openai-secure]

Claude Code

- [Hooks][cc-hooks], [hooks guide][cc-hooks-guide], [permissions][cc-permissions], [memory][cc-memory], [sandboxing][cc-sandboxing], [plugins reference][cc-plugins-ref], [plugin marketplaces][cc-marketplaces], [commands][cc-commands], [security guidance plugin][cc-security-guidance], [claude-code-security-review][cc-security-review-action]

[owasp-top10]: https://top10.owasp.org/2025/0x00_2025-Introduction/
[owasp-llm-2026]: https://genai.owasp.org/top-10-for-llm-applications-2026/
[owasp-llm-2026-announce]: https://genai.owasp.org/2026/09/01/owasp-genai-security-project-unveils-2026-top-10-for-llm-applications-new-agent-control-standard-and-sponsors-as-community-tops-30000-members/
[owasp-llm01]: https://genai.owasp.org/llm2026/llm012026-prompt-injection/
[owasp-llm02]: https://genai.owasp.org/llm2026/llm022026-sensitive-information-disclosure/
[owasp-llm03]: https://genai.owasp.org/llm2026/llm032026-excessive-agency/
[owasp-llm06]: https://genai.owasp.org/llm2026/llm062026-unbounded-consumption/
[owasp-llm10]: https://genai.owasp.org/llm2026/llm102026-improper-output-handling/
[scorecard-checks]: https://github.com/ossf/scorecard/blob/main/docs/checks.md
[scorecard-action]: https://github.com/ossf/scorecard-action
[bestpractices]: https://www.bestpractices.dev/en/criteria/0
[slsa-spec]: https://slsa.dev/spec/v1.2/build-track-basics
[owasp-headers]: https://raw.githubusercontent.com/OWASP/www-project-secure-headers/master/ci/headers_add.json
[gh-push-protection]: https://docs.github.com/en/code-security/concepts/secret-security/push-protection
[gh-user-push-protection]: https://docs.github.com/en/code-security/how-tos/secure-your-secrets/prevent-future-leaks/manage-user-push-protection
[gh-pp-default-2024]: https://github.blog/changelog/2024-03-11-secret-scanning-and-push-protection-are-enabled-by-default-on-new-public-repositories/
[gh-patterns]: https://github.com/github/docs/blob/main/src/secret-scanning/data/pattern-docs/fpt/public-docs.yml
[gh-validity]: https://github.com/github/docs/blob/main/data/reusables/gated-features/partner-pattern-validity-check-ghas.md
[gh-ghas]: https://docs.github.com/en/get-started/learning-about-github/about-github-advanced-security
[gh-personal-account-ref]: https://docs.github.com/en/account-and-profile/reference/personal-account-reference
[gh-security-configs]: https://docs.github.com/en/code-security/concepts/security-at-scale/about-security-configurations
[gh-community-health]: https://docs.github.com/en/communities/setting-up-your-project-for-healthy-contributions/creating-a-default-community-health-file
[gh-pvr]: https://docs.github.com/en/code-security/how-tos/report-and-fix-vulnerabilities/configure-vulnerability-reporting/configure-for-a-repository
[gh-rulesets]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets
[gh-available-rules]: https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/available-rules-for-rulesets
[gh-rest-rules]: https://docs.github.com/en/rest/repos/rules
[gh-rest-repos]: https://docs.github.com/en/rest/repos/repos
[gh-rest-codeql]: https://docs.github.com/en/rest/code-scanning/code-scanning
[gh-rest-actions-perms]: https://docs.github.com/en/rest/actions/permissions
[gh-codeql-about]: https://docs.github.com/en/code-security/code-scanning/introduction-to-code-scanning/about-code-scanning-with-codeql
[gh-codeql-default]: https://docs.github.com/en/code-security/code-scanning/enabling-code-scanning/configuring-default-setup-for-code-scanning
[gh-codeql-suites]: https://docs.github.com/en/code-security/code-scanning/managing-your-code-scanning-configuration/codeql-query-suites
[gh-autofix]: https://docs.github.com/en/code-security/code-scanning/managing-code-scanning-alerts/about-autofix-for-codeql-code-scanning
[codeql-actions]: https://codeql.github.com/codeql-query-help/actions/
[gh-actions-secure-use]: https://docs.github.com/en/actions/reference/security/secure-use
[gh-actions-settings]: https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/enabling-features-for-your-repository/managing-github-actions-settings-for-a-repository
[gh-sha-pinning]: https://github.blog/changelog/2025-08-15-github-actions-policy-now-supports-blocking-and-sha-pinning-actions/
[gh-prt-blocked]: https://github.blog/changelog/2026-11-02-pull_request_target-blocked-by-default-december-2/
[gh-lockfile]: https://docs.github.com/en/actions/concepts/security/workflow-dependency-lockfiles
[gh-prt-live]: https://github.blog/changelog/2026-12-02-github-actions-will-block-pull-request-target-by-default-in-affected-public-repo/
[scorecard-lockfile-pr]: https://github.com/ossf/scorecard/pull/5247
[scorecard-lockfile-issue]: https://github.com/ossf/scorecard/issues/5533
[dependabot-pnpm-spec]: https://github.com/dependabot/dependabot-core/blob/main/npm_and_yarn/spec/dependabot/npm_and_yarn/file_parser/pnpm_lock_spec.rb
[dependabot-pnpm-versions]: https://github.com/dependabot/dependabot-core/blob/main/npm_and_yarn/lib/dependabot/npm_and_yarn/pnpm_package_manager.rb
[pnpm-lockfile]: https://github.com/pnpm/pnpm.io/blob/main/docs/lockfile.md
[gh-attestations]: https://docs.github.com/en/actions/concepts/security/artifact-attestations
[gh-template]: https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-template-repository
[gh-template-create]: https://docs.github.com/en/repositories/creating-and-managing-repositories/creating-a-repository-from-a-template
[gh-reusable]: https://docs.github.com/en/actions/reference/workflows-and-actions/reusing-workflow-configurations
[gh-workflow-templates]: https://docs.github.com/en/actions/how-tos/reuse-automations/create-workflow-templates
[dependabot-options]: https://docs.github.com/en/code-security/reference/supply-chain-security/dependabot-options-reference
[dependabot-cooldown-default]: https://github.blog/changelog/2026-07-14-dependabot-version-updates-introduce-default-package-cooldown/
[gh-dependabot-actions]: https://docs.github.com/en/code-security/dependabot/working-with-dependabot/keeping-your-actions-up-to-date-with-dependabot
[npm12]: https://github.blog/changelog/2026-06-24-upcoming-breaking-changes-for-npm-v12/
[gitleaks]: https://github.com/gitleaks/gitleaks
[gitleaks-hooks]: https://github.com/gitleaks/gitleaks/blob/master/.pre-commit-hooks.yaml
[gitleaks-action]: https://github.com/gitleaks/gitleaks-action
[betterleaks]: https://github.com/betterleaks/betterleaks
[trufflehog]: https://github.com/trufflesecurity/trufflehog
[osv-lockfiles]: https://github.com/google/osv-scanner/blob/main/docs/supported_languages_and_lockfiles.md
[osv-action]: https://github.com/google/osv-scanner/blob/main/docs/github-action.md
[pnpm-supply-chain]: https://pnpm.io/supply-chain-security
[pnpm-settings]: https://pnpm.io/settings
[pnpm-build]: https://github.com/pnpm/pnpm.io/blob/main/docs/settings/build.md
[pnpm-resolution]: https://github.com/pnpm/pnpm.io/blob/main/docs/settings/dependency-resolution.md
[pnpm-audit]: https://github.com/pnpm/pnpm.io/blob/main/docs/cli/audit.md
[npm-config]: https://github.com/npm/cli/blob/HEAD/workspaces/config/lib/definitions/definitions.js
[npm-trusted]: https://docs.npmjs.com/trusted-publishers
[uv-cooldown]: https://docs.astral.sh/uv/concepts/resolution/#dependency-cooldowns
[uv-cli]: https://docs.astral.sh/uv/reference/cli/
[pip-audit]: https://github.com/pypa/pip-audit
[ruff-rules]: https://docs.astral.sh/ruff/rules/#flake8-bandit-s
[safety]: https://github.com/pyupio/safety
[renovate-preset]: https://github.com/renovatebot/renovate/blob/main/lib/config/presets/internal/config.preset.ts
[renovate-mend]: https://docs.renovatebot.com/mend-hosted/overview/
[socket-pricing]: https://socket.dev/pricing
[socket-gh]: https://docs.socket.dev/docs/socket-for-github
[socket-sfw]: https://github.com/SocketDev/sfw-free
[semgrep-pricing]: https://semgrep.dev/pricing
[semgrep-pro-oss]: https://docs.semgrep.dev/semgrep-pro-vs-oss
[semgrep-license]: https://semgrep.dev/legal/rules-license
[semgrep-registry]: https://semgrep.dev/c/p/nextjs
[zizmor-audits]: https://docs.zizmor.sh/audits/
[zizmor-usage]: https://docs.zizmor.sh/usage/
[zizmor-integrations]: https://docs.zizmor.sh/integrations/
[actionlint]: https://github.com/rhysd/actionlint
[harden-runner]: https://github.com/step-security/harden-runner
[oxlint-rules]: https://oxc.rs/docs/guide/usage/linter/rules.html
[oxlint-jsplugins]: https://oxc.rs/docs/guide/usage/linter/js-plugins.html
[eslint-security]: https://github.com/eslint-community/eslint-plugin-security
[no-unsanitized]: https://github.com/mozilla/eslint-plugin-no-unsanitized
[ms-sdl]: https://github.com/microsoft/eslint-plugin-sdl
[pre-commit]: https://pre-commit.com/
[pre-commit-install]: https://github.com/pre-commit/pre-commit/blob/main/pre_commit/commands/install_uninstall.py
[prek]: https://github.com/j178/prek
[husky]: https://github.com/typicode/husky/blob/main/index.js
[git-hook]: https://git-scm.com/docs/git-hook
[next-env]: https://nextjs.org/docs/app/guides/environment-variables
[next-data-security]: https://nextjs.org/docs/app/guides/data-security
[next-csp]: https://nextjs.org/docs/app/guides/content-security-policy
[next-headers]: https://nextjs.org/docs/app/api-reference/config/next-config-js/headers
[anthropic-keys]: https://support.claude.com/en/articles/9767949-api-key-best-practices-keeping-your-keys-safe-and-secure
[anthropic-workspaces]: https://platform.claude.com/docs/en/manage-claude/workspaces
[anthropic-injection]: https://platform.claude.com/docs/en/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks
[anthropic-sdk-ts]: https://github.com/anthropics/anthropic-sdk-typescript
[openai-secure]: https://help.openai.com/en/articles/8304786-how-can-i-keep-my-openai-accounts-secure
[cc-hooks]: https://code.claude.com/docs/en/hooks
[cc-hooks-guide]: https://code.claude.com/docs/en/hooks-guide
[cc-permissions]: https://code.claude.com/docs/en/permissions
[cc-memory]: https://code.claude.com/docs/en/memory
[cc-sandboxing]: https://code.claude.com/docs/en/sandboxing
[cc-plugins-ref]: https://code.claude.com/docs/en/plugins-reference
[cc-marketplaces]: https://code.claude.com/docs/en/plugin-marketplaces
[cc-commands]: https://code.claude.com/docs/en/commands
[cc-security-guidance]: https://code.claude.com/docs/en/security-guidance
[cc-security-review-action]: https://github.com/anthropics/claude-code-security-review
