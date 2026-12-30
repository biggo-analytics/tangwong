/**
 * The layout of a meeting summary. People edit it as plain text, and that same text is posted to Slack, shown before
 * it is sent and copied. So the layout is read back from the text, by one set of rules for all of them:
 *
 *     ต้น                          the first line of a paragraph is a name or a heading
 *     ✅ ทำแล้ว                     one of our marks starts a group of points
 *     • หน้าค้นหา — แก้เสร็จแล้ว     a point; its title may stand before the dash
 *       รอทดสอบบนมือถือ             two spaces: a detail of the point above
 *
 * Anything else is a line that is shown as it was typed. Titles are bold, so the dash is not shown again.
 */

/** What starts a group, for people who scan the message. */
export const REPORT_MARKS = {
  done: '✅',
  work: '🔄',
  pending: '⚠️',
  next: '➡️',
  help: '🙋',
  important: '📌',
  note: '📝',
  tasks: '📋',
  before: '🔁',
  voice: '🎙️',
} as const;
export type ReportMark = (typeof REPORT_MARKS)[keyof typeof REPORT_MARKS];

/** Where the points come from. It belongs in the small print beside the time, not in the news. */
export const REPORT_AI_NOTE = 'AI สรุปจากคำพูดในที่ประชุม';

export interface ReportPoint {
  title: string;
  text: string;
  details: string[];
}
export type ReportPart =
  | { kind: 'head' | 'text'; text: string }
  | { kind: 'mark'; mark: ReportMark; text: string }
  | { kind: 'list'; points: ReportPoint[] };

/** A longer lead is a sentence with a dash in it and not the title of a point. */
const TITLE_MAX = 80;
const marks = Object.values(REPORT_MARKS);
/** People type a dash or a star where the draft has a dot. */
const BULLETS = '•*–-';
/** Some keyboards and programs drop the invisible sign that asks for the coloured form of a mark. */
const bare = (text: string) => text.replaceAll('\uFE0F', '');

function point(text: string): ReportPoint {
  const dash = text.indexOf(' — ');
  return dash > 0 && dash <= TITLE_MAX
    ? { title: text.slice(0, dash), text: text.slice(dash + 3).trim(), details: [] }
    : { title: '', text, details: [] };
}

/** One paragraph of the text: a person, or the lines above the first one. */
export function reportParts(paragraph: string): ReportPart[] {
  const parts: ReportPart[] = [];
  for (const line of paragraph.split('\n')) {
    const text = line.trim();
    if (!text) continue;
    const last = parts.at(-1);
    const list = last?.kind === 'list' ? last : undefined;
    const bullet = BULLETS.includes(text[0]!) && /\s/u.test(text[1] ?? '') && text.slice(2).trimStart();
    if (list && /^\s{2}/u.test(line)) list.points.at(-1)!.details.push(bullet || text);
    else if (list && bullet) list.points.push(point(bullet));
    else if (bullet) parts.push({ kind: 'list', points: [point(bullet)] });
    else {
      const mark = marks.find((m) => bare(text).startsWith(`${bare(m)} `));
      parts.push(mark ? { kind: 'mark', mark, text: text.slice(text.indexOf(' ')).trim() } : { kind: 'text', text });
    }
  }
  // With details below it, a short point without a dash is their title.
  for (const p of parts.flatMap((part) => (part.kind === 'list' ? part.points : [])))
    if (!p.title && p.details.length && p.text.length <= TITLE_MAX) [p.title, p.text] = [p.text, ''];
  // Two loose sentences are not a heading and its text. A heading has a group or points below it.
  const [first, second] = parts;
  if (first?.kind === 'text' && second && second.kind !== 'text') parts[0] = { ...first, kind: 'head' };
  return parts;
}

const DOT = ' · ';

/** "สรุปสแตนด์อัปรอบเช้า · 2 ม.ค. 2027 · 09:00–09:12 น." has a title with its day, and the time as small print. */
export function reportTitle(header: string): { title: string; note: string } {
  const [name, day, ...note] = header.split(DOT);
  return note.length ? { title: name + DOT + day, note: note.join(DOT) } : { title: header, note: '' };
}

/** The whole message as a reader sees it. */
export function readReport(header: string, text: string) {
  const { title, note } = reportTitle(header);
  const lines = text.split('\n');
  const written = lines.filter((line) => line.trim() !== REPORT_AI_NOTE);
  return {
    title,
    note: [note, written.length < lines.length && REPORT_AI_NOTE].filter(Boolean).join(DOT),
    paragraphs: written
      .join('\n')
      .split(/\n\s*\n/u)
      .map(reportParts)
      .filter((parts) => parts.length > 0),
  };
}

const escapes: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
const safe = (text: string) => text.replace(/[&<>"]/gu, (c) => escapes[c]!);

/** For the clipboard: a paste into Slack or a document keeps the names bold and the points as lists. */
export function reportHtml(header: string, text: string): string {
  const { title, note, paragraphs } = readReport(header, text);
  const list = (items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
  const blocks = paragraphs.map((parts) => {
    let html = '';
    let open: string[] = [];
    const close = () => {
      if (open.length) html += `<p>${open.join('<br>')}</p>`;
      open = [];
    };
    for (const part of parts) {
      if (part.kind !== 'list') {
        const line = safe(part.kind === 'mark' ? `${part.mark} ${part.text}` : part.text);
        open.push(part.kind === 'head' ? `<b>${line}</b>` : line);
        continue;
      }
      close();
      html += list(
        part.points.map(
          (p) =>
            [p.title && `<b>${safe(p.title)}</b>`, safe(p.text)].filter(Boolean).join(' ') +
            (p.details.length ? list(p.details.map(safe)) : ''),
        ),
      );
    }
    close();
    return html;
  });
  return [`<p><b>${safe(title)}</b>${note && `<br>${safe(note)}`}</p>`, ...blocks].join('<br>');
}
