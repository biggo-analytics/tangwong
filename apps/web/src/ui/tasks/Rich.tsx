import type { TkFile } from '@tangwong/protocol';
import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { errorText } from '../../lib/api';
import { addTaskFile } from '../../lib/task-files';
import { Icon } from '../common';
import { fileUrl, houseId, uploaded } from './data';
import {
  type Block,
  clear,
  codeBlock,
  type Edit,
  fileToken,
  heading,
  type Inline,
  insert,
  list,
  parseMd,
  quote,
  wrap,
} from './md';
import { Menu, MenuItem, say } from './parts';

/* The text editor of a card's description and of comments: Markdown underneath, a toolbar over it (ADR 0042). */

const inline = (xs: Inline[], key = ''): ComponentChildren =>
  xs.map((x, i) => {
    const k = `${key}${i}`;
    switch (x.k) {
      case 'text':
        return x.t;
      case 'b':
        return <b key={k}>{inline(x.c, k)}</b>;
      case 'i':
        return <i key={k}>{inline(x.c, k)}</i>;
      case 's':
        return <s key={k}>{inline(x.c, k)}</s>;
      case 'code':
        return <code key={k}>{x.t}</code>;
      case 'a':
        return (
          <a key={k} href={x.href} target="_blank" rel="noopener noreferrer">
            {inline(x.c, k)}
          </a>
        );
      case 'img':
        return (
          <a key={k} class="tk-rimg" href={fileUrl(x.id)} target="_blank" rel="noopener noreferrer">
            <img src={fileUrl(x.id)} alt={x.alt || 'รูปในรายละเอียด'} loading="lazy" />
          </a>
        );
      case 'mention':
        return (
          <span key={k} class="tk-mention">
            {x.t}
          </span>
        );
      default:
        return null;
    }
  });

const lines = (ls: Inline[][], key: string) =>
  ls.map((l, i) => (
    <span key={`${key}${i}`}>
      {i > 0 && <br />}
      {inline(l, `${key}${i}.`)}
    </span>
  ));

function block(b: Block, i: number): ComponentChildren {
  const k = `b${i}`;
  switch (b.k) {
    case 'h':
      return b.n === 1 ? (
        <h4 key={k}>{inline(b.c, k)}</h4>
      ) : b.n === 2 ? (
        <h5 key={k}>{inline(b.c, k)}</h5>
      ) : (
        <h6 key={k}>{inline(b.c, k)}</h6>
      );
    case 'p':
      return <p key={k}>{lines(b.lines, k)}</p>;
    case 'quote':
      return <blockquote key={k}>{lines(b.lines, k)}</blockquote>;
    case 'code':
      return (
        <pre key={k}>
          <code>{b.t}</code>
        </pre>
      );
    case 'ul':
      return (
        <ul key={k}>
          {b.items.map((x, j) => (
            <li key={`${k}.${j}`}>{inline(x, `${k}.${j}.`)}</li>
          ))}
        </ul>
      );
    case 'ol':
      return (
        <ol key={k}>
          {b.items.map((x, j) => (
            <li key={`${k}.${j}`}>{inline(x, `${k}.${j}.`)}</li>
          ))}
        </ol>
      );
  }
}

/** Text as it reads once the marks are applied. */
export function RichView({ text }: { text: string }) {
  return <div class="tk-rich">{parseMd(text).map(block)}</div>;
}

const EMOJI = ['🙂', '👍', '🎉', '❤️', '👀', '🙏', '✅', '🔥'];

const HELP: [string, string][] = [
  ['# หัวข้อ  ## หัวข้อรอง', 'หัวข้อ'],
  ['**ตัวหนา**  *ตัวเอียง*  ~~ขีดฆ่า~~', 'ตัวหนา เอียง ขีดฆ่า'],
  ['- รายการ   1. รายการเลข', 'รายการจุดและตัวเลข'],
  ['> คำพูด   `โค้ด`', 'คำพูดและโค้ด'],
  ['[ข้อความ](https://…)', 'ลิงก์'],
  ['@ชื่อ', 'กล่าวถึงคน'],
];

/** The caret's line, to tick the heading or list the line already is. */
const lineAt = (text: string, at: number) =>
  text.slice(text.lastIndexOf('\n', at - 1) + 1, (text.indexOf('\n', at) + 1 || text.length + 1) - 1);

export function RichBox(p: {
  value: string;
  onValue: (v: string) => void;
  label: string;
  placeholder?: string;
  /** The board the pictures are uploaded for. */
  board: string;
  /** In the description a picture is put in the text too; elsewhere it is only attached (a comment's picture). */
  inline?: boolean;
  /** A file was uploaded: the card (or comment) must name it. */
  onFile: (f: TkFile, asPicture: boolean) => void;
  /** Show the attach-a-file button. */
  attach?: boolean;
  rows?: number;
  focus?: boolean;
}) {
  const ta = useRef<HTMLTextAreaElement>(null);
  const [md, setMd] = useState(false);
  const [busy, setBusy] = useState(false);
  const pics = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (p.focus) ta.current?.focus();
  }, [p.focus]);
  const sel = () => ({
    from: ta.current?.selectionStart ?? p.value.length,
    to: ta.current?.selectionEnd ?? p.value.length,
  });
  const apply = (fn: (t: string, from: number, to: number) => Edit) => {
    const { from, to } = sel();
    const e = fn(p.value, from, to);
    p.onValue(e.text);
    setTimeout(() => {
      ta.current?.focus();
      ta.current?.setSelectionRange(e.from, e.to);
    }, 0);
  };
  const upload = async (file: File, picture: boolean) => {
    setBusy(true);
    try {
      const f = await addTaskFile(houseId(), Number(p.board), file);
      uploaded.value = { ...uploaded.value, [f.id]: f };
      const pic = picture && f.type.startsWith('image/');
      if (pic && p.inline) apply((t, a, b) => insert(t, a, b, `${fileToken(f.id, f.name)}\n`));
      p.onFile(f, pic);
    } catch (err) {
      say(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const line = lineAt(p.value, sel().from);
  const level = /^(#{1,3}) /.exec(line)?.[1]?.length ?? 0;
  const tb = 'tk-tb';
  return (
    <div class="tk-rbox">
      <div class="tk-rtb" role="toolbar" aria-label={`จัดรูปแบบ ${p.label}`}>
        <Menu label={<span class="tk-tt">Tt</span>} title="รูปแบบข้อความ" class={tb} keepFocus disabled={md}>
          {(close) =>
            ([0, 1, 2, 3] as const).map((n) => (
              <MenuItem
                key={n}
                checked={level === n}
                onPick={() => {
                  apply((t, a, b) => heading(t, a, b, n));
                  close();
                }}
              >
                {n === 0 ? 'ข้อความปกติ' : <b class={`tk-hd${n}`}>หัวข้อ {n}</b>}
              </MenuItem>
            ))
          }
        </Menu>
        <button
          type="button"
          class={tb}
          aria-label="ตัวหนา"
          title="ตัวหนา"
          disabled={md}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => apply((t, a, b) => wrap(t, a, b, '**'))}
        >
          <Icon name="bold" />
        </button>
        <Menu label={<Icon name="italic" />} title="รูปแบบอื่น" class={tb} keepFocus disabled={md}>
          {(close) => (
            <>
              {(
                [
                  ['italic', 'ตัวเอียง', (t: string, a: number, b: number) => wrap(t, a, b, '*')],
                  ['pen', 'ขีดฆ่า', (t: string, a: number, b: number) => wrap(t, a, b, '~~')],
                  ['code', 'โค้ด', (t: string, a: number, b: number) => wrap(t, a, b, '`')],
                ] as const
              ).map(([icon, name, fn]) => (
                <MenuItem
                  key={name}
                  icon={<Icon name={icon} />}
                  onPick={() => {
                    apply(fn);
                    close();
                  }}
                >
                  {name}
                </MenuItem>
              ))}
              <MenuItem
                icon={<Icon name="eraser" />}
                onPick={() => {
                  apply(clear);
                  close();
                }}
              >
                ล้างรูปแบบ
              </MenuItem>
            </>
          )}
        </Menu>
        <span class="tk-tbsep" />
        <Menu label={<Icon name="list" />} title="รายการ" class={tb} keepFocus disabled={md}>
          {(close) => (
            <>
              <MenuItem
                checked={/^[-*] /.test(line)}
                icon={<Icon name="list" />}
                onPick={() => {
                  apply((t, a, b) => list(t, a, b, 'ul'));
                  close();
                }}
              >
                รายการจุด
              </MenuItem>
              <MenuItem
                checked={/^\d+\. /.test(line)}
                icon={<span class="tk-num">1.</span>}
                onPick={() => {
                  apply((t, a, b) => list(t, a, b, 'ol'));
                  close();
                }}
              >
                รายการตัวเลข
              </MenuItem>
            </>
          )}
        </Menu>
        <button
          type="button"
          class={tb}
          aria-label="ลิงก์"
          title="ลิงก์"
          disabled={md}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            apply((t, a, b) => {
              const text = t.slice(a, b) || 'ข้อความลิงก์';
              const out = `[${text}](https://)`;
              const start = a + text.length + 3;
              return { text: t.slice(0, a) + out + t.slice(b), from: start, to: start + 8 };
            })
          }
        >
          <Icon name="link" />
        </button>
        <button
          type="button"
          class={tb}
          aria-label="แทรกรูป"
          title="แทรกรูป"
          disabled={md || busy}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => pics.current?.click()}
        >
          <Icon name="image" />
        </button>
        <Menu label={<Icon name="plus" />} title="แทรก" class={tb} keepFocus disabled={md}>
          {(close) => (
            <>
              <MenuItem
                icon={<Icon name="at" />}
                onPick={() => {
                  apply((t, a, b) => insert(t, a, b, '@'));
                  close();
                }}
              >
                กล่าวถึงคน (@)
              </MenuItem>
              <fieldset class="tk-emojis">
                <legend class="tk-pt2">
                  <Icon name="smile" /> อีโมจิ
                </legend>
                {EMOJI.map((e) => (
                  <button
                    key={e}
                    type="button"
                    class="tk-emo"
                    aria-label={e}
                    onClick={() => {
                      apply((t, a, b) => insert(t, a, b, e));
                      close();
                    }}
                  >
                    {e}
                  </button>
                ))}
              </fieldset>
              <MenuItem
                icon={<Icon name="code" />}
                onPick={() => {
                  apply(codeBlock);
                  close();
                }}
              >
                โค้ดบล็อก
              </MenuItem>
              <MenuItem
                icon={<Icon name="quote" />}
                onPick={() => {
                  apply(quote);
                  close();
                }}
              >
                คำพูด
              </MenuItem>
            </>
          )}
        </Menu>
        <span class="tk-sp" />
        {p.attach && (
          <button
            type="button"
            class={tb}
            aria-label="แนบไฟล์"
            title="แนบไฟล์"
            disabled={busy}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => files.current?.click()}
          >
            <Icon name="clip" />
          </button>
        )}
        <button
          type="button"
          class={`${tb} tk-mdbtn`}
          aria-pressed={md}
          aria-label="ดู Markdown ที่จัดรูปแล้ว"
          title="ดูตัวอย่างที่จัดรูปแล้ว"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => setMd(!md)}
        >
          MD
        </button>
        <Menu label={<Icon name="help" />} title="วิธีจัดรูปแบบ" class={tb} right keepFocus role="dialog">
          {() => (
            <dl class="tk-help">
              {HELP.map(([syntax, name]) => (
                <div key={name}>
                  <dt>{name}</dt>
                  <dd>
                    <code>{syntax}</code>
                  </dd>
                </div>
              ))}
              <p>วางรูป (Ctrl/Cmd+V) ได้เลย</p>
            </dl>
          )}
        </Menu>
        <input
          ref={pics}
          type="file"
          hidden
          accept="image/*"
          data-testid="tk-rich-image"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (f) upload(f, true);
          }}
        />
        <input
          ref={files}
          type="file"
          hidden
          data-testid="tk-rich-file"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            e.currentTarget.value = '';
            if (f) upload(f, false);
          }}
        />
      </div>
      {md ? (
        <div class="tk-rpreview">
          {p.value.trim() ? <RichView text={p.value} /> : <span class="tk-muted">ยังไม่มีข้อความ</span>}
        </div>
      ) : (
        <textarea
          ref={ta}
          class="tk-in tk-rta"
          rows={p.rows ?? 4}
          aria-label={p.label}
          placeholder={p.placeholder}
          value={p.value}
          onInput={(e) => p.onValue(e.currentTarget.value)}
          onPaste={(e) => {
            const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith('image/'));
            if (!f) return;
            e.preventDefault();
            upload(f, true);
          }}
        />
      )}
      {busy && <small class="tk-faint">กำลังอัปโหลด…</small>}
    </div>
  );
}

/** A description: read as formatted text, and an editor with Save and Cancel when it is pressed. */
export function RichDesc(p: {
  value: string;
  onSave: (v: string) => void;
  board: string;
  label: string;
  placeholder: string;
  disabled?: boolean;
  onFile: (f: TkFile, asPicture: boolean) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const save = useRef(() => {});
  save.current = () => {
    if (draft !== null && draft !== p.value) p.onSave(draft);
  };
  // the box going away (the card closing) keeps what was typed
  useEffect(() => () => save.current(), []);
  if (draft === null)
    return (
      // biome-ignore lint/a11y/noStaticElementInteractions: a press on the text opens the editor; the button under it is the keyboard way
      // biome-ignore lint/a11y/useKeyWithClickEvents: the Edit button does the same
      <div
        class="tk-rview"
        onClick={(e) => {
          if (!p.disabled && !(e.target as Element).closest('a')) setDraft(p.value);
        }}
      >
        {p.value.trim() ? <RichView text={p.value} /> : <span class="tk-muted">{p.placeholder}</span>}
        {!p.disabled && (
          <button
            type="button"
            class="tk-lnk tk-redit"
            onClick={(e) => {
              e.stopPropagation();
              setDraft(p.value);
            }}
          >
            <Icon name="pencil" /> แก้{p.label}
          </button>
        )}
      </div>
    );
  return (
    <div>
      <RichBox
        value={draft}
        onValue={setDraft}
        label={p.label}
        placeholder={p.placeholder}
        board={p.board}
        inline
        attach
        focus
        rows={6}
        onFile={p.onFile}
      />
      <div class="tk-row tk-redit-foot">
        <button
          type="button"
          class="btn sm primary"
          onClick={() => {
            p.onSave(draft);
            setDraft(null);
          }}
        >
          บันทึก
        </button>
        <button type="button" class="btn sm" onClick={() => setDraft(null)}>
          ยกเลิก
        </button>
      </div>
    </div>
  );
}
