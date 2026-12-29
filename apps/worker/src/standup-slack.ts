// Only an operator secret can route a report. No destination, URL or credentials come from a client.
type Route = { house: string; room: string; channel: string; token: string };

export function slackRoute(secret?: string): Route | undefined {
  if (!secret) return;
  try {
    const route = JSON.parse(secret) as Route;
    if (
      typeof route.house === 'string' &&
      /^[a-z0-9]{10}$/.test(route.house) &&
      typeof route.room === 'string' &&
      /^(meet|rm[1-9]\d*)$/.test(route.room) &&
      typeof route.channel === 'string' &&
      /^C[A-Z0-9]{8,}$/.test(route.channel) &&
      typeof route.token === 'string' &&
      /^xoxb-[A-Za-z0-9-]+$/.test(route.token)
    )
      return route;
  } catch {
    // Fail closed. Do not log parsing errors, which may contain the token.
  }
}

/** Keep lines intact whenever possible and never split a surrogate pair. */
function sections(report: string) {
  const out: string[] = [];
  let rest = report;
  while (rest.length > 2800) {
    const line = rest.lastIndexOf('\n', 2799);
    const cut = line > 1399 ? line + 1 : /[\uD800-\uDBFF]/.test(rest[2799]!) ? 2799 : 2800;
    out.push(rest.slice(0, cut));
    rest = rest.slice(cut);
  }
  if (rest) out.push(rest);
  return out;
}

// Use only literal text nodes. A display name, task or reviewer edit must never become
// a Slack mention, link, or formatting instruction. Lists do not depend on newline rendering.
function block(text: string, header: boolean) {
  const lines = text.trimEnd().split('\n');
  if (header && lines.length === 1 && text.length <= 150)
    return { type: 'header', text: { type: 'plain_text', text: lines[0], emoji: false } };
  if (lines.length < 2 || lines.length > 50 || lines.some((line) => !line.trim()))
    return { type: 'section', text: { type: 'plain_text', text, emoji: false } };

  const section = (value: string, bold = false) => ({
    type: 'rich_text_section',
    elements: [{ type: 'text', text: value, ...(bold && { style: { bold: true } }) }],
  });
  const elements = [];
  let list: ReturnType<typeof section>[] | undefined;
  for (const [i, line] of lines.entries()) {
    const bullet = line.trim().match(/^•\s+(.+)/u)?.[1];
    if (bullet) {
      if (!list) {
        list = [];
        elements.push({ type: 'rich_text_list', style: 'bullet', elements: list });
      }
      list.push(section(bullet));
    } else {
      list = undefined;
      elements.push(section(line, i === 0));
    }
  }
  return { type: 'rich_text', elements };
}

/** Keep people together across thread pages. Bound block counts even for a pasted
 * document with thousands of short paragraphs. */
function* pages(report: string) {
  const groups = report.split(/(?<=\n\n)(?=[^\n])/u);
  const parts = groups.length > 100 ? sections(report) : groups.flatMap(sections);
  let blocks: ReturnType<typeof block>[] = [];
  let text = '';
  for (const [index, part] of parts.entries()) {
    if (!part.trim()) continue;
    if (blocks.length === 50 || text.length + part.length > 28_000) {
      yield { blocks, text };
      blocks = [];
      text = '';
    }
    blocks.push(block(part, index === 0));
    text += part;
  }
  if (blocks.length) yield { blocks, text };
}

type Receipt = {
  ok?: boolean;
  error?: string;
  ts?: string;
  channel?: string;
  response_metadata?: { warnings?: string[] };
};
const knownErrors = new Set([
  'invalid_auth',
  'not_authed',
  'token_revoked',
  'token_expired',
  'missing_scope',
  'not_in_channel',
  'channel_not_found',
  'is_archived',
  'restricted_action',
  'invalid_blocks',
  'msg_too_long',
  'ratelimited',
]);

/** Never include the request, report, raw response or exception in logs. */
function failed(code: string, status?: number): false {
  console.error(JSON.stringify({ msg: 'standup_slack_failed', code, status }));
  return false;
}

/** Send one message for a typical round. Long reports stay together in its thread.
 * Only retry an explicit rate-limit rejection. A lost acknowledgement may already be a public post. */
export async function postStandup({ channel, token }: Route, report: string): Promise<boolean> {
  try {
    let thread: string | undefined;
    for (const { blocks, text } of pages(report)) {
      if (thread) await scheduler.wait(1050);
      // For larger messages let Slack assemble the screen-reader fallback from blocks.
      const fallback = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const body = JSON.stringify({
        channel,
        thread_ts: thread,
        unfurl_links: false,
        unfurl_media: false,
        blocks,
        text: fallback.length <= 4000 ? fallback : undefined,
        mrkdwn: false,
        link_names: false,
        parse: 'none',
      });
      const send = () =>
        fetch('https://slack.com/api/chat.postMessage', {
          method: 'POST',
          // workerd rejects 'error' at our compatibility date. Never follow a redirect with the bot token.
          redirect: 'manual',
          signal: AbortSignal.timeout(8000),
          headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json; charset=utf-8' },
          body,
        });
      let response = await send();
      if (response.status === 429) {
        const seconds = Number(response.headers.get('retry-after'));
        await response.body?.cancel();
        if (!Number.isInteger(seconds) || seconds < 1 || seconds > 5) return failed('ratelimited', 429);
        await scheduler.wait(seconds * 1000);
        response = await send();
      }
      if (!response.ok) {
        await response.body?.cancel();
        return failed('http', response.status);
      }
      const receipt = await response.json<Receipt>().catch(() => null);
      if (!receipt || typeof receipt.ok !== 'boolean') return failed('invalid_receipt');
      if (!receipt.ok) return failed(receipt.error && knownErrors.has(receipt.error) ? receipt.error : 'rejected');
      if (typeof receipt.ts !== 'string' || !receipt.ts || receipt.channel !== channel)
        return failed('invalid_receipt');
      if (receipt.response_metadata?.warnings?.includes('message_truncated')) return failed('message_truncated');
      thread ??= receipt.ts;
    }
    return !!thread;
  } catch {
    return failed('transport');
  }
}
