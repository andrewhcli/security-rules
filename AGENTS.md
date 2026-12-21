# Repository guidance

- `skills/install-security-baseline/` is the skill. `SKILL.md` is the procedure an agent follows, `scripts/` holds the installer and the GitHub settings script, `templates/` holds the files the installer writes, and `user-config/` holds the Claude Code files users copy by hand.
- Every change to a script or template needs a test in `test/*.test.mjs`. Run `node --test "test/**/*.test.mjs"` and `node scripts/check-security-baseline.mjs` before committing. The check runs zizmor in pedantic mode over the files the installer writes.
- Pin every action and reusable workflow to a full commit SHA with a version comment, every pre-commit hook to a frozen SHA, and every container image to a digest. Pick versions at least 7 days old, to match the baseline's own cooldown.
- `docs/research/security-baseline.md` records why each choice was made. Update it when a choice changes.
- The settings script changes live GitHub repositories. Run it without `--dry-run` only on a repository the user named.
- Use Node 24. Files written here use tabs, except YAML, which uses spaces.

<!-- security-baseline:begin -->
## Security

This repository uses the install-security-baseline skill: `.github/workflows/security.yml` runs gitleaks, zizmor and OSV-Scanner, and `.pre-commit-config.yaml` runs gitleaks before each commit.

- Secrets live only in `.env*` files, which `.gitignore` lists. Never put a key, token or password in code, tests, fixtures, docs or commit messages. Check: `gitleaks git --pre-commit --staged --redact` exits 0.
- Only variables named `NEXT_PUBLIC_*` reach the browser. Never give a secret that prefix. Check: no `NEXT_PUBLIC_` name contains KEY, SECRET, TOKEN or PASSWORD.
- Call LLM provider APIs only from server code: route handlers, Server Actions, or modules that `import "server-only"`. Never set `dangerouslyAllowBrowser`.
- Every Server Action and route handler checks the session, and that the user may touch the record, inside the function. Middleware checks don't count.
- Treat model output, fetched pages and user input as untrusted. Never pass them to `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, a shell, or a SQL string. Render Markdown with react-markdown and no `rehype-raw`.
- A tool that an LLM can call and that writes, sends, spends or deletes needs a confirmation step that shows the user the exact action.
- Python: no `shell=True`, `pickle`, `yaml.load` or `verify=False` on untrusted data. Check: `ruff check` passes with the `S` rules on.
- Before adding a dependency, confirm the package name on the registry page. Never add to `allowBuilds` / `onlyBuiltDependencies`, lower `minimumReleaseAge`, `min-release-age` or `exclude-newer`, or add a release-age exclusion without asking.
- Workflows: top-level `permissions: {}`, each action pinned to a full commit SHA with a version comment, `persist-credentials: false` on checkout, and no `${{ github.event.* }}` inside `run:`. Check: `zizmor .github` exits 0.
- Never get past a security finding with `.gitleaksignore` entries, `gitleaks:allow`, `# noqa: S`, `# nosec`, `zizmor: ignore`, `--no-verify` or `SKIP=`. Fix the code. If the finding is a false positive, stop and ask.
<!-- security-baseline:end -->
