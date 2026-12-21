// The GitHub API calls that apply the security baseline to one public repository.
// apply-repo-settings.mjs runs them; the tests check them. Every call is idempotent except the
// ruleset, which apply-repo-settings.mjs updates in place when one named RULESET_NAME exists.

export const RULESET_NAME = "security-baseline";

// Status checks from .github/workflows/security.yml that must pass before a merge.
export const REQUIRED_CHECKS = ["gitleaks", "zizmor"];

export const ruleset = {
	name: RULESET_NAME,
	target: "branch",
	enforcement: "active",
	conditions: { ref_name: { include: ["~DEFAULT_BRANCH"], exclude: [] } },
	rules: [
		{ type: "deletion" },
		{ type: "non_fast_forward" },
		{
			type: "pull_request",
			parameters: {
				required_approving_review_count: 0,
				dismiss_stale_reviews_on_push: false,
				require_code_owner_review: false,
				require_last_push_approval: false,
				required_review_thread_resolution: false,
			},
		},
		{
			type: "required_status_checks",
			parameters: {
				strict_required_status_checks_policy: false,
				required_status_checks: REQUIRED_CHECKS.map((context) => ({ context })),
			},
		},
		{
			type: "code_scanning",
			parameters: {
				code_scanning_tools: [{ tool: "CodeQL", security_alerts_threshold: "high_or_higher", alerts_threshold: "errors" }],
			},
		},
	],
};

// Each call is { method, path, body?, purpose }. `repository` is "owner/name".
export const settingsCalls = (repository) => [
	{
		method: "PATCH",
		path: `repos/${repository}`,
		body: {
			security_and_analysis: {
				secret_scanning: { status: "enabled" },
				secret_scanning_push_protection: { status: "enabled" },
			},
		},
		purpose: "Turn on secret scanning and push protection.",
	},
	{ method: "PUT", path: `repos/${repository}/vulnerability-alerts`, purpose: "Turn on Dependabot alerts." },
	{ method: "PUT", path: `repos/${repository}/automated-security-fixes`, purpose: "Turn on Dependabot security updates." },
	{
		method: "PUT",
		path: `repos/${repository}/private-vulnerability-reporting`,
		purpose: "Let people report vulnerabilities privately.",
	},
	{
		method: "PATCH",
		path: `repos/${repository}/code-scanning/default-setup`,
		body: { state: "configured", query_suite: "default" },
		purpose: "Turn on CodeQL default setup.",
	},
	{
		method: "PUT",
		path: `repos/${repository}/actions/permissions`,
		body: { enabled: true, allowed_actions: "all", sha_pinning_required: true },
		purpose: "Require every action to be pinned to a full commit SHA.",
	},
	{
		method: "PUT",
		path: `repos/${repository}/actions/permissions/workflow`,
		body: { default_workflow_permissions: "read", can_approve_pull_request_reviews: false },
		purpose: "Make GITHUB_TOKEN read-only by default.",
	},
];
