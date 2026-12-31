import { botsAllowed, type RulesShape, TABLE_RULE_DEFAULTS } from '@tangwong/games';
import type { Member, TableAccess, TableSummary } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { InstalledGame } from '../games';
import { api, errorText } from '../lib/api';
import { me, toast } from '../lib/store';
import { Icon, Toggle } from './common';

/**
 * Create a table (`table` null) or change one. Everything has a sensible default, so opening a table is
 * one tap; the stake level is the main choice and the rest folds away.
 */
export function TableEditor(props: {
  members: Member[];
  houseId: string;
  game: InstalledGame;
  table: TableSummary | null;
  suggestName: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = props.table;
  const { module, screen } = props.game;
  // the game's rules and the host's (bots …) are edited and saved together; reports from before carry no `bots`
  const defaults = { ...(module.rules.defaults as RulesShape), ...TABLE_RULE_DEFAULTS };
  const start = t ? { ...(t.next ?? t.rules), bots: botsAllowed(t.rules) } : defaults;
  const [name, setName] = useState(t?.name ?? props.suggestName);
  const self = me.value?.uid ?? '';
  const initialAccess: TableAccess = t?.access ?? { private: false, allow: [], deny: [] };
  // A fresh table summary can arrive while the editor is open. Never treat an older
  // snapshot as a local edit when saving an unrelated rule or name.
  const base = JSON.stringify(initialAccess);
  const [draft, setDraft] = useState<{ base: string; value: TableAccess } | null>(null);
  const access = draft?.value ?? initialAccess;
  const setAccess = (value: TableAccess) => setDraft({ base: draft?.base ?? base, value });
  const accessChanged = base !== JSON.stringify(access);
  const stale = accessChanged && draft?.base !== base;
  const participants: Pick<Member, 'uid' | 'name'>[] = props.members.filter(
    (m) => m.uid !== self || (access.private && !access.allow.includes(self)) || access.deny.includes(self),
  );
  if (!access.private) {
    for (const uid of access.deny)
      if (!participants.some((m) => m.uid === uid)) participants.push({ uid, name: `อดีตสมาชิก · ${uid.slice(-6)}` });
  }
  const toggle = (uid: string, on: boolean) => {
    const key = access.private ? 'allow' : 'deny';
    const next = {
      ...access,
      allow: access.allow.filter((u) => u !== uid),
      deny: access.deny.filter((u) => u !== uid),
    };
    if (on) next[key].push(uid);
    setAccess(next);
  };
  const [rules, setRules] = useState<RulesShape>(start);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const err = screen.rules.error?.(rules) ?? null;
  const rulesChanged = JSON.stringify(rules) !== JSON.stringify(start);
  const nameChanged = !t || name.trim() !== t.name;
  const set = (patch: Partial<RulesShape>) => setRules((r) => ({ ...r, ...patch }) as RulesShape);
  const Form = screen.rules.Form;

  const save = async (e: Event) => {
    e.preventDefault();
    if (err || stale || !name.trim()) return;
    setBusy(true);
    try {
      if (!t) {
        await api.addTable(props.houseId, module.id, name.trim(), rules, accessChanged ? access : undefined);
        toast(`เปิด${name.trim()}แล้ว`);
      } else {
        const r = await api.editTable(props.houseId, t.table, {
          ...(nameChanged ? { name: name.trim() } : {}),
          ...(rulesChanged ? { rules } : {}),
          ...(accessChanged ? { access } : {}),
        });
        toast(r.pending ? 'บันทึกแล้ว เริ่มใช้กติกาใหม่ตาหน้า' : 'บันทึกกติกาวงแล้ว');
      }
      props.onDone();
    } catch (e2) {
      toast(errorText(e2));
      setBusy(false);
    }
  };

  return (
    <form class="rform" onSubmit={save}>
      <label class="field">
        <span>ชื่อวง</span>
        <input
          value={name}
          maxLength={30}
          autoComplete="off"
          placeholder="เช่น วงเสื่อหน้าพัดลม"
          onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)}
        />
      </label>
      <details class="rmore">
        <summary>สิทธิ์เข้าวง · {access.private ? 'ส่วนตัว' : `เปิดในบ้าน · บล็อก ${access.deny.length} คน`}</summary>
        <div class="rtoggles">
          <Toggle
            label="วงส่วนตัว"
            checked={access.private}
            disabled={!!t?.live}
            onChange={(on) =>
              setAccess({
                ...access,
                private: on,
                allow: on ? [...new Set([...access.allow, self])] : [],
                deny: access.deny.filter((u) => u !== self),
              })
            }
          />
        </div>
        <p class="fine">
          {t?.live
            ? 'เปลี่ยนสิทธิ์เมื่อจบตานี้'
            : access.private
              ? access.allow.includes(self)
                ? 'เลือกคนที่เล่นและดูได้ คุณเข้าได้ด้วย'
                : 'คุณเป็นผู้จัดวง แต่ยังไม่ได้รับสิทธิ์เข้าวงนี้'
              : 'เลือกคนที่ไม่ให้เล่นหรือดูวงนี้'}
        </p>
        <div class="rtoggles" style={{ maxHeight: '170px', overflow: 'auto' }}>
          {participants.map((m) => (
            <Toggle
              key={m.uid}
              label={access.private ? m.name : `บล็อก ${m.name}`}
              checked={(access.private ? access.allow : access.deny).includes(m.uid)}
              disabled={!!t?.live}
              onChange={(on) => toggle(m.uid, on)}
            />
          ))}
        </div>
        <p class="fine">ทุกคนเห็นชื่อวง คนที่หมดสิทธิ์จะออกจากวงและได้ชิปคืน</p>
        {initialAccess.private && <p class="fine">เพิ่มคนหรือเปิดวงสาธารณะจะเริ่มกระดานใหม่ ซ่อนแชทและผลตาเดิม</p>}
      </details>
      {stale && (
        <p class="rnote" role="alert">
          สิทธิ์เข้าวงเปลี่ยน กรุณาตรวจอีกครั้ง
          <button type="button" class="btn sm" onClick={() => setDraft(null)}>
            ใช้สิทธิ์ล่าสุด
          </button>
        </p>
      )}
      <Form key={version} r={rules} set={set} />
      <div class="rtoggles">
        <Toggle label="ให้เติมบอทได้" checked={botsAllowed(rules)} onChange={(on) => set({ bots: on })} />
      </div>
      {!botsAllowed(rules) && (
        <p class="rnote">
          <Icon name="shield" /> เล่นกับคนเท่านั้น ไม่มีใครเติมบอทได้ · บอทเดิมเล่นต่อจนกว่าคนในวงให้ลุก
        </p>
      )}
      {t?.live && (
        <p class="rnote">
          <Icon name="cards" /> กำลังเล่นอยู่ บันทึกตอนนี้จะเริ่มใช้ตาหน้า
        </p>
      )}
      <footer class="rfoot">
        <button
          type="button"
          class="btn sm"
          disabled={JSON.stringify(rules) === JSON.stringify(defaults)}
          onClick={() => {
            setRules(defaults);
            setVersion((n) => n + 1);
          }}
        >
          ค่าเริ่มต้น
        </button>
        <span class="grow" />
        <button type="button" class="btn" onClick={props.onCancel}>
          ยกเลิก
        </button>
        <button
          type="submit"
          class="btn primary"
          disabled={busy || stale || !!err || !name.trim() || (!!t && !rulesChanged && !nameChanged && !accessChanged)}
        >
          {t ? 'บันทึก' : 'เปิดวง'}
        </button>
      </footer>
    </form>
  );
}
