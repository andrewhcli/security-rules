# security-rules

A default security setup for public repositories, delivered as an agent skill, `install-security-baseline`. It is built for a solo developer working in TypeScript and Python with coding agents.

## Quick start

Add the skill to your agent:

```bash
npx skills add andrewhcli/security-rules --skill install-security-baseline
```

Then ask the agent: "Add the security baseline to this repository." The agent follows [SKILL.md](skills/install-security-baseline/SKILL.md). It writes the files, checks the repository still installs, and shows you every GitHub settings call before it runs any.

Without an agent, from the root of your repository:

```bash
git clone --depth 1 https://github.com/andrewhcli/security-rules /tmp/security-rules
node /tmp/security-rules/skills/install-security-baseline/scripts/install.mjs
node /tmp/security-rules/skills/install-security-baseline/scripts/apply-repo-settings.mjs owner/name --dry-run
```

Drop `--dry-run` to apply the settings. That needs `gh` signed in as a repository admin.

## How it fits together

The setup has three parts:

1. **GitHub account settings.** You set them once by hand. The checklist is below.
2. **Per-repository files and settings.** The `install-security-baseline` skill writes them. See [SKILL.md](skills/install-security-baseline/SKILL.md).
3. **Claude Code settings on your machine.** You copy them from [`user-config/`](skills/install-security-baseline/user-config/) once. The steps are below.

The CI workflow and GitHub's push protection block merges and pushes. The Claude Code hook and the `CLAUDE.md` rules catch problems earlier, but an agent can get around them. [docs/research/security-baseline.md](docs/research/security-baseline.md) has the reasons and sources for each choice.

## What a repository gets

| File or setting | What it does |
| --- | --- |
| `.github/workflows/security.yml` | Runs gitleaks over the full git history, zizmor over the workflows, and OSV-Scanner over the lockfiles. Runs on pull requests, on pushes to `main` and every Monday. Every action is pinned to a commit SHA. |
| `.github/dependabot.yml` | Weekly version updates with a 7-day cooldown, for npm or uv, GitHub Actions and pre-commit hooks. Security updates skip the cooldown. |
| `.pre-commit-config.yaml` | Runs gitleaks, zizmor, `detect-private-key` and `check-added-large-files` before each commit. Run `pre-commit install` once per clone. |
| `.gitignore` | Adds `.env` and `.env.*`, and keeps `.env.example` tracked. |
| `pnpm-workspace.yaml` | pnpm waits 7 days before installing a new version, rejects versions with weaker provenance, blocks git and tarball subdependencies, and fails on unapproved install scripts. |
| `.npmrc` | npm waits 7 days before installing a new version. |
| `pyproject.toml` | uv waits 1 week before installing a new version. Ruff checks the `S` (Bandit) rules. |
| `CLAUDE.md`, `AGENTS.md` | A `## Security` block with rules for agents, each tied to a check. |
| GitHub settings | Secret scanning and push protection, Dependabot alerts and security updates, private vulnerability reporting, CodeQL default setup, required SHA pinning, a read-only `GITHUB_TOKEN`, and a ruleset on the default branch. |

## One-time GitHub account setup

Do these once at github.com, signed in as `andrewhcli`.

- [ ] In Settings, open Code security and check that "Push protection for yourself" is on. It is on by default. It blocks you from pushing a known secret type to any public repository.
- [ ] On the same page, turn on "Automatically enable for new repositories" for the dependency graph, Dependabot alerts and Dependabot security updates, and click "Enable all" for existing repositories. GitHub offers no account default for secret scanning, private vulnerability reporting or CodeQL, so the settings script turns those on per repository.
- [ ] Create a public repository named `.github` with a `SECURITY.md` that says: "Report vulnerabilities through private vulnerability reporting (the Security tab, then Report a vulnerability). Don't open a public issue." GitHub shows this file on every public repository of yours that has no `SECURITY.md`.
- [ ] Install the tools the pre-commit hook and the Claude Code hook need: `brew install gitleaks pre-commit jq`.

A repository that starts private and later goes public misses GitHub's defaults for new public repositories, such as push protection. Run the settings script on it after you make it public.

## Claude Code settings on your machine

These live in `~/.claude/`, so they apply in every repository, including ones without the baseline. The skill never changes them. Copy them yourself.

1. Copy the hook script and make it executable:

   ```bash
   mkdir -p ~/.claude/hooks
   cp skills/install-security-baseline/user-config/gitleaks-precommit.sh ~/.claude/hooks/
   chmod +x ~/.claude/hooks/gitleaks-precommit.sh
   ```

2. Merge `skills/install-security-baseline/user-config/settings.json` into `~/.claude/settings.json`. Add its `permissions.deny` entries to your existing `deny` list and its `PreToolUse` entry to your existing `hooks`. Don't replace the file.
3. Add `skills/install-security-baseline/user-config/CLAUDE.md` to `~/.claude/CLAUDE.md`.
4. Start a new Claude Code session and check: ask Claude to `cat .env` in a repository that has one. Claude Code should refuse.

What each part does:

- **Read deny rules.** Claude can't open `.env` files, private keys or the credential files in `~/.ssh`, `~/.aws`, `~/.config/gh`, `~/.npmrc` and `~/.netrc`. The rules also block `cat`, `head`, `tail` and similar Bash commands on those paths. A script that opens the file itself still gets through. `.env.example` stays readable.
- **The gitleaks hook.** Before Claude runs `git commit`, the hook scans the staged changes, the unstaged changes and untracked files. It blocks the commit when it finds a secret, or when the command skips hooks with `--no-verify`, `-n` or `SKIP=`. It only sees Claude's own commands. Your commits from a terminal go through the repository's pre-commit hook instead.
- **The CLAUDE.md rules.** General security rules, plus a prompt to offer the skill in a repository that doesn't have the baseline yet.

## Contributing

```bash
git clone https://github.com/andrewhcli/security-rules
cd security-rules
node --test "test/**/*.test.mjs"
node scripts/check-security-baseline.mjs
```

The tests cover the installer, the settings script's dry run and the commit hook. The check script installs the baseline into a scratch repository and runs zizmor over the result through `uvx` or `pipx`. [`AGENTS.md`](AGENTS.md) has the repository conventions.

## License

[MIT](LICENSE)
