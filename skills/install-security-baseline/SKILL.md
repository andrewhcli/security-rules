---
name: install-security-baseline
description: Add a security baseline to a public GitHub repository - a SHA-pinned security workflow (gitleaks, zizmor, OSV-Scanner), Dependabot with cooldowns, pre-commit secret scanning, release-age and install-script settings for pnpm, npm or uv, security rules for agents in CLAUDE.md/AGENTS.md, and GitHub settings (CodeQL default setup, push protection, private vulnerability reporting, required SHA pinning, a default-branch ruleset). Use when a user asks to secure a repository, add a security baseline, or set up a new public project.
license: MIT
---

# Install the security baseline

The install writes files into the repository, then a second script changes the repository's GitHub settings. The files are safe to write. The settings change a live repository, so they need the user's explicit yes for that repository. Keep unrelated work intact.

## Procedure

1. Inspect the repository before you change it.
   - Read its agent instructions (`AGENTS.md`, `CLAUDE.md`).
   - Run `git status`. Leave unrelated changes alone.
   - Note which of these exist: `.github/workflows/security.yml`, `.github/dependabot.yml`, `.pre-commit-config.yaml`, `pnpm-workspace.yaml`, `.npmrc`, `pyproject.toml`, `ruff.toml`.
   - Find the GitHub repository with `gh repo view --json nameWithOwner,visibility,defaultBranchRef`. The baseline targets public repositories. The workflow runs on pushes to `main`. When the default branch has another name, change `branches: [main]` in the workflow after the install.

2. Run the install script from the repository root:

   ```bash
   node <skill-directory>/scripts/install.mjs
   ```

   - It writes the workflow, `dependabot.yml` and `.pre-commit-config.yaml` only when they are missing. When one exists, it keeps it and lists it under "Left for you". Diff the existing file against `<skill-directory>/templates/` and merge what is missing, or re-run with `--force` after the user agrees to replace it.
   - It detects the package manager from `packageManager`, then the lockfile, and writes only that manager's settings: `pnpm-workspace.yaml` for pnpm, `.npmrc` for npm. It treats a repository with `pyproject.toml` as uv and adds `[tool.uv] exclude-newer` and Ruff's `S` rules.
   - It never changes a setting the repository already has. It reports each difference under "Left for you". Tell the user about every one.
   - It adds a marked `## Security` block to `CLAUDE.md` and `AGENTS.md` (whichever exist, `AGENTS.md` when neither does) and replaces that block on a re-run.

3. Check that the repository still works.
   - pnpm: run `pnpm install`. When it fails with `ERR_PNPM_IGNORED_BUILDS`, show the user the listed packages and ask which may run install scripts. Add only those to `allowBuilds` (pnpm 11+) or `onlyBuiltDependencies` (pnpm 10). Never set `strictDepBuilds: false` or `dangerouslyAllowAllBuilds`.
   - uv: run `uv lock` and `uv run ruff check` (or `uvx ruff check`). Report Ruff `S` findings in owned code. Fix them only when the user asks. Never add `# noqa: S` or `# nosec` to make the check pass.
   - Run `zizmor .github` when zizmor is installed (`uvx zizmor` works too). Fix every finding in the workflow files.
   - Run `gitleaks git --redact` when gitleaks is installed. When it finds a real secret in history, stop and tell the user to rotate it. Rewriting history does not undo the leak.

4. Commit the files on a branch and open a pull request, following the repository's own git rules.

5. Apply the GitHub settings. Print the calls first:

   ```bash
   node <skill-directory>/scripts/apply-repo-settings.mjs owner/name --dry-run
   ```

   Show the user the list and ask for an explicit yes for that repository. Then run it without `--dry-run`. It needs `gh` signed in as a repository admin.
   - It turns on secret scanning and push protection, Dependabot alerts and security updates, private vulnerability reporting, CodeQL default setup, required SHA pinning for actions, and a read-only `GITHUB_TOKEN`.
   - It creates or updates one ruleset named `security-baseline` on the default branch. The ruleset blocks deletion and force pushes, requires a pull request with zero approvals, requires the `gitleaks` and `zizmor` checks, and blocks merges that add high or critical CodeQL alerts.
   - Run it after the pull request from step 4 merges. Until the workflow is on the default branch, the required checks only exist on that pull request.
   - Every call is safe to repeat. When a call fails, report the error. Re-run the script after the cause is fixed.

6. Report: the files written, every "Left for you" item, the checks run with their results, and whether the settings were applied, with any failed call.

## Updating

Re-run the install with `--force` from a newer copy of this skill, after diffing the repository's files against `templates/`. Dependabot bumps the pinned SHAs between updates.
