import {
  REPORT_AI_NOTE,
  REPORT_MARKS,
  type ReportMark,
  type ReportPart,
  reportParts,
  reportTitle,
} from '@tangwong/meeting';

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

/** What Slack calls our own marks. Nothing else in the text becomes an emoji. */
const emoji: Record<ReportMark, string> = {
  [REPORT_MARKS.done]: 'white_check_mark',
  [REPORT_MARKS.work]: 'arrows_counterclockwise',
  [REPORT_MARKS.pending]: 'warning',
  [REPORT_MARKS.next]: 'arrow_right',
  [REPORT_MARKS.help]: 'raising_hand',
  [REPORT_MARKS.important]: 'pushpin',
  [REPORT_MARKS.note]: 'memo',
  [REPORT_MARKS.tasks]: 'clipboard',
  [REPORT_MARKS.before]: 'repeat',
  [REPORT_MARKS.voice]: 'studio_microphone',
};

// Use only literal text nodes. A display name, task or reviewer edit must never become
// a Slack mention, link, or formatting instruction.
const plainText = (text: string) => ({ type: 'plain_text' as const, text, emoji: false });
const plainBlock = (text: string) => ({ type: 'section' as const, text: plainText(text) });
type Inline = { type: 'text'; text: string; style?: { bold: true } } | { type: 'emoji'; name: string };
const words = (text: string, bold = false): Inline => ({ type: 'text', text, ...(bold && { style: { bold } }) });
const section = (elements: Inline[]) => ({ type: 'rich_text_section' as const, elements });
const bullets = (items: Inline[][], indent = 0) => ({
  type: 'rich_text_list' as const,
  style: 'bullet' as const,
  indent,
  elements: items.map(section),
});

/** One person, or another paragraph with a heading or points. */
function richText(parts: ReportPart[]) {
  const elements: (ReturnType<typeof section> | ReturnType<typeof bullets>)[] = [];
  // Lines outside a list share one section. Slack breaks a line at "\n" but not always between two sections.
  let lines: Inline[] = [];
  const flush = () => {
    if (lines.length) elements.push(section(lines));
    lines = [];
  };
  for (const part of parts) {
    if (part.kind !== 'list') {
      if (lines.length) lines.push(words('\n'));
      if (part.kind === 'mark') lines.push({ type: 'emoji', name: emoji[part.mark] }, words(` ${part.text}`));
      else lines.push(words(part.text, part.kind === 'head'));
      continue;
    }
    flush();
    // A nested list stands beside the outer one with a deeper indent, then the outer one goes on.
    let points: Inline[][] = [];
    for (const { title, text, details } of part.points) {
      points.push([...(title ? [words(title, true)] : []), ...(text ? [words(title ? ` ${text}` : text)] : [])]);
      if (!details.length) continue;
      elements.push(
        bullets(points),
        bullets(
          details.map((detail) => [words(detail)]),
          1,
        ),
      );
      points = [];
    }
    if (points.length) elements.push(bullets(points));
  }
  flush();
  return { type: 'rich_text' as const, elements };
}

type Block =
  | ReturnType<typeof plainBlock>
  | ReturnType<typeof richText>
  | { type: 'header'; text: ReturnType<typeof plainText> }
  | { type: 'context'; elements: ReturnType<typeof plainText>[] }
  | { type: 'divider' };

/** The title with its day, and in small print the time and where the points come from. */
function heading(line: string, ai: boolean): Block[] {
  const { title, note } = reportTitle(line);
  const small = [note, ai && REPORT_AI_NOTE].filter(Boolean).join(' · ');
  return [
    { type: 'header', text: plainText(title) },
    ...(small ? [{ type: 'context' as const, elements: [plainText(small)] }] : []),
  ];
}

const aiNote = (line: string) => line.trim() === REPORT_AI_NOTE;

/** Keep people together across thread pages. Bound block counts even for a pasted
 * document with thousands of short paragraphs. */
function* pages(report: string) {
  const groups = report.split(/(?<=\n[^\S\n]*\n)(?=[^\n])/u);
  const pasted = groups.length > 100;
  const parts = (pasted ? [report] : groups).flatMap((group) =>
    sections(group).map((text, i) => ({ text, rest: i > 0 })),
  );
  const title = parts[0]?.text.trim() ?? '';
  const titled = !!title && !title.includes('\n') && title.length <= 150;
  const lined = groups.length <= 21; // the title and twenty people
  let page = { blocks: [] as Block[], text: '' };
  for (const [index, { text, rest }] of parts.entries()) {
    if (!text.trim()) continue;
    // The title already says where the points come from.
    const body = titled ? text.split('\n').filter((line) => !aiNote(line)) : text.split('\n');
    const layout = reportParts(body.join('\n'));
    // The rest of somebody's long list does not start with a heading.
    if (rest && layout[0]?.kind === 'head') layout[0] = { ...layout[0], kind: 'text' };
    const added: Block[] = [];
    if (!index && titled) added.push(...heading(title, report.split('\n').some(aiNote)));
    else if (pasted || body.length > 100 || layout.every((part) => part.kind === 'text')) {
      if (layout.length) added.push(plainBlock(body.join('\n')));
    } else {
      // A line above every person.
      if (lined && layout[0]?.kind === 'head') added.push({ type: 'divider' });
      added.push(richText(layout));
    }
    if (page.blocks.length + added.length > 50 || page.text.length + text.length > 28_000) {
      if (page.blocks.length) yield page;
      page = { blocks: [], text: '' };
      if (added[0]?.type === 'divider') added.shift();
    }
    page.blocks.push(...added);
    page.text += text;
  }
  if (page.blocks.length) yield page;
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
  'invalid_blocks_format',
  'msg_blocks_too_long',
  'msg_too_long',
  'ratelimited',
]);
/** Slack read the layout and refused it, so nothing was posted. */
const layoutErrors = new Set(['invalid_blocks', 'invalid_blocks_format', 'msg_blocks_too_long']);

/** Never include the request, report, raw response or exception in logs. */
function failed(code: string, status?: number): false {
  console.error(JSON.stringify({ msg: 'standup_slack_failed', code, status }));
  return false;
}

/** Send one message for a typical round. Long reports stay together in its thread. Only repeat after an explicit
 * refusal: of the rate, or of the layout, which then goes as plain text. A lost acknowledgement may already be a
 * public post. */
export async function postStandup({ channel, token }: Route, report: string): Promise<boolean> {
  try {
    let thread: string | undefined;
    for (const { blocks, text } of pages(report)) {
      if (thread) await scheduler.wait(1050);
      // For larger messages let Slack assemble the screen-reader fallback from blocks.
      const fallback = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
      const post = async (layout: Block[]) => {
        const body = JSON.stringify({
          channel,
          thread_ts: thread,
          unfurl_links: false,
          unfurl_media: false,
          blocks: layout,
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
        return receipt && typeof receipt.ok === 'boolean' ? receipt : failed('invalid_receipt');
      };
      let receipt = await post(blocks);
      if (receipt && !receipt.ok && layoutErrors.has(receipt.error ?? '')) {
        failed(receipt.error!);
        await scheduler.wait(1050);
        receipt = await post(
          sections(text)
            .filter((part) => part.trim())
            .map(plainBlock),
        );
      }
      if (!receipt) return false;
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
