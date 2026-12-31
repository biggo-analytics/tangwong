#!/usr/bin/env bash
# Applies the GitHub settings the contribution flow relies on (docs/MAINTAINING.md, ADR 0017 and 0018).
#
#   scripts/github-setup.sh [owner/repo]          default: biggo-analytics/tangwong
#
# Safe to run again: every step creates or updates to the same state. Needs `gh` logged in as a repository admin.
# It never touches secrets; set those yourself (the commands are printed at the end).
set -euo pipefail

REPO="${1:-biggo-analytics/tangwong}"
ACTIONS_APP_ID=15368 # GitHub Actions, the app that reports the "check", "e2e" and "dependency-review" jobs

step() { printf '\n→ %s\n' "$1"; }

# A ruleset update replaces its bypass list. Keep the admin role on every installation.
bypass_actors='{"actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request"}'
target="$(printf '%s/%s' "${GH_HOST:-github.com}" "$REPO" | tr '[:upper:]' '[:lower:]')"
if [[ "$target" == github.com/biggo-analytics/tangwong ]]; then
  # Pin both GitHub IDs so a reused repository name or login cannot inherit this exception.
  if [[ "$(gh api "repos/$REPO" --jq '.id')" != 1490779842 ]]; then
    echo "Could not verify the TangWong repository ID. No settings changed." >&2
    exit 1
  fi
  # chaiyaphum may bypass the rules only when merging a pull request.
  bypass_actors+=', {"actor_id": 2750978, "actor_type": "User", "bypass_mode": "pull_request"}'
fi

step "Repository page: default branch main (the ruleset and the production environment follow it), description, website and topics; Discussions on; no wiki (documentation lives in docs/)"
gh api -X PATCH "repos/$REPO" --silent -f default_branch=main \
  -f description="ตั้งวง (TangWong) – pixel-art virtual house for friends: cards, voice, video, chat. Cloudflare Workers + Durable Objects." \
  -f homepage=https://tangwong.biggo-analytics.dev -F has_discussions=true -F has_wiki=false -F has_issues=true
gh api -X PUT "repos/$REPO/topics" --silent --input - <<'JSON'
{ "names": ["thai", "card-games", "multiplayer", "pixel-art", "virtual-space", "proximity-chat", "webrtc", "pwa",
            "cloudflare-workers", "durable-objects", "preact", "hono", "typescript"] }
JSON

step "Merging: squash only, the PR title becomes the commit, branches are deleted after merge"
gh api -X PATCH "repos/$REPO" --silent \
  -F allow_squash_merge=true -F allow_merge_commit=false -F allow_rebase_merge=false \
  -F delete_branch_on_merge=true -F allow_auto_merge=true -F allow_update_branch=true \
  -f squash_merge_commit_title=PR_TITLE -f squash_merge_commit_message=COMMIT_MESSAGES

step "Actions: workflows get a read-only token unless they ask for more, and cannot approve pull requests"
gh api -X PUT "repos/$REPO/actions/permissions/workflow" --silent \
  -f default_workflow_permissions=read -F can_approve_pull_request_reviews=false

step "Environments: production, staging and mac-distribution give their secrets to main only; preview is for pull request previews"
# Leaves the reviewers and other rules alone that somebody added to an environment by hand.
main_only() {
  local env="repos/$REPO/environments/$1" branches
  if [[ "$(gh api "$env" --jq '.deployment_branch_policy.custom_branch_policies' 2>/dev/null)" != true ]]; then
    gh api -X PUT "$env" --silent --input - <<'JSON'
{ "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true } }
JSON
  fi
  branches="$(gh api "$env/deployment-branch-policies" --jq '.branch_policies[] | "\(.type) \(.name)"')"
  if ! grep -qx "branch main" <<<"$branches"; then
    gh api -X POST "$env/deployment-branch-policies" --silent -f name=main -f type=branch
  fi
  grep -vx "branch main" <<<"$branches" | sed "/^\$/d; s/^/  ✗ $1 also accepts: /" || true
}
main_only production
main_only staging
main_only mac-distribution
gh api -X PUT "repos/$REPO/environments/preview" --silent --input - <<<'{}'

step "Ruleset \"main\": pull request with an approved review, green checks, merge queue; no force push or deletion"
# The merge queue runs CI on the "merge_group" event. Apply this only once main's ci.yml listens to it (ADR 0018),
# or queued pull requests wait for checks that never start.
ruleset="$(
  cat <<JSON
{
  "name": "main",
  "target": "branch",
  "enforcement": "active",
  "conditions": { "ref_name": { "include": ["~DEFAULT_BRANCH"], "exclude": [] } },
  "bypass_actors": [$bypass_actors],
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
      "type": "merge_queue",
      "parameters": {
        "merge_method": "SQUASH",
        "grouping_strategy": "ALLGREEN",
        "max_entries_to_build": 5,
        "max_entries_to_merge": 1,
        "min_entries_to_merge": 1,
        "min_entries_to_merge_wait_minutes": 0,
        "check_response_timeout_minutes": 60
      }
    },
    {
      "type": "required_status_checks",
      "parameters": {
        "strict_required_status_checks_policy": false,
        "do_not_enforce_on_create": false,
        "required_status_checks": [
          { "context": "check", "integration_id": $ACTIONS_APP_ID },
          { "context": "e2e", "integration_id": $ACTIONS_APP_ID },
          { "context": "dependency-review", "integration_id": $ACTIONS_APP_ID }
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
# Not here: secret scanning for non-provider patterns and validity checks. They need GitHub Secret Protection,
# which this organization's Free plan does not include (the API accepts the request and leaves them disabled).
gh api -X PUT "repos/$REPO/private-vulnerability-reporting" --silent
gh api -X PUT "repos/$REPO/vulnerability-alerts" --silent
gh api -X PUT "repos/$REPO/automated-security-fixes" --silent
gh api -X PATCH "repos/$REPO" --silent --input - <<'JSON'
{ "security_and_analysis": { "secret_scanning": { "status": "enabled" }, "secret_scanning_push_protection": { "status": "enabled" } } }
JSON
gh api -X PATCH "repos/$REPO/code-scanning/default-setup" --silent -f state=configured -f query_suite=default

step "Releases: once published, a release and its tag cannot be changed (docs/MAINTAINING.md → Release)"
gh api -X PUT "repos/$REPO/immutable-releases" --silent

step "Done. Secrets the workflows need (not touched by this script):"
# <where, as options of `gh secret`> <name>...
check_secrets() {
  local where="$1" label have name
  label="${1#--}"
  # shellcheck disable=SC2086 # the options are separate words
  have="$(gh secret list $where --repo "$REPO" --json name --jq '.[].name')"
  for name in "${@:2}"; do
    if grep -qx "$name" <<<"$have"; then
      echo "  ✓ $name is set (${label:-repository})"
    else
      echo "  ✗ $name is missing (${label:-repository}): gh secret set $name $where --repo $REPO"
    fi
  done
}
# Only main reads what is stored in production. The token of the previews runs beside the code of pull requests, so it
# must be another one, best of a Cloudflare account that has nothing else in it.
check_secrets "--env production" CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
check_secrets "--env preview" CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
check_secrets "" ART_DEPLOY_KEY
# Dependabot pull requests read Dependabot secrets, not Actions secrets, and cannot build without the art.
check_secrets "--app dependabot" ART_DEPLOY_KEY
if gh secret list --repo "$REPO" --json name --jq '.[].name' | grep -qx CLOUDFLARE_API_TOKEN; then
  echo "  ✗ CLOUDFLARE_API_TOKEN is a secret of the repository too, so a workflow on any branch can read it. Once both"
  echo "    environments have their own: gh secret delete CLOUDFLARE_API_TOKEN --repo $REPO, then revoke that token at Cloudflare."
fi
echo "  ART_DEPLOY_KEY is the private half of a read-only deploy key of biggo-analytics/tangwong-art (docs/MAINTAINING.md)."
