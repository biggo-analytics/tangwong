import { type AuditEntry, CO_OWNER_ROLE_ID, type Member, type RoleDef } from '@tangwong/protocol';
import { memo } from 'preact/compat';
import { useEffect, useState } from 'preact/hooks';
import { ApiError, api, errorText } from '../lib/api';
import { clock, day } from '../lib/util';

const labels: Record<AuditEntry['action'], string> = {
  'role.create': 'สร้างบทบาท',
  'role.update': 'แก้ไขบทบาท',
  'role.delete': 'ลบบทบาท',
  'role.grant': 'มอบบทบาท',
  'role.revoke': 'ถอนบทบาท',
  'role.clear': 'ล้างบทบาททั้งหมด',
  'member.kick': 'เชิญสมาชิกออก',
  'house.transfer': 'โอนบ้าน',
  'house.rename': 'เปลี่ยนชื่อบ้าน',
};

function actionLabel({ action, role }: AuditEntry) {
  if (role === CO_OWNER_ROLE_ID) {
    if (action === 'role.grant') return 'แต่งตั้งเจ้าของร่วม';
    if (action === 'role.revoke') return 'ถอดเจ้าของร่วม';
  }
  return Object.hasOwn(labels, action) ? labels[action] : action;
}

// Never render a partial or incompatible response as an empty history.
function valid(entry: AuditEntry) {
  return (
    entry &&
    Number.isSafeInteger(entry.id) &&
    Number.isSafeInteger(entry.at) &&
    Number.isFinite(new Date(entry.at).getTime()) &&
    typeof entry.action === 'string' &&
    typeof entry.actor === 'string' &&
    (entry.target === null || typeof entry.target === 'string') &&
    (entry.role === null || typeof entry.role === 'string')
  );
}

/** Mounted only while the current owner has this section expanded. No polling or persisted copy. */
export const SecurityLog = memo(function SecurityLog({
  houseId,
  members,
  roles,
}: {
  houseId: string;
  members: Member[];
  roles: RoleDef[];
}) {
  const [result, setResult] = useState<AuditEntry[] | string | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api
      .securityLog(houseId, signal)
      .then((rows) => {
        if (signal.aborted) return;
        if (!Array.isArray(rows) || !rows.every(valid)) throw new ApiError(200, 'invalid_response');
        setResult(rows);
      })
      .catch((error) => {
        if (!signal.aborted) setResult(errorText(error));
      });
    return () => controller.abort();
  }, [houseId, revision]);

  if (result === null) return <p role="status">กำลังโหลดประวัติ…</p>;
  const counts = new Map<string, number>();
  for (const m of members) counts.set(m.name, (counts.get(m.name) ?? 0) + 1);
  const names = new Map(members.map((m) => [m.uid, counts.get(m.name) === 1 ? m.name : `${m.name} · ${m.uid}`]));
  const titles = new Map(roles.map((r) => [r.id, r.name]));
  return (
    <>
      <p class="fine">ล่าสุดไม่เกิน 100 รายการใน 30 วัน ใช้ชื่อในปัจจุบัน หากไม่พบจะแสดงรหัสแทน เวลาไทย</p>
      {typeof result === 'string' ? (
        <p role="alert">{result}</p>
      ) : !result.length ? (
        <p role="status">ยังไม่มีประวัติการเปลี่ยนแปลง</p>
      ) : (
        // biome-ignore lint/a11y/noNoninteractiveTabindex: The independently scrolling log must be reachable with Page Up and Page Down.
        <ol class="members" tabIndex={0} aria-label="ประวัติความปลอดภัย">
          {result.map((row) => (
            <li key={row.id}>
              <div style={{ overflowWrap: 'anywhere' }}>
                <small>
                  {day(row.at)} · {clock(row.at)}
                </small>
                <p>
                  <bdi>{names.get(row.actor) ?? row.actor}</bdi> <strong>{actionLabel(row)}</strong>
                  {row.role && row.role !== CO_OWNER_ROLE_ID && (
                    <>
                      {' '}
                      · บทบาท <bdi>{titles.get(row.role) ?? row.role}</bdi>
                    </>
                  )}
                  {row.target && (
                    <>
                      {' '}
                      · สมาชิก <bdi>{names.get(row.target) ?? row.target}</bdi>
                    </>
                  )}
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
      <button
        type="button"
        class="btn sm"
        onClick={() => {
          setResult(null);
          setRevision(revision + 1);
        }}
      >
        {typeof result === 'string' ? 'ลองอีกครั้ง' : 'รีเฟรช'}
      </button>
    </>
  );
});
