import { botsAllowed, defaultTableName, type RulesShape, TABLE_RULE_DEFAULTS, tableIdsOf } from '@tangwong/games';
import type { TableSummary } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { INSTALLED, type InstalledGame, installed } from '../games';
import { api, errorText } from '../lib/api';
import { toast } from '../lib/store';
import { changeText } from '../lib/tables';
import { ConfirmButton, Icon, Modal, Toggle } from './common';

/** Owners and moderators run the tables; members play at them. */

function statusText(t: TableSummary): string {
  if (t.live) return `กำลังเล่นตาที่ ${t.round}`;
  if (!t.round) return 'ยังไม่เริ่ม';
  if (t.phase === 'matchover') return 'จบแมตช์';
  return `จบตาที่ ${t.round}`;
}

/** The short rules line under a table's name. */
export const tableLine = (t: TableSummary): string => {
  const line = installed(t.game)?.screen.rules.summary(t.rules) ?? '';
  return botsAllowed(t.rules) ? line : `${line} · ปิดเติมบอท`;
};

/** The host's rules (every game has them) as [label, value], after the game's own in the read-only sheet. */
const tableRuleLines = (r: RulesShape): [string, string][] => [
  ['เติมบอท', botsAllowed(r) ? 'ได้' : 'ไม่ได้ · เล่นกับคนเท่านั้น'],
];

// ---------- the house list ----------
/** One table in the house list (side panel and the table picker). */
/** One table. `room` (the side list) says where it is, after who sits there. */
export function TableCard({ t, room, onEnter }: { t: TableSummary; room?: string; onEnter: () => void }) {
  const game = installed(t.game);
  const label = game?.module.name ?? t.game;
  return (
    <article class="wong px">
      <div class="wong-top">
        <b>{t.name}</b>
        <span class={`pill ${t.live ? 'live' : 'wait'}`}>{t.round ? `ตาที่ ${t.round}` : 'ยังไม่เริ่ม'}</span>
      </div>
      <p class="wong-rule">
        {!t.name.includes(label) && <span class="gtag-s">{label}</span>}
        {tableLine(t)}
        {t.next && <em> · กติกาใหม่ตาหน้า</em>}
      </p>
      <p>
        {t.players.length ? t.players.map((p) => p.name).join(', ') : game?.screen.emptyText}
        {room && ` · ${room}`}
      </p>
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
  game: string | null;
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
      title={`เลือกวง${props.game ? (installed(props.game)?.module.name ?? '') : ''}`}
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

// ---------- editor ----------
/**
 * Create a table (`table` null) or change one. Everything has a sensible default, so opening a table is
 * one tap; the stake level is the main choice and the rest folds away.
 */
export function TableEditor(props: {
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
    if (err || !name.trim()) return;
    setBusy(true);
    try {
      if (!t) {
        await api.addTable(props.houseId, module.id, name.trim(), rules);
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
      <Form key={version} r={rules} set={set} />
      <div class="rtoggles">
        <Toggle label="ให้เติมบอทได้" checked={botsAllowed(rules)} onChange={(on) => set({ bots: on })} />
      </div>
      {!botsAllowed(rules) && (
        <p class="rnote">
          <Icon name="shield" /> เล่นกับคนเท่านั้น ไม่มีใครเติมบอทได้ · บอทที่นั่งอยู่แล้วเล่นต่อ จนกว่าคนในวงให้ลุก
        </p>
      )}
      {t?.live && (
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
  const game = installed(t.game)?.screen.rules.lines ?? (() => []);
  // the host's rules never wait for a round: both sides show the ones in force
  const lines = (r: RulesShape) => [...game(r), ...tableRuleLines(t.rules)];
  const now = lines(t.rules);
  const next = t.next ? lines(t.next) : null;
  return (
    <div class="rsheet">
      {next && (
        <p class="rnote">
          <Icon name="cards" /> ตาหน้าจะเปลี่ยนเป็น {changeText(now, next, 8)}
        </p>
      )}
      <dl>
        {now.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
      <p class="fine">เจ้าของบ้านหรือผู้ที่ได้สิทธิ์จัดวงเกมเป็นคนตั้งกติกาวง · ชิปไม่มีมูลค่าเป็นเงิน</p>
    </div>
  );
}

/** The rules button inside a table: people with the tables permission edit, everyone else reads. */
export function TableRulesModal(props: {
  open: boolean;
  onClose: () => void;
  houseId: string;
  table: TableSummary | null;
  /** May this person change the table's rules (the tables permission)? */
  canEdit: boolean;
}) {
  const t = props.table;
  const game = t ? installed(t.game) : null;
  if (!t || !game) return null;
  const staff = props.canEdit;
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
          key={t.table}
          game={game}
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
  const [editing, setEditing] = useState<{ game: string; table: string | null } | null>(null);
  useEffect(() => {
    if (!props.open) setEditing(null);
  }, [props.open]);
  const current = editing?.table ? (props.tables.find((t) => t.table === editing.table) ?? null) : null;
  const editGame = editing ? installed(editing.game) : null;
  const freeId = (g: InstalledGame) => tableIdsOf(g.module).find((id) => !props.tables.some((t) => t.table === id));
  const close = (t: TableSummary) =>
    void api
      .removeTable(props.houseId, t.table)
      .then(() => {
        const chips = installed(t.game)?.module.economy === 'chips' && t.players.length > 0;
        toast(`ปิด${t.name}แล้ว${chips ? ' ชิปคืนเข้ากระเป๋าทุกคน' : ''}`);
      })
      .catch((e) => toast(errorText(e)));

  return (
    <Modal
      open={props.open}
      onClose={props.onClose}
      icon="gear"
      title={editing ? (current ? `แก้${current.name}` : `เปิดวง${editGame?.module.name ?? ''}ใหม่`) : 'จัดวงในบ้าน'}
      sub={editing ? 'เลือกแล้วกดบันทึก ทุกคนในบ้านเห็นทันที' : 'เพิ่มวง ตั้งชื่อ และกำหนดเดิมพันของแต่ละวง'}
      size="sm"
    >
      {editing && editGame ? (
        <TableEditor
          key={editing.table ?? `new-${editing.game}`}
          houseId={props.houseId}
          game={editGame}
          table={current}
          suggestName={defaultTableName(freeId(editGame) ?? tableIdsOf(editGame.module)[0]!)}
          onDone={() => setEditing(null)}
          onCancel={() => setEditing(null)}
        />
      ) : (
        <div class="tman">
          {INSTALLED.map((g) => {
            const game = g.module.id;
            const list = props.tables.filter((t) => t.game === game);
            const max = g.module.maxTables;
            const label = g.module.name;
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
