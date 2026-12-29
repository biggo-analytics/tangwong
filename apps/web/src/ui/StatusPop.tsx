import type { Status } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import '../styles/status-pop.css';
import { STATUS_HEX, STATUS_TEXT } from '../world/engine';
import { Icon, useOutsideClose } from './common';
import { DndMenu } from './Dnd';
import { FightSwitch } from './Fight';

const STATUS_MENU: Status[] = ['free', 'work', 'focus', 'lunch', 'meeting', 'away'];

/** The body of the "ตั้งสถานะ" popover: one status row that opens the list, do not disturb, the label, two links. */
export function StatusPop(p: {
  house: HouseSession;
  status: Status;
  onPick: (s: Status) => void;
  focus: boolean;
  onFocus: (on: boolean) => void;
  label: string;
  draft: string;
  onDraft: (text: string) => void;
  onLabel: (text: string) => void;
  journal: boolean;
  onClose: () => void;
  onLook: () => void;
  onJournal: () => void;
}) {
  const [open, setOpen] = useState(false);
  useOutsideClose(open, () => setOpen(false), '.sp-down, .sp-cur');
  return (
    <>
      <h3>ตั้งสถานะ</h3>
      <div class="sp-anchor">
        <button
          type="button"
          class="sp-row sp-cur"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <span class="sdot" style={{ background: STATUS_HEX[p.status] }} />
          <span class="sp-t">{STATUS_TEXT[p.status]}</span>
          <span class="sp-end">
            เปลี่ยน
            <Icon name="chev" />
          </span>
        </button>
        {open && (
          <fieldset
            class="sp-menu sp-down"
            onKeyDown={(ev) => {
              if (ev.key === 'Escape') {
                ev.stopPropagation();
                setOpen(false);
              }
            }}
          >
            <legend class="sr-only">ตั้งสถานะ</legend>
            {STATUS_MENU.map((s) => (
              <button
                type="button"
                key={s}
                class={`sp-opt${p.status === s ? ' cur' : ''}`}
                aria-pressed={p.status === s}
                onClick={() => {
                  p.onPick(s);
                  p.onClose();
                }}
              >
                <span class="sdot" style={{ background: STATUS_HEX[s] }} />
                {STATUS_TEXT[s]}
                {p.status === s && <Icon name="check" />}
              </button>
            ))}
          </fieldset>
        )}
      </div>
      {p.status === 'meeting' && (
        <button
          type="button"
          class="sp-row sp-sub"
          role="switch"
          aria-checked={p.focus}
          onClick={() => p.onFocus(!p.focus)}
        >
          <span class="sp-t">
            โฟกัสด้วย <small>ปิดเสียงคนรอบตัวระหว่างประชุมข้างนอก</small>
          </span>
          <span class="sp-sw" aria-hidden="true" />
        </button>
      )}
      <div class="sp-sep" />
      <DndMenu house={p.house} onDone={p.onClose} />
      <FightSwitch house={p.house} />
      <div class="sp-sep" />
      <form
        class="labelform"
        onSubmit={(ev) => {
          ev.preventDefault();
          p.onLabel(p.draft);
          p.onClose();
        }}
      >
        <h3>กำลังทำอะไรอยู่</h3>
        <div class="labelrow">
          <input
            type="text"
            maxLength={24}
            placeholder="เช่น ประชุม, ทำรายงาน"
            aria-label="กำลังทำอะไรอยู่"
            value={p.draft}
            onInput={(ev) => p.onDraft((ev.target as HTMLInputElement).value)}
          />
          {(p.label || p.draft) && (
            <button type="button" class="icon-btn" aria-label="ลบป้าย" onClick={() => p.onLabel('')}>
              <Icon name="close" />
            </button>
          )}
          <button type="submit" class="btn sm primary">
            ตั้ง
          </button>
        </div>
        <small>ทุกคนในบ้านเห็นป้ายเหนือชื่อคุณนาน 8 ชั่วโมง</small>
      </form>
      <div class="sp-sep" />
      <button type="button" class="sp-row" onClick={p.onLook}>
        <span class="sp-ic">
          <Icon name="gear" />
        </span>
        <span class="sp-t">แต่งตัวละคร · เปลี่ยนชื่อ</span>
        <span class="sp-chev">
          <Icon name="chev" />
        </span>
      </button>
      {p.journal && (
        <button type="button" class="sp-row" onClick={p.onJournal}>
          <span class="sp-ic">
            <Icon name="star" />
          </span>
          <span class="sp-t">สมุดประจำบ้าน</span>
          <span class="sp-chev">
            <Icon name="chev" />
          </span>
        </button>
      )}
    </>
  );
}
