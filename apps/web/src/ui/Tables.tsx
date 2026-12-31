import { botsAllowed, defaultTableName, type RulesShape, tableIdsOf } from '@tangwong/games';
import type { Member, TableSummary } from '@tangwong/protocol';
import { useEffect, useState } from 'preact/hooks';
import { INSTALLED, type InstalledGame, installed } from '../games';
import { api, errorText } from '../lib/api';
import { lazyOf } from '../lib/lazy';
import { toast } from '../lib/store';
import { changeText } from '../lib/tables';
import { ConfirmButton, Icon, Modal } from './common';

/** Only people with permission to run tables need the rule and access editor. */
const TableEditor = lazyOf(() => import('./TableEditor').then((m) => m.TableEditor));

function statusText(t: TableSummary): string {
  if (t.live) return `กำลังเล่นตาที่ ${t.round}`;
  if (!t.round) return 'ยังไม่เริ่ม';
  if (t.phase === 'matchover') return 'จบแมตช์';
  return `จบตาที่ ${t.round}`;
}

/** The short rules line under a table's name. */
export const tableLine = (t: TableSummary): string => {
  const line =
    (t.locked ? 'จำกัดสิทธิ์ · ' : t.private ? 'ส่วนตัว · ' : '') + (installed(t.game)?.screen.rules.summary(t.rules) ?? '');
  return botsAllowed(t.rules) ? line : `${line} · ปิดเติมบอท`;
};

/** The host's rules (every game has them) as [label, value], after the game's own in the read-only sheet. */
const tableRuleLines = (r: RulesShape): [string, string][] => [
  ['เติมบอท', botsAllowed(r) ? 'ได้' : 'ไม่ได้ · เล่นกับคนเท่านั้น'],
];

/** A compact table in the picker for one game. */
function TableCard({ t, onEnter }: { t: TableSummary; onEnter: () => void }) {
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
      <p>{t.players.length ? t.players.map((p) => p.name).join(', ') : game?.screen.emptyText}</p>
      <div class="wong-foot">
        <span class="seats">
          {t.players.length}/{t.seats}
        </span>
        <button type="button" disabled={t.locked} class="btn sm primary" onClick={onEnter} aria-label={`เข้า${t.name}`}>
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
      <p class="fine">เจ้าของบ้านหรือผู้มีสิทธิ์จัดวงเกมตั้งกติกาได้ · ชิปไม่มีมูลค่าเป็นเงิน</p>
    </div>
  );
}

/** The rules button inside a table: people with the tables permission edit, everyone else reads. */
export function TableRulesModal(props: {
  members: Member[];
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
          members={props.members}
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
export function TablesModal(props: {
  members: Member[];
  open: boolean;
  onClose: () => void;
  houseId: string;
  tables: TableSummary[];
}) {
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
      sub={editing ? 'เลือกแล้วกดบันทึก ทุกคนในบ้านเห็นทันที' : 'เพิ่มวง ตั้งชื่อ และกำหนดกติกาแต่ละวง'}
      size="sm"
    >
      {editing && editGame ? (
        <TableEditor
          members={props.members}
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
            <Icon name="shield" /> แก้กติการะหว่างเล่นมีผลตาหน้า · ปิดวงได้เมื่อไม่มีใครเล่น ระบบคืนชิปทั้งหมดให้คนที่นั่งอยู่ · ชิปไม่มีมูลค่าเป็นเงิน
          </p>
        </div>
      )}
    </Modal>
  );
}
