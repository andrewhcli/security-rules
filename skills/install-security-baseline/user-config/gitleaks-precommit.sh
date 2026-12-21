#!/usr/bin/env bash
# Claude Code PreToolUse hook: blocks Claude's `git commit` when gitleaks finds a secret in the
# staged or unstaged changes, or when the command skips git hooks. Needs jq and gitleaks.
# Exit code 2 blocks the tool call and shows stderr to Claude.
set -u
input=$(cat)
command=$(jq -r '.tool_input.command // empty' <<<"$input")
cwd=$(jq -r '.cwd // empty' <<<"$input")

# Claude Code runs the hook without the `if` filter when it can't split a command.
grep -Eq 'git([[:space:]]+-C[[:space:]]+[^[:space:]]+)?[[:space:]]+commit' <<<"$command" || exit 0

# `-n` is git commit's short form of --no-verify. A standalone `-n` inside a commit message
# also matches; reword the message if that happens.
if grep -Eq -- '--no-verify|(^|[[:space:]])-n([[:space:]]|$)|(^|[[:space:];&|])SKIP=' <<<"$command"; then
	echo "Blocked: don't skip git hooks. Fix whatever the hook reports." >&2
	exit 2
fi

cd "$cwd" 2>/dev/null || exit 0
git rev-parse --is-inside-work-tree >/dev/null 2>&1 || exit 0
if ! command -v gitleaks >/dev/null; then
	echo "Blocked: gitleaks is not installed. Install it (brew install gitleaks) and retry." >&2
	exit 2
fi

# The hook runs before the whole Bash command, so in `git add -A && git commit` nothing is
# staged yet. Scan the index, the working-tree diff, and untracked files git doesn't ignore.
scan() {
	gitleaks git --pre-commit --staged --redact --no-banner . || return 1
	gitleaks git --pre-commit --redact --no-banner . || return 1
	while IFS= read -r -d '' file; do
		gitleaks dir --redact --no-banner "$file" || return 1
	done < <(git ls-files -z --others --exclude-standard)
}
if ! output=$(scan 2>&1); then
	echo "Blocked: gitleaks found a possible secret. Move it to a gitignored .env file and rotate any real key." >&2
	echo "$output" >&2
	exit 2
fi
exit 0
