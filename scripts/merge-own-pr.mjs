// Manual, read-only by default. Never run with production authority in a PR workflow.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const repo = 'biggo-analytics/tangwong';
const owner = (user) => user?.login === 'chaiyaphum' && user.databaseId === 2750978;
const actions = 15368;
const minimum = ['check', 'e2e', 'dependency-review'];

// Read the actor, PR, review state and checks together, immediately before the guarded merge.
const query = `query($number: Int!) {
  viewer { login databaseId }
  repository(owner: "biggo-analytics", name: "tangwong") {
    nameWithOwner
    pullRequest(number: $number) {
      number state isDraft mergeable reviewDecision baseRefName headRefName headRefOid
      author { login ... on User { databaseId } }
      headRepository { nameWithOwner }
      autoMergeRequest { enabledAt }
      mergeQueueEntry { position }
      reviewThreads(first: 100) { pageInfo { hasNextPage } nodes { isResolved } }
      latestOpinionatedReviews(first: 100) { pageInfo { hasNextPage } nodes { state } }
      commits(last: 1) { nodes { commit { oid statusCheckRollup {
        contexts(first: 100) {
          pageInfo { hasNextPage }
          nodes {
            ... on StatusContext { name: context isRequired(pullRequestNumber: $number) }
            ... on CheckRun {
              name status conclusion isRequired(pullRequestNumber: $number)
              checkSuite { app { databaseId } commit { oid } workflowRun { databaseId } }
            }
          }
        }
      } } } }
    }
  }
}`;

function complete(connection) {
  assert(connection?.pageInfo.hasNextPage === false && Array.isArray(connection.nodes), 'Incomplete GitHub evidence');
  return connection.nodes;
}

function verifyChecks(pr, rules, run, sha) {
  const required = new Set();
  for (const rule of rules) {
    if (rule.type !== 'required_status_checks') continue;
    for (const check of rule.parameters.required_status_checks) {
      assert(check.integration_id === actions, 'Unsupported required check provider');
      required.add(check.context);
    }
  }
  assert(
    minimum.every((name) => required.has(name)),
    'Missing required main branch rules',
  );
  assert(
    run?.name === 'CI' && run.path === '.github/workflows/ci.yml' && run.event === 'pull_request',
    'Wrong CI workflow',
  );
  assert(run.repository.full_name === repo && run.head_repository.full_name === repo, 'Foreign CI run');
  assert(run.head_sha === sha && run.head_branch === pr.headRefName, 'Stale CI run');
  assert(
    run.pull_requests.some((p) => p.number === pr.number && p.head.sha === sha && p.base.ref === 'main'),
    'CI belongs to another PR',
  );
  assert(
    Number.isSafeInteger(run.id) && run.id > 0 && run.status === 'completed' && run.conclusion === 'success',
    'CI has not succeeded',
  );

  const commit = pr.commits.nodes[0].commit;
  assert(commit.oid === sha, 'Stale commit checks');
  const checks = complete(commit.statusCheckRollup?.contexts);
  for (const check of checks) if (check.isRequired) required.add(check.name);
  for (const name of required) {
    const matches = checks.filter((check) => check.name === name);
    assert(matches.length === 1 && matches[0].isRequired === true, `Missing or ambiguous required check: ${name}`);
    const { status, conclusion, checkSuite: suite } = matches[0];
    assert(
      suite?.app?.databaseId === actions && suite.commit.oid === sha && suite.workflowRun?.databaseId === run.id,
      `Unverified check origin: ${name}`,
    );
    assert(status === 'COMPLETED' && conclusion === 'SUCCESS', `Required check has not passed: ${name}`);
  }
}

export function mergeOwnPr(args, gh) {
  const [number, sha, mode] = args;
  assert(
    (args.length === 2 || (args.length === 3 && mode === '--merge')) &&
      /^[1-9]\d*$/.test(number) &&
      Number.isSafeInteger(Number(number)) &&
      /^[0-9a-f]{40}$/.test(sha),
    'Usage: node scripts/merge-own-pr.mjs <PR> <tested full head SHA> [--merge]',
  );

  const api = (...params) => JSON.parse(gh(['api', '--hostname', 'github.com', ...params]));
  const rules = api('--paginate', '--slurp', `repos/${repo}/rules/branches/main`).flat();
  const runs = api(`repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${sha}&per_page=1`);
  const { data, errors } = api('graphql', '-f', `query=${query}`, '-F', `number=${number}`);
  assert(!errors && data.repository.nameWithOwner === repo, 'Invalid GitHub response');
  const pr = data.repository.pullRequest;
  assert(owner(data.viewer) && owner(pr.author), 'Only chaiyaphum may merge their own PR here');
  assert(
    pr.number === Number(number) && pr.baseRefName === 'main' && pr.headRepository?.nameWithOwner === repo,
    'Wrong PR or repository',
  );
  assert(
    pr.state === 'OPEN' && pr.isDraft === false && pr.mergeable === 'MERGEABLE',
    'PR must be open, ready and mergeable',
  );
  assert(pr.headRefOid === sha, 'PR head changed');
  assert(pr.autoMergeRequest === null && pr.mergeQueueEntry === null, 'PR already has a merge scheduled');
  assert(
    ['REVIEW_REQUIRED', 'APPROVED'].includes(pr.reviewDecision) &&
      complete(pr.latestOpinionatedReviews).every((r) => ['APPROVED', 'DISMISSED'].includes(r.state)),
    'Review blocks merge',
  );
  assert(
    complete(pr.reviewThreads).every((thread) => thread.isResolved === true),
    'Unresolved review thread',
  );
  verifyChecks(pr, rules, runs.workflow_runs[0], sha);

  if (!mode) return `Verified #${number} at ${sha}. Read-only. Add --merge to recheck and deploy.`;
  return gh(['pr', 'merge', number, '--repo', `github.com/${repo}`, '--admin', '--squash', '--match-head-commit', sha]);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const gh = (args) =>
      execFileSync('gh', args, { encoding: 'utf8', env: { ...process.env, GH_PROMPT_DISABLED: '1' } });
    console.log(mergeOwnPr(process.argv.slice(2), gh));
  } catch (error) {
    console.error(
      error.code === 'ERR_ASSERTION' ? error.message : 'Unable to verify or merge. Inspect the PR on GitHub.',
    );
    process.exitCode = 1;
  }
}
