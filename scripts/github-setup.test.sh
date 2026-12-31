#!/usr/bin/env bash
# Offline contract test for the ruleset, environments and advice of github-setup.sh. Requires bash and jq.
set -euo pipefail
cd "$(dirname "$0")/.."
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

# Run the real setup in a subshell. Intercept every gh invocation, including unrelated settings.
gh() {
  case "$*" in
    "api repos/$REPO --jq .id") echo "$repo_id" ;;
    "api repos/$REPO/rulesets --jq "*) echo "$existing" ;;
    "api -X POST repos/$REPO/rulesets "*|"api -X PUT repos/$REPO/rulesets/$existing "*)
      echo "$3" > "$tmp/method"
      cat > "$tmp/ruleset"
      ;;
    "api repos/$REPO/environments/production --jq "*) echo "$production_policy" ;;
    "api repos/$REPO/environments/production/deployment-branch-policies --jq "*) printf '%b' "$production_branches" ;;
    "api -X "*"/environments/"*) echo "$*" >> "$tmp/environments" ;;
    "api -X "*) touch "$tmp/write" ;;
    "secret list --env production --repo "*) printf '%b' "$production_secrets" ;;
    "secret list --env preview --repo "*) printf '%b' "$preview_secrets" ;;
    "secret list --repo "*) printf '%b' "$repository_secrets" ;;
  esac
}
production_policy=''
production_branches=''
production_secrets=''
preview_secrets=''
repository_secrets=''

render() {
  rm -f "$tmp/method" "$tmp/ruleset" "$tmp/environments"
  (source scripts/github-setup.sh "$@") > "$tmp/output"
}

export GH_HOST=github.com
REPO_NAME=biggo-analytics/tangwong
repo_id=1490779842
existing=''
render
test "$(cat "$tmp/method")" = POST
jq -e '
  .name == "main" and .enforcement == "active" and .target == "branch" and
  .conditions.ref_name == {include:["~DEFAULT_BRANCH"],exclude:[]} and
  .bypass_actors == [
    {actor_type:"RepositoryRole",actor_id:5,bypass_mode:"pull_request"},
    {actor_type:"User",actor_id:2750978,bypass_mode:"pull_request"}
  ] and
  (.rules | map(.type) | sort) == ["deletion","merge_queue","non_fast_forward","pull_request","required_linear_history","required_status_checks"] and
  (.rules[] | select(.type == "pull_request").parameters | .require_code_owner_review and .required_approving_review_count == 1) and
  (.rules[] | select(.type == "required_status_checks").parameters.required_status_checks | map(.context) | sort) == ["check","dependency-review","e2e"]
' "$tmp/ruleset" > /dev/null
cp "$tmp/ruleset" "$tmp/create"

existing=42
render BigGo-Analytics/TangWong
test "$(cat "$tmp/method")" = PUT
cmp "$tmp/create" "$tmp/ruleset"

# For a fork, a lookalike name or a separate host, only the existing admin exception applies.
for repo in other/tangwong biggo-analytics/tangwong-copy biggo-analytics/tangwong; do
  if [[ "$repo" == biggo-analytics/tangwong ]]; then GH_HOST=github.example; fi
  render "$repo"
  jq -e --slurpfile original "$tmp/create" '. == ($original[0] | del(.bypass_actors[1]))' "$tmp/ruleset" > /dev/null
done

GH_HOST=github.com
repo_id=123
rm -f "$tmp/write"
if render 2> "$tmp/error"; then exit 1; fi
grep -q 'Could not verify the TangWong repository ID' "$tmp/error"
test ! -e "$tmp/write"
test ! -e "$tmp/ruleset"

# The environments that hold secrets of releases take main only. What is set already is not written again.
repo_id=1490779842
render
for name in production staging mac-distribution; do
  grep -q "^api -X PUT repos/$REPO_NAME/environments/$name --silent" "$tmp/environments"
  grep -q "^api -X POST repos/$REPO_NAME/environments/$name/deployment-branch-policies --silent -f name=main -f type=branch$" \
    "$tmp/environments"
done
production_policy=true
production_branches='branch main\nbranch release/*\ntag v*\n'
render
if grep -q environments/production "$tmp/environments"; then exit 1; fi
grep -qF '✗ production also accepts: branch release/*' "$tmp/output"
grep -qF '✗ production also accepts: tag v*' "$tmp/output"

# Cloudflare tokens belong to the environments. One of the repository is within reach of every branch.
repository_secrets='ART_DEPLOY_KEY\nCLOUDFLARE_ACCOUNT_ID\nCLOUDFLARE_API_TOKEN\n'
render
grep -qF '✗ CLOUDFLARE_API_TOKEN is missing (env production): gh secret set CLOUDFLARE_API_TOKEN --env production' "$tmp/output"
grep -qF '✗ CLOUDFLARE_API_TOKEN is a secret of the repository too' "$tmp/output"
repository_secrets='ART_DEPLOY_KEY\n'
production_secrets='CLOUDFLARE_ACCOUNT_ID\nCLOUDFLARE_API_TOKEN\n'
preview_secrets="$production_secrets"
render
grep -qF '✓ CLOUDFLARE_API_TOKEN is set (env production)' "$tmp/output"
grep -qF '✓ CLOUDFLARE_API_TOKEN is set (env preview)' "$tmp/output"
if grep -q 'a secret of the repository too' "$tmp/output"; then exit 1; fi
echo "GitHub setup checks passed"
