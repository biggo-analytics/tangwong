import { thaiDay } from '@tangwong/meeting';
import { useMemo, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { analyse } from './insights';
import { prepareSources, rankSources, sources } from './knowledge';
import { External, type Panel, person, when } from './shared';

type Props = Panel & { house: HouseSession };

function Manager({ view, house, today, open }: Props) {
  const [limit, show] = useState(8);
  const minute = Math.floor(house.serverNow() / 60000);
  const data = useMemo(() => analyse(view, today, minute * 60000), [view, today, minute]);
  const progress = data.total ? Math.round((100 * data.done) / data.total) : 0;
  const watch = data.active.filter((a) => a.priority > 0);
  return (
    <>
      <div class="th-metrics">
        <div>
          <b>{data.total}</b>งานทั้งหมด
        </div>
        <div>
          <b class="th-good">{data.recent}</b>ปิดใน 7 วัน
        </div>
        <div>
          <b>{data.near}</b>ใกล้กำหนด
        </div>
        <div>
          <b class={data.blocked ? 'th-danger' : ''}>{data.blocked}</b>ติดปัญหา
        </div>
        <div>
          <b class={data.late ? 'th-danger' : ''}>{data.late}</b>เลยกำหนด
        </div>
      </div>
      <section class="th-card th-tint">
        {data.total > 0 ? (
          <>
            <div class="th-bar">
              <h3>
                ส่งมอบแล้ว {data.done} จาก {data.total} งาน
              </h3>
              <b>{progress}%</b>
            </div>
            <progress max={data.total} value={data.done} aria-label="ความคืบหน้าโครงการ" />
            <p>
              {watch.length
                ? `ควรติดตาม ${watch.length} งาน เริ่มจาก “${watch[0]!.task.title}”`
                : data.active.length
                  ? 'ยังไม่พบสัญญาณเร่งด่วน'
                  : 'ปิดงานครบแล้ว'}
            </p>
          </>
        ) : (
          <p>เพิ่มงานและวันส่งเพื่อเริ่มติดตามความคืบหน้า</p>
        )}
        <div class="th-row">
          <button type="button" class="th-btn th-primary" onClick={() => open('work')}>
            เปิดรายการงาน
          </button>
          {view.enabled.includes('help') && !!data.blocked && (
            <button type="button" class="th-btn" onClick={() => open('help')}>
              ดูงานที่ต้องช่วย
            </button>
          )}
          {view.enabled.includes('workload') && (
            <button type="button" class="th-btn" onClick={() => open('workload')}>
              ดูกำลังทีม
            </button>
          )}
        </div>
      </section>
      <small>
        {data.samples < 6
          ? `ข้อมูลยังไม่พอสำหรับเทียบงานย้อนหลัง มีงานปิดที่ระบุวันส่ง ${data.samples} จากขั้นต่ำ 6 งาน`
          : `เทียบกับประวัติส่งงานในห้องนี้ ${data.samples} งาน`}
      </small>
      {watch.length > 0 && <h3>ลำดับที่ควรติดตาม</h3>}
      {watch.slice(0, limit).map(({ task, estimate, reasons, priority, advice }) => (
        <article key={task.id} class="th-card">
          <div class="th-bar">
            <h4>{task.title}</h4>
            <span class="th-badge" data-state={priority >= 2 ? 'blocked' : ''}>
              {priority === 4 ? 'เลยกำหนด' : priority >= 2 ? 'เสี่ยงสูง' : 'ควรติดตาม'}
            </span>
          </div>
          <small>
            {person(view, task.owner)}
            {task.due && ` · ส่ง ${thaiDay(task.due)}`}
          </small>
          {reasons.length > 0 && <b>{reasons.join(' · ')}</b>}
          {task.blocker && <p class="th-tall">{task.blocker}</p>}
          {task.remaining && <p class="th-tall">งานที่เหลือ · {task.remaining}</p>}
          {estimate && (
            <small>
              งานคล้ายกันส่งช้า {estimate.late} จาก {estimate.total} งาน
            </small>
          )}
          <p>
            <b>แนะนำ</b> {advice}
          </p>
        </article>
      ))}
      {limit < watch.length && (
        <button type="button" class="th-btn" onClick={() => show(limit + 8)}>
          ดูงานเพิ่มเติม
        </button>
      )}
      <details class="th-card">
        <summary>วิธีประเมินและข้อจำกัด</summary>
        <p>นับวันตามเวลาไทย ใกล้กำหนดคือวันนี้ถึงอีก 2 วัน จัดงานเลยกำหนดขึ้นก่อน ตามด้วยงานติดขัด ตรวจ PR ไม่ผ่าน หรือไม่มีผู้รับผิดชอบในทีม</p>
        <p>
          แบบจำลองในเครื่องเลือกงานที่คล้ายกัน 3–9 งานตามคำในชื่อ ระยะเวลาที่วางไว้ และต้นทาง หากส่งช้าอย่างน้อยครึ่งหนึ่งจะเตือนให้ตรวจสอบ
          สถิติย้อนหลังใช้ประกอบการตัดสินใจและไม่ใช่โอกาสล่าช้าที่รับประกันได้
        </p>
      </details>
    </>
  );
}

function Search({ view, house }: Props) {
  const [value, set] = useState('');
  const [kind, filter] = useState('');
  const [limit, show] = useState(12);
  const meeting =
    view.enabled.includes('meeting') && view.enabled.includes('work') ? house.viewOf(view.zone) : undefined;
  const docs = useMemo(() => sources(view, meeting ?? undefined), [view, meeting]);
  const kinds = [...new Set(docs.map((d) => d.kind))];
  const selected = kinds.some((k) => k === kind) ? kind : '';
  const prepared = useMemo(() => prepareSources(docs), [docs]);
  const find = useMemo(
    () => rankSources(selected ? prepared.filter(({ doc }) => doc.kind === selected) : prepared),
    [prepared, selected],
  );
  const hits = useMemo(() => find(value), [find, value]);
  return (
    <>
      <div class="th-card th-tint">
        <label class="th-field">
          ค้นหาในโครงการ
          <input
            type="search"
            placeholder="เช่น วิธีแก้ปัญหาเชื่อมต่อ"
            autoComplete="off"
            maxLength={120}
            value={value}
            onInput={(e) => {
              set(e.currentTarget.value);
              show(12);
            }}
          />
        </label>
        {kinds.length > 1 && (
          <div class="th-row">
            {['', ...kinds].map((k) => (
              <button
                class="th-btn"
                type="button"
                key={k}
                aria-pressed={k === selected}
                onClick={() => {
                  filter(k);
                  show(12);
                }}
              >
                {k || 'ทั้งหมด'}
              </button>
            ))}
          </div>
        )}
        <small>ค้นจากข้อมูลที่คุณเปิดดูได้ในห้องนี้เท่านั้น ประมวลผลในเครื่องและไม่บันทึกคำค้น</small>
      </div>
      <p role="status">
        {!docs.length
          ? 'ยังไม่มีข้อมูลที่ค้นหาได้'
          : !value.trim()
            ? `พร้อมค้นหา ${docs.length} รายการ`
            : hits.length
              ? `พบ ${hits.length} รายการ รวมเนื้อหาที่เกี่ยวข้อง`
              : 'ไม่พบข้อมูลที่ตรงกัน'}
      </p>
      {hits.slice(0, limit).map(({ doc, related, extract }, i) => (
        <article class="th-card" key={JSON.stringify([value, selected, doc.title, doc.at, i])}>
          <div class="th-bar">
            <span class="th-badge">{doc.kind}</span>
            {doc.at !== undefined && <small>{when(doc.at)}</small>}
          </div>
          {related && <small>เกี่ยวข้องผ่านคำที่พบร่วมกัน · {related}</small>}
          {extract && <p>{extract}</p>}
          <details>
            <summary>{doc.title}</summary>
            {doc.body && <p class="th-tall">{doc.body}</p>}
            {doc.url && <External url={doc.url}>เปิดต้นทาง</External>}
          </details>
        </article>
      ))}
      {hits.length > limit && (
        <button type="button" class="th-btn" onClick={() => show(limit + 12)}>
          ดูผลเพิ่มเติม
        </button>
      )}
    </>
  );
}

export function Intelligence(props: Props & { feature: 'manager' | 'search' }) {
  if (!props.view.enabled.includes(props.feature)) return null;
  return props.feature === 'manager' ? (
    props.view.enabled.includes('work') ? (
      <Manager {...props} />
    ) : null
  ) : (
    <Search {...props} />
  );
}
