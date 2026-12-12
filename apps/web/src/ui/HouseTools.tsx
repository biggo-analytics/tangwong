import { useEffect, useRef, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { knownHouses, me, rememberHouse, toast } from '../lib/store';
import { Icon } from './common';

/** The house name in the side panel; its owner gets a pencil that swaps it for a small rename form. */
export function HouseTitle({
  id,
  name,
  role,
  editing,
}: {
  id: string;
  name: string;
  role: string;
  editing: { value: boolean };
}) {
  const [text, setText] = useState(name);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing.value) input.current?.select();
  }, [editing.value]);
  if (!editing.value) {
    return (
      <h1>
        {name}
        {role === 'owner' && (
          <button
            type="button"
            class="icon-btn side-rename-btn"
            aria-label="เปลี่ยนชื่อบ้าน"
            title="เปลี่ยนชื่อบ้าน"
            onClick={() => {
              setText(name);
              editing.value = true;
            }}
          >
            <Icon name="pencil" />
          </button>
        )}
      </h1>
    );
  }
  const clean = text.trim();
  const save = async (e: Event) => {
    e.preventDefault();
    if (busy || !clean || clean === name) return;
    const uid = me.peek()?.uid;
    setBusy(true);
    try {
      const r = await api.renameHouse(id, clean);
      if (uid !== me.peek()?.uid || uid !== r.house.owner) return;
      rememberHouse({
        id,
        name: r.house.name,
        role: 'owner',
        at: knownHouses.value.find((x) => x.id === id)?.at ?? Date.now(),
      });
      toast('เปลี่ยนชื่อบ้านแล้ว');
      editing.value = false;
    } catch (err) {
      if (me.peek()?.uid === uid) toast(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form class="side-rename" onSubmit={save}>
      <input
        id="house-name-edit"
        ref={input}
        aria-label="ชื่อบ้าน"
        value={text}
        maxLength={40}
        autoComplete="off"
        onInput={(e) => setText((e.currentTarget as HTMLInputElement).value)}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation();
            editing.value = false;
          }
        }}
      />
      <div class="side-rename-row">
        <button type="submit" class="btn sm primary" disabled={busy || !clean || clean === name}>
          บันทึก
        </button>
        <button type="button" class="btn sm" onClick={() => (editing.value = false)}>
          ยกเลิก
        </button>
      </div>
    </form>
  );
}

type ManageAct = { icon: string; label: string; hint: string; run: () => void };

/**
 * The owner's tools beside the "ห้อง" heading. One "จัดการ" button with a menu, so the heading never grows wider than
 * the side panel (three buttons there overflowed it once a scrollbar took its width). With only one tool allowed, that
 * tool is the button itself.
 */
export function ManageMenu({ acts: all }: { acts: (ManageAct | false)[] }) {
  const acts = all.filter((a): a is ManageAct => !!a);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);
  if (!acts.length) return null;
  const only = acts.length === 1 ? acts[0] : undefined;
  if (only)
    return (
      <button type="button" class="btn xs" onClick={only.run}>
        <Icon name={only.icon} />
        {only.label}
      </button>
    );
  return (
    <span class="side-acts" ref={box}>
      <button type="button" class="btn xs" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name="gear" />
        จัดการ ▾
      </button>
      {open && (
        <div class="side-menu prow-menu" role="menu" aria-label="จัดการบ้าน">
          {acts.map((a) => (
            <button
              key={a.label}
              type="button"
              class="pm-it"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                a.run();
              }}
            >
              <Icon name={a.icon} />
              <span>
                {a.label}
                <small>{a.hint}</small>
              </span>
            </button>
          ))}
        </div>
      )}
    </span>
  );
}
