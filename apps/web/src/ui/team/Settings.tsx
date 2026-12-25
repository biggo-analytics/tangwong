import type { Member } from '@tangwong/protocol';
import {
  automationSource,
  EXTRA_FEATURES,
  TEAM_FEATURES,
  type TeamFeature,
  type TeamProvider,
  teamLabels,
} from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { Connections } from './Connections';
import { type Panel, person, when } from './shared';

export const channels = ['trello', 'github', 'slack', 'line'] as const;
export const features: [string, readonly TeamFeature[]][] = [
  ['งานประจำวัน', ['work', 'dashboard', 'meeting', 'morning', 'evening', 'help', 'room']],
  ['วางแผนและวิเคราะห์', ['manager', 'search', 'workload', 'timesheet', 'executive']],
  ['เครื่องมือภายนอก', [...channels, 'automation']],
  [
    'งานในองค์กร',
    EXTRA_FEATURES.flatMap((feature): TeamFeature[] =>
      feature === 'calendar' ? [feature, 'availability'] : [feature],
    ),
  ],
];
export const requiresWork: TeamFeature[] = [
  'meeting',
  'morning',
  'evening',
  'help',
  'manager',
  'workload',
  'timesheet',
  'executive',
];
const auditLabels: Record<string, string> = {
  automation: 'เปลี่ยนกฎอัตโนมัติ',
  resource: 'ปรับกำลังทีม เวลา หรือต้นทุน',
  configure: 'ตั้งค่าห้อง',
  access: 'จัดการสิทธิ์',
  identity: 'แก้ชื่อบัญชี',
  create: 'เพิ่มงาน',
  attach: 'เชื่อมต้นทาง',
  plan: 'ยืนยันแผน',
  report: 'รายงานผล',
  help: 'จัดการคำขอช่วย',
  assist: 'เปลี่ยนผู้ช่วย',
  assign: 'มอบหมาย',
  delete: 'ลบงาน',
  link: 'เพิ่มลิงก์',
  unlink: 'นำลิงก์ออก',
  provider: 'เรียกเครื่องมือ',
  extra: 'แก้รายการ',
  inbox: 'คัดกรองงานจาก Slack',
  githubSync: 'ดึงข้อมูล GitHub',
  githubCreate: 'สร้าง Issue',
  githubCommit: 'ดูไฟล์ของ commit',
  trelloSync: 'ดึงข้อมูล Trello',
  trelloMove: 'ย้ายการ์ด',
  trelloEdit: 'แก้การ์ด',
  trelloArchive: 'เก็บการ์ดถาวร',
  trelloCheck: 'แก้เช็กลิสต์',
  trelloCreate: 'สร้างการ์ด',
  slackSend: 'ส่งสรุปไป Slack',
  lineAlert: 'แจ้งเหตุผ่าน LINE',
  connectGithub: 'เชื่อม GitHub',
  connectTrello: 'เชื่อม Trello',
  disconnectGithub: 'ตัดการเชื่อม GitHub',
  disconnectTrello: 'ตัดการเชื่อม Trello',
  dropGithub: 'การเชื่อม GitHub ถูกยกเลิกตามผู้เชื่อม',
  dropTrello: 'การเชื่อม Trello ถูกยกเลิกตามผู้เชื่อม',
};

function Features({ view, send }: Panel) {
  const { plan } = view;
  const configured = plan?.configured ?? view.enabled;
  const [enabled, set] = useState(configured);
  const [name, rename] = useState(view.name);
  const available = (f: TeamFeature) => !plan || (!plan.full && plan.features.includes(f));
  const daily = features[0]![1].filter(available);
  const paused = enabled.filter((f) => !available(f)).length;
  const disabling = (f: TeamFeature) => configured.includes(f) && !enabled.includes(f);
  const clearsSlots = disabling('availability');
  const clearsSlack =
    (disabling('work') || disabling('slack')) && configured.includes('slack') && configured.includes('work');
  const removed = (['trello', 'github'] as const)
    .filter(
      (p) => disabling(p) && (!view.automation || view.automation.rules.some((r) => automationSource(r.event) === p)),
    )
    .map((p) => (p === 'trello' ? 'Trello' : 'GitHub'))
    .join(' และ ');
  const revoke =
    (disabling('automation') || disabling('slack')) &&
    (view.automation?.rules.some((r) => r.slack) ?? configured.includes('automation'));
  function toggle(f: TeamFeature, on: boolean) {
    if (on) set([...new Set([...enabled, ...(requiresWork.includes(f) ? ['work' as const] : []), f])]);
    else set(enabled.filter((item) => item !== f && (f !== 'work' || !requiresWork.includes(item))));
  }
  return (
    <form
      class="th-stack"
      onSubmit={(e) => {
        e.preventDefault();
        void send({ kind: 'configure', name: name.trim(), enabled });
      }}
    >
      <label class="th-field">
        ชื่อโครงการ
        <input value={name} required maxLength={60} onInput={(e) => rename(e.currentTarget.value)} />
      </label>
      <div class="th-card th-tint">
        {plan && (
          <>
            <div class="th-bar">
              <b>ห้องโครงการในบ้าน</b>
              <span class="th-badge" data-state={plan.full ? 'blocked' : undefined}>
                ตั้งค่าไว้ {plan.active} ห้อง · ใช้ได้ {plan.rooms} ห้อง
              </span>
            </div>
            {plan.full ? (
              <p role="alert">ใช้ห้องโครงการครบแล้ว หากต้องการใช้ห้องนี้ ให้ปิดเครื่องมือทั้งหมดในห้องอื่นหรือเปลี่ยนแพ็กเกจของบ้าน</p>
            ) : (
              <small>นับเฉพาะห้องที่เปิดอย่างน้อยหนึ่งเครื่องมือ เจ้าของบ้านเปลี่ยนแพ็กเกจเพื่อเพิ่มสิทธิ์ได้</small>
            )}
            {!!paused && <p>พักไว้ {paused} เครื่องมือ เก็บการตั้งค่าไว้ให้และจะกลับมาใช้ได้เมื่อมีสิทธิ์อีกครั้ง</p>}
          </>
        )}
        <div class="th-bar">
          <b role="status">
            เลือก {enabled.length - paused} จาก {plan?.features.length ?? TEAM_FEATURES.length} เครื่องมือ
          </b>
          <div class="th-row">
            <button
              type="button"
              class="th-btn"
              disabled={!daily.length}
              onClick={() => set([...new Set([...enabled, ...daily])])}
            >
              เลือกชุดงานประจำวัน
            </button>
            <button type="button" class="th-btn" disabled={!enabled.length} onClick={() => set([])}>
              ปิดทุกเครื่องมือ
            </button>
          </div>
        </div>
        <small>เลือกเฉพาะที่ทีมใช้ เครื่องมือที่ต้องใช้บอร์ดจะเปิดงานของฉันด้วย ตรวจรายการแล้วกดบันทึกด้านล่าง</small>
      </div>
      <div class="th-grid">
        {features.map(([title, items]) => (
          <div class="th-card th-switches" key={title}>
            <div class="th-bar">
              <h3>{title}</h3>
              <span class="th-badge">
                {items.filter((item) => enabled.includes(item)).length}/{items.length}
              </span>
            </div>
            {items.map((f) => {
              const provider = channels.find((p) => p === f);
              const locked = !available(f);
              return (
                <label class="th-row" key={f}>
                  <input
                    type="checkbox"
                    disabled={locked && !configured.includes(f)}
                    checked={enabled.includes(f)}
                    onChange={(e) => toggle(f, e.currentTarget.checked)}
                  />
                  <span>
                    {teamLabels[f]}
                    {locked ? (
                      <small> · {enabled.includes(f) ? 'พักไว้' : plan?.full ? 'ห้องเต็ม' : 'นอกแพ็กเกจ'}</small>
                    ) : (
                      provider && (
                        <>
                          <br />
                          <small>{availability(view, provider)}</small>
                        </>
                      )
                    )}
                  </span>
                </label>
              );
            })}
          </div>
        ))}
      </div>
      <small>เฉพาะผู้ดูแลเห็นการรับสมัครและดีล สมาชิกเห็นการเช็กอิน ลา และล่วงเวลาของตนเอง ผู้ดูแลเห็นรายการของทุกคน</small>
      {enabled.includes('timesheet') && (
        <small>สมาชิกเห็นเวลาของตัวเอง ผู้ดูแลทุกคนเห็นเวลา ต้นทุน และอัตราของทีม ต้องมีผู้ดูแลอีกคนเพื่ออนุมัติเวลาของผู้ดูแล</small>
      )}
      {enabled.includes('search') && (
        <small>การค้นหาใช้ข้อมูลที่เห็นในห้องนี้และเก็บปัญหาพร้อมผลงานเมื่องานพ้นสถานะติดปัญหา สูงสุด 3 คู่ต่องาน</small>
      )}
      {enabled.includes('automation') && (
        <small>ผู้ดูแลเท่านั้นที่เห็นกฎและร่าง การเปิดฟีเจอร์นี้ยังไม่ส่งข้อความ ต้องยืนยันช่อง Slack แยกทีละกฎ</small>
      )}
      {clearsSlots && <p role="alert">เมื่อปิดการหาเวลาว่าง ระบบจะลบเวลาว่างที่แชร์ไว้ในห้องนี้</p>}
      {clearsSlack && <p role="alert">เมื่อปิด Slack หรืองานของฉัน ระบบจะลบลิงก์ Slack ที่รอคัดกรอง</p>}
      {removed && <p role="alert">เมื่อปิด {removed} ระบบจะลบกฎ ร่าง และประวัติของต้นทางที่ปิด หากมีอยู่ในห้องนี้</p>}
      {revoke && (
        <p role="alert">
          เมื่อปิด Slack หรือกฎอัตโนมัติ ระบบจะยกเลิกการส่งอัตโนมัติทุกกฎ หากเปิดอีกครั้งต้องยืนยันช่องใหม่ ร่างของต้นทางที่ยังเปิดอยู่จะเก็บไว้
        </p>
      )}
      {(clearsSlots || clearsSlack || removed || revoke) && (
        <label class="th-row">
          <input type="checkbox" key={`${clearsSlots}-${clearsSlack}-${removed}-${revoke}-${view.revision}`} required />
          ยืนยันการเปลี่ยนแปลงตามคำเตือนข้างต้น
        </label>
      )}
      {(disabling('trello') || disabling('github')) && <small>เมื่อเปิดเครื่องมืออีกครั้ง ให้ดึงข้อมูลจากต้นทางใหม่</small>}
      <div class="th-row">
        <button class="th-btn th-primary" type="submit" disabled={!name.trim()}>
          บันทึกการตั้งค่า
        </button>
        <small>การเลือกมีผลเมื่อบันทึก</small>
      </div>
    </form>
  );
}

export function availability(view: Panel['view'], p: TeamProvider) {
  return !view.providers.includes(p) ? 'ยังไม่ได้เชื่อมต่อ' : view.writable.includes(p) ? 'พร้อมให้ผู้ดูแลส่งข้อมูล' : 'อ่านอย่างเดียว';
}

function Access({ view, send, uid, members }: Panel & { members: Member[] }) {
  const [who, set] = useState('');
  const choices = members.filter((m) => !view.people.some((p) => p.uid === m.uid));
  return (
    <section class="th-stack">
      <h3>สิทธิ์ในห้องนี้ · {view.people.length} คน</h3>
      <p class="th-muted">การเข้าห้องประชุมไม่ได้ให้สิทธิ์ดูงานโดยอัตโนมัติ ผู้ดูแลจัดการสมาชิกและส่งข้อมูลออกได้ เจ้าของบ้านเป็นผู้แต่งตั้งผู้ดูแล</p>
      {view.people.length > 1 && (
        <small>
          ก่อนนำสมาชิกออก ให้มอบหมายงานค้างให้คนอื่น การนำออกจะลบรายการเช็กอิน ลา ล่วงเวลา เวลาว่างที่แชร์
          และบันทึกเวลาทั้งหมดของสมาชิกในห้องนี้ รวมถึงเวลาที่อนุมัติแล้ว ทำให้ยอดต้นทุนเปลี่ยนไป{' '}
          การนำผู้ดูแลออกหรือลดสิทธิ์จะลบกฎและประวัติที่คนนั้นสร้าง พร้อมยกเลิกการส่งอัตโนมัติที่คนนั้นอนุมัติ
        </small>
      )}
      {!!choices.length && (
        <div class="th-row">
          <select aria-label="เลือกสมาชิกในบ้าน" value={who} onChange={(e) => set(e.currentTarget.value)}>
            <option value="">เลือกสมาชิกในบ้าน</option>
            {choices.map((m) => (
              <option key={m.uid} value={m.uid}>
                {m.name}
                {members.some((p) => p.uid !== m.uid && p.name === m.name) ? ` · ${m.uid.slice(-5)}` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            class="th-btn th-primary"
            disabled={!choices.some((m) => m.uid === who)}
            onClick={async () => {
              if (await send({ kind: 'access', uid: who, role: 'member' })) set('');
            }}
          >
            เพิ่มสมาชิกเข้าทีม
          </button>
        </div>
      )}
      {view.people.map((p) => {
        const owner = members.some((m) => m.uid === p.uid && m.role === 'owner') || (view.owner && p.uid === uid);
        return (
          <div class="th-card" key={p.uid}>
            <div class="th-bar">
              <div class="th-row">
                <b>
                  {p.name}
                  {p.uid === uid && ' (คุณ)'}
                </b>
                <span class="th-badge">{owner ? 'เจ้าของบ้าน' : p.admin ? 'ผู้ดูแล' : 'สมาชิก'}</span>
                {view.people.some((q) => q.uid !== p.uid && q.name === p.name) && <small>{p.uid.slice(-5)}</small>}
              </div>
              {p.uid !== uid && !owner && (view.owner || !p.admin) && (
                <div class="th-row">
                  {view.owner && (
                    <ConfirmButton
                      class="th-btn"
                      label={p.admin ? 'เปลี่ยนเป็นสมาชิก' : 'แต่งตั้งผู้ดูแล'}
                      confirm={`ยืนยันเปลี่ยนสิทธิ์ของ ${p.name}`}
                      onConfirm={() => void send({ kind: 'access', uid: p.uid, role: p.admin ? 'member' : 'admin' })}
                    />
                  )}
                  <ConfirmButton
                    class="th-btn th-danger"
                    label="นำออกจากทีม"
                    confirm={`ยืนยันนำ ${p.name} ออก`}
                    onConfirm={() => void send({ kind: 'access', uid: p.uid, role: 'remove' })}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}
    </section>
  );
}

export function Settings(props: Panel & { members: Member[]; house?: { id: string } }) {
  const { view } = props;
  return (
    <div class="th-stack">
      <Features key={JSON.stringify([view.name, view.enabled, view.plan])} {...props} />
      {props.house && <Connections view={view} house={props.house.id} />}
      <Access {...props} />
      {!!view.audit.length && (
        <details class="th-card">
          <summary>ประวัติการเปลี่ยนแปลง</summary>
          <div class="th-stack">
            {view.audit.map((e, i) => (
              <div class="th-bar" key={`${e.at}-${i}`}>
                <span>
                  {person(view, e.uid)} · {auditLabels[e.kind] ?? e.kind}
                </span>
                <small>{when(e.at)}</small>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
