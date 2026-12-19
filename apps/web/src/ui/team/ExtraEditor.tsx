import {
  adminExtra,
  type ExtraAction,
  ExtraDraftSchema,
  type ExtraEntry,
  type ExtraFeature,
  extraLabels,
  knowledgeCategories,
  type OfficeSite,
  personalExtra,
  type TeamView,
  teamSlot,
} from '@tangwong/protocol/team';
import { useEffect, useRef, useState } from 'preact/hooks';
import { safeParse } from 'valibot';
import { ConfirmButton } from '../common';
import { thaiInput, thaiTime, timestamp, withinOffice } from './extra-tools';
import type { TaskNote } from './TaskNote';

type Props = {
  feature: ExtraFeature;
  view: TeamView;
  entry?: ExtraEntry;
  draft?: TaskNote;
  submit: (action: ExtraAction) => Promise<boolean>;
  close: () => void;
};
const titleLabels: Partial<Record<ExtraFeature, string>> = {
  release: 'ชื่อรุ่นและระบบ',
  crm: 'รหัสดีลและหัวข้อ',
  hiring: 'ตำแหน่ง',
  support: 'หัวข้อโดยย่อ',
  calendar: 'ชื่อนัด',
};
function draftOf(f: ExtraFeature, data: FormData) {
  const get = (name: string) => String(data.get(name) ?? '').trim();
  const title = get('title');
  const link = get('link');
  const body = get('body').replaceAll('\r\n', '\n');
  const details = { feature: f, title, ...(link ? { link } : {}) };
  const time = { start: thaiTime(get('start')), end: thaiTime(get('end')) };
  switch (f) {
    case 'release':
      return { feature: f, title, ...(get('sha') ? { sha: get('sha').toLowerCase() } : {}) };
    case 'knowledge':
      return { ...details, category: get('category'), body };
    case 'support':
      return { ...details, feedback: get('type') === 'feedback', slaHours: Number(get('sla')), body };
    case 'calendar':
      return { ...details, ...time };
    case 'content':
      return { ...details, ...time, page: get('page') };
    case 'leave':
    case 'overtime':
      return { feature: f, ...time };
    case 'crm':
      return {
        feature: f,
        title,
        scope: get('scope'),
        satang: Math.round(Number(get('baht')) * 100),
        expires: thaiTime(get('expires')),
      };
    case 'hiring':
      return { feature: f, title, code: get('code') };
    case 'checkin':
      return { feature: f, mode: get('mode') };
  }
}

export function SiteSettings({ site, submit }: { site?: OfficeSite; submit: Props['submit'] }) {
  return (
    <details class="th-card">
      <summary>ตั้งค่าจุดอ้างอิงออฟฟิศ</summary>
      <p class="th-muted">สมาชิกที่เปิดเช็กอินจะเห็นพิกัดออฟฟิศ ใช้พิกัดสถานที่ทำงานที่เผยแพร่ได้เท่านั้น</p>
      <form
        class="th-stack"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          void submit({
            kind: 'site',
            site: {
              latE4: Math.round(Number(data.get('lat')) * 10000),
              lonE4: Math.round(Number(data.get('lon')) * 10000),
              radius: Number(data.get('radius')),
            },
          });
        }}
      >
        <div class="th-grid">
          <label class="th-field">
            ละติจูด
            <input
              required
              name="lat"
              type="number"
              min="-90"
              max="90"
              step="0.0001"
              defaultValue={site ? site.latE4 / 10000 : ''}
            />
          </label>
          <label class="th-field">
            ลองจิจูด
            <input
              required
              name="lon"
              type="number"
              min="-180"
              max="180"
              step="0.0001"
              defaultValue={site ? site.lonE4 / 10000 : ''}
            />
          </label>
          <label class="th-field">
            รัศมี (เมตร)
            <input required name="radius" type="number" min="10" max="5000" defaultValue={site?.radius ?? 200} />
          </label>
        </div>
        <div class="th-row">
          <button class="th-btn" type="submit">
            บันทึกจุดอ้างอิง
          </button>
          {site && (
            <ConfirmButton
              class="th-btn th-danger"
              label="นำจุดอ้างอิงออก"
              confirm="ยืนยันนำออก"
              onConfirm={() => void submit({ kind: 'site', site: null })}
            />
          )}
        </div>
      </form>
    </details>
  );
}

function LocalCheck({ site }: { site: OfficeSite }) {
  const [status, setStatus] = useState('');
  const [pending, setPending] = useState(false);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return (
    <details class="th-card">
      <summary>ตรวจระยะจากออฟฟิศในเครื่องนี้ (เลือกได้)</summary>
      <p class="th-muted">กดตรวจเพื่อขอตำแหน่งครั้งเดียว ตั้งวงไม่ส่งผลตรวจหรือพิกัดของคุณไปยังเซิร์ฟเวอร์ และคุณยังเช็กอินได้หากไม่ให้สิทธิ์</p>
      <p>
        จุดอ้างอิง {site.latE4 / 10000}, {site.lonE4 / 10000} · รัศมี {site.radius} เมตร
      </p>
      <button
        class="th-btn"
        type="button"
        disabled={pending}
        onClick={() => {
          const failed = () => {
            if (mounted.current) {
              setPending(false);
              setStatus('อ่านตำแหน่งไม่ได้ โปรดตรวจสิทธิ์ของเบราว์เซอร์');
            }
          };
          setPending(true);
          try {
            navigator.geolocation.getCurrentPosition(
              ({ coords }) => {
                if (!mounted.current) return;
                setPending(false);
                const inside = withinOffice(site.latE4 / 10000, site.lonE4 / 10000, site.radius, coords);
                setStatus(inside ? 'อยู่ภายในระยะที่กำหนด' : 'อยู่นอกระยะหรือข้อมูลตำแหน่งไม่แม่นยำพอ');
              },
              failed,
              { maximumAge: 0, timeout: 12000 },
            );
          } catch {
            failed();
          }
        }}
      >
        {pending ? 'กำลังตรวจ…' : 'อนุญาตและตรวจตำแหน่ง'}
      </button>
      {status && <p role="status">{status}</p>}
    </details>
  );
}

export function ExtraEditor({ feature: f, entry, submit, close, view, draft: prefill }: Props) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // A live room refresh can advance the transport revision while a form is still open.
  const opened = useRef(entry?.updated);
  const stale = opened.current !== entry?.updated;
  const timed = f === 'leave' || f === 'overtime' || f === 'calendar' || f === 'content';
  const [category, chooseCategory] = useState<string>(
    entry?.feature === 'knowledge' ? entry.category : (prefill?.category ?? knowledgeCategories[0]),
  );
  const [type, chooseType] = useState(entry?.feature === 'support' && entry.feedback ? 'feedback' : 'issue');
  const existing = entry && 'start' in entry ? entry : undefined;
  const [start, setStart] = useState(existing ? thaiInput(existing.start) : '');
  const [end, setEnd] = useState(existing ? thaiInput(existing.end) : '');
  const slot =
    f === 'calendar' && thaiTime(start) < thaiTime(end)
      ? teamSlot(view.extras.entries, thaiTime(start), thaiTime(end), entry?.id)
      : null;
  const conflict = slot && slot.start !== thaiTime(start);
  const common =
    f === 'calendar' && view.enabled.includes('availability') && view.availability && view.availability.count >= 2
      ? view.availability.common.filter((at) => at > Date.now())
      : [];
  const github = view.enabled.includes('github') ? view.data.github : undefined;
  return (
    <div class="th-stack">
      {f === 'checkin' && view.extras.site && (
        <LocalCheck key={JSON.stringify(view.extras.site)} site={view.extras.site} />
      )}
      <form
        class="th-card th-tint"
        autoComplete="off"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || stale) return;
          const input = safeParse(ExtraDraftSchema, draftOf(f, new FormData(e.currentTarget)));
          if (!input.success) {
            setError('ตรวจช่องที่จำเป็น ช่วงเวลา รหัส และลิงก์ HTTPS ที่ไม่มีชื่อผู้ใช้หรือรหัสผ่าน');
            return;
          }
          setBusy(true);
          setError('');
          const draft = input.output;
          try {
            if (await submit(entry ? { kind: 'edit', id: entry.id, draft } : { kind: 'create', draft })) close();
          } finally {
            setBusy(false);
          }
        }}
      >
        <h3>
          {entry ? 'แก้ไข' : 'เพิ่ม'} · {extraLabels[f]}
        </h3>
        <p class="th-muted">
          {personalExtra(f)
            ? 'เห็นเฉพาะคุณและผู้ดูแลโครงการ'
            : adminExtra(f)
              ? 'เฉพาะผู้ดูแล ใช้รหัสอ้างอิงแทนข้อมูลส่วนบุคคล'
              : 'สมาชิกโครงการเห็นเมื่อบันทึก'}{' '}
          · ห้ามใส่ข้อมูลลับหรือข้อมูลส่วนบุคคล
        </p>
        {prefill && <p class="th-muted">ตรวจแก้ร่างจากงานก่อนบันทึก ข้อความที่บันทึกจะแยกจากงานต้นทาง</p>}
        {!personalExtra(f) && (
          <label class="th-field">
            {titleLabels[f] ?? 'หัวข้อ'}
            <input
              name="title"
              required
              maxLength={100}
              defaultValue={entry && 'title' in entry ? entry.title : (prefill?.title ?? '')}
            />
          </label>
        )}
        {f === 'release' && (
          <label class="th-field">
            Commit SHA (ถ้ามี) · ใช้ค้นหาหลักฐานตรงรุ่น
            <input name="sha" list="release-shas" placeholder="40 ตัวอักษร" maxLength={40} pattern="[a-fA-F0-9]{40}" />
            {github && (
              <datalist id="release-shas">
                {github.pulls.map((p) => (
                  <option key={p.number} value={p.sha}>
                    PR #{p.number} · {p.title}
                  </option>
                ))}
                {github.deployments.map((d, i) => (
                  <option key={d.sha + i} value={d.sha}>
                    {d.environment} · {d.state}
                  </option>
                ))}
              </datalist>
            )}
          </label>
        )}
        {f === 'knowledge' && (
          <label class="th-field">
            หมวดหมู่
            <select name="category" value={category} onChange={(e) => chooseCategory(e.currentTarget.value)}>
              {knowledgeCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        )}
        {f === 'support' && (
          <div class="th-grid">
            <label class="th-field">
              ประเภท
              <select name="type" value={type} onChange={(e) => chooseType(e.currentTarget.value)}>
                <option value="issue">ปัญหา</option>
                <option value="feedback">ข้อเสนอแนะ</option>
              </select>
            </label>
            <label class="th-field">
              เวลาที่ตกลงให้แก้ไข (ชั่วโมง)
              <input
                required
                name="sla"
                type="number"
                min="1"
                max="720"
                defaultValue={entry?.feature === f ? entry.slaHours : 24}
              />
            </label>
          </div>
        )}
        {(f === 'support' || f === 'knowledge') && (
          <label class="th-field">
            รายละเอียด
            <textarea
              name="body"
              rows={5}
              required
              maxLength={1800}
              defaultValue={entry && 'body' in entry ? entry.body : (prefill?.body ?? '')}
            />
          </label>
        )}
        {f === 'content' && (
          <label class="th-field">
            เพจหรือช่องทาง
            <input required name="page" maxLength={60} defaultValue={entry?.feature === f ? entry.page : ''} />
          </label>
        )}
        {common.length > 0 && (
          <label class="th-field">
            ใช้ช่วงว่างที่ตรงกันของผู้แชร์ (30 นาที)
            <select
              value=""
              onChange={(e) => {
                const at = Number(e.currentTarget.value);
                if (!common.includes(at)) return;
                setStart(thaiInput(at));
                setEnd(thaiInput(at + 1800000));
                e.currentTarget.value = '';
              }}
            >
              <option value="">เลือกช่วงเวลาหรือกรอกเองด้านล่าง</option>
              {common.map((at) => (
                <option key={at} value={at}>
                  {timestamp(at)} น.
                </option>
              ))}
            </select>
          </label>
        )}
        {timed && (
          <div class="th-grid">
            <label class="th-field">
              เริ่ม (เวลาไทย)
              <input
                required
                type="datetime-local"
                name="start"
                value={start}
                onInput={(e) => setStart(e.currentTarget.value)}
              />
            </label>
            <label class="th-field">
              สิ้นสุด (เวลาไทย)
              <input
                required
                type="datetime-local"
                name="end"
                value={end}
                onInput={(e) => setEnd(e.currentTarget.value)}
              />
            </label>
          </div>
        )}
        {slot && (
          <div class="th-row">
            {conflict ? (
              <>
                <p role="alert">ซ้อนกับนัดในปฏิทินโครงการ</p>
                <button
                  class="th-btn"
                  type="button"
                  onClick={() => {
                    setStart(thaiInput(slot.start));
                    setEnd(thaiInput(slot.end));
                  }}
                >
                  ใช้ช่วงว่าง {thaiInput(slot.start).replace('T', ' ')} – {thaiInput(slot.end).replace('T', ' ')}
                </button>
              </>
            ) : (
              <small>ไม่ซ้อนกับนัดในปฏิทินโครงการ ตรวจเวลาว่างส่วนบุคคลแยกต่างหาก</small>
            )}
          </div>
        )}
        {(f === 'knowledge' || f === 'support' || f === 'calendar' || f === 'content') && (
          <label class="th-field">
            ลิงก์อ้างอิง (ถ้ามี)
            <input
              name="link"
              type="url"
              placeholder="https://"
              maxLength={320}
              defaultValue={entry && 'link' in entry ? entry.link : ''}
            />
          </label>
        )}
        {f === 'hiring' && (
          <label class="th-field">
            รหัสผู้สมัคร (A–Z, a–z, 0–9, - หรือ _)
            <input required name="code" maxLength={32} defaultValue={entry?.feature === f ? entry.code : ''} />
          </label>
        )}
        {f === 'crm' && (
          <>
            <label class="th-field">
              ขอบเขตงาน
              <input required name="scope" maxLength={300} defaultValue={entry?.feature === f ? entry.scope : ''} />
            </label>
            <div class="th-grid">
              <label class="th-field">
                ราคารวม (บาท)
                <input
                  required
                  name="baht"
                  type="number"
                  min="0.01"
                  step="0.01"
                  max="9999999999.99"
                  defaultValue={entry?.feature === f ? entry.satang / 100 : ''}
                />
              </label>
              <label class="th-field">
                ใช้ได้ถึง (เวลาไทย)
                <input
                  required
                  name="expires"
                  type="datetime-local"
                  defaultValue={entry?.feature === f ? thaiInput(entry.expires) : ''}
                />
              </label>
            </div>
          </>
        )}
        {f === 'checkin' && (
          <label class="th-field">
            แจ้งสถานที่ด้วยตนเอง
            <select name="mode" required>
              <option value="">เลือกสถานที่ทำงาน</option>
              <option value="wfh">ทำงานจากบ้าน</option>
              <option value="office">เข้าออฟฟิศ</option>
            </select>
          </label>
        )}
        {stale ? (
          <p role="alert">มีการแก้ไขรายการนี้จากอีกหน้าจอ กดยกเลิกแล้วเปิดข้อมูลล่าสุดก่อนบันทึก</p>
        ) : (
          error && <p role="alert">{error}</p>
        )}
        <div class="th-row">
          <button type="submit" class="th-btn th-primary" disabled={busy || stale || !!conflict}>
            {busy ? 'กำลังบันทึก…' : 'บันทึก'}
          </button>
          <button type="button" class="th-btn" disabled={busy} onClick={close}>
            ยกเลิก
          </button>
        </div>
      </form>
    </div>
  );
}
