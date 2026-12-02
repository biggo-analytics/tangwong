// Mock-up of Slack-style chat features for tangwong (chat-pilot.html). Fake data, nothing is sent anywhere.
import { render } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import * as A from '../art/art.js';

// ---------- icons: the app's own where it has them, plus a few stroke icons drawn in the same style
const X: Record<string, string> = {
  pushpin: '<path d="M9 4h6l-1 6 3 3H7l3-3z"/><path d="M12 13v7"/>',
  thread:
    '<path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h13A1.5 1.5 0 0 1 20 5.5v9a1.5 1.5 0 0 1-1.5 1.5H10l-4 4v-4H5.5A1.5 1.5 0 0 1 4 14.5z"/><path d="M8 9h8M8 12h5"/>',
  forward: '<path d="M14 5l6 6-6 6M20 11H9a5 5 0 0 0-5 5v2"/>',
  bookmark: '<path d="M6 4h12v17l-6-4-6 4z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0"/>',
  todo: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
  smileplus: '<path d="M20 12a8 8 0 1 1-4-6.9M8.5 14a4 4 0 0 0 7 0M9 9.5h.01M15 9.5h.01M19 3v5M16.5 5.5h5"/>',
  at: '<circle cx="12" cy="12" r="3.5"/><path d="M15.5 12v1.5a2.5 2.5 0 0 0 5 0V12a8.5 8.5 0 1 0-3.4 6.8"/>',
  bold: '<path d="M7 5h6a3.5 3.5 0 0 1 0 7H7zM7 12h7a3.5 3.5 0 0 1 0 7H7z"/>',
  italic: '<path d="M10 5h8M6 19h8M14.5 5l-5 14"/>',
  underline: '<path d="M7 4v7a5 5 0 0 0 10 0V4M5 20h14"/>',
  strike:
    '<path d="M4 12h16M16.5 7.5A4.5 3.5 0 0 0 12 5c-2.5 0-4.5 1.2-4.5 3.2 0 1.6 1.5 2.4 4.5 3.8M8 16.5A4.5 3.5 0 0 0 12 19c2.5 0 4.5-1.2 4.5-3"/>',
  ol: '<path d="M10 6h11M10 12h11M10 18h11M4 5l1.5-1v4M3.5 14h3L3.5 17.5h3"/>',
  ul: '<path d="M10 6h11M10 12h11M10 18h11M4 6h.01M4 12h.01M4 18h.01" stroke-width="3"/>',
  quote: '<path d="M5 6v12M10 8h10M10 12h10M10 16h6"/>',
  code: '<path d="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14"/>',
  codeblock:
    '<rect x="3.5" y="4" width="17" height="16" rx="3"/><path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8"/>',
  unread: '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><circle cx="12" cy="12" r="9"/>',
  image:
    '<rect x="3.5" y="5" width="17" height="14" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M4 17l5-4.5 4 3.5 3-2.5 4.5 4"/>',
  play: '<path d="M8 5.5l11 6.5-11 6.5z" fill="currentColor"/>',
  doc: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4M9.5 12h5M9.5 15.5h5"/>',
  sheet: '<rect x="4.5" y="4.5" width="15" height="15" rx="2"/><path d="M4.5 10h15M4.5 15h15M10 4.5v15"/>',
  form: '<rect x="4.5" y="4" width="15" height="16" rx="2.5"/><path d="M8 9h.01M8 13h.01M8 17h.01M11 9h5M11 13h5M11 17h3"/>',
  slides: '<rect x="3.5" y="5" width="17" height="11" rx="2"/><path d="M12 16v4M8 20h8"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  figma:
    '<path d="M9 3h3v6H9a3 3 0 0 1 0-6zM12 3h3a3 3 0 0 1 0 6h-3zM9 9h3v6H9a3 3 0 0 1 0-6zM9 15h3v3a3 3 0 1 1-3-3zM12 9h.01a3 3 0 1 1 0 6H12z"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  activity: '<path d="M4 12h4l2.5-6 3 12 2.5-6h4"/>',
  draft: '<path d="M4 20l1-4L16 5l3 3L8 19zM14 7l3 3"/>',
  file: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20z"/><path d="M14 3.5V8h4"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
};
function Ic({ n }: { n: string }) {
  if (X[n]) {
    return (
      <svg
        class="pxi"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
        focusable="false"
        dangerouslySetInnerHTML={{ __html: X[n] }}
      />
    );
  }
  return <span class="ico" aria-hidden="true" dangerouslySetInnerHTML={{ __html: A.icon(n) }} />;
}
const Tag = ({ n }: { n: number }) => (
  <span class="ptag" title={`ข้อ ${n}`}>
    {n}
  </span>
);

// ---------- fake data
interface Person {
  name: string;
  c: string;
}
const PEOPLE: Record<string, Person> = {
  me: { name: 'คุณ', c: '#4a4fe0' },
  ton: { name: 'ต้น', c: '#e0894a' },
  praew: { name: 'แพรว', c: '#d9577f' },
  mod: { name: 'มด', c: '#2db563' },
  beam: { name: 'บีม', c: '#3b8fd9' },
};
const ROOMS: { id: string; name: string; sub: string; dm?: boolean; unread?: number }[] = [
  { id: 'house', name: 'ห้องรวม', sub: 'ทุกคนในบ้าน' },
  { id: 'design', name: 'ทีมออกแบบ', sub: '4 คน · เฉพาะที่เลือก', unread: 2 },
  { id: 'dm:praew', name: 'แพรว', sub: 'ข้อความส่วนตัว', dm: true },
  { id: 'dm:mod', name: 'มด', sub: 'ข้อความส่วนตัว', dm: true, unread: 1 },
];
const nm = (u: string) => PEOPLE[u]?.name ?? '';
const roomName = (id: string) => ROOMS.find((r) => r.id === id)?.name ?? '';

function art(c1: string, c2: string, label: string, w = 480, h = 320) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  const gr = g.createLinearGradient(0, 0, w, h);
  gr.addColorStop(0, c1);
  gr.addColorStop(1, c2);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.fillRect(w * 0.12, h * 0.2, w * 0.34, h * 0.28);
  g.fillRect(w * 0.54, h * 0.2, w * 0.34, h * 0.28);
  g.fillRect(w * 0.12, h * 0.56, w * 0.76, h * 0.2);
  g.fillStyle = 'rgba(255,255,255,.9)';
  g.font = '600 26px sans-serif';
  g.fillText(label, 24, h - 22);
  return c.toDataURL('image/png');
}
const IMG = {
  layout: art('#5b8def', '#3dd6a6', 'ผังห้องใหม่'),
  desk: art('#f2b92e', '#e5484d', 'มุมโต๊ะทำงาน'),
  chart: art('#7a55c0', '#4a4fe0', 'ยอดขายพ.ย.'),
  video: art('#252a47', '#4a4fe0', 'สาธิตการใช้งาน'),
  sample: art('#ff9a8b', '#ff6a88', 'ภาพที่วางจากคลิปบอร์ด', 360, 240),
};

interface Att {
  kind: 'img' | 'video' | 'file';
  name: string;
  size: string;
  url?: string;
  ext?: string;
  color?: string;
}
interface Msg {
  id: number;
  room: string;
  uid: string;
  ts: string;
  html: string;
  parent?: number;
  atts?: Att[];
  rx?: Record<string, string[]>;
  pinned?: string;
  saved?: boolean;
  todo?: boolean;
  follow?: boolean;
  remind?: string;
  fwd?: string;
}
const L = (href: string, t: string) => `<a href="${href}" target="_blank" rel="noopener">${t}</a>`;
const SEED: Msg[] = [
  {
    id: 1,
    room: 'house',
    uid: 'ton',
    ts: '09:05',
    html: 'สวัสดีทุกคน วันนี้ประชุมทีมบ่าย 2 โมงนะ ที่ห้องประชุมใหญ่',
    pinned: 'ต้น',
    rx: { '👍': ['me', 'mod', 'praew'] },
  },
  {
    id: 2,
    room: 'house',
    uid: 'praew',
    ts: '09:12',
    html: `รับทราบค่ะ ส่ง ${L('https://docs.google.com/document/d/1AbCdEf/edit', 'วาระการประชุมประจำสัปดาห์')} ไว้ให้แล้วนะคะ`,
    rx: { '🙏': ['ton'] },
  },
  { id: 3, room: 'house', uid: 'mod', ts: '09:20', html: 'ใครมีไฟล์สรุปยอดเดือนที่แล้วบ้าง ขอดูหน่อย' },
  {
    id: 4,
    room: 'house',
    uid: 'beam',
    ts: '09:24',
    parent: 3,
    html: `มีค่ะ อยู่ใน ${L('https://docs.google.com/spreadsheets/d/1XyZ/edit#gid=0', 'ตารางยอดขายเดือนตุลา')}`,
  },
  { id: 5, room: 'house', uid: 'me', ts: '09:26', parent: 3, html: 'ขอบคุณนะ เดี๋ยวเปิดดูให้' },
  { id: 6, room: 'house', uid: 'mod', ts: '09:30', parent: 3, html: 'ได้เลย ไม่รีบค่ะ' },
  {
    id: 7,
    room: 'house',
    uid: 'ton',
    ts: '10:02',
    html: `ช่วยกรอก ${L('https://forms.google.com/d/e/1FAIpQLSe/viewform', 'แบบสอบถามความพอใจพนักงาน')} ภายในวันศุกร์นี้ด้วยนะ`,
    pinned: 'คุณ',
  },
  {
    id: 8,
    room: 'house',
    uid: 'praew',
    ts: '10:15',
    html: 'นี่ผังห้องใหม่ที่ร่างไว้ ลองดูกันหน่อย',
    atts: [{ kind: 'img', name: 'ผังห้องใหม่.png', size: '184 KB', url: IMG.layout }],
    rx: { '❤️': ['ton', 'mod'], '👀': ['beam'] },
  },
  {
    id: 9,
    room: 'house',
    uid: 'me',
    ts: '10:20',
    html: '<span class="mention">@แพรว</span> สวยมาก ขอเสนอให้ย้ายโต๊ะประชุมไปริมหน้าต่าง',
    rx: { '❤️': ['ton'] },
    follow: true,
  },
  { id: 10, room: 'house', uid: 'praew', ts: '10:24', parent: 9, html: 'ดีเลยค่ะ เดี๋ยวแก้แล้วส่งใหม่ให้' },
  { id: 11, room: 'house', uid: 'ton', ts: '10:31', parent: 9, html: 'เห็นด้วย แสงดีกว่าเดิมเยอะ' },
  {
    id: 12,
    room: 'house',
    uid: 'beam',
    ts: '11:00',
    html: 'ไฟล์สรุปยอดกับรูปมุมโต๊ะทำงานค่ะ',
    atts: [
      { kind: 'file', name: 'สรุปยอด_พ.ย.xlsx', size: '48 KB', ext: 'XLS', color: '#2F9D57' },
      { kind: 'img', name: 'มุมโต๊ะทำงาน.png', size: '152 KB', url: IMG.desk },
      { kind: 'img', name: 'ยอดขายพ.ย..png', size: '97 KB', url: IMG.chart },
      { kind: 'video', name: 'สาธิตการใช้งาน.mp4', size: '3.2 MB', url: IMG.video },
    ],
  },
  {
    id: 13,
    room: 'house',
    uid: 'mod',
    ts: '11:30',
    html: `<span class="mention">@คุณ</span> ช่วยดูสไลด์นี้หน่อยนะ ${L('https://docs.google.com/presentation/d/1Slide/edit', 'สไลด์เปิดตัวสินค้า')} และดีไซน์ใน ${L('https://www.figma.com/file/abc123/shop-ui', 'Figma หน้าร้าน')}`,
    rx: { '👍': ['me'] },
  },
  {
    id: 20,
    room: 'design',
    uid: 'ton',
    ts: '13:10',
    html: 'ลองสีหลักใหม่ตามนี้ <code>#4a4fe0</code> กับ <code>#f2b92e</code>',
    pinned: 'ต้น',
  },
  {
    id: 21,
    room: 'design',
    uid: 'praew',
    ts: '13:14',
    html: 'ได้เลย แล้วปุ่มหลักให้ใช้ขอบมน 12px ตามนี้<pre>.btn { border-radius: 12px; }</pre>',
  },
  {
    id: 22,
    room: 'design',
    uid: 'beam',
    ts: '13:20',
    html: `<span class="mention">@คุณ</span> อันนี้เวอร์ชันล่าสุด ${L('https://www.figma.com/file/zz9/dashboard', 'แดชบอร์ดใหม่')}`,
  },
  { id: 23, room: 'design', uid: 'ton', ts: '13:25', parent: 22, html: 'ขอเลื่อนส่งเป็นพรุ่งนี้เช้านะ' },
  { id: 24, room: 'design', uid: 'me', ts: '13:27', parent: 22, html: 'ได้ครับ ไม่เป็นไร' },
  { id: 30, room: 'dm:praew', uid: 'praew', ts: '08:50', html: 'พรุ่งนี้ว่างคุยเรื่องผังห้องไหมคะ' },
  { id: 31, room: 'dm:praew', uid: 'me', ts: '08:53', html: 'ว่างตอนบ่ายเลย นัด 3 โมงได้ไหม' },
  { id: 32, room: 'dm:mod', uid: 'mod', ts: '12:05', html: 'ฝากส่งไฟล์ประชุมให้ด้วยนะ' },
];
const SEED_DRAFTS = [
  { id: 1, room: 'design', html: 'สรุปข้อเสนอปรับสีปุ่มหลัก ดังนี้…', when: 'เมื่อวาน 17:40' },
  { id: 2, room: 'dm:mod', html: 'ขอบคุณที่ช่วยเมื่อวานนะ แล้วเรื่องงบ', when: 'เมื่อวาน 12:15' },
];
const ACTIVITY = [
  { id: 1, kind: 'mention', msg: 13, who: 'mod', text: 'กล่าวถึงคุณใน', when: '11:30', fresh: true },
  { id: 2, kind: 'thread', msg: 10, who: 'praew', text: 'ตอบในเธรดของคุณ', when: '10:24', fresh: true },
  { id: 3, kind: 'react', msg: 9, who: 'ton', text: 'รีแอคชัน ❤️ ข้อความของคุณ', when: '10:22', fresh: true },
  { id: 4, kind: 'mention', msg: 22, who: 'beam', text: 'กล่าวถึงคุณใน', when: '13:20', fresh: false },
  { id: 5, kind: 'thread', msg: 23, who: 'ton', text: 'ตอบในเธรดที่คุณตามอยู่', when: '13:25', fresh: false },
];
const EMOJI = ['👍', '❤️', '😂', '🎉', '🙏', '👀', '😮', '😢', '✅', '🔥', '💡', '☕', '🌟', '👏', '🤔', '😅'];

// ---------- helpers
const strip = (h: string) => new DOMParser().parseFromString(h, 'text/html').body.textContent ?? '';
const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);
function hl(text: string, q: string) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark>{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}
const ALLOW = new Set([
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
  'S',
  'STRIKE',
  'DEL',
  'A',
  'UL',
  'OL',
  'LI',
  'BLOCKQUOTE',
  'CODE',
  'PRE',
  'BR',
  'DIV',
  'P',
  'SPAN',
]);
function clean(html: string) {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, 'text/html');
  const walk = (n: Element) => {
    for (const c of [...n.children]) {
      walk(c);
      if (!ALLOW.has(c.tagName)) {
        c.replaceWith(...c.childNodes);
        continue;
      }
      for (const a of [...c.attributes]) {
        const keep =
          (c.tagName === 'A' && a.name === 'href' && /^https?:/.test(a.value)) ||
          (c.tagName === 'SPAN' && a.name === 'class' && a.value === 'mention');
        if (!keep) c.removeAttribute(a.name);
      }
      if (c.tagName === 'A') {
        c.setAttribute('target', '_blank');
        c.setAttribute('rel', 'noopener');
      }
    }
  };
  walk(doc.body);
  return doc.body.innerHTML.replace(/(<br>|\s)+$/g, '').trim();
}
function linkKind(href: string): { k: string; label: string; color: string; icon: string } {
  if (href.includes('docs.google.com/document'))
    return { k: 'doc', label: 'Google Docs', color: '#4285F4', icon: 'doc' };
  if (href.includes('spreadsheets')) return { k: 'sheet', label: 'Google Sheets', color: '#1E8E3E', icon: 'sheet' };
  if (href.includes('forms.google')) return { k: 'form', label: 'Google Forms', color: '#7248B9', icon: 'form' };
  if (href.includes('presentation')) return { k: 'slides', label: 'Google Slides', color: '#F4B400', icon: 'slides' };
  if (href.includes('figma.com')) return { k: 'figma', label: 'Figma', color: '#F24E1E', icon: 'figma' };
  return { k: 'web', label: 'เว็บ', color: '#8a90a0', icon: 'globe' };
}
const urlParts = (href: string) => {
  const u = new URL(href);
  return { host: u.host, path: u.pathname + u.hash };
};
interface LinkItem {
  href: string;
  title: string;
  msg: Msg;
}
const linksOf = (m: Msg): LinkItem[] =>
  [...new DOMParser().parseFromString(m.html, 'text/html').querySelectorAll('a[href]')].map((a) => ({
    href: (a as HTMLAnchorElement).href,
    title: a.textContent ?? '',
    msg: m,
  }));

// ---------- small parts
function Av({ uid, sm }: { uid: string; sm?: boolean }) {
  const p = PEOPLE[uid] ?? { name: '?', c: '#888' };
  return (
    <span class={`pav${sm ? ' sm' : ''}`} style={{ background: p.c }} title={p.name}>
      {p.name.slice(0, 1)}
    </span>
  );
}

// ---------- composer (7)
function Composer({
  ph,
  onSend,
  compact,
  tag = true,
}: {
  ph: string;
  onSend: (html: string, atts: Att[]) => void;
  compact?: boolean;
  tag?: boolean;
}) {
  const ed = useRef<HTMLDivElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const saved = useRef<Range | null>(null);
  const [imgs, setImgs] = useState<Att[]>([]);
  const [pop, setPop] = useState<'' | 'emoji' | 'mention' | 'link'>('');
  const [href, setHref] = useState('https://');
  const viaKey = useRef(false);
  const [, bump] = useState(0);

  const cmd = (c: string, v?: string) => {
    ed.current?.focus();
    document.execCommand(c, false, v);
  };
  const keep = (e: Event) => e.preventDefault();
  const insert = (html: string) => {
    ed.current?.focus();
    const sel = getSelection();
    if (saved.current && sel) {
      sel.removeAllRanges();
      sel.addRange(saved.current);
    }
    document.execCommand('insertHTML', false, html);
  };
  const remember = () => {
    const s = getSelection();
    if (s?.rangeCount && ed.current?.contains(s.anchorNode)) saved.current = s.getRangeAt(0).cloneRange();
  };
  const addFile = (f: File) => {
    const url = URL.createObjectURL(f);
    const kb = Math.max(1, Math.round(f.size / 1024));
    setImgs((a) => [...a, { kind: 'img', name: f.name || 'ภาพจากคลิปบอร์ด.png', size: `${kb} KB`, url }]);
  };
  const send = () => {
    const html = clean(ed.current?.innerHTML ?? '');
    if (!strip(html).trim() && !imgs.length) return;
    onSend(html, imgs);
    if (ed.current) ed.current.innerHTML = '';
    setImgs([]);
    setPop('');
    bump((n) => n + 1);
  };
  return (
    <div class="cmp">
      {imgs.length > 0 && (
        <div class="cchips">
          {imgs.map((im, i) => (
            <div class="cchip" key={im.url}>
              <img src={im.url} alt={im.name} />
              <span class="nm">
                <b>{im.name}</b>
                <small>{im.size} · ยังไม่ได้ส่ง</small>
              </span>
              <button
                type="button"
                class="x"
                aria-label={`เอา ${im.name} ออก`}
                onClick={() => setImgs(imgs.filter((_, j) => j !== i))}
              >
                <Ic n="close" />
              </button>
            </div>
          ))}
        </div>
      )}
      {!compact && (
        <div class="cmp-tb" role="toolbar" aria-label="จัดรูปแบบข้อความ">
          {(
            [
              ['bold', 'ตัวหนา', () => cmd('bold')],
              ['italic', 'ตัวเอียง', () => cmd('italic')],
              ['underline', 'ขีดเส้นใต้', () => cmd('underline')],
              ['strike', 'ขีดฆ่า', () => cmd('strikeThrough')],
            ] as const
          ).map(([n, t, f]) => (
            <button type="button" key={n} title={t} aria-label={t} onMouseDown={keep} onClick={f}>
              <Ic n={n} />
            </button>
          ))}
          <i />
          <button
            type="button"
            title="ใส่ลิงก์"
            aria-label="ใส่ลิงก์"
            onMouseDown={keep}
            onClick={() => {
              remember();
              setPop(pop === 'link' ? '' : 'link');
            }}
          >
            <Ic n="link" />
          </button>
          <i />
          <button
            type="button"
            title="รายการลำดับเลข"
            aria-label="รายการลำดับเลข"
            onMouseDown={keep}
            onClick={() => cmd('insertOrderedList')}
          >
            <Ic n="ol" />
          </button>
          <button
            type="button"
            title="รายการหัวข้อย่อย"
            aria-label="รายการหัวข้อย่อย"
            onMouseDown={keep}
            onClick={() => cmd('insertUnorderedList')}
          >
            <Ic n="ul" />
          </button>
          <i />
          <button
            type="button"
            title="ข้อความอ้างอิง"
            aria-label="ข้อความอ้างอิง"
            onMouseDown={keep}
            onClick={() => cmd('formatBlock', 'blockquote')}
          >
            <Ic n="quote" />
          </button>
          <button
            type="button"
            title="โค้ด"
            aria-label="โค้ด"
            onMouseDown={keep}
            onClick={() => insert(`<code>${esc(getSelection()?.toString() || 'code')}</code>&nbsp;`)}
          >
            <Ic n="code" />
          </button>
          <button
            type="button"
            title="บล็อกโค้ด"
            aria-label="บล็อกโค้ด"
            onMouseDown={keep}
            onClick={() => cmd('formatBlock', 'pre')}
          >
            <Ic n="codeblock" />
          </button>
          {tag && <Tag n={7} />}
        </div>
      )}
      {/* biome-ignore lint/a11y/useSemanticElements: rich-text editing needs contentEditable */}
      <div
        ref={ed}
        class="cmp-edit"
        contentEditable
        role="textbox"
        aria-multiline="true"
        aria-label="ข้อความ"
        tabIndex={0}
        data-ph={ph}
        onInput={() => bump((n) => n + 1)}
        onKeyUp={remember}
        onMouseUp={remember}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            send();
          }
          if (e.key === '@') {
            viaKey.current = true;
            remember();
            setPop('mention');
          } else if (e.key === 'Escape') setPop('');
        }}
        onPaste={(e) => {
          const fs = [...(e.clipboardData?.files ?? [])].filter((f) => f.type.startsWith('image/'));
          if (fs.length) {
            e.preventDefault();
            for (const f of fs) addFile(f);
          }
        }}
      />
      <div class="cmp-bar">
        <button
          type="button"
          class="ib"
          aria-label="แนบไฟล์"
          title="แนบไฟล์ (หรือวางรูป)"
          onClick={() => file.current?.click()}
        >
          <Ic n="plus" />
        </button>
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          class="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const el = e.target as HTMLInputElement;
            for (const f of el.files ?? []) addFile(f);
            el.value = '';
          }}
        />
        <button
          type="button"
          class="ib"
          aria-label="อีโมจิ"
          title="อีโมจิ"
          onMouseDown={keep}
          onClick={() => {
            remember();
            setPop(pop === 'emoji' ? '' : 'emoji');
          }}
        >
          <Ic n="smile" />
        </button>
        <button
          type="button"
          class="ib"
          aria-label="กล่าวถึงใครสักคน"
          title="@กล่าวถึง"
          onMouseDown={keep}
          onClick={() => {
            remember();
            viaKey.current = false;
            setPop(pop === 'mention' ? '' : 'mention');
          }}
        >
          <Ic n="at" />
        </button>
        <button
          type="button"
          class="mock"
          title="ตัวอย่างในมอคอัป: เหมือนกด Ctrl+V ตอนมีรูปในคลิปบอร์ด"
          onClick={() =>
            setImgs((a) => [...a, { kind: 'img', name: 'ภาพจากคลิปบอร์ด.png', size: '36 KB', url: IMG.sample }])
          }
        >
          จำลองวางรูป
        </button>
        <span class="sp" />
        <button type="button" class="btn sm primary" aria-label="ส่ง" onClick={send}>
          <Ic n="send" />
        </button>
      </div>
      {pop === 'emoji' && (
        <div class="cpop epick">
          {EMOJI.map((e) => (
            <button type="button" key={e} onMouseDown={keep} onClick={() => insert(e)}>
              {e}
            </button>
          ))}
        </div>
      )}
      {pop === 'mention' && (
        <div class="cpop mpick">
          {Object.entries(PEOPLE)
            .filter(([u]) => u !== 'me')
            .map(([u, p]) => (
              <button
                type="button"
                key={u}
                onMouseDown={keep}
                onClick={() => {
                  if (viaKey.current) document.execCommand('delete');
                  insert(`<span class="mention">@${p.name}</span>&nbsp;`);
                  setPop('');
                }}
              >
                <Av uid={u} sm />
                {p.name}
              </button>
            ))}
        </div>
      )}
      {pop === 'link' && (
        <div class="cpop lpick">
          <input
            aria-label="ที่อยู่ลิงก์"
            value={href}
            onInput={(e) => setHref((e.target as HTMLInputElement).value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                (e.currentTarget.nextSibling as HTMLButtonElement).click();
              }
            }}
          />
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              const sel = saved.current?.toString();
              if (sel) {
                const s = getSelection();
                s?.removeAllRanges();
                if (saved.current) s?.addRange(saved.current);
                ed.current?.focus();
                document.execCommand('createLink', false, href);
              } else insert(`<a href="${esc(href)}">${esc(href)}</a>&nbsp;`);
              setPop('');
            }}
          >
            ใส่
          </button>
        </div>
      )}
    </div>
  );
}

// ---------- main app
type View = 'room' | 'threads' | 'drafts' | 'saved' | 'activity' | 'files' | 'search';
type MenuState = { id: number; x: number; y: number; sub: boolean; left?: boolean } | null;
type Variant = 'a' | 'b' | 'c';
type Device = 'desk' | 'phone';
const PRIMARY: View[] = ['activity', 'files', 'saved'];

function App() {
  const [msgs, setMsgs] = useState<Msg[]>(SEED);
  const [view, setView] = useState<View>('room');
  const [room, setRoom] = useState('house');
  const [tab, setTab] = useState<'chat' | 'pins' | 'files'>('chat');
  const [thread, setThread] = useState<number | null>(null);
  const [menu, setMenu] = useState<MenuState>(null);
  const [rpick, setRpick] = useState<{ id: number; x: number; y: number } | null>(null);
  const [fwd, setFwd] = useState<number | null>(null);
  const [toast, setToast] = useState('');
  const [flash, setFlash] = useState<number | null>(null);
  const [sq, setSq] = useState('');
  const [fq, setFq] = useState('');
  const [tags, setTags] = useState(true);
  const [newFrom, setNewFrom] = useState<number | null>(null);
  const [vtab, setVtab] = useState('all');
  const [drafts, setDrafts] = useState(SEED_DRAFTS);
  const [chip, setChip] = useState<'all' | 'files' | 'media' | 'links'>('all');
  const [variant, setVariant] = useState<Variant>('b');
  const [device, setDevice] = useState<Device>('desk');
  const [pane, setPane] = useState<'list' | 'conv'>('list');
  const [lmode, setLmode] = useState<'home' | 'dms'>('home');
  const [fold, setFold] = useState<Record<string, boolean>>({});
  const narrow = device === 'phone';
  const [sort, setSort] = useState('new');
  const stage = useRef<HTMLDivElement>(null);
  const nextId = useRef(100);
  const tt = useRef(0);

  const say = (t: string) => {
    setToast(t);
    clearTimeout(tt.current);
    tt.current = window.setTimeout(() => setToast(''), 2200);
  };
  const upd = (id: number, p: Partial<Msg>) => setMsgs((a) => a.map((m) => (m.id === id ? { ...m, ...p } : m)));
  const byId = (id: number) => msgs.find((m) => m.id === id);
  const replies = (id: number) => msgs.filter((m) => m.parent === id);
  const top = msgs.filter((m) => !m.parent);
  const here = top.filter((m) => m.room === room);
  const pins = msgs.filter((m) => m.room === room && m.pinned);

  useEffect(() => {
    const off = () => {
      setMenu(null);
      setRpick(null);
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && off();
    const click = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.cmenu,.rpick,.mact')) off();
    };
    window.addEventListener('keydown', key);
    window.addEventListener('click', click);
    return () => {
      window.removeEventListener('keydown', key);
      window.removeEventListener('click', click);
    };
  }, []);
  useEffect(() => {
    if (flash == null) return;
    const el = document.getElementById(`m-${flash}`);
    el?.scrollIntoView({ block: 'center' });
    const t = setTimeout(() => setFlash(null), 1900);
    return () => clearTimeout(t);
  }, [flash]);

  const jump = (id: number) => {
    const m = byId(id);
    if (!m) return;
    const parent = m.parent ? byId(m.parent) : m;
    setView('room');
    setPane('conv');
    setRoom(m.room);
    setTab('chat');
    if (m.parent) setThread(m.parent);
    setMenu(null);
    window.setTimeout(() => setFlash(parent ? (m.parent ? m.id : parent.id) : m.id), 30);
  };
  const open = (v: View, r?: string) => {
    setView(v);
    setPane('conv');
    if (r) {
      setRoom(r);
      setTab('chat');
    }
    setMenu(null);
  };
  const post = (rm: string, html: string, atts: Att[], parent?: number, extra?: Partial<Msg>) => {
    const id = nextId.current++;
    setMsgs((a) => [
      ...a,
      {
        id,
        room: rm,
        uid: 'me',
        ts: new Date().toTimeString().slice(0, 5),
        html,
        atts: atts.length ? atts : undefined,
        parent,
        ...extra,
      },
    ]);
    return id;
  };

  // ----- the message menu (5)
  const openMenu = (e: MouseEvent, id: number) => {
    e.preventDefault();
    const r = stage.current!.getBoundingClientRect();
    const x = Math.max(8, Math.min(e.clientX - r.left, r.width - 270));
    const y = Math.max(8, Math.min(e.clientY - r.top, r.height - 440));
    setRpick(null);
    setMenu({ id, x, y, sub: false, left: x > r.width - 480 });
  };
  const openReact = (e: MouseEvent, id: number) => {
    const r = stage.current!.getBoundingClientRect();
    const b = (e.currentTarget as HTMLElement).getBoundingClientRect();
    setMenu(null);
    setRpick({ id, x: Math.min(b.left - r.left - 100, r.width - 260), y: b.bottom - r.top + 4 });
  };
  const react = (id: number, em: string) => {
    const m = byId(id);
    if (!m) return;
    const rx = { ...(m.rx ?? {}) };
    const list = rx[em] ?? [];
    rx[em] = list.includes('me') ? list.filter((u) => u !== 'me') : [...list, 'me'];
    if (!rx[em].length) delete rx[em];
    upd(id, { rx });
    setRpick(null);
  };
  const copy = (t: string, ok: string) => {
    try {
      void navigator.clipboard.writeText(t).catch(() => {});
    } catch {}
    say(ok);
  };

  const Menu = () => {
    if (!menu) return null;
    const m = byId(menu.id)!;
    const act = (f: () => void) => () => {
      f();
      setMenu(null);
    };
    const item = (icon: string, label: string, f: () => void, extra?: string) => (
      <button type="button" class="mi" onClick={act(f)} onMouseEnter={() => setMenu((s) => s && { ...s, sub: false })}>
        <Ic n={icon} />
        {label}
        {extra && <span class="chev">{extra}</span>}
      </button>
    );
    return (
      <div class="cpop cmenu" style={{ left: `${menu.x}px`, top: `${menu.y}px` }} role="menu" aria-label="เมนูข้อความ">
        <div class="mh">
          <Tag n={5} />
          ข้อความของ {nm(m.uid)} · {m.ts}
        </div>
        {item('smileplus', 'เพิ่มรีแอคชัน', () => setRpick({ id: m.id, x: menu.x + 20, y: menu.y + 40 }))}
        {!m.parent && item('thread', 'ตอบในเธรด', () => setThread(m.id))}
        {item('forward', 'ส่งต่อข้อความ', () => setFwd(m.id))}
        {item('todo', m.todo ? 'เอาออกจากงานที่ต้องทำ' : 'เพิ่มเป็นงานที่ต้องทำ', () => {
          upd(m.id, { todo: !m.todo });
          say(m.todo ? 'เอาออกจากงานที่ต้องทำแล้ว' : 'เพิ่มในงานที่ต้องทำแล้ว');
        })}
        {item('unread', 'ทำเครื่องหมายว่ายังไม่ได้อ่าน', () => {
          setNewFrom(m.id);
          say('ทำเครื่องหมายแล้ว: ห้องนี้จะขึ้นว่ามีข้อความใหม่');
        })}
        {item('bookmark', m.saved ? 'เอาออกจากบันทึกไว้' : 'บันทึกไว้', () => {
          upd(m.id, { saved: !m.saved });
          say(m.saved ? 'เอาออกจากบันทึกไว้แล้ว' : 'บันทึกไว้แล้ว ดูได้ที่ “บันทึกไว้”');
        })}
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            class={`mi${menu.sub ? ' on' : ''}`}
            onMouseEnter={() => setMenu({ ...menu, sub: true })}
            onClick={() => setMenu({ ...menu, sub: !menu.sub })}
          >
            <Ic n="clock" />
            ตั้งเตือนความจำ
            <span class="chev">
              <Ic n="chev" />
            </span>
          </button>
          {menu.sub && (
            <div class={`sub${narrow ? ' inl' : menu.left ? ' left' : ''}`} role="menu" aria-label="ตั้งเตือนเมื่อไหร่">
              {['20 นาที', '1 ชั่วโมง', '3 ชั่วโมง', 'พรุ่งนี้ 09:00', 'กำหนดเอง…'].map((r) => (
                <button
                  type="button"
                  class="mi"
                  key={r}
                  onClick={act(() => {
                    if (r.startsWith('กำหนด')) say('เลือกวันและเวลาที่จะเตือน (เมนูเลือกวันเวลา)');
                    else {
                      upd(m.id, { remind: r });
                      say(`จะเตือนอีก ${r}`);
                    }
                  })}
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
        {item('bell', m.follow ? 'เลิกรับแจ้งเตือนคำตอบใหม่' : 'รับแจ้งเตือนเมื่อมีคำตอบใหม่', () => {
          upd(m.id, { follow: !m.follow });
          say(m.follow ? 'เลิกติดตามแล้ว' : 'จะแจ้งเตือนเมื่อมีคนตอบเธรดนี้');
        })}
        <hr />
        {item('pushpin', m.pinned ? 'เลิกปักหมุด' : 'ปักหมุดไว้ในห้อง', () => {
          upd(m.id, { pinned: m.pinned ? undefined : 'คุณ' });
          say(m.pinned ? 'เลิกปักหมุดแล้ว' : 'ปักหมุดไว้ในห้องแล้ว');
        })}
        {item('link', 'คัดลอกลิงก์', () => copy(`https://tangwong.example/chat/${m.room}/${m.id}`, 'คัดลอกลิงก์ข้อความแล้ว'))}
        {item('copy', 'คัดลอกข้อความ', () => copy(strip(m.html), 'คัดลอกข้อความแล้ว'))}
        {m.uid === 'me' && (
          <>
            <hr />
            {item('trash', 'ลบข้อความ', () => {
              setMsgs((a) => a.filter((x) => x.id !== m.id && x.parent !== m.id));
              say('ลบข้อความแล้ว');
            })}
          </>
        )}
      </div>
    );
  };

  // ----- one message (shared by room list and the thread panel)
  const Message = ({ m, inThread }: { m: Msg; inThread?: boolean }) => {
    const rs = replies(m.id);
    const people = [...new Set(rs.map((r) => r.uid))];
    return (
      <li
        id={`m-${m.id}`}
        key={m.id}
        class={`${flash === m.id ? 'flash ' : ''}${menu?.id === m.id ? 'menuon ' : ''}${newFrom === m.id ? 'newline' : ''}`}
        onContextMenu={(e) => openMenu(e, m.id)}
      >
        <Av uid={m.uid} />
        <div class="mbody">
          <div class="mh">
            <b>{nm(m.uid)}</b>
            <time>{m.ts}</time>
            {m.pinned && (
              <span title={`ปักหมุดโดย ${m.pinned}`}>
                <Ic n="pushpin" />
              </span>
            )}
            {m.saved && (
              <span title="บันทึกไว้">
                <span class="save">
                  <Ic n="bookmark" />
                </span>
              </span>
            )}
            {m.follow && (
              <span title="ติดตามคำตอบใหม่">
                <Ic n="bell" />
              </span>
            )}
            {m.remind && <small style={{ color: 'var(--accent)', fontSize: '11px' }}>เตือนใน {m.remind}</small>}
            {m.todo && <small style={{ color: 'var(--leaf)', fontSize: '11px' }}>งานที่ต้องทำ</small>}
          </div>
          {m.fwd && <div class="fwd">ส่งต่อจาก {m.fwd}</div>}
          <div class="mtext" dangerouslySetInnerHTML={{ __html: m.html }} />
          {m.atts?.map((a) =>
            a.kind === 'file' ? (
              <div class="mfile" key={a.name}>
                <span class="ficon" style={{ '--fc': a.color }}>
                  {a.ext}
                </span>
                <span>
                  <b style={{ fontSize: '13px' }}>{a.name}</b>
                  <small>{a.size}</small>
                </span>
              </div>
            ) : (
              <img class="mimg" key={a.name + a.size} src={a.url} alt={a.name} />
            ),
          )}
          {(m.rx || !inThread) && (
            <div class="rx">
              {Object.entries(m.rx ?? {}).map(([em, who]) => (
                <button
                  type="button"
                  key={em}
                  aria-pressed={who.includes('me')}
                  title={who.map((u) => nm(u)).join(', ')}
                  onClick={() => react(m.id, em)}
                >
                  {em} <b>{who.length}</b>
                </button>
              ))}
              {m.rx && (
                <button type="button" class="add" aria-label="เพิ่มรีแอคชัน" onClick={(e) => openReact(e, m.id)}>
                  <Ic n="smileplus" />
                </button>
              )}
              {m.rx && m.id === 8 && <Tag n={5} />}
            </div>
          )}
          {!inThread && rs.length > 0 && (
            <button type="button" class="tsum" onClick={() => setThread(m.id)}>
              <span class="av">
                {people.slice(0, 3).map((u) => (
                  <Av uid={u} sm key={u} />
                ))}
              </span>
              {rs.length} ตอบกลับ <small>ล่าสุด {rs[rs.length - 1]?.ts}</small>
              {m.id === 9 && <Tag n={2} />}
            </button>
          )}
        </div>
        <div class="mact" role="toolbar" aria-label="ทำอะไรกับข้อความนี้">
          {m.id === 8 && <Tag n={5} />}
          <button
            type="button"
            class="icon-btn"
            title="เพิ่มรีแอคชัน"
            aria-label="เพิ่มรีแอคชัน"
            onClick={(e) => openReact(e, m.id)}
          >
            <Ic n="smileplus" />
          </button>
          {!inThread && (
            <button
              type="button"
              class="icon-btn"
              title="ตอบในเธรด"
              aria-label="ตอบในเธรด"
              onClick={() => setThread(m.id)}
            >
              <Ic n="thread" />
            </button>
          )}
          <button type="button" class="icon-btn" title="ส่งต่อ" aria-label="ส่งต่อ" onClick={() => setFwd(m.id)}>
            <Ic n="forward" />
          </button>
          <button
            type="button"
            class="icon-btn"
            title={m.saved ? 'เอาออกจากบันทึกไว้' : 'บันทึกไว้'}
            aria-label="บันทึกไว้"
            onClick={() => {
              upd(m.id, { saved: !m.saved });
              say(m.saved ? 'เอาออกจากบันทึกไว้แล้ว' : 'บันทึกไว้แล้ว');
            }}
          >
            <Ic n="bookmark" />
          </button>
          <button
            type="button"
            class="icon-btn"
            title="เพิ่มเติม"
            aria-label="เพิ่มเติม"
            aria-haspopup="menu"
            onClick={(e) => openMenu(e, m.id)}
          >
            <Ic n="more" />
          </button>
        </div>
      </li>
    );
  };

  // ----- sidebar (6)
  const unreadOf = (id: string) =>
    (ROOMS.find((r) => r.id === id)?.unread ?? 0) +
    (newFrom && byId(newFrom)?.room === id ? top.filter((m) => m.room === id && m.id >= newFrom).length : 0);
  const threadList = top.filter((m) => {
    const rs = replies(m.id);
    return rs.length > 0 && (m.uid === 'me' || m.follow || rs.some((r) => r.uid === 'me'));
  });
  const savedN = msgs.filter((m) => m.saved).length;
  const nav = (v: View, icon: string, label: string, badge?: number, tag?: number) => (
    <button type="button" class="citem" aria-current={view === v ? 'true' : undefined} onClick={() => open(v)}>
      <span class="nic">
        <Ic n={icon} />
      </span>
      <span class="ctx">
        <b>
          {label}
          {tag && (
            <span style={{ marginLeft: '6px' }}>
              <Tag n={tag} />
            </span>
          )}
        </b>
      </span>
      {!!badge && (
        <span class={`cbadge${v === 'threads' || v === 'saved' || v === 'drafts' ? ' quiet' : ''}`}>{badge}</span>
      )}
    </button>
  );
  const roomItem = (r: (typeof ROOMS)[number]) => {
    const last = msgs.filter((m) => m.room === r.id && !m.parent).at(-1);
    const u = unreadOf(r.id);
    return (
      <button
        type="button"
        class="citem"
        key={r.id}
        aria-current={view === 'room' && room === r.id ? 'true' : undefined}
        onClick={() => open('room', r.id)}
      >
        {r.dm ? <Av uid={r.id.slice(3)} /> : <span class="chash">#</span>}
        <span class="ctx">
          <b>{r.name}</b>
          <small>{last ? `${last.uid === 'me' ? 'คุณ: ' : ''}${strip(last.html)}` : r.sub}</small>
        </span>
        {u > 0 && <span class="cbadge">{u}</span>}
      </button>
    );
  };
  const unseen = ACTIVITY.filter((a) => a.fresh).length;
  const todoN = savedN + msgs.filter((m) => m.todo).length;
  const searchBox = (
    <label class="csearch">
      <Ic n="search" />
      <input
        aria-label="ค้นหาข้อความ"
        placeholder="ค้นหาข้อความ"
        value={sq}
        onFocus={() => open('search')}
        onInput={(e) => {
          setSq((e.target as HTMLInputElement).value);
          open('search');
        }}
      />
      <Tag n={4} />
    </label>
  );
  const sec = (key: string, label: string, plus: string | null, foldable: boolean) => (
    <div class="csec">
      {foldable ? (
        <button
          type="button"
          class="fold"
          aria-expanded={!fold[key]}
          onClick={() => setFold({ ...fold, [key]: !fold[key] })}
        >
          <span class={fold[key] ? 'chev shut' : 'chev'}>
            <Ic n="down" />
          </span>
          {label}
        </button>
      ) : (
        <span>{label}</span>
      )}
      {plus && (
        <button type="button" class="icon-btn" aria-label={plus}>
          <Ic n="plus" />
        </button>
      )}
    </div>
  );
  const channels = (foldable: boolean) => (
    <>
      {sec('rooms', 'ห้องแชท', 'สร้างห้องแชต', foldable)}
      {!fold.rooms && ROOMS.filter((r) => !r.dm).map(roomItem)}
    </>
  );
  const dmsList = (foldable: boolean) => (
    <>
      {sec('dms', 'ข้อความส่วนตัว', 'คุยส่วนตัวกับคนใหม่', foldable)}
      {!fold.dms && ROOMS.filter((r) => r.dm).map(roomItem)}
    </>
  );
  const listHead = (
    <header>
      <h3>แชท</h3>
      <button type="button" class="icon-btn" aria-label="ปิดแชท">
        <Ic n="close" />
      </button>
    </header>
  );
  const listBody = () => {
    if (variant === 'b') {
      return (
        <>
          {sec('over', 'ภาพรวม', null, true)}
          {!fold.over && (
            <div class="cnav">
              {nav('threads', 'thread', 'เธรด', threadList.length, 2)}
              {nav('activity', 'activity', 'กิจกรรม', unseen, 6)}
              {nav('saved', 'bookmark', 'บันทึกไว้', todoN)}
              {nav('drafts', 'draft', 'ร่างและที่ส่งแล้ว', drafts.length)}
              {nav('files', 'folder', 'ไฟล์และลิงก์', undefined, 3)}
            </div>
          )}
          {channels(true)}
          {dmsList(true)}
        </>
      );
    }
    if (variant === 'a') {
      return lmode === 'dms' ? (
        dmsList(false)
      ) : (
        <>
          <div class="cnav">
            {nav('threads', 'thread', 'เธรด', threadList.length, 2)}
            {nav('drafts', 'draft', 'ร่างและที่ส่งแล้ว', drafts.length)}
            {nav('saved', 'bookmark', 'บันทึกไว้', todoN)}
          </div>
          {channels(false)}
          {dmsList(false)}
        </>
      );
    }
    return (
      <>
        {channels(false)}
        {dmsList(false)}
      </>
    );
  };
  const list = (
    <div class="chat-list">
      {variant !== 'c' && listHead}
      {searchBox}
      <div class="chat-scroll">{listBody()}</div>
    </div>
  );
  const railBtn = (id: string, icon: string, label: string, badge?: number, tag?: number) => {
    const on = PRIMARY.includes(id as View)
      ? view === id
      : view !== 'activity' && view !== 'files' && view !== 'saved' && lmode === id;
    return (
      <button
        type="button"
        class="rbtn"
        key={id}
        aria-current={on ? 'true' : undefined}
        onClick={() => {
          if (PRIMARY.includes(id as View)) open(id as View);
          else {
            setLmode(id as 'home' | 'dms');
            if (view === 'activity' || view === 'files' || view === 'saved') {
              setView('room');
            }
            setPane('list');
          }
        }}
      >
        <span class="ri">
          <Ic n={icon} />
          {!!badge && <i class="rb">{badge}</i>}
        </span>
        <span>{label}</span>
        {tag && <Tag n={tag} />}
      </button>
    );
  };
  const rail = (
    <nav class={`crail${narrow ? ' bottom' : ''}`} aria-label="เมนูแชท">
      {railBtn('home', 'chat', 'หน้าแรก', 2)}
      {railBtn('dms', 'friends', 'ส่วนตัว', 1)}
      {railBtn('activity', 'activity', 'กิจกรรม', unseen, 6)}
      {railBtn('files', 'folder', 'ไฟล์', undefined, 3)}
      {railBtn('saved', 'bookmark', 'บันทึก', todoN)}
    </nav>
  );
  const ctabs = (
    <div class="ptabs" role="tablist" aria-label="ส่วนของแชท">
      {(
        [
          ['room', 'แชท', 3],
          ['threads', 'เธรด', threadList.length],
          ['activity', 'กิจกรรม', unseen],
          ['saved', 'บันทึกไว้', todoN],
          ['drafts', 'ร่าง', drafts.length],
          ['files', 'ไฟล์', 0],
        ] as const
      ).map(([v, t, n]) => (
        <button
          type="button"
          role="tab"
          key={v}
          aria-selected={view === v || (v === 'room' && view === 'search')}
          onClick={() => {
            setView(v);
            setPane(v === 'room' ? 'list' : 'conv');
          }}
        >
          {t}
          {n > 0 && <span class="n">{n}</span>}
        </button>
      ))}
      <Tag n={6} />
      <button type="button" class="icon-btn x" aria-label="ปิดแชท">
        <Ic n="close" />
      </button>
    </div>
  );

  // ----- files & links (3)
  const FilesPanel = ({ scope }: { scope: Msg[] }) => {
    const all = scope.filter((m) => view === 'files' || m.room === room);
    const atts = all.flatMap((m) => (m.atts ?? []).map((a) => ({ a, m })));
    const media = atts.filter(({ a }) => a.kind !== 'file');
    const files = atts.filter(({ a }) => a.kind === 'file');
    const links = all.flatMap(linksOf);
    const ok = (s: string) => !fq || s.toLowerCase().includes(fq.toLowerCase());
    const ord = <T extends { m?: Msg; msg?: Msg }>(a: T[]) => (sort === 'old' ? [...a].reverse() : a);
    const seeAll = chip !== 'media';
    const mediaShown = media.filter(({ a }) => ok(a.name));
    const filesShown = ord(files.filter(({ a }) => ok(a.name)));
    const linksShown = ord(links.filter((l) => ok(l.title + l.href)));
    return (
      <div class="fl">
        <div class="fl-top">
          <label class="csearch">
            <Ic n="search" />
            <input
              aria-label="ค้นหาไฟล์และลิงก์"
              placeholder="ค้นหาไฟล์และลิงก์"
              value={fq}
              onInput={(e) => setFq((e.target as HTMLInputElement).value)}
            />
          </label>
          <select aria-label="เรียงตาม" value={sort} onChange={(e) => setSort((e.target as HTMLSelectElement).value)}>
            <option value="new">ใหม่สุด</option>
            <option value="old">เก่าสุด</option>
          </select>
        </div>
        <fieldset class="chips" aria-label="ประเภท">
          {(
            [
              ['all', 'ทั้งหมด'],
              ['files', 'ไฟล์'],
              ['media', 'มีเดีย'],
              ['links', 'ลิงก์'],
            ] as const
          ).map(([k, t]) => (
            <button type="button" key={k} aria-pressed={chip === k} onClick={() => setChip(k)}>
              {t}
            </button>
          ))}
        </fieldset>
        {(chip === 'all' || chip === 'media') && mediaShown.length > 0 && (
          <>
            <h5>
              รูปภาพและวิดีโอ <small>({media.length})</small>
              <span class="sp" />
              {seeAll && (
                <button type="button" class="see" onClick={() => setChip('media')}>
                  ดูทั้งหมด
                </button>
              )}
            </h5>
            <div class="strip">
              {(seeAll ? mediaShown.slice(0, 4) : mediaShown).map(({ a }) => (
                <div class="thumb" key={a.name}>
                  <img src={a.url} alt={a.name} />
                  {a.kind === 'video' && (
                    <span class="play">
                      <Ic n="play" />
                    </span>
                  )}
                </div>
              ))}
            </div>
          </>
        )}
        {(chip === 'all' || chip === 'files') && (
          <>
            <h5>
              ไฟล์ <small>({files.length})</small>
            </h5>
            {filesShown.length === 0 && <p class="cnone">ไม่พบไฟล์</p>}
            {filesShown.map(({ a, m }) => (
              <button type="button" class="frow" key={a.name} onClick={() => jump(m.id)}>
                <span class="ficon" style={{ '--fc': a.color }}>
                  {a.ext}
                </span>
                <span class="t">
                  <b>{a.name}</b>
                  <small>
                    {a.size} · {nm(m.uid)}
                    {view === 'files' ? ` · # ${roomName(m.room)}` : ''}
                  </small>
                </span>
                <span class="when">{m.ts}</span>
              </button>
            ))}
          </>
        )}
        {(chip === 'all' || chip === 'links') && (
          <>
            <h5>
              ลิงก์ <small>({links.length})</small>
            </h5>
            {linksShown.length === 0 && <p class="cnone">ไม่พบลิงก์</p>}
            {linksShown.map((l) => {
              const k = linkKind(l.href);
              const p = urlParts(l.href);
              return (
                <button type="button" class="frow" key={l.href + l.msg.id} onClick={() => jump(l.msg.id)}>
                  <span class="lico" style={{ '--lc': k.color }}>
                    <Ic n={k.icon} />
                  </span>
                  <span class="t">
                    <b>{l.title}</b>
                    <small>
                      {p.host}
                      {p.path.length > 24 ? `${p.path.slice(0, 24)}…` : p.path}
                    </small>
                  </span>
                  <span class="when">{k.label}</span>
                </button>
              );
            })}
          </>
        )}
      </div>
    );
  };

  // ----- cards used by the views
  const MsgCard = ({
    m,
    label,
    qq,
    children,
  }: {
    m: Msg;
    label?: string;
    qq?: string;
    children?: preact.ComponentChildren;
  }) => (
    <button type="button" class="vcard" onClick={() => jump(m.id)}>
      <span class="top">
        <b>{nm(m.uid)}</b>
        <span>{label ?? `# ${roomName(m.room)}`}</span>
        <span class="sp" />
        <span>{m.ts}</span>
      </span>
      <span class="body">
        <Av uid={m.uid} sm />
        <p>{qq ? hl(strip(m.html), qq) : strip(m.html)}</p>
      </span>
      {children}
    </button>
  );

  // ----- views (4 6 2)
  let main: preact.ComponentChildren;
  const primary =
    (variant === 'a' && PRIMARY.includes(view)) || (variant === 'c' && view !== 'room' && view !== 'search');
  const backBtn =
    narrow && !primary ? (
      <button type="button" class="icon-btn" aria-label="กลับไปรายการแชท" onClick={() => setPane('list')}>
        <Ic n="back" />
      </button>
    ) : null;
  const head = (title: string, sub?: string, extra?: preact.ComponentChildren) => (
    <header>
      {backBtn}
      <span class="ctitle">
        <span>
          <h3>{title}</h3>
          {sub && <small>{sub}</small>}
        </span>
      </span>
      {extra}
    </header>
  );
  if (view === 'threads') {
    main = (
      <>
        {head('เธรดของคุณ', 'เธรดที่คุณเริ่ม ตอบ หรือกดติดตามไว้')}
        <div class="vw">
          {threadList.map((m) => {
            const rs = replies(m.id);
            const last = rs[rs.length - 1];
            if (!last) return null;
            return (
              <button
                type="button"
                class="vcard"
                key={m.id}
                onClick={() => {
                  open('room', m.room);
                  setThread(m.id);
                }}
              >
                <span class="top">
                  <b># {roomName(m.room)}</b>
                  <span class="sp" />
                  {m.id !== 9 && <i class="dotnew" />}
                  <span>{last.ts}</span>
                </span>
                <span class="body">
                  <Av uid={m.uid} sm />
                  <p>
                    <b>{nm(m.uid)}</b> {strip(m.html)}
                  </p>
                </span>
                <span class="reply">
                  <Av uid={last.uid} sm />
                  <span>
                    <b>{nm(last.uid)}</b> {strip(last.html)}
                  </span>
                </span>
                <span class="foot">{rs.length} ตอบกลับ · เปิดเธรด</span>
              </button>
            );
          })}
        </div>
      </>
    );
  } else if (view === 'activity') {
    const shown = ACTIVITY.filter((a) => vtab === 'all' || a.kind === vtab);
    main = (
      <>
        {head('กิจกรรม', 'ใครกล่าวถึงคุณ ตอบเธรด หรือรีแอคชัน')}
        <div class="vtabs" role="tablist">
          {(
            [
              ['all', 'ทั้งหมด'],
              ['mention', '@กล่าวถึง'],
              ['thread', 'ตอบเธรด'],
              ['react', 'รีแอคชัน'],
            ] as const
          ).map(([k, t]) => (
            <button type="button" role="tab" key={k} aria-selected={vtab === k} onClick={() => setVtab(k)}>
              {t}
            </button>
          ))}
        </div>
        <div class="vw">
          {shown.map((a) => {
            const m = byId(a.msg)!;
            return (
              <MsgCard key={a.id} m={m} label={`${nm(a.who)} ${a.text} # ${roomName(m.room)}`}>
                {a.fresh && <span class="foot">ใหม่</span>}
              </MsgCard>
            );
          })}
        </div>
      </>
    );
  } else if (view === 'saved') {
    const savedList = msgs.filter((m) => m.saved);
    const todoList = msgs.filter((m) => m.todo);
    const remList = msgs.filter((m) => m.remind);
    const rows = vtab === 'todo' ? todoList : vtab === 'remind' ? remList : savedList;
    main = (
      <>
        {head('บันทึกไว้', 'ข้อความที่คุณเก็บไว้ งานที่ต้องทำ และเตือนความจำ')}
        <div class="vtabs" role="tablist">
          {(
            [
              ['saved', `บันทึกไว้ (${savedList.length})`],
              ['todo', `งานที่ต้องทำ (${todoList.length})`],
              ['remind', `เตือนความจำ (${remList.length})`],
            ] as const
          ).map(([k, t]) => (
            <button
              type="button"
              role="tab"
              key={k}
              aria-selected={(vtab === 'all' ? 'saved' : vtab) === k}
              onClick={() => setVtab(k)}
            >
              {t}
            </button>
          ))}
        </div>
        <div class="vw">
          {rows.length === 0 && <p class="cempty2">ยังไม่มีรายการ ลองกด “บันทึกไว้” ที่ข้อความใดก็ได้</p>}
          {rows.map((m) => (
            <MsgCard key={m.id} m={m} label={m.remind ? `# ${roomName(m.room)} · เตือนใน ${m.remind}` : undefined} />
          ))}
        </div>
      </>
    );
  } else if (view === 'drafts') {
    const sent = msgs.filter((m) => m.uid === 'me' && !m.parent);
    const tabv = vtab === 'sent' ? 'sent' : 'drafts';
    main = (
      <>
        {head('ร่างและที่ส่งแล้ว')}
        <div class="vtabs" role="tablist">
          <button type="button" role="tab" aria-selected={tabv === 'drafts'} onClick={() => setVtab('drafts')}>
            ร่าง ({drafts.length})
          </button>
          <button type="button" role="tab" aria-selected={tabv === 'sent'} onClick={() => setVtab('sent')}>
            ส่งแล้ว ({sent.length})
          </button>
        </div>
        <div class="vw">
          {tabv === 'drafts' &&
            drafts.map((d) => (
              <div class="vcard" key={d.id}>
                <span class="top">
                  <b># {roomName(d.room)}</b>
                  <span class="sp" />
                  <span>{d.when}</span>
                </span>
                <span class="body">
                  <p>{d.html}</p>
                </span>
                <span class="acts">
                  <button type="button" class="btn sm primary" onClick={() => open('room', d.room)}>
                    เขียนต่อ
                  </button>
                  <button type="button" class="btn sm" onClick={() => setDrafts(drafts.filter((x) => x.id !== d.id))}>
                    ลบร่าง
                  </button>
                </span>
              </div>
            ))}
          {tabv === 'sent' && sent.map((m) => <MsgCard key={m.id} m={m} />)}
        </div>
      </>
    );
  } else if (view === 'files') {
    main = (
      <>
        {head('ไฟล์และลิงก์', 'จากทุกห้องและข้อความส่วนตัวที่คุณเห็น')}
        {FilesPanel({ scope: msgs })}
      </>
    );
  } else if (view === 'search') {
    const qq = sq.trim();
    const hits = qq
      ? msgs.filter(
          (m) =>
            strip(m.html).toLowerCase().includes(qq.toLowerCase()) ||
            (m.atts ?? []).some((a) => a.name.toLowerCase().includes(qq.toLowerCase())),
        )
      : [];
    const ids = [...new Set(hits.map((m) => m.room))];
    main = (
      <>
        {head(
          qq ? `ผลการค้นหา “${qq}”` : 'ค้นหา',
          qq ? `พบ ${hits.length} ข้อความใน ${ids.length} ที่` : 'ค้นหาจากทุกห้องและข้อความส่วนตัวที่คุณเห็น',
        )}
        <label class="bigsearch">
          <Ic n="search" />
          <input
            aria-label="คำค้นหา"
            placeholder="พิมพ์คำที่จะค้นหา"
            value={sq}
            onInput={(e) => setSq((e.target as HTMLInputElement).value)}
          />
          <Tag n={4} />
        </label>
        <div class="vw">
          {!qq && <p class="cempty2">ลองพิมพ์ “ประชุม” หรือ “ไฟล์”</p>}
          {qq && hits.length === 0 && <p class="cempty2">ไม่พบข้อความที่ตรงกับ “{qq}”</p>}
          {ids.map((rid) => (
            <div key={rid}>
              <div class="sgroup">
                {rid.startsWith('dm:') ? (
                  <Av uid={rid.slice(3)} sm />
                ) : (
                  <span class="chash" style={{ width: '22px', height: '22px', fontSize: '12px' }}>
                    #
                  </span>
                )}
                {roomName(rid)} <small>{hits.filter((m) => m.room === rid).length} รายการ</small>
              </div>
              {hits
                .filter((m) => m.room === rid)
                .map((m) => (
                  <MsgCard key={m.id} m={m} qq={qq} label={m.parent ? 'ในเธรด' : 'ข้อความ'}>
                    {m.atts?.some((a) => a.name.toLowerCase().includes(qq.toLowerCase())) && (
                      <span class="foot">ไฟล์ที่แนบ: {m.atts.map((a) => a.name).join(', ')}</span>
                    )}
                  </MsgCard>
                ))}
            </div>
          ))}
        </div>
      </>
    );
  } else {
    const r = ROOMS.find((x) => x.id === room)!;
    const dm = !!r.dm;
    main = (
      <>
        <header>
          {backBtn}
          <span class="ctitle">
            {dm ? <Av uid={room.slice(3)} /> : <span class="chash">#</span>}
            <span>
              <h3>{r.name}</h3>
              <small>{r.sub}</small>
            </span>
          </span>
          <span class="hbtns">
            <button
              type="button"
              class="icon-btn"
              aria-label="ค้นหาในห้องนี้"
              onClick={() => {
                setSq('');
                setView('search');
              }}
            >
              <Ic n="search" />
            </button>
            {!dm && (
              <button type="button" class="icon-btn" aria-label="ตั้งค่าห้องนี้">
                <Ic n="gear" />
              </button>
            )}
          </span>
        </header>
        <div class="ctabs" role="tablist">
          <button type="button" role="tab" aria-selected={tab === 'chat'} onClick={() => setTab('chat')}>
            ข้อความ
          </button>
          <button type="button" role="tab" aria-selected={tab === 'pins'} onClick={() => setTab('pins')}>
            ปักหมุด <span class="n">{pins.length}</span>
            <Tag n={1} />
          </button>
          <button type="button" role="tab" aria-selected={tab === 'files'} onClick={() => setTab('files')}>
            ไฟล์และลิงก์
            <Tag n={3} />
          </button>
        </div>
        {tab === 'chat' && pins.length > 0 && (
          <button type="button" class="pinbar" onClick={() => setTab('pins')}>
            <Ic n="pushpin" />
            <span class="t">
              <b>{nm(pins[0]?.uid ?? '')}</b>
              {strip(pins[0]?.html ?? '')}
            </span>
            <span class="more">{pins.length > 1 ? `ปักหมุด ${pins.length} รายการ · ดูทั้งหมด` : 'ดูที่ปักหมุด'}</span>
          </button>
        )}
        {tab === 'chat' && (
          <>
            <ol class="msgs" aria-live="polite">
              <li class="day">วันนี้</li>
              {here.map((m) => Message({ m }))}
            </ol>
            <Composer ph={dm ? `ข้อความถึง ${r.name}` : `ข้อความถึง # ${r.name}`} onSend={(h, a) => post(room, h, a)} />
          </>
        )}
        {tab === 'pins' && (
          <div class="vw">
            {pins.length === 0 && <p class="cempty2">ยังไม่มีข้อความที่ปักหมุดในห้องนี้</p>}
            {pins.map((m) => (
              <MsgCard key={m.id} m={m} label={`ปักหมุดโดย ${m.pinned}`}>
                <span class="acts">
                  <button
                    type="button"
                    class="btn sm"
                    onClick={(e) => {
                      e.stopPropagation();
                      upd(m.id, { pinned: undefined });
                    }}
                  >
                    เลิกปักหมุด
                  </button>
                </span>
              </MsgCard>
            ))}
          </div>
        )}
        {tab === 'files' && FilesPanel({ scope: msgs })}
      </>
    );
  }

  // ----- thread panel (2)
  const tp = thread ? byId(thread) : null;
  const threadPanel = tp && (
    <aside class="cthread" aria-label="เธรด">
      <header>
        <span class="ctitle">
          <span>
            <h3>
              เธรด <Tag n={2} />
            </h3>
            <small># {roomName(tp.room)}</small>
          </span>
        </span>
        <button type="button" class="icon-btn" aria-label="ปิดเธรด" onClick={() => setThread(null)}>
          <Ic n="close" />
        </button>
      </header>
      <ol class="msgs" style={{ flex: 1 }}>
        {Message({ m: tp, inThread: true })}
        <li class="day">{replies(tp.id).length} ตอบกลับ</li>
        {replies(tp.id).map((r) => Message({ m: r, inThread: true }))}
      </ol>
      <Composer ph="ตอบในเธรด…" compact onSend={(h, a) => post(tp.room, h, a, tp.id)} tag={false} />
    </aside>
  );

  // ----- forward dialog
  const fm = fwd ? byId(fwd) : null;
  const [fto, setFto] = useState('design');

  const VARS: Record<Variant, { t: string; d: string; good: string; bad: string }> = {
    a: {
      t: 'ก: แถบไอคอนด้านซ้าย (แบบ Slack)',
      d: 'แถบไอคอนแคบ ๆ หน้าแรก / ส่วนตัว / กิจกรรม / ไฟล์ / บันทึก แล้วมีคอลัมน์รายการ เธรด ร่าง บันทึก ห้อง ส่วนตัว',
      good: 'ใกล้ Slack ที่สุด คนเคยใช้จะงงน้อย รองรับหมวดใหม่ ๆ ในอนาคต',
      bad: 'กินความกว้างที่สุด (แผงต้องกว้างขึ้นเป็น 720px) บนมือถือต้องมีแถบล่างเพิ่ม',
    },
    b: {
      t: 'ข: พับได้ในแผงแชทเดิม',
      d: 'รายการด้านซ้ายเดิม เพิ่มหัวข้อ “ภาพรวม” (เธรด กิจกรรม บันทึก ร่าง ไฟล์) ไว้บนสุด แล้วต่อด้วยห้องและส่วนตัว พับได้ทุกหัวข้อ',
      good: 'เปลี่ยนน้อยที่สุด ความกว้างเดิม 640px มือถือใช้ได้ทันที (รายการแล้วเข้าห้อง) ทำเร็ว',
      bad: 'ถ้ามีห้องเยอะ รายการยาว ต้องพับช่วย',
    },
    c: {
      t: 'ค: แท็บด้านบนสุดของแผง',
      d: 'แถบแท็บ แชท / เธรด / กิจกรรม / บันทึกไว้ / ร่าง / ไฟล์ อยู่บนสุด เฉพาะแท็บแชทจึงมีรายการห้องด้านซ้าย',
      good: 'แต่ละหมวดได้พื้นที่เต็มแผง เรียบง่าย เห็นว่ามีอะไรบ้างตลอด',
      bad: 'แท็บ 6 อันแน่นบนมือถือ (ต้องเลื่อนแนวนอน) และเสียความสูงไปแถวหนึ่ง',
    },
  };
  const panelCls = `chat px v-${variant} ${narrow ? 'narrow' : 'wide'}`;
  const convEl = <div class="chat-conv">{main}</div>;
  const showList = !narrow || pane === 'list';
  const showConv = !narrow || pane === 'conv';
  const listEl = variant === 'a' && PRIMARY.includes(view) ? null : list;
  const rowEl = (
    <div class="crow">
      {variant === 'a' && !narrow && rail}
      {showList && (variant !== 'c' || view === 'room' || view === 'search') && listEl}
      {showConv && convEl}
    </div>
  );
  const showBottomRail = variant === 'a' && narrow && (pane === 'list' || primary);

  return (
    <div class={tags ? '' : 'tags-off'}>
      <div class="cp-head">
        <h1>แชทแบบ Slack: ตัวอย่างหน้าตา (mock-up)</h1>
        <p>
          หน้านี้เป็นต้นแบบกดเล่นได้ ข้อมูลทั้งหมดเป็นของปลอม ไม่ได้ส่งไปไหน ใช้หน้าตาเดียวกับแชทปัจจุบัน แท็กเลขสีเหลืองตรงกับข้อ 1 ถึง 7 ที่ขอ
          ลองเอาเมาส์วางบนข้อความ กด “⋯” หรือคลิกขวา
        </p>
        <fieldset class="cp-pick" aria-label="แบบแถบด้านข้าง (ข้อ 6)">
          <span class="lab">
            <Tag n={6} /> แบบแถบด้านข้าง
          </span>
          {(['a', 'b', 'c'] as const).map((v) => (
            <button
              type="button"
              key={v}
              aria-pressed={variant === v}
              onClick={() => {
                setVariant(v);
                setPane('list');
                setLmode('home');
                setView('room');
              }}
            >
              {VARS[v].t}
              {v === 'b' && <em>แนะนำ</em>}
            </button>
          ))}
          <span class="sp" />
          <span class="lab">หน้าจอ</span>
          {(
            [
              ['desk', 'คอมพิวเตอร์'],
              ['phone', 'มือถือ'],
            ] as const
          ).map(([k, t]) => (
            <button
              type="button"
              key={k}
              aria-pressed={device === k}
              onClick={() => {
                setDevice(k);
                setPane('list');
                setThread(null);
              }}
            >
              {t}
            </button>
          ))}
        </fieldset>
        <p class="vdesc">
          <b>{VARS[variant].t}</b> {VARS[variant].d}
          <br />
          <span class="good">ข้อดี</span> {VARS[variant].good}
          <span class="bad"> ข้อเสีย</span> {VARS[variant].bad}
        </p>
        <div class="cp-jump">
          <button
            type="button"
            onClick={() => {
              open('room', 'house');
              setTab('chat');
            }}
          >
            <Tag n={1} /> ปักหมุด
          </button>
          <button
            type="button"
            onClick={() => {
              open('room', 'house');
              setThread(9);
            }}
          >
            <Tag n={2} /> เธรด
          </button>
          <button
            type="button"
            onClick={() => {
              open('threads');
              setThread(null);
            }}
          >
            <Tag n={2} /> รายการเธรด
          </button>
          <button
            type="button"
            onClick={() => {
              open('room', 'house');
              setTab('files');
              setChip('all');
            }}
          >
            <Tag n={3} /> ไฟล์และลิงก์
          </button>
          <button
            type="button"
            onClick={() => {
              setSq('ประชุม');
              open('search');
            }}
          >
            <Tag n={4} /> ค้นหา
          </button>
          <button
            type="button"
            onClick={() => {
              open('room', 'house');
              setThread(null);
              window.setTimeout(() => {
                document.getElementById('m-9')?.scrollIntoView({ block: 'center' });
                const r = stage.current!.getBoundingClientRect();
                const li = document.getElementById('m-9')!.getBoundingClientRect();
                const x = Math.max(8, Math.min(li.left - r.left + 120, r.width - 270));
                setMenu({
                  id: 9,
                  x,
                  y: Math.max(8, Math.min(li.top - r.top - 20, r.height - 440)),
                  sub: true,
                  left: x > r.width - 480,
                });
              }, 80);
            }}
          >
            <Tag n={5} /> เมนู ⋯
          </button>
          <button
            type="button"
            onClick={() => {
              open('activity');
              setVtab('all');
            }}
          >
            <Tag n={6} /> กิจกรรม
          </button>
          <button
            type="button"
            onClick={() => {
              upd(8, { saved: true });
              upd(13, { saved: true, todo: true });
              open('saved');
              setVtab('saved');
            }}
          >
            <Tag n={6} /> บันทึกไว้
          </button>
          <button
            type="button"
            onClick={() => {
              open('drafts');
              setVtab('drafts');
            }}
          >
            <Tag n={6} /> ร่างและที่ส่งแล้ว
          </button>
          <button
            type="button"
            onClick={() => {
              open('room', 'house');
              setThread(null);
            }}
          >
            <Tag n={7} /> เขียนข้อความ
          </button>
          <button type="button" onClick={() => setTags(!tags)}>
            {tags ? 'ซ่อนแท็กเลข' : 'แสดงแท็กเลข'}
          </button>
        </div>
      </div>
      <div class={`stage ${device}`} ref={stage}>
        <MapMock narrow={narrow} />
        <section class={panelCls} aria-label="แชทในบ้าน">
          {variant === 'c' && ctabs}
          {rowEl}
          {showBottomRail && rail}
          {threadPanel}
        </section>
        {Menu()}
        {rpick && (
          <div class="cpop rpick" style={{ left: `${Math.max(8, rpick.x)}px`, top: `${rpick.y}px` }}>
            {EMOJI.slice(0, 8).map((e) => (
              <button type="button" key={e} onClick={() => react(rpick.id, e)}>
                {e}
              </button>
            ))}
          </div>
        )}
        {fm && (
          <div class="fwdbox">
            <div role="dialog" aria-label="ส่งต่อข้อความ">
              <h4>ส่งต่อข้อความ</h4>
              <div class="quote">
                {nm(fm.uid)}: {strip(fm.html).slice(0, 90)}
              </div>
              <label>
                ส่งไปที่{' '}
                <select value={fto} onChange={(e) => setFto((e.target as HTMLSelectElement).value)}>
                  {ROOMS.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.dm ? '' : '# '}
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              <div class="acts">
                <button type="button" class="btn sm" onClick={() => setFwd(null)}>
                  ยกเลิก
                </button>
                <button
                  type="button"
                  class="btn sm primary"
                  onClick={() => {
                    post(fto, fm.html, fm.atts ?? [], undefined, {
                      fwd: `${nm(fm.uid)} ใน ${roomName(fm.room)}`,
                    });
                    setFwd(null);
                    say(`ส่งต่อไปที่ ${roomName(fto)} แล้ว`);
                  }}
                >
                  ส่งต่อ
                </button>
              </div>
            </div>
          </div>
        )}
        {toast && (
          <div class="ctoast" role="status">
            {toast}
          </div>
        )}
      </div>
      <div class="cp-note">
        <span>
          <b>วางรูป</b> ลองกด Ctrl+V ตอนมีรูปในคลิปบอร์ด รูปจะขึ้นเป็นป้ายเล็กในช่องพิมพ์ กด × เอาออกได้ และจะส่งเมื่อกดส่งเท่านั้น
        </span>
        <span>
          <b>เธรด</b> บนคอมพิวเตอร์เปิดทับด้านขวาของแผงแชท บนมือถือเปิดเต็มจอ แล้วกด × กลับ
        </span>
      </div>
    </div>
  );
}

function MapMock({ narrow }: { narrow: boolean }) {
  return (
    <div class="appmock" aria-hidden="true">
      {!narrow && (
        <div class="arail">
          <span class="al">ตั้งวง</span>
          {['compass', 'chat', 'friends', 'folder', 'gear'].map((n, i) => (
            <span class={`ab${i === 1 ? ' on' : ''}`} key={n}>
              <Ic n={n} />
            </span>
          ))}
        </div>
      )}
      <div class="map">
        <i class="rm r1">ห้องประชุมใหญ่</i>
        <i class="rm r2">ห้องทำงาน</i>
        <i class="rm r3">ห้องพักผ่อน</i>
        <i class="pp p1" />
        <i class="pp p2" />
        <i class="pp p3" />
        <i class="pp p4" />
      </div>
      <div class="adock">
        {['chat', 'speaker', 'target', 'hand', 'gear'].map((n) => (
          <span key={n}>
            <Ic n={n} />
          </span>
        ))}
      </div>
    </div>
  );
}

render(<App />, document.getElementById('root')!);
