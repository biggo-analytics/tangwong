import {
  MAX_ROLES,
  PERM_TIERS,
  PERMS,
  type Perm,
  ROLE_COLORS,
  ROLE_NAME_MAX,
  type RoleDef,
  type RoleInput,
} from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import type { HouseSession } from '../lib/house';
import { toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';

/** What the owner is editing in the roles tab. Kept by the members modal so that switching tabs loses nothing. */
export interface RolesDraft {
  view: 'list' | 'table';
  /** A role id, 'owner' (the locked one) or 'new' (a role not made yet). */
  sel: string;
  /** Unsaved changes by role id; 'new' is the role being made. */
  edits: Record<string, RoleInput>;
}

function liveDraft(draft: RolesDraft, defs: RoleDef[]): RolesDraft {
  // a role that went (the owner deleted it elsewhere) cannot stay selected or edited
  const gone = (id: string) => id !== 'owner' && id !== 'new' && !defs.some((r) => r.id === id);
  return gone(draft.sel)
    ? {
        ...draft,
        sel: defs[0]?.id ?? 'owner',
        edits: Object.fromEntries(Object.entries(draft.edits).filter(([k]) => !gone(k))),
      }
    : draft;
}

const same = (a: RoleInput, b: RoleInput) =>
  a.name === b.name &&
  a.color.toLowerCase() === b.color.toLowerCase() &&
  a.perms.join() === b.perms.join() &&
  !!a.mentionable === !!b.mentionable;
const inputOf = (r: RoleDef): RoleInput => ({
  name: r.name,
  color: r.color,
  perms: [...r.perms],
  ...(r.mentionable ? { mentionable: true as const } : {}),
});
const ordered = (perms: Perm[]) => PERMS.filter((p) => perms.includes(p));
const freshInput = (defs: RoleDef[]): RoleInput => ({
  name: '',
  color: ROLE_COLORS.find((c) => !defs.some((r) => r.color === c)) ?? ROLE_COLORS[0],
  perms: [],
});

export function RolesTab(props: {
  house: HouseSession;
  ownerColor: string;
  draft: RolesDraft;
  setDraft: (d: RolesDraft) => void;
}) {
  const { house, setDraft } = props;
  const defs = house.roleDefs.value;
  const draft = liveDraft(props.draft, defs);
  const [busy, setBusy] = useState(false);
  const [tip, setTip] = useState<Perm | null>(null);
  const set = (patch: Partial<RolesDraft>) => setDraft({ ...draft, ...patch });
  const edit = (id: string, input: RoleInput) => set({ edits: { ...draft.edits, [id]: input } });
  const view = (r: RoleDef): RoleInput => draft.edits[r.id] ?? inputOf(r);
  const dirty = (r: RoleDef) => !!draft.edits[r.id] && !same(draft.edits[r.id]!, inputOf(r));
  const fresh = draft.edits.new ?? freshInput(defs);
  const full = defs.length >= MAX_ROLES;

  const dropEdit = (id: string) => {
    const { [id]: _drop, ...rest } = draft.edits;
    return rest;
  };
  const save = async (list: RoleDef[]) => {
    setBusy(true);
    let edits = draft.edits;
    try {
      for (const r of list) {
        const input = edits[r.id];
        if (!input) continue;
        await api.updateRole(house.id, r.id, { ...input, perms: ordered(input.perms) });
        const { [r.id]: _done, ...rest } = edits;
        edits = rest;
      }
      toast('บันทึกบทบาทแล้ว');
    } catch (e) {
      toast(errorText(e));
    }
    setDraft({ ...draft, edits });
    setBusy(false);
  };
  const create = async () => {
    setBusy(true);
    try {
      const made = await api.createRole(house.id, { ...fresh, perms: ordered(fresh.perms) });
      const { new: _used, ...rest } = draft.edits;
      setDraft({ ...draft, sel: made.id, edits: rest });
      toast('สร้างบทบาทแล้ว');
    } catch (e) {
      toast(errorText(e));
    }
    setBusy(false);
  };
  const remove = async (r: RoleDef) => {
    setBusy(true);
    try {
      await api.deleteRole(house.id, r.id);
      toast(`ลบบทบาท ${r.name} แล้ว`);
      setDraft({ ...draft, sel: 'owner', edits: dropEdit(r.id) });
    } catch (e) {
      toast(errorText(e));
    }
    setBusy(false);
  };

  const chips = (
    <div class="rl-chips">
      <button
        type="button"
        class="rchip"
        style={{ '--rc': props.ownerColor }}
        aria-pressed={draft.sel === 'owner'}
        onClick={() => set({ sel: 'owner' })}
      >
        <i />
        เจ้าของบ้าน <Icon name="lock" />
      </button>
      {defs.map((r) => (
        <button
          type="button"
          key={r.id}
          class="rchip"
          style={{ '--rc': view(r).color }}
          aria-pressed={draft.sel === r.id}
          onClick={() => set({ sel: r.id })}
        >
          <i />
          {view(r).name || 'ไม่มีชื่อ'}
          {dirty(r) && <b class="rl-dirty" title="ยังไม่ได้บันทึก" />}
        </button>
      ))}
      <button
        type="button"
        class="rchip new"
        aria-pressed={draft.sel === 'new'}
        disabled={full && draft.sel !== 'new'}
        title={full ? `มีบทบาทได้สูงสุด ${MAX_ROLES} บทบาท` : undefined}
        onClick={() => set({ view: 'list', sel: 'new' })}
      >
        + บทบาทใหม่
      </button>
    </div>
  );

  const switcher = (
    <div class="rl-seg" role="tablist" aria-label="มุมมอง">
      <button type="button" role="tab" aria-selected={draft.view === 'list'} onClick={() => set({ view: 'list' })}>
        <Icon name="menu" /> ทีละบทบาท
      </button>
      <button type="button" role="tab" aria-selected={draft.view === 'table'} onClick={() => set({ view: 'table' })}>
        <Icon name="grid" /> ตารางรวม
      </button>
    </div>
  );

  if (draft.view === 'table') {
    const dirtyAll = defs.filter(dirty);
    return (
      <div class="rolesui">
        <div class="rl-top">{switcher}</div>
        <div class="rl-body">
          {defs.length === 0 ? (
            <p class="fine">ยังไม่มีบทบาท กด "+ บทบาทใหม่" เพื่อสร้าง</p>
          ) : (
            <table class="rl-table">
              <thead>
                <tr>
                  <th class="rn" />
                  {defs.map((r) => (
                    <th key={r.id}>
                      <button
                        type="button"
                        class="rl-colhead"
                        title="แก้บทบาทนี้"
                        onClick={() => set({ view: 'list', sel: r.id })}
                      >
                        <i style={{ background: view(r).color }} />
                        {view(r).name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PERM_TIERS.map((t) => (
                  <TierRows
                    key={t.tier}
                    tier={t}
                    defs={defs}
                    view={view}
                    onToggle={(r, p) => edit(r.id, togglePerm(view(r), p))}
                  />
                ))}
              </tbody>
            </table>
          )}
          <p class="fine">เจ้าของบ้านทำได้ทุกอย่างเสมอ เลยไม่อยู่ในตาราง · กดชื่อบทบาทด้านบนเพื่อแก้ชื่อ สี หรือลบ</p>
        </div>
        <div class="rl-foot">
          <button type="button" class="btn sm" disabled={full} onClick={() => set({ view: 'list', sel: 'new' })}>
            + บทบาทใหม่
          </button>
          <button
            type="button"
            class="btn sm primary"
            disabled={busy || dirtyAll.length === 0}
            onClick={() => void save(dirtyAll)}
          >
            บันทึก
          </button>
        </div>
      </div>
    );
  }

  const role = defs.find((r) => r.id === draft.sel);
  const isNew = draft.sel === 'new';
  const cur: RoleInput | null = isNew ? fresh : role ? view(role) : null;
  return (
    <div class="rolesui">
      <div class="rl-top">
        {switcher}
        {chips}
      </div>
      <div class="rl-body">
        {!cur ? (
          <div class="rl-lock">
            <Icon name="lock" /> เจ้าของบ้านทำได้ทุกอย่างเสมอ รวมถึงสร้างบทบาท โอนบ้าน ลบบ้าน แก้ไม่ได้
          </div>
        ) : (
          <RoleForm cur={cur} tip={tip} setTip={setTip} onChange={(input) => edit(isNew ? 'new' : role!.id, input)} />
        )}
      </div>
      <div class="rl-foot">
        {!cur ? null : isNew ? (
          <button
            type="button"
            class="btn sm"
            onClick={() => set({ sel: defs[0]?.id ?? 'owner', edits: dropEdit('new') })}
          >
            ยกเลิก
          </button>
        ) : (
          <ConfirmButton class="btn sm stop" label="ลบบทบาทนี้" confirm="ยืนยันลบ" onConfirm={() => void remove(role!)} />
        )}
        {cur && (
          <button
            type="button"
            class="btn sm primary"
            disabled={busy || (isNew ? !cur.name.trim() : !dirty(role!))}
            onClick={() => (isNew ? void create() : void save([role!]))}
          >
            บันทึก
          </button>
        )}
      </div>
    </div>
  );
}

const togglePerm = (r: RoleInput, p: Perm): RoleInput => ({
  ...r,
  perms: r.perms.includes(p) ? r.perms.filter((x) => x !== p) : [...r.perms, p],
});

function TierRows(props: {
  tier: (typeof PERM_TIERS)[number];
  defs: RoleDef[];
  view: (r: RoleDef) => RoleInput;
  onToggle: (r: RoleDef, p: Perm) => void;
}) {
  const { tier, defs } = props;
  return (
    <>
      <tr class="sep">
        <td colSpan={defs.length + 1}>
          <div class={`rl-th ${tier.tier}`}>
            {tier.name} <small>· {tier.sub}</small>
          </div>
        </td>
      </tr>
      {tier.perms.map((p) => (
        <tr key={p.id}>
          <td class="pn">{p.name}</td>
          {defs.map((r) => {
            const on = props.view(r).perms.includes(p.id);
            return (
              <td key={r.id}>
                <input
                  type="checkbox"
                  class="rl-ck"
                  aria-label={`${props.view(r).name}: ${p.name}`}
                  checked={on}
                  onChange={() => props.onToggle(r, p.id)}
                />
              </td>
            );
          })}
        </tr>
      ))}
    </>
  );
}

function RoleForm(props: {
  cur: RoleInput;
  tip: Perm | null;
  setTip: (p: Perm | null) => void;
  onChange: (r: RoleInput) => void;
}) {
  const { cur, tip, setTip, onChange } = props;
  const custom = !ROLE_COLORS.some((c) => c === cur.color.toLowerCase());
  const count = (perms: { id: Perm }[]) => perms.filter((p) => cur.perms.includes(p.id)).length;
  return (
    <>
      <div class="rl-name">
        <span class="rl-dot" style={{ background: cur.color }} />
        <input
          value={cur.name}
          maxLength={ROLE_NAME_MAX}
          placeholder="ชื่อบทบาท"
          aria-label="ชื่อบทบาท"
          onInput={(e) => onChange({ ...cur, name: (e.target as HTMLInputElement).value })}
        />
      </div>
      <fieldset class="rl-pal" aria-label="สีของบทบาท">
        {ROLE_COLORS.map((c) => (
          <button
            type="button"
            key={c}
            class={`rl-sw ${c === cur.color.toLowerCase() ? 'on' : ''}`}
            style={{ background: c }}
            aria-label={`สี ${c}`}
            aria-pressed={c === cur.color.toLowerCase()}
            onClick={() => onChange({ ...cur, color: c })}
          />
        ))}
        <label class={`rl-sw cust ${custom ? 'on' : ''}`} style={{ '--cc': cur.color }} title="เลือกสีเอง">
          <input
            type="color"
            value={cur.color}
            aria-label="เลือกสีเอง"
            onInput={(e) => onChange({ ...cur, color: (e.target as HTMLInputElement).value.toLowerCase() })}
          />
        </label>
      </fieldset>
      <label class="rl-mentionable">
        <input
          type="checkbox"
          checked={!!cur.mentionable}
          onChange={(e) => onChange({ ...cur, mentionable: e.currentTarget.checked ? true : undefined })}
        />{' '}
        ให้ทุกคน @กล่าวถึงบทบาทนี้ได้
      </label>
      <div class="rl-sum">
        <span>
          เปิด <b>{cur.perms.length}</b> จาก {PERMS.length}
        </span>
        <span class="bar" aria-hidden="true">
          {PERM_TIERS.map((t) => (
            <i key={t.tier} class={t.tier} style={{ width: `${(count(t.perms) / PERMS.length) * 100}%` }} />
          ))}
        </span>
        <button type="button" class="lnk" onClick={() => onChange({ ...cur, perms: [...PERMS] })}>
          เปิดทั้งหมด
        </button>
        <button type="button" class="lnk" onClick={() => onChange({ ...cur, perms: [] })}>
          ปิดทั้งหมด
        </button>
      </div>
      {PERM_TIERS.map((t) => (
        <section key={t.tier}>
          <div class={`rl-th ${t.tier}`}>
            {t.name} <small>· {t.sub}</small>
            <span class="c">
              {count(t.perms)}/{t.perms.length}
            </span>
          </div>
          {t.perms.map((p) => (
            <div class={`rl-row ${tip === p.id ? 'open' : ''}`} key={p.id}>
              <b>
                {p.name}
                <button
                  type="button"
                  class="rl-i"
                  aria-label={`อธิบาย ${p.name}`}
                  aria-expanded={tip === p.id}
                  onClick={() => setTip(tip === p.id ? null : p.id)}
                >
                  i
                </button>
              </b>
              <input
                type="checkbox"
                class="tg"
                aria-label={p.name}
                checked={cur.perms.includes(p.id)}
                onChange={() => onChange(togglePerm(cur, p.id))}
              />
              {tip === p.id && <div class="rl-tip">{p.desc}</div>}
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
