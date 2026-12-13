#!/usr/bin/env bash
# Offline contract test for the ruleset sent by github-setup.sh. Requires bash and jq.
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
    "api -X "*) touch "$tmp/write" ;;
  esac
}

render() {
  rm -f "$tmp/method" "$tmp/ruleset"
  (source scripts/github-setup.sh "$@") > /dev/null
}

export GH_HOST=github.com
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
echo "GitHub setup ruleset checks passed"
