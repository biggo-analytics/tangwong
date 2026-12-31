import type { FileItem, LinkType, SearchHit } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { api } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { clock, day } from '../lib/util';
import { IMAGE_TYPES, imagesOf, isPlainClick, openViewer } from '../lib/viewer';
import { Ico } from './ChatActions';
import { focusNow } from './common';
import { FileCard } from './Files';

export type Scope = { ch: number } | { dm: string } | null;
const scopeMsg = (s: Scope) => (s && 'dm' in s ? { dm: s.dm } : s ? { ch: s.ch } : {});

/** `text` with every case-insensitive occurrence of `q` marked, cut to about 90 characters around the first one. */
export function highlight(text: string, q: string): ComponentChildren {
  const needle = q.trim().toLowerCase();
  if (!needle) return text;
  const lower = text.toLowerCase();
  const first = lower.indexOf(needle);
  let from = 0;
  let pre = '';
  if (first > 40) {
    from = first - 30;
    pre = '…';
  }
  const t = text.slice(from, from + 120);
  const l = lower.slice(from, from + 120);
  const out: ComponentChildren[] = [pre];
  let i = 0;
  for (;;) {
    const at = l.indexOf(needle, i);
    if (at < 0) break;
    out.push(t.slice(i, at), <mark key={at}>{t.slice(at, at + needle.length)}</mark>);
    i = at + needle.length;
  }
  out.push(t.slice(i), from + 120 < text.length ? '…' : '');
  return out;
}

/** Search the history, one request at a time: type to search (after a short pause). */
export function useSearch(house: HouseSession, scope: Scope) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const last = useRef('');
  const scopeKey = JSON.stringify(scope);
  useEffect(() => {
    const t = q.trim();
    if (!t) {
      setHits([]);
      setDone('');
      setBusy(false);
      return;
    }
    setBusy(true);
    last.current = t;
    const timer = setTimeout(async () => {
      const r = await house.ask<'search'>({ t: 'search', q: t, ...scopeMsg(scope) });
      if (last.current !== t) return;
      setHits(r?.hits ?? []);
      setDone(t);
      setBusy(false);
    }, 280);
    return () => clearTimeout(timer);
  }, [q, scopeKey]);
  return { q, setQ, hits, busy, done };
}

export function SearchResults(props: {
  hits: SearchHit[];
  q: string;
  busy: boolean;
  label: (h: { ch?: number; with?: string }) => string;
  nameOf: (uid: string) => string;
  onPick: (h: SearchHit) => void;
}) {
  if (!props.hits.length) return <p class="cnone">{props.busy ? 'กำลังค้นหา…' : `ไม่พบข้อความที่มี “${props.q}”`}</p>;
  const groups: { key: string; label: string; hits: SearchHit[] }[] = [];
  for (const h of props.hits) {
    const key = h.with !== undefined ? `d${h.with}` : `c${h.ch ?? 0}`;
    const g = groups.find((x) => x.key === key) ?? { key, label: props.label(h), hits: [] };
    if (!groups.includes(g)) groups.push(g);
    g.hits.push(h);
  }
  return (
    <div class="sres">
      {groups.map((g) => (
        <section key={g.key}>
          <h4>
            {g.label} <small>{g.hits.length}</small>
          </h4>
          {g.hits.map((h) => (
            <button type="button" key={h.msg.id} class="shit" onClick={() => props.onPick(h)}>
              <small>
                {h.msg.name || props.nameOf(h.msg.uid)} · {day(h.msg.at)} {clock(h.msg.at)}
              </small>
              <span>{highlight(h.msg.text, props.q)}</span>
            </button>
          ))}
        </section>
      ))}
    </div>
  );
}

/** The search box and results inside one conversation (opened from its header). */
export function SearchPane(props: {
  house: HouseSession;
  scope: Scope;
  label: (h: { ch?: number; with?: string }) => string;
  nameOf: (uid: string) => string;
  onPick: (h: SearchHit) => void;
  onClose: () => void;
}) {
  const s = useSearch(props.house, props.scope);
  return (
    <div class="cfind">
      <div class="csearch">
        <Ico n="search" />
        <input
          ref={focusNow}
          aria-label="ค้นหาในการสนทนานี้"
          placeholder="ค้นหาในการสนทนานี้"
          value={s.q}
          autoComplete="off"
          onInput={(e) => s.setQ((e.target as HTMLInputElement).value)}
          onKeyDown={(e) => e.key === 'Escape' && props.onClose()}
        />
        <button type="button" class="icon-btn" aria-label="ปิดการค้นหา" onClick={props.onClose}>
          <Ico n="close" />
        </button>
      </div>
      <div class="chat-scroll">
        {s.q.trim() ? (
          <SearchResults
            hits={s.hits}
            q={s.done || s.q.trim()}
            busy={s.busy}
            label={props.label}
            nameOf={props.nameOf}
            onPick={props.onPick}
          />
        ) : (
          <p class="cnone">ค้นข้อความในแชทนี้ด้วยคำ เช่น “ประชุม”</p>
        )}
      </div>
    </div>
  );
}

const LINK_ICON: Record<LinkType, { t: string; c: string }> = {
  gdoc: { t: 'Doc', c: '#2D6BE4' },
  gsheet: { t: 'Sheet', c: '#1E9E5A' },
  gform: { t: 'Form', c: '#7A55C0' },
  gslide: { t: 'Slide', c: '#E8A317' },
  gdrive: { t: 'Drive', c: '#4A8F5E' },
  figma: { t: 'Figma', c: '#E5484D' },
  youtube: { t: 'YT', c: '#D62C2C' },
  link: { t: 'Link', c: '#8a90a0' },
};
const KIND_CHIPS = [
  ['all', 'ทั้งหมด'],
  ['file', 'ไฟล์'],
  ['media', 'มีเดีย'],
  ['link', 'ลิงก์'],
] as const;

/** Files, pictures and links of one conversation or of everything the person can see. */
export function FilesLinks(props: {
  house: HouseSession;
  scope: Scope;
  label: (h: { ch?: number; with?: string }) => string;
  nameOf: (uid: string) => string;
  onJump: (i: FileItem) => void;
}) {
  const [kind, setKind] = useState<'all' | 'file' | 'media' | 'link'>('all');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'new' | 'old'>('new');
  const [items, setItems] = useState<FileItem[]>([]);
  const [more, setMore] = useState(false);
  const [counts, setCounts] = useState<{ file: number; media: number; link: number } | null>(null);
  const [busy, setBusy] = useState(true);
  const seq = useRef(0);
  const scopeKey = JSON.stringify(props.scope);
  const load = async (offset: number) => {
    const n = ++seq.current;
    setBusy(true);
    const r = await props.house.ask<'items'>({
      t: 'items',
      kind,
      q: q.trim() || undefined,
      sort,
      offset,
      ...scopeMsg(props.scope),
    });
    if (n !== seq.current) return;
    setBusy(false);
    if (!r) return;
    setItems((cur) => (offset ? [...cur, ...r.items] : r.items));
    setMore(r.more);
    if (r.counts) setCounts(r.counts);
  };
  useEffect(() => {
    const t = setTimeout(() => void load(0), q ? 250 : 0);
    return () => clearTimeout(t);
  }, [kind, q, sort, scopeKey, props.house.chat.value.length]);
  const media = items.filter((i) => i.kind === 'media');
  const rest = items.filter((i) => (kind === 'media' ? false : i.kind !== 'media'));
  const when = (i: FileItem) => `${props.nameOf(i.msg.uid)} · ${day(i.msg.at)} ${clock(i.msg.at)}`;
  const where = (i: FileItem) => (props.scope ? '' : ` · ${props.label(i)}`);
  // the pictures on screen, in the order shown: ‹ › in the viewer walks through them
  const shots = (list: FileItem[]) =>
    imagesOf(
      props.house.id,
      list.map((i) => i.msg),
      (m) => props.nameOf(m.uid),
    );
  const thumb = (i: FileItem) => {
    const file = i.msg.file!;
    // like FileCard: a picture opens in the viewer, anything else (a video) is saved
    const img = IMAGE_TYPES.has(file.type);
    return (
      <a
        key={i.msg.id}
        class="mthumb"
        href={api.fileUrl(props.house.id, file.id, !img)}
        target={img ? '_blank' : undefined}
        rel="noopener"
        download={img ? undefined : file.name}
        title={file.name}
        onClick={(e) => {
          if (!img || !isPlainClick(e)) return;
          e.preventDefault();
          const g = shots(media);
          openViewer(g, file.id, g[0]!, e.currentTarget);
        }}
      >
        {file.type.startsWith('image/') ? (
          <img src={api.fileUrl(props.house.id, file.id)} alt={file.name} loading="lazy" decoding="async" />
        ) : (
          <span class="vthumb">▶ {file.name}</span>
        )}
      </a>
    );
  };
  return (
    <div class="cfiles2">
      <div class="csearch">
        <Ico n="search" />
        <input
          aria-label="ค้นหาไฟล์และลิงก์"
          placeholder="ค้นหาชื่อไฟล์หรือลิงก์"
          value={q}
          autoComplete="off"
          onInput={(e) => setQ((e.target as HTMLInputElement).value)}
        />
      </div>
      <div class="fchips">
        {KIND_CHIPS.map(([k, label]) => (
          <button type="button" key={k} aria-pressed={kind === k} onClick={() => setKind(k)}>
            {label}
            {counts && k !== 'all' && <small>{counts[k]}</small>}
          </button>
        ))}
        <select
          aria-label="เรียงลำดับ"
          value={sort}
          onChange={(e) => setSort((e.target as HTMLSelectElement).value as 'new' | 'old')}
        >
          <option value="new">ใหม่สุด</option>
          <option value="old">เก่าสุด</option>
        </select>
      </div>
      <div class="chat-scroll fbody">
        {kind === 'all' && media.length > 0 && (
          <section class="fmedia">
            <h4>
              รูปภาพและวิดีโอ
              <button type="button" class="linkbtn" onClick={() => setKind('media')}>
                ดูทั้งหมด{counts ? ` (${counts.media})` : ''}
              </button>
            </h4>
            <div class="mstrip">{media.slice(0, 8).map(thumb)}</div>
          </section>
        )}
        {kind === 'media' && <div class="mgrid">{media.map(thumb)}</div>}
        {rest.map((i) =>
          i.kind === 'link' && i.link ? (
            <div class="frow lrow" key={`l${i.msg.id}${i.link.url}`}>
              <span class="ficon" style={{ '--fc': LINK_ICON[i.link.type].c }} aria-hidden="true">
                {LINK_ICON[i.link.type].t}
              </span>
              <a class="fmeta" href={i.link.url} target="_blank" rel="noopener noreferrer">
                <b>{i.link.domain}</b>
                <span>{i.link.label.slice(i.link.domain.length) || '/'}</span>
                <small>
                  {when(i)}
                  {where(i)}
                </small>
              </a>
              <button type="button" class="linkbtn" onClick={() => props.onJump(i)}>
                ไปที่ข้อความ
              </button>
            </div>
          ) : (
            <div class="frow" key={`f${i.msg.id}`}>
              {i.msg.file && <FileCard house={props.house.id} file={i.msg.file} row gallery={shots(items)} />}
              <small class="fby">
                {when(i)}
                {where(i)}
              </small>
              <button type="button" class="linkbtn" onClick={() => props.onJump(i)}>
                ไปที่ข้อความ
              </button>
            </div>
          ),
        )}
        {!busy && items.length === 0 && (
          <p class="cnone">{q.trim() ? `ไม่พบ “${q.trim()}”` : 'ยังไม่มีไฟล์หรือลิงก์ที่แชร์ในแชท'}</p>
        )}
        {busy && <p class="cnone">กำลังโหลด…</p>}
        {more && !busy && (
          <button type="button" class="btn sm" onClick={() => void load(items.length)}>
            โหลดเพิ่ม
          </button>
        )}
      </div>
    </div>
  );
}
