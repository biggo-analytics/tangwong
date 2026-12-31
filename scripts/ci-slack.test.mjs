import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { inspect } from 'node:util';
import { finding } from './check-secrets.mjs';
import { describe, notification, sendSlack, spaceStep } from './ci-slack.mjs';

const repo = 'biggo-analytics/tangwong';
const main = {
  id: 123456,
  name: 'CI',
  run_attempt: 1,
  event: 'push',
  head_branch: 'main',
  head_sha: 'a'.repeat(40),
  head_repository: { full_name: repo },
  conclusion: 'success',
  pull_requests: [],
  // The destination must be built from trusted constants and the numeric run ID.
  html_url: 'https://untrusted.invalid/run',
  display_title: '<!channel> untrusted title',
};
const pr = { ...main, event: 'pull_request', head_branch: 'feat/example', pull_requests: [{ number: 42 }] };
const queue = { ...main, event: 'merge_group', head_branch: 'gh-readonly-queue/main/pr-42-example' };
const monitor = { ...main, name: 'Production monitoring', event: 'schedule' };
const apple = { ...main, name: 'Apple' };
const rollback = 'Restore the previous version only for a verified web regression';
const verify = 'Verify the restored Worker';
const step = (name, conclusion = 'success') => ({ name, conclusion });
const deploy = (publish = 'success', first = 'success', retry = 'skipped') => ({
  name: 'deploy',
  conclusion: 'success',
  steps: [
    step('Deploy to Cloudflare', publish),
    step('Smoke test production', first),
    step('Confirm the failure after propagation', retry),
  ],
});

/** The job about stored files: without an answer from production its second step is skipped, and the job passes. */
const files = (result) => ({
  ...step('file-space', result === 'skipped' ? 'success' : result),
  steps: [step('Read how full the stored files are'), step(spaceStep, result)],
});

function message(run, jobs, marker, before) {
  const text = notification(run, jobs, before);
  assert.equal(typeof text, 'string');
  assert.ok(text.includes(marker), text);
  assert.match(text, /[ก-๙]/);
  assert.ok(text.includes(`https://github.com/${repo}/actions/runs/${run.id}`), text);
  assert.doesNotMatch(text, /untrusted|<!channel>/);
  return text;
}

test('deployment evidence names still match the production workflow', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const steps = new Set(Array.from(ci.matchAll(/^ {6}- name: (.+)$/gm), (match) => match[1]));
  for (const name of [...deploy().steps.map((s) => s.name), rollback, verify]) {
    assert.ok(steps.has(name), `Update Slack deployment evidence for ${name}`);
  }
});

test('main deployment requires the publish and smoke steps in the successful deploy job', () => {
  for (const event of ['push', 'workflow_dispatch']) {
    for (const job of [deploy(), deploy('success', 'failure', 'success')]) {
      const text = message({ ...main, event }, [step('staging', 'skipped'), job], '✅');
      assert.match(text, /Production/);
      assert.match(text, /สำเร็จ/);
    }
    for (const jobs of [
      [],
      [step('deploy', 'skipped')],
      [step('deploy')],
      [{ ...deploy(), conclusion: 'failure' }],
      [deploy('skipped')],
      [deploy('success', 'skipped')],
      [deploy('success', 'failure', 'failure')],
      [deploy('success', 'skipped'), { ...deploy(), name: 'staging' }],
    ]) {
      assert.doesNotMatch(message({ ...main, event }, jobs, '⚠️'), /✅/);
    }
  }
});

test('CI alerts on main, the merge queue and same-repository PR failures only', () => {
  const jobs = [step('check', 'failure'), step('staging', 'skipped'), step('deploy', 'skipped')];
  for (const run of [main, { ...main, event: 'workflow_dispatch' }, queue, pr]) {
    message({ ...run, conclusion: 'failure' }, jobs, '❌');
  }
  message({ ...main, conclusion: 'cancelled' }, [], '⚠️');
  for (const run of [
    pr,
    { ...pr, conclusion: 'cancelled' },
    queue,
    { ...main, event: 'workflow_dispatch', head_branch: 'feat/example' },
    { ...main, conclusion: 'failure', name: 'Preview' },
    { ...pr, conclusion: 'failure', head_repository: { full_name: 'fork/tangwong' } },
    { ...pr, conclusion: 'failure', head_repository: null },
  ]) {
    assert.equal(notification(run, jobs), null);
  }
});

test('a failed deployment claims verified rollback only after verification succeeds', () => {
  const run = { ...main, conclusion: 'failure' };
  for (const verification of ['skipped', 'failure', 'success']) {
    const job = deploy('success', 'failure', 'failure');
    job.conclusion = 'failure';
    job.steps.push(step(rollback), step(verify, verification));
    const text = message(run, [job], '❌');
    if (verification === 'success') {
      assert.match(text, /ย้อนรุ่น/);
      assert.match(text, /ตรวจสอบแล้ว/);
    } else assert.doesNotMatch(text, /ตรวจสอบแล้ว/);
  }
});

test('scheduled monitoring reports the first failure and recovery without repeating hourly alerts', () => {
  const failed = { ...monitor, conclusion: 'failure' };
  const jobs = [step('smoke', 'failure'), step('dependencies', 'skipped')];
  message(failed, jobs, '❌', [step('smoke')]);
  assert.equal(notification(failed, jobs, jobs), null);
  message({ ...failed, event: 'workflow_dispatch' }, jobs, '❌', jobs);
  assert.match(message(monitor, [step('smoke')], '✅', jobs), /กลับมา/);
  assert.equal(notification(monitor, [step('smoke')], [step('smoke')]), null);
  assert.equal(notification(monitor, [step('smoke')], []), null);
  // The run failed, but GitHub did not give its jobs.
  message(failed, [], '❌', []);
});

test('a space warning is told once and never hides an outage', () => {
  const failed = { ...monitor, conclusion: 'failure' };
  const fine = [step('smoke'), files('success')];
  const full = [step('smoke'), files('failure')];
  const down = [step('smoke', 'failure'), files('failure')];
  const silent = [step('smoke', 'failure'), files('skipped')];

  const warning = message(failed, full, '⚠️', fine);
  assert.match(warning, /พื้นที่เก็บไฟล์/);
  assert.match(warning, /file-space/);
  assert.doesNotMatch(warning, /❌|Production/);
  // The first run after this job was added has nothing to compare with.
  message(failed, full, '⚠️', [step('smoke')]);
  assert.equal(notification(failed, full, full), null);
  message({ ...failed, event: 'workflow_dispatch' }, full, '⚠️', full);

  for (const jobs of [down, silent]) {
    const outage = message(failed, jobs, '❌', full);
    assert.match(outage, /การตรวจ Production ไม่ผ่าน/);
    assert.doesNotMatch(outage, /พื้นที่/);
    assert.equal(notification(failed, jobs, jobs), null);
  }
  const back = message(failed, full, '✅', down);
  assert.match(back, /การตรวจ Production กลับมาผ่านแล้ว/);
  assert.doesNotMatch(back, /พื้นที่/);

  const room = message(monitor, fine, '✅', full);
  assert.match(room, /พื้นที่เก็บไฟล์กลับมา/);
  assert.doesNotMatch(room, /Production/);
  assert.equal(notification(monitor, fine, fine), null);
  // Two things in one run are two lines.
  assert.match(message(failed, down, '❌', fine), /ไม่ผ่าน\n⚠️ พื้นที่/);
  assert.match(message(failed, [...full, step('dependencies', 'failure')], '❌', fine), /dependencies ไม่ผ่าน\n⚠️/);
});

test('the hourly workflow keeps the space warning apart, with the names that the notifier reads', () => {
  const workflow = readFileSync(new URL('../.github/workflows/monitor.yml', import.meta.url), 'utf8');
  const job = (id) => {
    const start = workflow.indexOf(`\n  ${id}:\n`);
    assert.ok(start > 0, id);
    return workflow.slice(start + 1).split(/\n {2}[\w-]+:\n/)[0];
  };
  assert.match(job('smoke'), /node scripts\/smoke\.mjs/);
  assert.doesNotMatch(job('smoke'), /health\/files/);
  job('dependencies');
  const [, last] = job('file-space').split(`- name: ${spaceStep}\n`);
  assert.match(last, /if: steps\.files\.outputs\.level != ''/);
  const run = (level) =>
    spawnSync('bash', ['-e', '-c', last.split('run: |\n')[1]], { env: { PATH: process.env.PATH, LEVEL: level } });
  assert.equal(run('0').status, 0);
  for (const [level, size] of [
    ['1', '2.8 GB'],
    ['2', '3.6 GB'],
  ]) {
    const { status, stdout } = run(level);
    assert.equal(status, 1);
    assert.ok(String(stdout).includes(size), String(stdout));
  }
});

test('Apple failures are limited to main pushes and manual runs on main', () => {
  const jobs = [step('apple', 'failure')];
  for (const event of ['push', 'workflow_dispatch']) {
    message({ ...apple, event, conclusion: 'failure' }, jobs, '❌');
  }
  assert.equal(notification(apple, [step('apple')]), null);
  assert.equal(notification({ ...pr, name: 'Apple', conclusion: 'failure' }, jobs), null);
  assert.equal(
    notification({ ...apple, event: 'workflow_dispatch', head_branch: 'feat/example', conclusion: 'failure' }, jobs),
    null,
  );
});

// Synthetic values only. All requests go through an injected transport.
const hook = ['https://hooks.slack.com', 'services', 'T123', 'B456', 'token789'].join('/');
const text = 'ตั้งวง ทดสอบการแจ้งเตือน';

test('sends one JSON POST to the webhook with redirects and link previews disabled', async () => {
  const requests = [];
  await sendSlack(hook, text, async (url, options) => {
    requests.push({ url: String(url), options });
    return new Response('ok');
  });
  assert.equal(requests.length, 1);
  const [{ url, options }] = requests;
  assert.equal(url, hook);
  assert.equal(options.method, 'POST');
  assert.ok(['error', 'manual'].includes(options.redirect));
  assert.match(new Headers(options.headers).get('content-type'), /^application\/json/);
  const body = JSON.parse(options.body);
  assert.equal(body.text, text);
  assert.equal(body.unfurl_links, false);
  assert.equal(body.unfurl_media, false);
  assert.doesNotMatch(options.body, /token789/);
});

function safeError(error) {
  assert.doesNotMatch(inspect(error), /token789|hooks\.slack\.com|private-reply/);
  return true;
}

test('refuses lookalike hosts, credentials, other paths and queries before calling fetch', async () => {
  let calls = 0;
  for (const url of [
    'not a URL',
    hook.replace('https:', 'http:'),
    hook.replace('slack.com', 'slack.com.invalid'),
    hook.replace('hooks.', 'user@hooks.'),
    hook.replace('slack.com', 'slack.com:8443'),
    hook.replace('services', 'other'),
    `${hook}?extra=1`,
    `${hook}#extra`,
  ]) {
    await assert.rejects(
      async () =>
        sendSlack(url, text, async () => {
          calls++;
          return new Response('ok');
        }),
      safeError,
    );
  }
  assert.equal(calls, 0);
});

test('redirects, Slack errors, unexpected acknowledgements and network failures stay redacted', async () => {
  for (const status of [200, 201, 302, 400, 429, 500]) {
    const reply = status === 201 ? 'ok' : `private-reply ${hook}`;
    await assert.rejects(
      sendSlack(hook, text, async () => new Response(reply, { status })),
      safeError,
    );
  }
  await assert.rejects(
    sendSlack(hook, text, async () => {
      throw new Error(`private-reply ${hook}`);
    }),
    safeError,
  );
});

test('the tracked-file scan detects a copied webhook without returning its value', () => {
  assert.equal(finding('config.json', JSON.stringify({ endpoint: hook })), 'Slack webhook');
});

test('uses the completed attempt and ignores unrelated workflow paths without reading jobs', async () => {
  const reads = [];
  const read = async (path) => {
    reads.push(path);
    return { jobs: [deploy()] };
  };
  assert.equal(await describe({ ...main, path: '.github/workflows/other.yml' }, read), null);
  assert.equal(await describe({ ...main, id: '123?path=credentials' }, read), null);
  assert.equal(await describe(pr, read), null);
  const text = await describe({ ...main, path: '.github/workflows/ci.yml', run_attempt: 3 }, read);
  assert.match(text, /✅/);
  assert.match(text, /รอบที่ 3/);
  assert.deepEqual(reads, ['runs/123456/attempts/3/jobs?per_page=100']);
});

test('compares actual smoke jobs across hourly checks independently from daily audits', async () => {
  const history = [
    { id: 123457, conclusion: 'success' },
    { id: 123456, conclusion: 'success' },
    { id: 123455, conclusion: 'cancelled' },
    { id: 123454, conclusion: 'failure' },
  ];
  const read = (previous, current) => async (path) => {
    if (path.startsWith('workflows/')) return { workflow_runs: history };
    if (path.startsWith('runs/123454/')) return { jobs: previous };
    assert.ok(path.startsWith('runs/123456/'));
    return { jobs: current };
  };
  const passed = [step('smoke'), step('dependencies', 'skipped')];
  const outage = [step('smoke', 'failure'), step('dependencies', 'skipped')];
  const audit = [step('smoke'), step('dependencies', 'failure')];
  const failed = { ...monitor, conclusion: 'failure' };
  assert.match(await describe(monitor, read(outage, passed)), /กลับมา/);
  assert.equal(await describe(failed, read(outage, outage)), null);
  assert.equal(await describe(monitor, read(audit, passed)), null);
  assert.match(await describe(failed, read(audit, outage)), /❌/);
  assert.match(await describe(failed, read(passed, audit)), /dependencies/);
  const full = [step('smoke'), files('failure')];
  assert.equal(await describe(failed, read(full, full)), null);
  assert.match(await describe(failed, read(full, [...outage, files('skipped')])), /❌/);
});

test('failed checks and rollback use only allowlisted labels and numeric identifiers', () => {
  const text = notification(
    { ...pr, conclusion: 'failure', head_sha: '<!channel>', pull_requests: [{ number: 'bad' }] },
    [step('<!everyone>', 'failure'), step('check', 'failure')],
  );
  assert.match(text, /check/);
  assert.doesNotMatch(text, /<!|bad|untrusted/);
  assert.equal(notification({ ...main, conclusion: 'failure', head_branch: 'other' }, []), null);
  assert.equal(notification({ ...monitor, conclusion: 'cancelled' }, []), null);
});

test('a successful rerun reports the previous failed attempt of the same monitor', async () => {
  const paths = [];
  const text = await describe({ ...monitor, run_attempt: 2 }, async (path) => {
    paths.push(path);
    return { jobs: [step('smoke', path.includes('/attempts/2/') ? 'success' : 'failure')] };
  });
  assert.deepEqual(paths, ['runs/123456/attempts/2/jobs?per_page=100', 'runs/123456/attempts/1/jobs?per_page=100']);
  assert.match(text, /กลับมา/);
});

test('only trusted workflow code handles the webhook on main', () => {
  const ci = readFileSync(new URL('../.github/workflows/ci-slack.yml', import.meta.url), 'utf8');
  assert.match(ci, /types: \[completed\]/);
  assert.match(ci, /github.ref == 'refs\/heads\/main'/);
  assert.match(ci, /ref: \$\{\{ github\.sha \}\}/);
  assert.doesNotMatch(ci, /ref: .*head_sha|pull_request_target:|actions\/download-artifact|actions\/cache|: write\b/);
  assert.equal(ci.match(/secrets\.TANGWONG_CI_SLACK_WEBHOOK/g)?.length, 1);
});
