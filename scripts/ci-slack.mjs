// Runs on the trusted default branch. Never forward job logs, PR text, branch
// names, user identities or destinations from the triggering workflow.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const repo = 'biggo-analytics/tangwong';
const failures = new Set(['failure', 'timed_out', 'action_required', 'startup_failure', 'stale']);
const supported = new Map([
  ['CI', '.github/workflows/ci.yml'],
  ['Production monitoring', '.github/workflows/monitor.yml'],
  ['Apple', '.github/workflows/apple.yml'],
]);

const validId = (n) => Number.isSafeInteger(n) && n > 0;
const runLink = (id) => `https://github.com/${repo}/actions/runs/${id}`;
const passed = (job, step) => job?.steps?.some((s) => s.name === step && s.conclusion === 'success');

function target(run) {
  if (!validId(run.id) || run.head_repository?.full_name !== repo || !supported.has(run.name)) return null;
  if (run.path && run.path !== supported.get(run.name)) return null;
  if (run.name === 'CI' && ['pull_request', 'merge_group'].includes(run.event)) {
    return failures.has(run.conclusion) ? run.event : null;
  }
  if (run.head_branch !== 'main') return null;
  if (run.name === 'Production monitoring') {
    return ['schedule', 'workflow_dispatch'].includes(run.event) ? 'monitor' : null;
  }
  if (!['push', 'workflow_dispatch'].includes(run.event)) return null;
  return run.name === 'Apple' ? 'apple' : 'production';
}

function release(run, jobs) {
  const deploy = jobs.find((j) => j.name === 'deploy');
  if (run.conclusion === 'cancelled') return '⚠️ ยกเลิกงาน Production บน main โปรดตรวจรุ่นที่ใช้งานอยู่';
  if (run.conclusion === 'success') {
    // A green job can mean the Cloudflare secret was missing and every
    // publication step was skipped. Require explicit deployment evidence.
    const verified = passed(deploy, 'Smoke test production') || passed(deploy, 'Confirm the failure after propagation');
    if (deploy?.conclusion === 'success' && passed(deploy, 'Deploy to Cloudflare') && verified)
      return '✅ Deploy ขึ้น Production สำเร็จและผ่าน smoke test';
    return '⚠️ CI ผ่าน แต่ข้ามการ deploy หรือยังยืนยันผล Production ไม่ได้';
  }
  if (!failures.has(run.conclusion)) return null;
  if (passed(deploy, 'Restore the previous version only for a verified web regression')) {
    return passed(deploy, 'Verify the restored Worker')
      ? '❌ Deploy ขึ้น Production ไม่ผ่าน ระบบย้อนรุ่น Worker และตรวจสอบแล้ว'
      : '❌ Deploy ขึ้น Production ไม่ผ่าน ระบบย้อนรุ่น Worker แล้วแต่ยืนยันผลไม่ได้';
  }
  if (deploy && deploy.conclusion !== 'skipped') return '❌ ขั้นตอน Production ไม่ผ่าน โปรดตรวจรุ่นที่ใช้งานอยู่';
  return '❌ CI บน main ไม่ผ่าน ยังไม่ได้ยืนยันการ deploy ขึ้น Production';
}

function status(run, jobs, previous) {
  switch (target(run)) {
    case 'production':
      return release(run, jobs);
    case 'pull_request': {
      const number = run.pull_requests?.[0]?.number;
      return `❌ CI ไม่ผ่านสำหรับ PR${validId(number) ? ` #${number}` : ''}`;
    }
    case 'merge_group':
      return '❌ CI ในคิว merge ไม่ผ่าน';
    case 'apple':
      return failures.has(run.conclusion) ? '❌ การตรวจแอป Apple บน main ไม่ผ่าน' : null;
    case 'monitor': {
      // Dependencies run only once a day. A passing hourly smoke check
      // cannot clear an audit failure or conceal a new outage.
      const smoke = jobs.find((j) => j.name === 'smoke')?.conclusion;
      const auditFailed = jobs.some((j) => j.name === 'dependencies' && failures.has(j.conclusion));
      const outage = failures.has(smoke);
      const recovered = smoke === 'success' && failures.has(previous);
      if (auditFailed) {
        if (outage) return '❌ การตรวจ Production และ dependencies ไม่ผ่าน';
        if (recovered) return '❌ Production กลับมาผ่านแล้ว แต่การตรวจ dependencies ไม่ผ่าน';
        return '❌ การตรวจ dependencies ไม่ผ่าน';
      }
      if (outage && run.event === 'schedule' && failures.has(previous)) return null;
      if (failures.has(run.conclusion)) return '❌ การตรวจ Production ไม่ผ่าน';
      return recovered ? '✅ การตรวจ Production กลับมาผ่านแล้ว' : null;
    }
    default:
      return null;
  }
}

const names = [
  'check',
  'Rust, Wasm and real-time parity',
  'dependency-review',
  'e2e',
  'staging',
  'deploy',
  'smoke',
  'dependencies',
  'apple',
];

export function notification(run, jobs = [], previous) {
  const summary = status(run, jobs, previous);
  if (!summary) return null;
  const failed = names.filter((name) => jobs.some((j) => j.name === name && failures.has(j.conclusion)));
  const details = [
    /^[0-9a-f]{40}$/i.test(run.head_sha) ? run.head_sha.slice(0, 8) : '',
    validId(run.run_attempt) && run.run_attempt > 1 ? `รอบที่ ${run.run_attempt}` : '',
    failed.length ? `งานที่ไม่ผ่าน ${failed.join(', ')}` : '',
  ].filter(Boolean);
  return [`ตั้งวง · ${summary}`, details.join(' · '), runLink(run.id)].filter(Boolean).join('\n');
}

export async function sendSlack(url, text, request = fetch) {
  if (!/^https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+$/.test(url))
    throw new Error('Invalid Slack incoming webhook');
  // Do not retry ambiguous POST failures. Neither fetch errors nor server
  // responses are safe to print since they can contain the webhook URL.
  try {
    const res = await request(url, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ text, unfurl_links: false, unfurl_media: false }),
    });
    if (res.status === 200 && (await res.text()).trim() === 'ok') return;
  } catch {
    throw new Error('Slack delivery failed');
  }
  throw new Error('Slack did not acknowledge the notification');
}

async function github(path) {
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${process.env.GH_TOKEN}`,
    },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error('GitHub Actions metadata unavailable');
  return res.json();
}

async function jobsOf(run, read) {
  const attempt = validId(run.run_attempt) ? `/attempts/${run.run_attempt}` : '';
  const result = await read(`runs/${run.id}${attempt}/jobs?per_page=100`);
  return result.jobs;
}

async function previousSmoke(run, read) {
  // A rerun keeps the same workflow ID and can recover an earlier attempt.
  if (validId(run.run_attempt) && run.run_attempt > 1) {
    const jobs = await jobsOf({ ...run, run_attempt: run.run_attempt - 1 }, read);
    const last = jobs.find((j) => j.name === 'smoke')?.conclusion;
    if (last === 'success' || failures.has(last)) return last;
  }
  const { workflow_runs: history } = await read('workflows/monitor.yml/runs?branch=main&status=completed&per_page=100');
  const last = history.find(
    (r) => validId(r.id) && r.id < run.id && (failures.has(r.conclusion) || r.conclusion === 'success'),
  );
  if (!last) return;
  const jobs = await jobsOf(last, read);
  return jobs.find((j) => j.name === 'smoke')?.conclusion;
}

// Never treat a missing job list as proof that a release succeeded. A failure
// to read metadata should still allow a deployment warning to reach Slack.
export async function describe(run, read = github) {
  const kind = target(run);
  if (!kind) return null;
  let jobs = [];
  let previous;
  try {
    if (kind === 'production' || kind === 'monitor' || failures.has(run.conclusion)) {
      jobs = await jobsOf(run, read);
    }
    if (kind === 'monitor') previous = await previousSmoke(run, read);
  } catch {
    console.warn('::warning::Could not read all CI details for the Slack notification');
  }
  return notification(run, jobs, previous);
}

async function main() {
  const {
    GITHUB_EVENT_NAME: event,
    GITHUB_RUN_ID: id,
    GITHUB_REPOSITORY: repository,
    GITHUB_REF: ref,
    TANGWONG_CI_SLACK_WEBHOOK: hook,
  } = process.env;
  if (repository !== repo || ref !== 'refs/heads/main') return;
  if (!hook) {
    console.warn('::warning::Configure TANGWONG_CI_SLACK_WEBHOOK for #tangwong-ci-cd');
    return;
  }
  let text;
  if (event === 'workflow_dispatch' && validId(Number(id))) {
    text = `ตั้งวง · ทดสอบการแจ้งเตือน CI/CD เท่านั้น ไม่มีการ deploy\n${runLink(id)}`;
  } else if (event === 'workflow_run') {
    const { workflow_run: run } = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
    text = await describe(run);
  }
  if (!text) return;
  await sendSlack(hook, text);
  console.log('Slack acknowledged the CI notification.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(() => {
    console.error('::error::Slack notification failed. Inspect the CI alert configuration.');
    process.exitCode = 1;
  });
}
