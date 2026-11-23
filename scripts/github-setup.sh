#!/usr/bin/env bash
# Applies the GitHub settings the contribution flow relies on (docs/MAINTAINING.md, ADR 0017).
#
#   scripts/github-setup.sh [owner/repo]          default: biggo-analytics/tangwong
#
# Safe to run again: every step creates or updates to the same state. Needs `gh` logged in as a repository admin.
# It never touches secrets; set those yourself (the commands are printed at the end).
set -euo pipefail

REPO="${1:-biggo-analytics/tangwong}"
ACTIONS_APP_ID=15368 # GitHub Actions, the app that reports the "check" and "e2e" jobs

step() { printf '\n→ %s\n' "$1"; }

step "Merging: squash only, the PR title becomes the commit, branches are deleted after merge"
gh api -X PATCH "repos/$REPO" --silent \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true -F allow_auto_merge=true -F allow_update_branch=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=COMMIT_MESSAGES

step "Actions: workflows get a read-only token unless they ask for more, and cannot approve pull requests"
gh api -X PUT "repos/$REPO/actions/permissions/workflow" --silent \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false

step "Environments: production accepts deploys from main only; preview is for pull request previews"
gh api -X PUT "repos/$REPO/environments/production" --silent --input - <<'JSON'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
if ! gh api "repos/$REPO/environments/production/deployment-branch-policies" \
  --jq '.branch_policies[] | select(.type == "branch") | .name' | grep -qx main; then
  gh api -X POST "repos/$REPO/environments/production/deployment-branch-policies" --silent -f name=main -f type=branch
fi
gh api -X PUT "repos/$REPO/environments/preview" --silent --input - <<<'{}'

step "Ruleset \"main\": pull request with an approved review and green check + e2e; no force push or deletion"
ruleset="$(
  cat <<JSON
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [{ "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }],
  "rules": [
    { "type": "deletion" },
    { "type": "non_fast_forward" },
    { "type": "required_linear_history" },
    {
      "type": "pull_request",
      "parameters": {
        "required_approving_review_count": 1,
        "dismiss_stale_reviews_on_push": true,
        "require_code_owner_review": true,
        "require_last_push_approval": false,
        "required_review_thread_resolution": true,
        "allowed_merge_methods": ["squash"]
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "check", "integration_id": $ACTIONS_APP_ID },
          { "context": "e2e", "integration_id": $ACTIONS_APP_ID }
        ]
      }
    }
  ]
}
JSON
)"
id="$(gh api "repos/$REPO/rulesets" --jq '.[] | select(.name == "main") | .id')"
if [ -n "$id" ]; then
  gh api -X PUT "repos/$REPO/rulesets/$id" --silent --input - <<<"$ruleset"
else
  gh api -X POST "repos/$REPO/rulesets" --silent --input - <<<"$ruleset"
fi

step "Labels used by the issue forms and triage (GitHub's defaults such as bug and enhancement already exist)"
label() { gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force >/dev/null; }
label "new game" 5319e7 "A game proposal or a new game module"
label "needs triage" fbca04 "Waiting for a maintainer to look at it"

step "Security: private vulnerability reports, Dependabot alerts and fixes, secret scanning, CodeQL"
gh api -X PUT "repos/$REPO/private-vulnerability-reporting" --silent
gh api -X PUT "repos/$REPO/vulnerability-alerts" --silent
gh api -X PUT "repos/$REPO/automated-security-fixes" --silent
gh api -X PATCH "repos/$REPO" --silent --input - <<'JSON'
{ "security_and_analysis": { "secret_scanning": { "status": "enabled" }, "secret_scanning_push_protection": { "status": "enabled" } } }
JSON
gh api -X PATCH "repos/$REPO/code-scanning/default-setup" --silent -f state=configured -f query_suite=default

step "Done. Secrets the workflows need (not touched by this script):"
have="$(gh secret list --repo "$REPO" --json name --jq '.[].name')"
for name in CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID; do
  if grep -qx "$name" <<<"$have"; then
    echo "  ✓ $name is set"
  else
    echo "  ✗ $name is missing: gh secret set $name --repo $REPO"
  fi
done
