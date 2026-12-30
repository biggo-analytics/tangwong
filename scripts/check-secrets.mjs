// Offline check for tracked credentials. Report the path and kind, never matching content.
// Run before installing dependencies or checking out the private art.
import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const rules = [
  ['private key', /-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY-----/],
  ['GitHub token', /\b(?:gh[pousr]_[a-zA-Z0-9]{36,}|github_pat_[a-zA-Z0-9_]{40,})\b/],
  ['AWS access key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/],
  ['Google API key', /\bAIza[\w-]{35}\b/],
  ['Slack webhook', /https:\/\/hooks\.slack\.com\/services\/[\w-]+\/[\w-]+\/[\w-]+/i],
  ['Slack token', /\bxox[baprs]-[a-zA-Z0-9-]{24,}\b/],
  ['registry token', /(?:_authToken\s*=\s*[\w-]{20,}|\bnpm_[A-Za-z0-9]{36,})/],
  [
    'secret value',
    /\b(?:CLOUDFLARE_API_TOKEN|STAGING_CLOUDFLARE_API_TOKEN|CF_ANALYTICS_TOKEN|SESSION_SECRET|ADMIN_TOKEN|TEAM_TOKEN_KEY|ASR_GATEWAY_TOKEN|LINE_BOT_ACCESS_TOKEN|TURN_KEY_API_TOKEN|SFU_APP_SECRET|FACEBOOK_APP_SECRET|YOUTUBE_API_KEY|(?:VAPID|SPARKLE)_PRIVATE_KEY|MAC_CERTIFICATE(?:_PASSWORD)?|\w+_CLIENT_SECRET|LINE_\w+_SECRET)["']?\s*[:=]\s*["']?(?!replace-with-|e2e-only-|test-secret-|admin-test-token-)[\w/+.-]{24,}/,
  ],
];

export function finding(path, content) {
  if (
    /(?:^|\/)(?:\.env(?:\..+)?|\.dev\.vars(?:\..+)?|id_(?:rsa|ed25519)|[^/]+\.(?:p12|pfx|key))$/i.test(path) &&
    !/\.(?:example|sample|template)$/i.test(path)
  )
    return 'credential file';
  return rules.find(([, pattern]) => pattern.test(content))?.[0];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const paths = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean);
  for (const path of paths) {
    if (!lstatSync(path).isFile()) continue;
    const kind = finding(path, readFileSync(path, 'utf8'));
    if (kind) {
      console.error(`Potential ${kind} in ${JSON.stringify(path)}. Remove the credential and rotate it if exposed.`);
      process.exitCode = 1;
    }
  }
}
