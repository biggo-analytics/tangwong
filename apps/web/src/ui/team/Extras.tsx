import { dayKey } from '@tangwong/meeting';
import {
  adminExtra,
  canClaimSupport,
  canEditExtra,
  canVerifyRelease,
  type ExtraAction,
  type ExtraEntry,
  type ExtraFeature,
  extraLabels,
  extraStages,
  nextExtraStages,
  personalExtra,
  releaseApproval,
  releaseSteps,
  type TeamAction,
  type TeamView,
  teamReferences,
} from '@tangwong/protocol/team';
import { useMemo, useState } from 'preact/hooks';
import { useVisibleTick } from '../../lib/visible-tick';
import { ConfirmButton } from '../common';
import { ExtraEditor, SiteSettings } from './ExtraEditor';
import { calendarExport, downloadText, timestamp } from './extra-tools';
import { Intake } from './Intake';
import { External } from './shared';
import { type TaskNote, TaskNotePicker } from './TaskNote';

type Props = { view: TeamView; uid: string; feature: ExtraFeature; send: (action: TeamAction) => Promise<boolean> };
type EntryProps = Props & {
  item: ExtraEntry;
  submit: (action: ExtraAction) => Promise<boolean>;
  name: (uid: string) => string;
};
const description: Record<ExtraFeature, string> = {
  release: 'แนบหลักฐานทีละขั้น ผู้ดูแลอีกคนยืนยันก่อนขึ้นระบบ การบันทึกนี้ไม่สั่งติดตั้งซอฟต์แวร์',
  knowledge: 'ค้นหาจากหมวด หัวข้อ หรือเนื้อหา บันทึกเฉพาะข้อสรุปที่ทีมตรวจทานแล้ว',
  support: 'รับปัญหาหรือข้อเสนอแนะ กำหนดเวลาแก้ไข และบันทึกร่างคำตอบสำหรับผู้แจ้ง',
  calendar: 'ดูนัด กำหนดส่ง และแผนเนื้อหาที่ทีมเปิดใช้ เวลาทั้งหมดเป็นเวลาไทย',
  content: 'วางแผนตามเพจ ส่งให้ผู้ดูแลอีกคนตรวจ แล้วบันทึกผลหลังเผยแพร่จริง',
  leave: 'ส่งช่วงเวลาที่ต้องการลา เห็นเฉพาะคุณและผู้ดูแลโครงการ',
  overtime: 'ส่งช่วงเวลาทำงานเพิ่มไม่เกิน 24 ชั่วโมง เห็นเฉพาะคุณและผู้ดูแลโครงการ',
  crm: 'ผู้ดูแลติดตามดีลและดาวน์โหลดร่างใบเสนอราคา ใช้รหัสแทนข้อมูลลูกค้า',
  hiring: 'ผู้ดูแลติดตามขั้นตอนตามรหัสผู้สมัคร ห้ามบันทึกชื่อหรือข้อมูลติดต่อ',
  checkin: 'แจ้งเวลาเริ่มและเลิกงานตามเวลาไทยโดยสมัครใจ คุณและผู้ดูแลโครงการเท่านั้นที่เห็นรายการ',
};
const stateLabels = {
  leave: ['รออนุมัติ', 'อนุมัติแล้ว', 'ไม่อนุมัติ'],
  overtime: ['รออนุมัติ', 'อนุมัติแล้ว', 'ไม่อนุมัติ'],
  checkin: ['เริ่มงาน', 'เลิกงาน'],
  support: ['รอรับเรื่อง', 'กำลังแก้ไข', 'ปิดเรื่อง'],
  ...extraStages,
};
function label(e: ExtraEntry) {
  switch (e.feature) {
    case 'knowledge':
      return e.category;
    case 'calendar':
      return 'นัดหมาย';
    case 'release':
      return e.stage === releaseSteps.length ? 'ตรวจครบแล้ว' : `ผ่าน ${e.stage}/${releaseSteps.length} ขั้น`;
    default:
      return stateLabels[e.feature][e.stage];
  }
}

function Release({ item, view, uid, submit, name }: EntryProps) {
  const [url, setUrl] = useState('');
  const step = item.stage;
  const evidence = item.evidence ?? [];
  const github = view.enabled.includes('github') ? view.data.github : undefined;
  const sha = item.feature === 'release' ? item.sha : undefined;
  const pulls = github?.pulls.filter((p) => !sha || p.sha === sha) ?? [];
  const target = step === 4 ? /^(dev|development)$/i : step === releaseApproval + 1 ? /^(prod|production)$/i : null;
  const deployment =
    sha && target ? github?.deployments.find((d) => d.sha === sha && target.test(d.environment)) : undefined;
  return (
    <>
      {sha && <small>Commit · {sha}</small>}
      <progress
        aria-label="ความคืบหน้าการตรวจรุ่น"
        value={step}
        max={releaseSteps.length}
        style={{ width: '100%', accentColor: 'var(--accent)' }}
      />
      <details>
        <summary>ดูรายการตรวจและหลักฐาน</summary>
        <ol>
          {releaseSteps.map((text, i) => {
            const done = evidence[i];
            return (
              <li key={text}>
                {text}{' '}
                {done && (
                  <External url={done.url}>
                    หลักฐาน · {name(done.by)} · {timestamp(done.at)}
                  </External>
                )}
              </li>
            );
          })}
        </ol>
      </details>
      {releaseSteps[step] && <h4>ถัดไป · {releaseSteps[step]}</h4>}
      {step === releaseApproval && <p class="th-muted">ต้องให้ผู้ดูแลที่ไม่ได้สร้างรายการนี้อนุมัติ</p>}
      {canVerifyRelease(item, uid, view.admin) && (
        <form
          class="th-stack"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await submit({ kind: 'verify', id: item.id, step, evidence: url })) setUrl('');
          }}
        >
          {sha && github && (
            <>
              {view.stale.includes('github') && <p class="th-danger">ข้อมูล GitHub อาจไม่ใช่ข้อมูลล่าสุด โปรดดึงใหม่ก่อนตรวจ</p>}
              {step <= 3 && pulls.length > 0 && (
                <div class="th-card th-tint">
                  <b>PR ที่ตรงกับ Commit นี้</b>
                  {pulls.map((p) => (
                    <div key={p.number} class="th-row">
                      <External url={p.url}>#{p.number}</External>
                      <small>
                        {p.review} · ผลตรวจรวม {p.checks}
                      </small>
                      <button
                        type="button"
                        class="th-btn"
                        onClick={() => setUrl(step === 0 ? p.url : `${p.url}/checks`)}
                      >
                        ใช้ลิงก์{step === 0 ? ' PR' : 'ผลตรวจ'}
                      </button>
                    </div>
                  ))}
                  <small>ตรวจหลักฐานเฉพาะขั้นก่อนยืนยัน ผลรวมอาจไม่ครอบคลุมทุกรายการ</small>
                </div>
              )}
              {deployment && (
                <div class="th-card th-tint">
                  <b>
                    พบการติดตั้ง Commit เดียวกัน · {deployment.environment} · {deployment.state}
                  </b>
                  <External url={`https://github.com/${github.repo}/commit/${sha}`}>เปิด Commit เพื่อตรวจสอบ</External>
                  <small>ตรวจผลการติดตั้งจริงแล้วแนบลิงก์หลักฐานก่อนยืนยัน</small>
                </div>
              )}
            </>
          )}
          {!sha && !!pulls.length && (
            <label class="th-field">
              เลือกลิงก์จาก GitHub
              <select
                onChange={(e) => setUrl(e.currentTarget.value)}
                value={pulls.find((p) => p.url === url)?.url ?? ''}
              >
                <option value="">ระบุเอง</option>
                {pulls.map((p) => (
                  <option key={p.number} value={p.url}>
                    #{p.number} · {p.title} · {p.checks}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label class="th-field">
            ลิงก์หลักฐาน HTTPS
            <input
              required
              type="url"
              maxLength={320}
              placeholder="https://"
              value={url}
              onInput={(e) => setUrl(e.currentTarget.value)}
            />
          </label>
          <div>
            <button class="th-btn th-primary" type="submit">
              {step === releaseApproval ? 'อนุมัติขึ้น Production' : 'ยืนยันขั้นนี้'}
            </button>
          </div>
        </form>
      )}
    </>
  );
}

function Support({ item, submit, uid, view, send, name }: EntryProps) {
  const [reply, setReply] = useState('');
  if (item.feature !== 'support') return null;
  const destination = view.destinations?.github;
  const due = item.created + item.slaHours * 3600000;
  const late = (item.stage === 2 ? item.updated : Date.now()) > due;
  return (
    <>
      <div class="th-row">
        <span>
          {item.feedback ? 'ข้อเสนอแนะ' : 'ปัญหา'} · SLA {item.slaHours} ชม.
        </span>
        <span class={late ? 'th-danger' : 'th-muted'}>
          {late ? 'เกินกำหนด' : 'ครบกำหนด'} {timestamp(due)}
        </span>
      </div>
      {(item.stage !== 2 ||
        view.tasks.some((t) => teamReferences(t).some((r) => r.source === `support:${item.id}`))) && (
        <Intake
          view={view}
          uid={uid}
          send={send}
          from={{ title: item.title, source: `support:${item.id}`, due: dayKey(due) }}
        />
      )}
      {item.handler && <p>ผู้รับเรื่อง · {name(item.handler)}</p>}
      {canClaimSupport(
        item,
        view.people.map((p) => p.uid),
      ) && (
        <div>
          <button class="th-btn th-primary" type="button" onClick={() => submit({ kind: 'claim', id: item.id })}>
            รับเรื่องนี้
          </button>
        </div>
      )}
      {item.stage === 1 && item.handler === uid && (
        <form
          class="th-stack"
          onSubmit={(e) => {
            e.preventDefault();
            void submit({ kind: 'resolve', id: item.id, reply });
          }}
        >
          <label class="th-field">
            ร่างคำตอบ (ไม่ส่งออก)
            <input required maxLength={400} value={reply} onInput={(e) => setReply(e.currentTarget.value)} />
          </label>
          <div>
            <button class="th-btn th-primary" type="submit">
              บันทึกและปิดเรื่อง
            </button>
          </div>
        </form>
      )}
      {item.reply && <p class="th-tall">ร่างคำตอบ · {item.reply}</p>}
      {item.stage !== 2 &&
        view.admin &&
        view.enabled.includes('github') &&
        view.writable.includes('github') &&
        destination && (
          <details key={`${destination}:${item.updated}`}>
            <summary>ส่งต่อเป็น GitHub Issue</summary>
            <p>ส่งหัวข้อและรายละเอียดด้านบนไปยัง {destination} ผู้ที่เข้าถึงคลังโค้ดจะเห็นข้อความนี้ ตรวจว่าไม่มีข้อมูลส่วนตัวและยังไม่เคยส่ง</p>
            <ConfirmButton
              label="สร้าง Issue"
              confirm="ยืนยันส่งไป GitHub"
              class="th-btn"
              onConfirm={() =>
                void send({ kind: 'provider', action: { op: 'githubCreate', title: item.title, body: item.body } })
              }
            />
          </details>
        )}
    </>
  );
}

function Schedule({ item }: { item: Extract<ExtraEntry, { feature: 'content' | 'calendar' }> }) {
  const output = useMemo(() => calendarExport(item), [item]);
  return (
    <div class="th-row">
      {item.feature === 'content' && <span>เพจ · {item.page}</span>}
      <button
        type="button"
        class="th-btn"
        onClick={() => downloadText(`event-${item.id}.ics`, 'text/calendar;charset=utf-8', output.ics)}
      >
        ดาวน์โหลด .ics
      </button>
      <a href={output.google} rel="noreferrer" target="_blank">
        ส่งหัวข้อและเวลาไป Google Calendar
      </a>
    </div>
  );
}
function Row(props: EntryProps & { edit: () => void }) {
  const { uid, view, item, submit, name, edit } = props;
  const { feature: f, id, stage } = item;
  const own = uid === item.uid;
  const editable = canEditExtra(item, uid);
  const title =
    'title' in item
      ? item.title
      : item.feature === 'checkin'
        ? item.mode === 'office'
          ? 'เข้าออฟฟิศ'
          : 'ทำงานจากบ้าน'
        : extraLabels[item.feature];
  return (
    <article class="th-card">
      <div class="th-bar">
        <h3>{title}</h3>
        <span class="th-badge">{label(item)}</span>
      </div>
      <small>
        #{id} · {name(item.uid)} · {timestamp(item.created)} น.
        {item.updated !== item.created && ` · อัปเดต ${timestamp(item.updated)} น.`}
      </small>
      {'body' in item && <p class="th-tall">{item.body}</p>}
      {'link' in item && item.link && (
        <div>
          แหล่งอ้างอิง · <External url={item.link} />
        </div>
      )}
      {'start' in item && (
        <p>
          {timestamp(item.start)} – {timestamp(item.end)} น.
        </p>
      )}
      {(item.feature === 'calendar' || item.feature === 'content') && <Schedule item={item} />}
      {f === 'release' && <Release {...props} key={stage} />}
      {f === 'support' && <Support {...props} />}
      {item.feature === 'hiring' && <p>รหัสผู้สมัคร · {item.code}</p>}
      {item.feature === 'crm' && (
        <>
          <p>
            {item.scope} · {(item.satang / 100).toLocaleString('th-TH', { minimumFractionDigits: 2 })} บาท
          </p>
          <small>ใช้ได้ถึง {timestamp(item.expires)} น.</small>
          {stage !== 3 && (
            <div>
              <button
                class="th-btn"
                type="button"
                onClick={() =>
                  downloadText(
                    `quote-${id}.txt`,
                    'text/plain;charset=utf-8',
                    [
                      `ร่างใบเสนอราคา Q-${id}`,
                      title,
                      item.scope,
                      `ราคารวม ${(item.satang / 100).toFixed(2)} บาท`,
                      `ใช้ได้ถึง ${timestamp(item.expires)} น. เวลาไทย`,
                    ].join('\r\n'),
                  )
                }
              >
                ดาวน์โหลดร่างใบเสนอราคา
              </button>
            </div>
          )}
        </>
      )}
      {item.reviewer && <p>ผู้พิจารณา · {name(item.reviewer)}</p>}
      <div class="th-row">
        {(f === 'leave' || f === 'overtime') &&
          stage === 0 &&
          view.admin &&
          !own &&
          [true, false].map((approved) => (
            <ConfirmButton
              key={String(approved)}
              class="th-btn"
              label={approved ? 'อนุมัติ' : 'ไม่อนุมัติ'}
              confirm={approved ? 'ยืนยันอนุมัติ' : 'ยืนยันไม่อนุมัติ'}
              onConfirm={() => void submit({ kind: 'decide', id, approved })}
            />
          ))}
        {f === 'checkin' && own && stage === 0 && dayKey(item.created) === dayKey(Date.now()) && (
          <ConfirmButton
            class="th-btn th-primary"
            label="เลิกงาน"
            confirm="ยืนยันเลิกงาน"
            onConfirm={() => void submit({ kind: 'checkout', id })}
          />
        )}
        {(f === 'crm' || f === 'content' || f === 'hiring') &&
          nextExtraStages(item, uid, view.admin).map((to) => (
            <ConfirmButton
              class="th-btn"
              key={to}
              label={`เปลี่ยนเป็น ${extraStages[f][to]}`}
              confirm="ยืนยันเปลี่ยนสถานะ"
              onConfirm={() => void submit({ kind: 'stage', id, to })}
            />
          ))}
        {editable && props.feature === f && (
          <button class="th-btn" type="button" onClick={edit}>
            แก้ไข
          </button>
        )}
        {(own || view.admin) && props.feature === f && (
          <ConfirmButton
            class="th-btn th-danger"
            label="ลบ"
            aria={`ลบ ${title}`}
            confirm="ยืนยันลบถาวร"
            onConfirm={() => void submit({ kind: 'remove', id })}
          />
        )}
      </div>
    </article>
  );
}

export function Extras(props: Props) {
  const { feature, view, uid, send } = props;
  const [draft, setDraft] = useState<TaskNote>();
  const [editId, setEdit] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(10);
  useVisibleTick(feature === 'support' || feature === 'checkin' ? 60000 : null);
  if (!view.enabled.includes(feature) || (adminExtra(feature) && !view.admin)) return null;
  const canDraft = feature === 'knowledge' && view.enabled.includes('work') && !!view.tasks.length;
  if (draft && (!canDraft || !view.tasks.some((t) => t.id === draft.source && t.updated === draft.updated)))
    return (
      <div class="th-card">
        <p role="alert">ข้อมูลต้นทางเปลี่ยนแล้ว โปรดเลือกร่างใหม่ด้วยข้อมูลล่าสุด</p>
        <button
          type="button"
          class="th-btn"
          onClick={() => {
            setEdit(null);
            setDraft(undefined);
          }}
        >
          กลับไปเลือกงาน
        </button>
      </div>
    );
  const names = new Map(view.people.map((p) => [p.uid, p.name]));
  const name = (id: string) => names.get(id) ?? 'อดีตสมาชิก';
  const submit = (action: ExtraAction) => send({ kind: 'extra', action });
  const calendar = feature === 'calendar';
  const q = query.trim().normalize().toLowerCase();
  const all = view.extras.entries.filter(
    (e) => e.feature === feature || (calendar && e.feature === 'content' && view.enabled.includes('content')),
  );
  const rows = all.filter(
    (e) =>
      !q ||
      [
        label(e),
        name(e.uid),
        'title' in e ? e.title : '',
        'body' in e ? e.body : '',
        'start' in e ? timestamp(e.start) : '',
        e.feature === 'content' ? e.page : '',
        e.feature === 'hiring' ? e.code : '',
        e.feature === 'crm' ? e.scope : '',
        e.reply,
      ]
        .join(' ')
        .normalize()
        .toLowerCase()
        .includes(q),
  );
  if (calendar || feature === 'content')
    rows.sort((a, b) => ('start' in a ? a.start : 0) - ('start' in b ? b.start : 0));
  const editing = all.find((e) => e.id === editId);
  const checked = feature === 'checkin' && all.some((e) => e.uid === uid && dayKey(e.created) === dayKey(Date.now()));
  const due =
    calendar && view.enabled.includes('work')
      ? view.tasks.filter((t) => t.due && t.status !== 'done').sort((a, b) => a.due.localeCompare(b.due))
      : [];
  return (
    <section class="th-stack">
      <div class="th-bar">
        <span class="th-badge">{all.length} รายการ</span>
        {!checked && editId === null && (
          <button type="button" class="th-btn th-primary" onClick={() => setEdit(0)}>
            + เพิ่มรายการ
          </button>
        )}
      </div>
      <p class="th-muted">{description[feature]}</p>
      {feature === 'checkin' && view.admin && editId === null && (
        <SiteSettings key={JSON.stringify(view.extras.site)} site={view.extras.site} submit={submit} />
      )}
      {editId !== null && (editId === 0 || editing) ? (
        <ExtraEditor
          view={view}
          key={editId}
          feature={feature}
          entry={editing}
          submit={submit}
          draft={draft}
          close={() => {
            setEdit(null);
            setDraft(undefined);
          }}
        />
      ) : (
        <>
          {canDraft && (
            <TaskNotePicker
              tasks={view.tasks}
              onDraft={(d) => {
                setDraft(d);
                setEdit(0);
              }}
            />
          )}
          {due.length > 0 && (
            <details class="th-card th-tint">
              <summary>งานที่มีกำหนดส่ง · {due.length}</summary>
              {due.map((t) => (
                <p key={t.id}>
                  {t.due} · {t.title} · {name(t.owner)}
                </p>
              ))}
            </details>
          )}
          {personalExtra(feature) && view.admin && <small>รวมรายการที่ส่งให้ผู้ดูแลโครงการพิจารณา</small>}
          {all.length > 0 && (
            <label class="th-field">
              ค้นหารายการ
              <input
                type="search"
                placeholder="พิมพ์คำค้นหรือสถานะ"
                value={query}
                onInput={(e) => {
                  setQuery(e.currentTarget.value);
                  setLimit(10);
                }}
              />
            </label>
          )}
          {!rows.length && <p class="th-card th-tint">{q ? 'ไม่พบรายการที่ตรงกัน' : 'ยังไม่มีรายการ'}</p>}
          {rows.slice(0, limit).map((item) => (
            <Row
              key={`${item.id}:${item.updated}`}
              {...props}
              item={item}
              submit={submit}
              name={name}
              edit={() => setEdit(item.id)}
            />
          ))}
          {rows.length > limit && (
            <button type="button" class="th-btn" onClick={() => setLimit(limit + 10)}>
              แสดงเพิ่ม · อีก {rows.length - limit} รายการ
            </button>
          )}
        </>
      )}
      {editId !== null && editId !== 0 && !editing && (
        <button type="button" class="th-btn" onClick={() => setEdit(null)}>
          กลับไปรายการล่าสุด
        </button>
      )}
    </section>
  );
}
