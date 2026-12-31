import { MAX_MSG_CHARS, type Member, SCHED_MAX_AHEAD_MS } from '@tangwong/protocol';
import { type ComponentChildren, Fragment } from 'preact';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { lazyOf } from '../lib/lazy';
import { MAX_DRAFT_BYTES, stageFiles } from '../lib/pending';
import { fromLocalInput, schedPresets, schedWhen, toLocalInput } from '../lib/sched';
import { toast } from '../lib/store';
import { Ico } from './ChatActions';
import { Icon } from './common';
import { sendStaged } from './Files';

// a window over the page: while it loads, nothing may move in the composer or the messages above it
const RecordClip = lazyOf(() => import('./RecordClip').then((m) => m.RecordClip), null);

export interface ComposerApi {
  stage: (files: FileList | File[] | null | undefined) => void;
}

const humanSize = (n: number) =>
  n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

/** A file waiting in the composer: a thumbnail for pictures, name and size for the rest. */
function StagedChip({ file, onRemove }: { file: File; onRemove: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const name = file.name || 'ไฟล์';
  return (
    <div class="cchip">
      {url ? (
        <img src={url} alt="" />
      ) : (
        <span class="cfile">{(name.split('.').pop() ?? 'FILE').slice(0, 4).toUpperCase()}</span>
      )}
      <span class="nm">
        <b>{name}</b>
        <small>{humanSize(file.size)} · ยังไม่ได้ส่ง</small>
      </span>
      <button type="button" class="x" aria-label={`เอา ${name} ออก`} onClick={onRemove}>
        <Icon name="close" />
      </button>
    </div>
  );
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

type Fmt = 'b' | 'i' | 's' | 'link' | 'ol' | 'ul' | 'quote' | 'code' | 'pre';
const TOOLS: { k: Fmt; icon: string; label: string; key: string }[] = [
  { k: 'b', icon: 'B', label: 'ตัวหนา', key: 'Ctrl+B' },
  { k: 'i', icon: 'I', label: 'ตัวเอียง', key: 'Ctrl+I' },
  { k: 's', icon: 'S', label: 'ขีดฆ่า', key: 'Ctrl+Shift+X' },
  { k: 'link', icon: 'link', label: 'แทรกลิงก์', key: 'Ctrl+K' },
  { k: 'ol', icon: 'ol', label: 'รายการตัวเลข', key: 'Ctrl+Shift+7' },
  { k: 'ul', icon: 'ul', label: 'รายการสัญลักษณ์', key: 'Ctrl+Shift+8' },
  { k: 'quote', icon: 'quote', label: 'อ้างอิง', key: 'Ctrl+Shift+9' },
  { k: 'code', icon: 'code', label: 'โค้ดในบรรทัด', key: 'Ctrl+Shift+C' },
  { k: 'pre', icon: 'codeblock', label: 'บล็อกโค้ด', key: '' },
];

/** The first choice after @: everyone in the room (the token is `<@all>`). */
const EVERYONE = { uid: 'all', name: 'ทุกคน' } as Member;

/** The message box: Markdown toolbar and shortcuts, several lines, @mentions and files that wait until Send. */
export function Composer(props: {
  house: HouseSession;
  draftKey: string;
  label: string;
  placeholder: string;
  people: Member[];
  /** "@ทุกคน" is offered first (rooms, not private chats). */
  all?: boolean;
  /** The "กลุ่ม" choices after "@ทุกคน": the online members and the roles anyone may mention. */
  groups?: { uid: string; name: string; sub: string }[];
  /** Files can be attached. */
  attach: boolean;
  /** Where attached files are announced: a room, or a private chat (`dm`: the other person), and/or a thread. */
  where?: { ch?: number; dm?: string; parent?: number };
  autoFocus?: boolean;
  /** ↑ in an empty box: edit my last message. */
  onEditLast?: () => void;
  /** A ▾ next to Send offers to post the message later (not for threads). */
  schedule?: boolean;
  /** Sending is switched off (nobody would get it). */
  blocked?: boolean;
  extra?: ComponentChildren;
  apiRef?: { current: ComposerApi | null };
  onSend: (text: string) => void;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const mentionList = useRef<HTMLDivElement>(null);
  const mentionId = useId();
  const picker = useRef<HTMLInputElement>(null);
  const drafts = props.house.drafts;
  const [text, setText] = useState(() => drafts.get(props.draftKey)?.text ?? '');
  const [files, setFiles] = useState<File[]>(() => drafts.get(props.draftKey)?.files ?? []);
  const [record, setRecord] = useState(false);
  // Hold the room's devices from the first permission prompt through local playback.
  useLayoutEffect(() => {
    if (!record || !props.attach) return;
    const release = props.house.holdForClip?.();
    if (release) return release;
    setRecord(false);
    toast('ปิดไมค์ กล้อง และการแชร์หน้าจอในห้องก่อนอัดคลิป');
  }, [record, props.house, props.attach]);
  const [sending, setSending] = useState(false);
  const picked = useRef(new Map<string, string>());
  const [mention, setMention] = useState<{ from: number; q: string; idx: number } | null>(null);

  const set = (t: string) => {
    setText(t);
    drafts.save(props.draftKey, { text: t });
  };
  const keepFiles = (f: File[]) => {
    if (drafts.save(props.draftKey, { files: f })) {
      setFiles(f);
      return true;
    }
    toast(`ไฟล์รอส่งทุกห้องรวมกันต้องไม่เกิน ${humanSize(MAX_DRAFT_BYTES)}`);
    return false;
  };
  const stage = (list: FileList | File[] | null | undefined) => {
    if (!props.attach) return false;
    const r = stageFiles(files, list);
    for (const n of r.notes) toast(n);
    return keepFiles(r.files) && r.files.length > files.length;
  };
  if (props.apiRef) props.apiRef.current = { stage };

  // grow with the text, up to about six lines
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [text]);
  useEffect(() => {
    if (props.autoFocus) ta.current?.focus();
  }, [props.draftKey]);

  /** Replace a range keeping the browser's undo history where it can, then select [a, b] of the new text. */
  const replace = (from: number, to: number, ins: string, selA: number, selB: number) => {
    const el = ta.current;
    if (!el) return;
    if (el.value.length - (to - from) + ins.length > MAX_MSG_CHARS) {
      toast(`ข้อความยาวได้ไม่เกิน ${MAX_MSG_CHARS} ตัวอักษร`);
      return;
    }
    el.focus();
    el.setSelectionRange(from, to);
    const done = document.execCommand?.('insertText', false, ins);
    if (!done) {
      const v = el.value.slice(0, from) + ins + el.value.slice(to);
      el.value = v;
      set(v);
    }
    el.setSelectionRange(selA, selB);
  };

  const format = (k: Fmt) => {
    const el = ta.current;
    if (!el) return;
    const a = el.selectionStart;
    const b = el.selectionEnd;
    const v = el.value;
    const sel = v.slice(a, b);
    const wrap = (open: string, close: string) => {
      if (sel) replace(a, b, open + sel + close, a + open.length, a + open.length + sel.length);
      else replace(a, b, open + close, a + open.length, a + open.length);
    };
    if (k === 'b') return wrap('**', '**');
    if (k === 'i') return wrap('*', '*');
    if (k === 's') return wrap('~~', '~~');
    if (k === 'code') return wrap('`', '`');
    if (k === 'link') {
      if (sel) {
        const ins = `[${sel}](https://)`;
        return replace(a, b, ins, a + sel.length + 3, a + ins.length - 1);
      }
      const label = 'ข้อความลิงก์';
      return replace(a, b, `[${label}](https://)`, a + 1, a + 1 + label.length);
    }
    if (k === 'pre') {
      const ins = `\`\`\`\n${sel}\n\`\`\``;
      return replace(a, b, ins, a + 4, a + 4 + sel.length);
    }
    // line prefixes: the whole of every line the selection touches
    const start = v.lastIndexOf('\n', a - 1) + 1;
    const endAt = v.indexOf('\n', b);
    const end = endAt === -1 ? v.length : endAt;
    const lines = v.slice(start, end).split('\n');
    const out = lines.map((l, i) => (k === 'ol' ? `${i + 1}. ` : k === 'ul' ? '- ' : '> ') + l).join('\n');
    replace(start, end, out, start, start + out.length);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    if (mention) {
      const list = candidates();
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = list.length || 1;
        setMention({ ...mention, idx: (mention.idx + (e.key === 'ArrowDown' ? 1 : n - 1)) % n });
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && list.length) {
        e.preventDefault();
        return pick(list[Math.min(mention.idx, list.length - 1)]!);
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return setMention(null);
      }
    }
    if (
      e.key === 'ArrowUp' &&
      !text &&
      files.length === 0 &&
      !e.shiftKey &&
      !e.altKey &&
      !e.metaKey &&
      !e.ctrlKey &&
      props.onEditLast
    ) {
      e.preventDefault();
      return props.onEditLast();
    }
    const mod = e.metaKey || e.ctrlKey;
    if (mod) {
      const k = e.key.toLowerCase();
      const map: Record<string, Fmt | undefined> = e.shiftKey
        ? { x: 's', c: 'code', '7': 'ol', '&': 'ol', '8': 'ul', '*': 'ul', '9': 'quote', '(': 'quote' }
        : { b: 'b', i: 'i', k: 'link' };
      const f = map[k];
      if (f) {
        e.preventDefault();
        return format(f);
      }
    }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      void submit();
    }
  };

  const candidates = () => {
    if (!mention) return [];
    const q = mention.q.toLowerCase();
    const list = props.people.filter((p) => p.name.toLowerCase().includes(q));
    const everyone = props.all && ('ทุกคน'.includes(q) || 'all'.startsWith(q) || 'everyone'.startsWith(q));
    const groups = (props.groups ?? []).filter(
      (g) => g.name.toLowerCase().includes(q) || 'group'.startsWith(q) || 'กลุ่ม'.startsWith(q),
    );
    return [
      ...(everyone ? [EVERYONE] : []),
      ...groups.slice(0, 4),
      ...list.slice(0, everyone || groups.length ? 5 : 6),
    ] as Member[];
  };
  const isGroup = (p: Member) => !!props.groups?.some((g) => g.uid === p.uid);
  const pick = (p: Member) => {
    const el = ta.current;
    if (!el || !mention) return;
    const caret = el.selectionStart;
    picked.current.set(p.name, p.uid);
    setMention(null);
    replace(mention.from, caret, `@${p.name} `, mention.from + p.name.length + 2, mention.from + p.name.length + 2);
  };
  const checkMention = () => {
    const el = ta.current;
    if (!el) return;
    const before = el.value.slice(0, el.selectionStart);
    const m = /(?:^|\s)@([^\s@]{0,24})$/.exec(before);
    if (m && (props.people.length || props.all))
      setMention({ from: before.length - m[1]!.length - 1, q: m[1]!, idx: 0 });
    else setMention(null);
  };

  /** "@ชื่อ" typed from the picker becomes the <@uid> token the server and everyone else understand. */
  const tokens = (t: string) => {
    let out = t;
    for (const [name, uid] of [...picked.current].sort((x, y) => y[0].length - x[0].length))
      out = out.replace(new RegExp(`@${escapeRe(name)}(?![\\p{L}\\p{N}_])`, 'gu'), `<@${uid}>`);
    return out;
  };

  const submit = async () => {
    const t = text.trim();
    // where files cannot be attached (the nearby view), staged ones are never sent
    const staged = props.attach ? files : [];
    if ((!t && !staged.length) || sending || props.blocked) return;
    const outgoing = tokens(t);
    let edited = false;
    if (staged.length) {
      const submitted = drafts.get(props.draftKey);
      // the files go up first (each is announced), then the words
      setSending(true);
      const current = () => drafts.get(props.draftKey)?.files === files;
      const failed = await sendStaged(props.house, files, current, props.where);
      setSending(false);
      // Leaving the house or losing access while uploading must not recreate the old draft.
      if (!current()) return;
      // Each edit replaces the draft. Capture this before removing the uploaded files, which also saves a draft.
      edited = drafts.get(props.draftKey) !== submitted;
      keepFiles(failed);
      if (failed.length) return;
    }
    if (outgoing) props.onSend(outgoing);
    if (edited) return;
    set('');
    picked.current.clear();
    setMention(null);
  };

  const [later, setLater] = useState<{ custom: string } | null>(null);
  const laterBox = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!later) return;
    const off = (e: Event) => {
      if (!laterBox.current?.contains(e.target as Node)) setLater(null);
    };
    document.addEventListener('pointerdown', off);
    return () => document.removeEventListener('pointerdown', off);
  }, [later]);
  /** Keep the text for `at` instead of sending it now. */
  const postLater = (at: number | null) => {
    const t = text.trim();
    if (!props.schedule || props.blocked || !t || at === null) return;
    if (files.length) return toast('นำไฟล์แนบออกก่อน ตั้งเวลาส่งได้เฉพาะข้อความ');
    const w = props.where;
    props.house.send({ t: 'sched.add', ...(w?.dm ? { dm: w.dm } : { ch: w?.ch ?? 0 }), text: tokens(t), at });
    toast(`ตั้งเวลาส่งไว้แล้ว ${schedWhen(at)}`);
    set('');
    picked.current.clear();
    setMention(null);
    setLater(null);
  };

  const cands = candidates();
  const active = mention ? Math.min(mention.idx, cands.length - 1) : -1;
  useLayoutEffect(() => {
    document.getElementById(`${mentionId}-${active}`)?.scrollIntoView({ block: 'nearest' });
  }, [active, mention?.q]);
  return (
    <div class="composer">
      {props.attach && record && (
        <RecordClip key={props.draftKey} close={() => setRecord(false)} attach={(file) => stage([file])} />
      )}
      <div class="composer-tools">
        {files.length > 0 && (
          <div class="cchips">
            {files.map((f, i) => (
              <StagedChip
                key={`${f.name}:${f.size}:${f.lastModified}:${i}`}
                file={f}
                onRemove={() => keepFiles(files.filter((_, j) => j !== i))}
              />
            ))}
          </div>
        )}
        {mention && cands.length > 0 && (
          <div ref={mentionList} id={mentionId} class="mpick" role="listbox" aria-label="เลือกคนที่จะกล่าวถึง">
            {cands.map((p, i) => (
              <Fragment key={p.uid}>
                {i === 0 && (p === EVERYONE || isGroup(p)) && (
                  <div class="mhead" role="presentation">
                    กลุ่ม
                  </div>
                )}
                {i > 0 && !isGroup(p) && p !== EVERYONE && (isGroup(cands[i - 1]!) || cands[i - 1] === EVERYONE) && (
                  <div class="mhead" role="presentation">
                    คน
                  </div>
                )}
                <button
                  type="button"
                  role="option"
                  id={`${mentionId}-${i}`}
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => pick(p)}
                >
                  <span class="mav">{p.name.slice(0, 1)}</span>
                  {p.name}
                  {p === EVERYONE ? (
                    <small>ทุกคนในห้องนี้</small>
                  ) : isGroup(p) ? (
                    <small>{(props.groups ?? []).find((g) => g.uid === p.uid)?.sub}</small>
                  ) : (
                    props.house.isStaff(p.uid) && <small>ผู้ดูแล</small>
                  )}
                </button>
              </Fragment>
            ))}
          </div>
        )}
        <div class="ctool" role="toolbar" aria-label="จัดรูปแบบ">
          {TOOLS.map((t) => (
            <button
              type="button"
              key={t.k}
              class={`tb tb-${t.k}`}
              aria-label={t.label}
              title={
                t.key
                  ? `${t.label} (${t.key.replace('Ctrl', navigator.platform.includes('Mac') ? '⌘' : 'Ctrl')})`
                  : t.label
              }
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => format(t.k)}
            >
              {t.icon.length === 1 ? <b>{t.icon}</b> : <Ico n={t.icon} />}
            </button>
          ))}
          {props.attach && (
            <button
              type="button"
              class="btn sm"
              title="อัดคลิปสั้นเพื่ออธิบายงาน"
              disabled={sending || props.blocked}
              onClick={() => setRecord(true)}
            >
              อัดคลิป
            </button>
          )}
          {props.extra}
        </div>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {props.attach && (
          <>
            <button
              type="button"
              class="icon-btn"
              aria-label="แนบไฟล์ หรือวางไฟล์ในแชท"
              onClick={() => picker.current?.click()}
            >
              <Icon name="clip" />
            </button>
            <input
              ref={picker}
              type="file"
              multiple
              class="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(e) => {
                const el = e.target as HTMLInputElement;
                stage(el.files);
                el.value = '';
              }}
            />
          </>
        )}
        <textarea
          ref={ta}
          rows={1}
          value={text}
          maxLength={MAX_MSG_CHARS}
          placeholder={props.placeholder}
          aria-label={props.label}
          autoComplete="off"
          aria-controls={active >= 0 ? mentionId : undefined}
          aria-activedescendant={active >= 0 ? `${mentionId}-${active}` : undefined}
          onKeyDown={onKeyDown}
          onKeyUp={(e) => {
            // The vertical arrows moved the highlight, not the caret. Re-parsing would reset it.
            if (mention && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) return;
            if (e.key.startsWith('Arrow') || e.key === 'Backspace') checkMention();
          }}
          onInput={(e) => {
            set((e.target as HTMLTextAreaElement).value);
            checkMention();
          }}
          onPaste={(e) => {
            const f = e.clipboardData?.files;
            if (props.attach && f?.length) {
              e.preventDefault();
              stage(f);
            }
          }}
        />
        <span class="sendgrp" ref={laterBox}>
          <button type="submit" class="btn sm primary" aria-label="ส่ง" disabled={sending || props.blocked}>
            <Icon name="send" />
          </button>
          {props.schedule && (
            <>
              <button
                type="button"
                class="btn sm primary sendmore"
                aria-label="ตั้งเวลาโพสต์"
                aria-haspopup="true"
                aria-expanded={later !== null}
                disabled={sending || !text.trim()}
                onClick={() => setLater(later ? null : { custom: '' })}
              >
                ▾
              </button>
              {later && (
                <div
                  class="schedpop"
                  role="dialog"
                  aria-label="ตั้งเวลาโพสต์"
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      e.stopPropagation();
                      setLater(null);
                    }
                  }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setLater(null);
                      void submit();
                    }}
                  >
                    ส่งตอนนี้
                  </button>
                  {schedPresets(new Date()).map((p) => (
                    <button type="button" key={p.id} onClick={() => postLater(p.at)}>
                      {p.label}
                    </button>
                  ))}
                  <label class="schedat">
                    <span>เลือกวันและเวลา</span>
                    <input
                      type="datetime-local"
                      value={later.custom}
                      min={toLocalInput(Date.now() + 60_000)}
                      max={toLocalInput(Date.now() + SCHED_MAX_AHEAD_MS)}
                      onInput={(e) => setLater({ custom: (e.target as HTMLInputElement).value })}
                    />
                  </label>
                  <button
                    type="button"
                    class="schedgo"
                    disabled={fromLocalInput(later.custom) === null}
                    onClick={() => postLater(fromLocalInput(later.custom))}
                  >
                    ตั้งเวลา
                  </button>
                </div>
              )}
            </>
          )}
        </span>
      </form>
    </div>
  );
}
