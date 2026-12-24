import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeOwnPr } from './merge-own-pr.mjs';

const sha = 'a'.repeat(40);
const repo = 'biggo-analytics/tangwong';
const args = ['42', sha, '--merge'];
const page = (nodes) => ({ nodes, pageInfo: { hasNextPage: false } });

// All calls, including the final write, go to this fake. No shell, credentials or network.
function fixture() {
  const viewer = { login: 'chaiyaphum', databaseId: 2750978 };
  const required = ['check', 'e2e', 'dependency-review'].map((context) => ({ context, integration_id: 15368 }));
  const checks = required.map(({ context }) => ({
    name: context,
    isRequired: true,
    status: 'COMPLETED',
    conclusion: 'SUCCESS',
    checkSuite: { app: { databaseId: 15368 }, commit: { oid: sha }, workflowRun: { databaseId: 123 } },
  }));
  const commit = { oid: sha, statusCheckRollup: { contexts: page(checks) } };
  const pr = {
    number: 42,
    author: { ...viewer },
    state: 'OPEN',
    isDraft: false,
    mergeable: 'MERGEABLE',
    headRepository: { nameWithOwner: repo },
    headRefOid: sha,
    headRefName: 'chore/example',
    baseRefName: 'main',
    autoMergeRequest: null,
    mergeQueueEntry: null,
    reviewDecision: 'REVIEW_REQUIRED',
    reviewThreads: page([{ isResolved: true }]),
    latestOpinionatedReviews: page([]),
    commits: { nodes: [{ commit }] },
  };
  const run = {
    id: 123,
    name: 'CI',
    path: '.github/workflows/ci.yml',
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    repository: { full_name: repo },
    head_repository: { full_name: repo },
    head_sha: sha,
    head_branch: pr.headRefName,
    pull_requests: [{ number: 42, head: { sha }, base: { ref: 'main' } }],
  };
  const snapshot = { data: { viewer, repository: { nameWithOwner: repo, pullRequest: pr } } };
  const writes = [];
  function gh(command) {
    if (command[0] !== 'api') {
      writes.push(command);
      return 'merged';
    }
    assert.deepEqual(command.slice(1, 3), ['--hostname', 'github.com']);
    if (command.includes(`repos/${repo}/rules/branches/main`)) {
      return JSON.stringify([[{ type: 'required_status_checks', parameters: { required_status_checks: required } }]]);
    }
    if (command.includes(`repos/${repo}/actions/workflows/ci.yml/runs?event=pull_request&head_sha=${sha}&per_page=1`))
      return JSON.stringify({ workflow_runs: [run] });
    assert.equal(command[3], 'graphql');
    assert.ok(command.includes('number=42'));
    return JSON.stringify(snapshot);
  }
  return { gh, writes, viewer, pr, checks, required, run, commit, snapshot };
}

test('verification is read-only and explicit execution pins one squash to the verified head', () => {
  const { gh, writes, checks } = fixture();
  checks.push({ name: 'deploy', isRequired: false, conclusion: 'SKIPPED' });
  assert.match(mergeOwnPr(['42', sha], gh), /Read-only/);
  assert.deepEqual(writes, []);
  assert.equal(mergeOwnPr(args, gh), 'merged');
  assert.deepEqual(writes, [
    ['pr', 'merge', '42', '--repo', `github.com/${repo}`, '--admin', '--squash', '--match-head-commit', sha],
  ]);
});

test('rejects ambiguous opt-in and short or missing head before any call', () => {
  const calls = [];
  for (const input of [[], ['42'], ['--help', sha], ['42', 'abcdef1'], ['42', sha, '--auto'], [...args, '--extra']])
    assert.throws(() => mergeOwnPr(input, (cmd) => calls.push(cmd)), /Usage/);
  assert.deepEqual(calls, []);
});

function denied(change) {
  const evidence = fixture();
  change(evidence);
  assert.throws(() => mergeOwnPr(args, evidence.gh));
  assert.deepEqual(evidence.writes, []);
}

test('requires the same authenticated owner, source repository, ready PR and clear discussions', () => {
  for (const fields of [
    { number: 43 },
    { author: { login: 'someone-else', databaseId: 1 } },
    { state: 'CLOSED' },
    { isDraft: true },
    { headRepository: { nameWithOwner: 'fork/tangwong' } },
    { baseRefName: 'other' },
    { headRefOid: 'b'.repeat(40) },
    { mergeable: 'CONFLICTING' },
    { mergeable: 'UNKNOWN' },
    { mergeQueueEntry: { position: 1 } },
    { autoMergeRequest: {} },
    { reviewDecision: 'CHANGES_REQUESTED' },
    { latestOpinionatedReviews: page([{ state: 'CHANGES_REQUESTED' }]) },
    { reviewThreads: page([{ isResolved: false }]) },
    { reviewThreads: { nodes: [], pageInfo: { hasNextPage: true } } },
  ])
    denied(({ pr }) => Object.assign(pr, fields));
  denied(({ viewer }) => {
    viewer.login = 'other';
  });
  denied(({ viewer }) => {
    viewer.databaseId = 1;
  });
  denied(({ snapshot }) => {
    snapshot.data.repository.nameWithOwner = 'other/tangwong';
  });
  denied(({ snapshot }) => {
    snapshot.errors = [{ message: 'partial' }];
  });
});

test('requires a successful run of the PR workflow for this head and PR', () => {
  for (const fields of [
    { status: 'in_progress' },
    { conclusion: 'cancelled' },
    { conclusion: 'failure' },
    { path: '.github/workflows/preview.yml' },
    { event: 'merge_group' },
    { event: 'push' },
    { head_repository: { full_name: 'other/tangwong' } },
    { head_sha: 'b'.repeat(40) },
    { head_branch: 'other' },
    { id: 124 },
    { pull_requests: [] },
  ])
    denied(({ run }) => Object.assign(run, fields));
  denied(({ run }) => {
    run.pull_requests[0].number++;
  });
});

test('requires every live check once, from Actions on the tested SHA, including additions to the ruleset', () => {
  for (const conclusion of ['FAILURE', 'CANCELLED', 'SKIPPED', 'NEUTRAL', 'TIMED_OUT', null])
    denied(({ checks }) => {
      checks[2].conclusion = conclusion;
    });
  denied(({ checks }) => {
    checks[0].status = 'PENDING';
  });
  denied(({ checks }) => {
    checks[0].isRequired = false;
  });
  denied(({ checks }) => {
    checks[1].checkSuite.app.databaseId = 1;
  });
  denied(({ checks }) => {
    checks[1].checkSuite.commit.oid = 'b'.repeat(40);
  });
  denied(({ commit }) => {
    commit.oid = 'b'.repeat(40);
  });
  denied(({ commit }) => {
    commit.statusCheckRollup.contexts.pageInfo.hasNextPage = true;
  });
  denied(({ checks }) => checks.pop());
  denied(({ checks }) => checks.push(checks[0]));
  denied(({ required }) => required.pop());
  denied(({ required }) => required.push({ context: 'new-check', integration_id: 15368 }));
  denied(({ checks }) => checks.push({ name: 'extra', isRequired: true, conclusion: 'SUCCESS' }));
});
