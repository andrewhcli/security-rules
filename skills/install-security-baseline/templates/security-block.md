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
