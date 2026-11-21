import type { DummyRules, HouseRules } from '@tangwong/games';
import {
  DAILY_CHIPS,
  defaultTableName,
  type Role,
  START_CHIPS,
  TABLE_GAME_LABELS,
  TABLE_GAMES,
  TABLE_IDS,
  type TableGame,
  type TableSummary,
} from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { toast } from '../lib/store';
import {
  ACE_TEXT,
  changeText,
  DUMMY_DEFAULTS,
  dealerText,
  dummyLines,
  POK_DEFAULTS,
  pokError,
  pokLines,
  STAKES,
  stakeOf,
  tableLine,
} from '../lib/tables';
import { fmt } from '../lib/util';
import { ConfirmButton, Icon, Modal, Toggle } from './common';

/** Owners and moderators run the tables; members play at them. */
export const isStaff = (role: Role) => role !== 'member';

/** A round (or a Dummy hand) is being played right now. */
export const tableLive = (t: Pick<TableSummary, 'game' | 'phase'>) =>
  t.game === 'pokdeng' ? t.phase !== 'waiting' && t.phase !== 'settled' : t.phase === 'play';

const EMPTY: Record<TableGame, string> = {
  pokdeng: 'เสื่อหน้าพัดลม · ว่างทั้งวง เติมบอทได้',
  dummy: 'แคร่ไม้ไผ่ · 2–4 คน เติมบอทได้',
};

function statusText(t: TableSummary): string {
  if (tableLive(t)) return `กำลังเล่นตาที่ ${t.round}`;
  if (!t.round) return 'ยังไม่เริ่ม';
  if (t.game === 'dummy' && t.phase === 'matchover') return 'จบแมตช์';
  return `จบตาที่ ${t.round}`;
}

// ---------- the house list ----------
/** One table in the house list (side panel and the table picker). */
export function TableCard({ t, onEnter }: { t: TableSummary; onEnter: () => void }) {
  const label = TABLE_GAME_LABELS[t.game];
  return (
    <article class="wong px">
      <div class="wong-top">
        <b>{t.name}</b>
        <span class={`pill ${tableLive(t) ? 'live' : 'wait'}`}>{t.round ? `ตาที่ ${t.round}` : 'ยังไม่เริ่ม'}</span>
      </div>
      <p class="wong-rule">
        {!t.name.includes(label) && <span class="gtag-s">{label}</span>}
        {tableLine(t)}
        {t.next && <em> · กติกาใหม่ตาหน้า</em>}
      </p>
      <p>{t.players.length ? t.players.map((p) => p.name).join(', ') : EMPTY[t.game]}</p>
      <div class="wong-foot">
        <span class="seats">
          {t.players.length}/{t.seats}
        </span>
        <button type="button" class="btn sm primary" onClick={onEnter} aria-label={`เข้า${t.name}`}>
          เข้าวง
        </button>
      </div>
    </article>
  );
}

/** Walking up to the mat when the house runs more than one table of that game. */
export function TablePicker(props: {
  game: TableGame | null;
  tables: TableSummary[];
  onPick: (t: TableSummary) => void;
  onClose: () => void;
}) {
  const list = props.tables.filter((t) => t.game === props.game);
  return (
    <Modal
      open={props.game !== null && list.length > 0}
      onClose={props.onClose}
      icon="cards"
      title={`เลือกวง${props.game ? TABLE_GAME_LABELS[props.game] : ''}`}
      sub="บ้านนี้เปิดไว้หลายวง เลือกวงที่จะนั่ง"
      size="sm"
    >
      <div class="tpick">
        {list.map((t) => (
          <TableCard key={t.table} t={t} onEnter={() => props.onPick(t)} />
        ))}
      </div>
    </Modal>
  );
}

// ---------- form parts ----------
function Seg<T extends number | string>(p: {
  legend: string;
  hint?: string;
  value: T;
  options: readonly T[];
  label: (v: T) => string;
  onChange: (v: T) => void;
}) {
  const options = p.options.includes(p.value) ? p.options : [...p.options, p.value];
  return (
    <fieldset class="chipset rseg">
      <legend>
        {p.legend}
        {p.hint && <small> · {p.hint}</small>}
      </legend>
      {options.map((v) => (
        <button type="button" key={String(v)} aria-pressed={v === p.value} onClick={() => p.onChange(v)}>
          {p.label(v)}
        </button>
      ))}
    </fieldset>
  );
}

function Stepper(p: {
  label: string;
  hint?: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onChange: (v: number) => void;
}) {
  return (
    <div class="rrow">
      <span class="rlabel">
        {p.label}
        {p.hint && <small> · {p.hint}</small>}
      </span>
      <fieldset class="stepper" aria-label={p.label}>
        <button
          type="button"
          aria-label={`ลด${p.label}`}
          disabled={p.value <= p.min}
          onClick={() => p.onChange(p.value - 1)}
        >
          <Icon name="minus" />
        </button>
        <output aria-live="polite">
          {p.value} {p.unit}
        </output>
        <button
          type="button"
          aria-label={`เพิ่ม${p.label}`}
          disabled={p.value >= p.max}
          onClick={() => p.onChange(p.value + 1)}
        >
          <Icon name="plus" />
        </button>
      </fieldset>
    </div>
  );
}

function NumField(p: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label class="field">
      <span>{p.label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={p.min}
        max={p.max}
        value={Number.isFinite(p.value) ? p.value : ''}
        onInput={(e) => {
          const raw = (e.currentTarget as HTMLInputElement).value;
          p.onChange(raw === '' ? Number.NaN : Math.floor(Number(raw)));
        }}
      />
    </label>
  );
}

function Mult(p: { label: string; value: number; max: number; onChange: (v: number) => void }) {
  return (
    <label class="field">
      <span>{p.label}</span>
      <select
        value={String(p.value)}
        onChange={(e) => p.onChange(Number((e.currentTarget as HTMLSelectElement).value))}
      >
        {Array.from({ length: p.max }, (_, i) => i + 1).map((n) => (
          <option key={n} value={n}>
            ×{n}
          </option>
        ))}
      </select>
    </label>
  );
}

function PokForm({ r, set }: { r: HouseRules; set: (patch: Partial<HouseRules>) => void }) {
  const stake = stakeOf(r);
  const [custom, setCustom] = useState(stake === 'custom');
  const showNums = custom || stake === 'custom';
  const err = pokError(r);
  return (
    <>
      <fieldset class="rset">
        <legend>ระดับวง</legend>
        <div class="stakes">
          {STAKES.map((p) => (
            <button
              type="button"
              key={p.id}
              aria-pressed={!showNums && stake === p.id}
              onClick={() => {
                setCustom(false);
                set({ buyIn: p.buyIn, minBet: p.minBet, maxBet: p.maxBet });
              }}
            >
              <b>{p.label}</b>
              <small>{p.hint}</small>
              <span>
                ลง {fmt(p.minBet)}–{fmt(p.maxBet)}
              </span>
              <span>นั่ง {fmt(p.buyIn)}</span>
            </button>
          ))}
          <button type="button" aria-pressed={showNums} onClick={() => setCustom(true)}>
            <b>กำหนดเอง</b>
            <small>ใส่ตัวเลขเอง</small>
            {stake === 'custom' && !err ? (
              <>
                <span>
                  ลง {fmt(r.minBet)}–{fmt(r.maxBet)}
                </span>
                <span>นั่ง {fmt(r.buyIn)}</span>
              </>
            ) : (
              <span>ชิปที่นั่ง · ลงต่อตา</span>
            )}
          </button>
        </div>
        {showNums && (
          <div class="nums">
            <NumField label="ชิปที่ใช้นั่ง" value={r.buyIn} min={10} max={1_000_000} onChange={(n) => set({ buyIn: n })} />
            <NumField label="ลงต่ำสุดต่อตา" value={r.minBet} min={1} max={10_000} onChange={(n) => set({ minBet: n })} />
            <NumField label="ลงสูงสุดต่อตา" value={r.maxBet} min={1} max={100_000} onChange={(n) => set({ maxBet: n })} />
          </div>
        )}
        {err ? (
          <p class="rerr" role="alert">
            {err}
          </p>
        ) : (
          r.buyIn > START_CHIPS && (
            <p class="rwarn">
              สมาชิกใหม่มี {fmt(START_CHIPS)} ชิป และรับเงินเดือนได้วันละ {DAILY_CHIPS} ชิป คนที่มีไม่ถึง {fmt(r.buyIn)} จะยังนั่งวงนี้ไม่ได้
            </p>
          )
        )}
      </fieldset>
      <Stepper
        label="ที่นั่ง"
        hint="รวมเจ้ามือ"
        unit="ที่"
        value={r.maxSeats}
        min={2}
        max={9}
        onChange={(v) => set({ maxSeats: v })}
      />
      <Seg
        legend="เวลาคิดต่อตา"
        value={r.turnSeconds}
        options={[8, 12, 20, 30]}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
      <Seg
        legend="เปลี่ยนเจ้ามือ"
        value={r.rotateDealerEvery}
        options={[1, 3, 5, 10, 0]}
        label={dealerText}
        onChange={(v) => set({ rotateDealerEvery: v })}
      />
      <div class="rtoggles">
        <Toggle label="เจ้ามือจับสองใบ / สามใบได้" checked={r.dealerCatch} onChange={(v) => set({ dealerCatch: v })} />
        <Toggle label="ให้ตัดไพ่ก่อนแจก" checked={r.cut} onChange={(v) => set({ cut: v })} />
      </div>
      <details class="rmore">
        <summary>อัตราจ่ายและกติกาละเอียด</summary>
        <div class="rgrid">
          <Mult label="สองเด้ง" value={r.dengTwo} max={5} onChange={(v) => set({ dengTwo: v })} />
          <Mult label="สามเด้ง" value={r.dengThree} max={5} onChange={(v) => set({ dengThree: v })} />
          <Mult label="ตอง" value={r.tong} max={10} onChange={(v) => set({ tong: v })} />
          <Mult label="สเตรทฟลัช" value={r.straightFlush} max={10} onChange={(v) => set({ straightFlush: v })} />
          <Mult label="เรียง" value={r.straight} max={10} onChange={(v) => set({ straight: v })} />
          <Mult label="สามเหลือง" value={r.sian} max={10} onChange={(v) => set({ sian: v })} />
        </div>
        <Seg
          legend="นับเรียงที่มี A"
          value={r.aceStraight}
          options={['both', 'high', 'low'] as const}
          label={(v) => ACE_TEXT[v]}
          onChange={(v) => set({ aceStraight: v })}
        />
        {r.cut && (
          <>
            <Seg
              legend="คนตัดไพ่ขอสับใหม่ได้"
              value={r.reshufflePerRound}
              options={[0, 1, 2, 3]}
              label={(v) => (v === 0 ? 'ไม่ได้' : `${v} ครั้ง`)}
              onChange={(v) => set({ reshufflePerRound: v })}
            />
            <Seg
              legend="เวลาตัดไพ่"
              value={r.cutSeconds}
              options={[10, 15, 30]}
              label={(v) => `${v} วิ`}
              onChange={(v) => set({ cutSeconds: v })}
            />
          </>
        )}
      </details>
    </>
  );
}

function DummyForm({ r, set }: { r: DummyRules; set: (patch: Partial<DummyRules>) => void }) {
  const points = (v: number) => (v === 0 ? 'ไม่มี' : `${v}`);
  return (
    <>
      <Stepper label="ที่นั่ง" unit="ที่" value={r.maxSeats} min={2} max={4} onChange={(v) => set({ maxSeats: v })} />
      <Seg
        legend="เล่นถึง"
        hint="ใครถึงก่อนชนะแมตช์"
        value={r.target}
        options={[300, 500, 1000, 2000]}
        label={(v) => `${fmt(v)} แต้ม`}
        onChange={(v) => set({ target: v })}
      />
      <Seg
        legend="เวลาคิดต่อตา"
        value={r.turnSeconds}
        options={[30, 45, 60, 90]}
        label={(v) => `${v} วิ`}
        onChange={(v) => set({ turnSeconds: v })}
      />
      <div class="rtoggles">
        <Toggle label="ลงไพ่ก่อนเกิดได้" checked={r.meldBeforeBorn} onChange={(v) => set({ meldBeforeBorn: v })} />
      </div>
      <details class="rmore">
        <summary>โบนัสและค่าปรับ (แต้ม)</summary>
        <Seg
          legend="โบนัสน็อค"
          value={r.knockBonus}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ knockBonus: v })}
        />
        <Seg
          legend="โบนัสหัว"
          value={r.headBonus}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ headBonus: v })}
        />
        <Seg
          legend="ค่าปรับ"
          hint="ทิ้งให้คนอื่นเก็บน็อค ฯลฯ"
          value={r.penalty}
          options={[0, 25, 50, 100]}
          label={points}
          onChange={(v) => set({ penalty: v })}
        />
      </details>
    </>
  );
}

// ---------- editor ----------
/**
 * Create a table (`table` null) or change one. Everything has a sensible default, so opening a table is
 * one tap; the stake level is the main choice and the rest folds away.
 */
export function TableEditor(props: {
  houseId: string;
  game: TableGame;
  table: TableSummary | null;
  suggestName: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const t = props.table;
  const defaults = props.game === 'pokdeng' ? POK_DEFAULTS : DUMMY_DEFAULTS;
  const start = t ? (t.next ?? t.rules) : defaults;
  const [name, setName] = useState(t?.name ?? props.suggestName);
  const [rules, setRules] = useState<HouseRules | DummyRules>(start);
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const err = props.game === 'pokdeng' ? pokError(rules as HouseRules) : null;
  const rulesChanged = JSON.stringify(rules) !== JSON.stringify(start);
  const nameChanged = !t || name.trim() !== t.name;
  const set = (patch: object) => setRules((r) => ({ ...r, ...patch }) as HouseRules | DummyRules);

  const save = async (e: Event) => {
    e.preventDefault();
    if (err || !name.trim()) return;
    setBusy(true);
    try {
      if (!t) {
        await api.addTable(props.houseId, props.game, name.trim(), rules);
        toast(`เปิด${name.trim()}แล้ว ทุกคนในบ้านเห็นวงนี้แล้ว`);
      } else {
        const r = await api.editTable(props.houseId, t.table, {
          ...(nameChanged ? { name: name.trim() } : {}),
          ...(rulesChanged ? { rules } : {}),
        });
        toast(r.pending ? 'บันทึกแล้ว วงนี้กำลังเล่นอยู่ กติกาใหม่จะเริ่มตาหน้า' : 'บันทึกกติกาวงแล้ว');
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
      {props.game === 'pokdeng' ? (
        <PokForm key={version} r={rules as HouseRules} set={set} />
      ) : (
        <DummyForm key={version} r={rules as DummyRules} set={set} />
      )}
      {t && tableLive(t) && (
        <p class="rnote">
          <Icon name="cards" /> วงนี้กำลังเล่นอยู่ บันทึกได้เลย กติกาใหม่จะเริ่มใช้ตาหน้า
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
          disabled={busy || !!err || !name.trim() || (!!t && !rulesChanged && !nameChanged)}
        >
          {t ? 'บันทึก' : 'เปิดวง'}
        </button>
      </footer>
    </form>
  );
}

/** Every rule of a table, read-only, for members (and a quick look before playing). */
export function RulesSheet({ t }: { t: TableSummary }) {
  const lines = t.game === 'pokdeng' ? pokLines(t.rules) : dummyLines(t.rules);
  const next = t.next ? (t.game === 'pokdeng' ? pokLines(t.next) : dummyLines(t.next)) : null;
  return (
    <div class="rsheet">
      {next && (
        <p class="rnote">
          <Icon name="cards" /> ตาหน้าจะเปลี่ยนเป็น {changeText(lines, next, 8)}
        </p>
      )}
      <dl>
        {lines.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p class="fine">เจ้าของบ้านหรือผู้ช่วยดูแลเป็นคนตั้งกติกาวง · ชิปไม่มีมูลค่าเป็นเงิน</p>
    </div>
  );
}

/** The rules button inside a table: moderators edit, everyone else reads. */
export function TableRulesModal(props: {
  open: boolean;
  onClose: () => void;
  houseId: string;
  table: TableSummary | null;
  role: Role;
}) {
  const t = props.table;
  if (!t) return null;
  const staff = isStaff(props.role);
  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="gear"
      title={staff ? 'ตั้งค่าวง' : 'กติกาวงนี้'}
      sub={staff ? `${t.name} · ทุกคนในวงเห็นการเปลี่ยนทันที` : t.name}
      size="sm"
    >
      {staff ? (
        <TableEditor
          houseId={props.houseId}
          game={t.game}
          table={t}
          suggestName={t.name}
          onDone={props.onClose}
          onCancel={props.onClose}
        />
      ) : (
        <RulesSheet t={t} />
      )}
    </Modal>
  );
}

/** จัดวงในบ้าน: the owner's (and moderators') list of tables with add, edit and close. */
export function TablesModal(props: { open: boolean; onClose: () => void; houseId: string; tables: TableSummary[] }) {
  const [editing, setEditing] = useState<{ game: TableGame; table: string | null } | null>(null);
  useEffect(() => {
    if (!props.open) setEditing(null);
  }, [props.open]);
  const current = editing?.table ? (props.tables.find((t) => t.table === editing.table) ?? null) : null;
  const freeId = (game: TableGame) => TABLE_IDS[game].find((id) => !props.tables.some((t) => t.table === id));
  const close = (t: TableSummary) =>
    void api
      .removeTable(props.houseId, t.table)
      .then(() => toast(`ปิด${t.name}แล้ว${t.game === 'pokdeng' && t.players.length ? ' ชิปคืนเข้ากระเป๋าทุกคน' : ''}`))
      .catch((e) => toast(errorText(e)));

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="gear"
      title={editing ? (current ? `แก้${current.name}` : `เปิดวง${TABLE_GAME_LABELS[editing.game]}ใหม่`) : 'จัดวงในบ้าน'}
      sub={editing ? 'เลือกแล้วกดบันทึก ทุกคนในบ้านเห็นทันที' : 'เพิ่มวง ตั้งชื่อ และกำหนดเดิมพันของแต่ละวง'}
      size="sm"
    >
      {editing ? (
        <TableEditor
          key={editing.table ?? `new-${editing.game}`}
          houseId={props.houseId}
          game={editing.game}
          table={current}
          suggestName={defaultTableName(freeId(editing.game) ?? TABLE_IDS[editing.game][0]!)}
          onDone={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div class="tman">
          {TABLE_GAMES.map((game) => {
            const list = props.tables.filter((t) => t.game === game);
            const max = TABLE_IDS[game].length;
            const label = TABLE_GAME_LABELS[game];
            return (
              <section key={game} class="tgroup" aria-label={`วง${label}`}>
                <header>
                  <h3>
                    {label}
                    <small>
                      {list.length}/{max} วง
                    </small>
                  </h3>
                  <button
                    type="button"
                    class="btn sm"
                    disabled={list.length >= max}
                    title={list.length >= max ? `เปิดวง${label}ได้สูงสุด ${max} วง` : ''}
                    onClick={() => setEditing({ game, table: null })}
                  >
                    <Icon name="plus" />
                    เพิ่มวง{label}
                  </button>
                </header>
                {list.length === 0 ? (
                  <p class="fine">ยังไม่มีวง{label}</p>
                ) : (
                  <ul class="tlist">
                    {list.map((t) => (
                      <li key={t.table}>
                        <div class="tinfo">
                          <b>{t.name}</b>
                          <span>{tableLine(t)}</span>
                          <span>
                            {t.players.length}/{t.seats} คน · {statusText(t)}
                            {t.next && ' · กติกาใหม่รอตาหน้า'}
                          </span>
                        </div>
                        <div class="tact">
                          <button
                            type="button"
                            class="btn sm"
                            aria-label={`แก้กติกา ${t.name}`}
                            onClick={() => setEditing({ game, table: t.table })}
                          >
                            แก้กติกา
                          </button>
                          {props.tables.length > 1 && (
                            <ConfirmButton
                              class="btn sm stop"
                              label="ปิดวง"
                              confirm={t.players.some((p) => !p.bot) ? 'ยืนยัน (คืนชิป)' : 'ยืนยันปิด'}
                              onConfirm={() => close(t)}
                            />
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          <p class="fine">
            <Icon name="shield" /> แก้กติการะหว่างเล่น จะเริ่มใช้ตาหน้า · ปิดวงได้ตอนไม่มีใครเล่นอยู่ ชิปของคนที่นั่งอยู่คืนเข้ากระเป๋าทั้งหมด ·
            ชิปไม่มีมูลค่าเป็นเงิน
          </p>
        </div>
      )}
    </Modal>
  );
}
