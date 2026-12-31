import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { forgetAnalytics } from '../lib/analytics';
import { ApiError, api, errorText } from '../lib/api';
import { clientErrors } from '../lib/client-errors';
import { t } from '../lib/i18n';
import { syncLegacyHouses } from '../lib/my-houses';
import { endPush, pushHouses } from '../lib/push';
import { finishSignOut } from '../lib/sign-out';
import { knownHouses, me, navigate, toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';
import { ThemeSelect } from './DisplayOptions';
import { OutsideHead } from './OutsideHead';
import rowsUrl from './privacy-rows.json?url';

/** Date of the latest change to this notice. Update it whenever the text below changes. */
const UPDATED = '2027-01-01';
const SOURCE = 'https://github.com/biggo-analytics/tangwong';
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function Contact({ contact }: { contact: string | null | undefined }) {
  if (contact === undefined) return <span class="muted">กำลังโหลด…</span>;
  if (contact && EMAIL.test(contact)) return <a href={`mailto:${contact}`}>{contact}</a>;
  if (contact?.startsWith('https://'))
    return (
      <a href={contact} target="_blank" rel="noopener noreferrer">
        {contact}
      </a>
    );
  if (contact) return <b>{contact}</b>;
  return (
    <>
      ยังไม่มีช่องทางติดต่อเฉพาะ ติดต่อผ่านหน้าโครงการ{' '}
      <a href={SOURCE} target="_blank" rel="noopener noreferrer">
        บน GitHub
      </a>{' '}
      แจ้งเพียงว่าต้องการติดต่อเรื่องข้อมูลส่วนบุคคล อย่าโพสต์ข้อมูลส่วนตัวในหน้าสาธารณะ
    </>
  );
}

/** In-app link to /privacy that keeps the single-page app (and an open call) alive. */
export function PrivacyLink({ children = t('นโยบายความเป็นส่วนตัว', 'Privacy policy (Thai)') }: { children?: string }) {
  return (
    <a
      href="/privacy"
      onClick={(e) => {
        e.preventDefault();
        navigate('/privacy');
      }}
    >
      {children}
    </a>
  );
}

// Erasure can outlive the page if the user leaves and reopens it during a slow request.
const erasing = signal(false);

/** Only examine the full index after explicit confirmation, before the first irreversible request. */
function EraseAll({ uid }: { uid: string }) {
  const [owner, setOwner] = useState('');
  const owned =
    owner ||
    knownHouses.value
      .filter((h) => h.role === 'owner')
      .map((h) => h.name)
      .join(', ');
  const run = async () => {
    // A sign-out in another tab can interrupt a slow series of requests. Never continue as a different user.
    const active = () => me.peek()?.uid === uid;
    if (erasing.peek() || !active()) return;
    erasing.value = true;
    try {
      await syncLegacyHouses(uid);
      let cursor: string | undefined;
      do {
        if (!active()) return;
        const page = await api.myHouses(cursor);
        if (!active()) return;
        if (page.uid !== uid) throw new ApiError(409, 'account_changed');
        const own = page.houses.find((h) => h.role === 'owner');
        if (own) {
          setOwner(own.name);
          return;
        }
        cursor = page.next ?? undefined;
      } while (cursor);
      // The Worker also checks every operation, including erased or hidden memberships.
      while (await api.eraseNextHouse(uid)) {
        if (!active()) return;
      }
      if (!active()) return;
      await api.deleteAccount(uid);
      if (!active()) return;
      // the houses dropped this browser's notifications with the rest; end the subscription itself too
      if (pushHouses().length) {
        await endPush();
        if (!active()) return;
      }
      forgetAnalytics();
      try {
        // everything the site keeps in the browser: `tw-…`, and `tk-…` of the task boards
        for (const store of [localStorage, sessionStorage])
          for (const k of Object.keys(store)) if (/^t[wk]-/.test(k)) store.removeItem(k);
      } catch {
        // storage disabled: nothing was kept there
      }
      finishSignOut(true);
      toast('ลบข้อมูลของคุณแล้ว');
      navigate('/');
    } catch (e) {
      if (active()) toast(errorText(e));
    } finally {
      erasing.value = false;
    }
  };
  return (
    <section class="px home-card erase-all" aria-labelledby="erase-all">
      <h2 id="erase-all">ลบข้อมูลของฉันทั้งหมด</h2>
      <p>คุณจะออกจากทุกบ้านที่ผูกกับบัญชีนี้ ข้อมูลที่ลบแล้วกู้คืนไม่ได้</p>
      <ul>
        <li>ลบแชทของคุณ รวมถึงแชทห้องประชุม โต๊ะเกม ข้อความส่วนตัว โน้ตบนบอร์ดและโต๊ะ นัดที่ตั้งและการตอบนัด</li>
        <li>ลบบทถอดเสียงของคุณ อัปเดตและรายการที่คุณเขียนในห้องประชุม ไฟล์ที่แชร์ รวมถึงรูปและไฟล์ที่ส่งหรือรับในข้อความส่วนตัว</li>
        <li>ลบสมุดประจำบ้าน เข็มกลัด รายชื่อของคุณในตารางลีก การแจ้งเตือน และค่าเสียงแจ้งเตือนของแต่ละห้องแชทและแชทส่วนตัว</li>
        <li>
          ลบชื่อ หน้าตาที่บันทึกไว้ รายงานปัญหา คำตอบ และรูปที่ทีมงานแนบ ยกเลิกการผูกบัญชีทั้งหมด ล้างการตั้งค่าเครื่องนี้ และเพิกถอนสิทธิ์ทุกเครื่อง
        </li>
      </ul>
      <p class="fine">
        ก่อนลบบัญชี ระบบจะตรวจว่าคุณเป็นเจ้าของบ้านใดบ้าง แล้วลบข้อมูลทีละบ้าน รวมถึงบ้านที่คุณเคยออกหรือถูกเชิญออก หากหยุดกลางทาง
        กดยืนยันอีกครั้งเพื่อทำต่อ
      </p>
      <p class="fine">ถ้าไม่เห็นบ้านเก่า ให้เปิดลิงก์เดิมหรือติดต่อผู้ให้บริการก่อนลบ เพื่อตรวจข้อมูลที่ยังไม่ผูกกับบัญชี</p>
      {owned.length > 0 ? (
        <p class="warn">คุณยังเป็นเจ้าของบ้าน {owned} โปรดเข้าไปที่ สมาชิก แล้วโอนบ้านให้สมาชิกคนอื่นหรือลบบ้านก่อน</p>
      ) : (
        <ConfirmButton
          class="btn danger"
          disabled={erasing.value}
          label={erasing.value ? 'กำลังลบ…' : 'ลบข้อมูลของฉันทั้งหมด'}
          confirm="กดอีกครั้งเพื่อลบ (ย้อนกลับไม่ได้)"
          onConfirm={() => void run()}
        />
      )}
    </section>
  );
}

/** Keep the long public table as independently cached data. A failed fetch must never block account erasure. */
function PrivacyRows() {
  const [rows, setRows] = useState<string[][] | null>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch(rowsUrl, { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw new Error();
        if (rowsUrl.endsWith('.txt'))
          return r
            .arrayBuffer()
            .then((data) => JSON.parse(new TextDecoder('windows-874', { fatal: true }).decode(data)));
        return r.json();
      })
      .then((data: unknown) => {
        if (
          !Array.isArray(data) ||
          !data.length ||
          !data.every((row) => Array.isArray(row) && row.length === 3 && row.every((cell) => typeof cell === 'string'))
        )
          throw new Error();
        setRows(data);
      })
      .catch(() => {
        if (!controller.signal.aborted) setRows(null);
      });
    return () => controller.abort();
  }, [attempt]);
  return (
    <tbody>
      {rows ? (
        rows.map(([what, why, howLong]) => (
          <tr key={what}>
            <td>{what}</td>
            <td>{why}</td>
            <td>{howLong}</td>
          </tr>
        ))
      ) : (
        <tr>
          <td colSpan={3}>
            {rows === null ? (
              <button
                class="btn"
                type="button"
                onClick={() => {
                  setRows(undefined);
                  retry(attempt + 1);
                }}
              >
                โหลดตารางไม่สำเร็จ ลองอีกครั้ง
              </button>
            ) : (
              'กำลังโหลดตาราง…'
            )}
          </td>
        </tr>
      )}
    </tbody>
  );
}

/** Privacy notice under Thailand's Personal Data Protection Act B.E. 2562 (2019), section 23. */
function ExitReport() {
  const code = 'unexpected_exit_reported';
  const [state, set] = useState<'ready' | 'sending' | 'sent' | 'failed'>('ready');
  if (state === 'ready' && !clientErrors.available(code)) return null;
  return (
    <details class="exit-report">
      <summary>แจ้งว่าแอปปิดเองครั้งก่อน</summary>
      <p>หากแอปปิดเอง คุณเลือกส่งรายงานให้ทีมดูแลได้ ข้อมูลด้านล่างเป็นรุ่นที่เปิดอยู่ตอนนี้ ไม่มีประวัติการใช้งานหรือรายละเอียดจากเครื่อง</p>
      <pre>{JSON.stringify(clientErrors.payload(code), null, 2)}</pre>
      {state === 'ready' ? (
        <button
          class="btn"
          type="button"
          onClick={async () => {
            set('sending');
            set((await clientErrors.send(code)) ? 'sent' : 'failed');
          }}
        >
          ส่งข้อมูลที่แสดง
        </button>
      ) : (
        <p role="status">
          {state === 'sent' ? 'ส่งรายงานแล้ว' : state === 'failed' ? 'ส่งรายงานไม่ได้ คุณยังใช้แอปได้ตามปกติ' : 'กำลังส่ง…'}
        </p>
      )}
    </details>
  );
}

export function Privacy() {
  const [about, setAbout] = useState<{ app: string; contact: string | null } | undefined>(undefined);
  useEffect(() => {
    document.title = 'นโยบายความเป็นส่วนตัว · ตั้งวง';
    api
      .about()
      .then(setAbout)
      .catch(() => setAbout({ app: 'ตั้งวง', contact: null }));
    return () => {
      document.title = 'ตั้งวง';
    };
  }, []);
  const app = about?.app ?? 'ตั้งวง';
  const updated = new Date(`${UPDATED}T12:00:00+07:00`).toLocaleDateString('th-TH', { dateStyle: 'long' });

  return (
    <main class="outside lobby privacy">
      <OutsideHead>
        <button type="button" class="btn sm" onClick={() => navigate('/')}>
          <Icon name="back" /> {t('กลับหน้าแรก', 'Back to home')}
        </button>
        <ThemeSelect />
      </OutsideHead>
      <article class="policy">
        <h1>นโยบายความเป็นส่วนตัว</h1>
        <p class="muted">ปรับปรุงล่าสุด {updated}</p>
        <p>
          {app} เป็นบ้านออนไลน์ให้ทีมและก๊วนเพื่อนมาทำงาน คุย ประชุม และเล่นเกมด้วยกัน หน้านี้บอกว่าเราเก็บข้อมูลอะไร ใช้ทำอะไร เก็บนานแค่ไหน
          ใครเห็นได้บ้าง และคุณทำอะไรกับข้อมูลของตัวเองได้ ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
        </p>

        <h2>ใครดูแลข้อมูลของคุณ</h2>
        <p>
          ผู้ควบคุมข้อมูลส่วนบุคคลคือผู้ให้บริการเว็บ {app} ที่คุณใช้อยู่ตอนนี้ ({location.host}) ติดต่อเรื่องข้อมูลส่วนบุคคล:{' '}
          <Contact contact={about?.contact} />
        </p>
        <p class="fine">
          โค้ดของ {app} เปิดเผยต่อสาธารณะ ใครก็นำไปเปิดบริการของตัวเองได้ เว็บแต่ละแห่งมีผู้ดูแลของตัวเอง นโยบายนี้ใช้กับเว็บนี้เท่านั้น
        </p>

        <h2>เราเก็บอะไร ใช้ทำอะไร และเก็บนานแค่ไหน</h2>
        <p>
          ตัวเตือนลืมปิดไมค์ กล้อง และการแชร์จอใช้เวลา สถานะอุปกรณ์ และจำนวนคนในระยะบนเครื่องของคุณ โดยไม่บันทึกเสียงหรือภาพเพิ่ม
          เบราว์เซอร์จำระดับการป้องกันและตัวเลือกแจ้งเตือนจนกว่าจะล้างข้อมูลเว็บไซต์หรือลบข้อมูลของฉันทั้งหมด หากเปิดแจ้งเตือนบนเครื่อง
          คนที่เห็นหน้าจอล็อกอาจเห็นสถานะอุปกรณ์
        </p>
        <div class="ltwrap">
          <table class="policy-table">
            <thead>
              <tr>
                <th>ข้อมูล</th>
                <th>ใช้ทำอะไร</th>
                <th>เก็บนานแค่ไหน</th>
              </tr>
            </thead>
            <PrivacyRows />
          </table>
        </div>
        <p>
          <b>บ้านที่ไม่มีคนเข้าจะไม่ถูกลบอัตโนมัติ</b> เจ้าของบ้านลบได้ทุกเมื่อโดยพิมพ์ชื่อบ้านเพื่อยืนยัน ผู้ดูแลระบบลบได้เมื่อมีคำขอเท่านั้น
          ข้อมูลทั้งหมดจะหายไป ทั้งรายชื่อสมาชิก แชท ข้อความส่วนตัว โน้ต นัด ข้อมูลห้องประชุม ไฟล์ ชิป ผลเกม และการแจ้งเตือนของบ้าน
        </p>
        <ExitReport />
        <h2>คุกกี้และสถิติ</h2>
        <ul>
          <li>
            <code>tw_session</code> ทำให้ระบบจำคุณได้ ในคุกกี้มีรหัสผู้ใช้ ชื่อที่แสดง หน้าตาตัวละคร ผู้ให้บริการที่ใช้เข้าสู่ระบบ (ถ้ามี)
            และรหัสสุ่มของการเข้าสู่ระบบครั้งนั้น เก็บ 1 ปี
          </li>
          <li>
            <code>tw_oauth</code> ใช้ระหว่างเข้าสู่ระบบ เก็บ 10 นาที
          </li>
          <li>
            หากเว็บนี้ใช้ Google Analytics จะมีคุกกี้วิเคราะห์ <code>_ga</code> และ <code>_ga_*</code> ของเว็บนี้เพิ่ม เก็บ 2 ปี
          </li>
        </ul>
        <p>
          สถิติการเข้าชมของ Cloudflare ไม่ใช้คุกกี้ เราไม่มีคุกกี้โฆษณา ไม่ขายข้อมูลและไม่ใช้ข้อมูลทำโฆษณา
          การนับวันร่วมกิจกรรมใช้เฉพาะในสมุดประจำบ้านของคุณ
        </p>

        <h2>ฐานทางกฎหมาย</h2>
        <ul>
          <li>
            <b>เพื่อให้บริการตามที่คุณขอ</b> (มาตรา 24(3)): สร้างและเข้าบ้าน แชท คุย ประชุม เล่นเกม ฟังเพลง แชร์ไฟล์ นัดวง
            และแจ้งเตือนที่คุณเปิดเอง
          </li>
          <li>
            <b>ประโยชน์โดยชอบด้วยกฎหมาย</b> (มาตรา 24(5)): ความปลอดภัย กันสแปม แก้ปัญหาระบบ สถิติการเข้าชมแบบรวม
            การดูการใช้งานรายคนเพื่อดูแลและปรับปรุงบริการ และสถิติการใช้งานผ่าน Google Analytics
          </li>
        </ul>
        <p>ก่อนเข้าบ้าน ต้องตั้งชื่อให้เพื่อนจำคุณได้ ใช้ชื่อเล่นหรือชื่อสมมติก็ได้</p>

        <h2>ใครเห็นข้อมูลของคุณ</h2>
        <ul>
          <li>
            <b>สมาชิกในบ้านเดียวกัน</b> เห็นชื่อ หน้าตา แชททั้งบ้าน โน้ต ไฟล์ นัด บันทึกห้องประชุม (อัปเดต วาระ งาน และสรุป) คิวเพลง ชิป
            ตารางลีก และเข็มกลัดที่คุณเลือกติดในบ้านนั้น
          </li>
          <li>
            <b>ห้องแชท</b> ทุกคนในบ้านอ่านประวัติห้องเปิดได้ก่อนเข้าร่วม ส่วนข้อความห้องส่วนตัวและไฟล์ในห้องแชทเห็นได้เฉพาะสมาชิกห้อง เจ้าของบ้าน
            และคนที่มีสิทธิ์อ่านทุกห้อง
          </li>
          <li>
            <b>แชทส่วนตัว</b> เฉพาะคู่สนทนาที่เห็นข้อความ รูป และไฟล์ แชทกลุ่มส่วนตัวเห็นเฉพาะสมาชิกกลุ่ม
          </li>
          <li>
            <b>แชทห้องประชุมและโต๊ะเกม</b> คนในห้องประชุมอ่านแชทห้องนั้นได้ คนที่เปิดโต๊ะเกมอ่านแชทของโต๊ะนั้นได้
          </li>
          <li>
            <b>เสียง วิดีโอ และการแชร์จอ</b> เมื่อคุณเปิดไมค์ กล้อง หรือแชร์จอ ผู้รับคือคนใกล้ตัว คู่สนทนา คนในกลุ่มคุยเดียวกัน คนที่นั่งโต๊ะเกมเดียวกัน
            หรือคนที่อยู่ในคอลทั้งบ้านด้วยกัน ขึ้นอยู่กับวิธีคุย ห้องที่สร้างเอง ห้องกระซิบ และห้องประชุมกั้นเสียงรอบตัว แต่คอลและโต๊ะเกมยังคุยข้ามห้องได้
          </li>
          <li>
            <b>ผู้ดูแลระบบของเว็บนี้</b> เห็นการใช้งานรายคนพร้อมชื่อตามตารางข้างบน ในหน้าติดตามระบบที่ต้องเข้าสู่ระบบผ่าน Cloudflare Access
            โดยไม่เห็นเนื้อหาข้อความ เสียง ภาพ หรือไฟล์
          </li>
          <li>
            <b>เพื่อนที่คุยด้วยเสียงหรือวิดีโอ</b> อาจเห็น IP address ของคุณ เพราะการเชื่อมต่อส่งตรงระหว่างเครื่อง
          </li>
          <li>
            <b>ผู้ให้บริการที่เราใช้</b>: Cloudflare (เซิร์ฟเวอร์ ฐานข้อมูล เครื่องช่วยเชื่อมต่อและเครื่องส่งต่อสัญญาณเสียงและวิดีโอ สถิติการเข้าชม
            และการส่งอีเมลแจ้งเตือน), Google Fonts (เบราว์เซอร์ของคุณโหลดฟอนต์จาก Google), LINE, Google, Facebook (Meta),
            Discord, Microsoft หรือ GitHub (เฉพาะเมื่อคุณเลือกเข้าสู่ระบบด้วยบัญชีนั้น) LINE (ข้อความแจ้งเตือนนัดในกลุ่มที่ผูกไว้) และ Google
            Analytics (สถิติการใช้งาน ถ้าเว็บนี้เปิดใช้ เบราว์เซอร์ของคุณโหลดสคริปต์และส่งสถิติไปที่ Google โดยตรง)
          </li>
          <li>
            <b>บริการแจ้งเตือนของเบราว์เซอร์</b> เฉพาะเมื่อคุณเปิดแจ้งเตือน: Google (Chrome, Edge บน Android, Opera และ Samsung
            Internet), Mozilla (Firefox), Apple (Safari) หรือ Microsoft (Edge บน Windows) ตามเบราว์เซอร์ที่คุณใช้
            ส่งแจ้งเตือนต่อไปที่เครื่องของคุณ บริการเหล่านี้เห็นที่อยู่สำหรับส่งและเวลาที่ส่ง แต่อ่านเนื้อหาไม่ได้เพราะเข้ารหัส ส่วนแอป Android
            รับแจ้งเตือนผ่าน Firebase Cloud Messaging ของ Google ซึ่งเห็นรหัสของเครื่อง ชื่อบ้าน รหัสบ้านและห้อง และเวลา
            แต่ไม่เห็นตัวอย่างข้อความหรือชื่อผู้ส่ง
          </li>
          <li>
            <b>ผู้ให้บริการอีเมลของคุณ</b> เฉพาะเมื่อคุณเปิดแจ้งเตือนทางอีเมล: เก็บและอ่านอีเมลที่เราส่งได้เหมือนอีเมลอื่นของคุณ
            การลบข้อมูลในตั้งวงไม่ลบอีเมลที่ส่งไปแล้ว
          </li>
          <li>
            <b>Paxa Labs</b> เมื่อถอดเสียงในเครื่องหรือเปิดร่างคำบรรยายสด เบราว์เซอร์จะดาวน์โหลดและแคชโมเดล ผู้ให้บริการดาวน์โหลดอาจเห็น
            IP ของคุณ เราไม่ส่งเสียงหรือร่างให้ Paxa Labs ร่างส่วนตัวจะหายเมื่อปิดแผง แต่ไมค์ประชุมที่เปิดอยู่ยังส่งเสียงให้ห้องและถอดเสียงตามข้างต้น
            การพูดฝากที่โต๊ะใช้ไมค์แยกชั่วคราวเมื่อปิดไมค์ในบ้าน คำค้นที่ส่งให้ระบบค้นงานไม่ถูกบันทึกเป็นประวัติ
          </li>
          <li>
            <b>ผู้ช่วยโครงการ AI และค้นหาความรู้ AI</b> ประมวลผลในอุปกรณ์จากข้อมูลโครงการและบันทึกประชุมบางส่วนที่คุณมีสิทธิ์เห็นในขณะนั้น
            ระบบไม่ส่งคำค้นหรือข้อมูลให้บริการ AI ภายนอก ข้อมูลที่คุณนำไปบันทึกหรือส่งต่อจะใช้สิทธิ์และระยะเวลาเก็บของปลายทาง
          </li>
          <li>
            <b>พื้นที่ทีม</b> หากเลือกแชร์เวลาว่าง ระบบขออ่านเวลาว่างจากปฏิทินหลักของ Google ครั้งเดียว ไม่เก็บรายละเอียดนัดหรือโทเคนไว้ใช้ต่อ
            การเชื่อม Trello หรือ GitHub ทำให้คนในโครงการอ่านข้อมูลที่นำเข้าได้แม้ไม่มีสิทธิ์ที่ต้นทาง ผู้ดูแลอาจยืนยันสร้างหรือแก้รายการที่ต้นทาง
            หรือส่งข้อความไป Slack และ LINE ตามปลายทางที่กำหนด ทางลัด Slack ส่งข้อมูลข้อความให้ระบบคัดเฉพาะลิงก์ไว้ชั่วคราว
            เมื่อผู้ดูแลยืนยันส่งอัตโนมัติเป็นรายกฎ สมาชิกช่อง Slack จะเห็นประเภทเหตุการณ์ จำนวน และรหัสอ้างอิงของรายการที่ตรงกับกฎ
            การปิดกฎอัตโนมัติหรือ Slack จะยกเลิกสิทธิ์ส่งอัตโนมัติ การลบข้อมูลในตั้งวงไม่ลบสำเนาที่บริการภายนอก
          </li>
          <li>
            <b>สรุปประชุมด้วย AI</b> เมื่อผู้ที่อยู่ในห้องเลือกให้ AI ช่วยร่าง ระบบจะอ่านบทถอดเสียงในรอบหรือช่วงเวลาที่เลือกได้สูงสุด 12,000 ช่วง
            ตัดคำรับสั้น ๆ และข้อความซ้ำติดกันออก แล้วส่งทุกช่วงที่มีเนื้อหาให้ Pathumma บนเครื่อง GPU ที่ตั้งวงเชื่อมไว้ ระบบอาจปรับคำเฉพาะก่อนสรุป
            ผู้ขอร่างตรวจคำพูดต้นฉบับ เวลา และคำที่ปรับได้ในหน้าตรวจร่าง ข้อมูลอ้างอิงส่วนนี้จะไม่ถูกแนบเมื่อคัดลอกหรือส่งสรุปไป Slack
            ร่างอาจคลาดเคลื่อน ควรตรวจสอบก่อนแชร์
          </li>
          <li>
            <b>ห้องประชุมที่เชื่อมบอร์ดงาน</b> หลังประชุม ระบบส่งบทถอดเสียงของประชุมนั้น ชื่อที่แสดงของคนในประชุมและในบอร์ด
            กับชื่อการ์ดของบอร์ดให้ Pathumma บนเครื่องเดียวกันโดยอัตโนมัติ แล้วนำผลไปอัปเดตการ์ดหรือให้คนตรวจก่อนตามที่ห้องตั้งไว้
            แถบในห้องประชุมบอกว่าห้องเชื่อมบอร์ดอยู่ สมาชิกบอร์ดเลิกเชื่อมได้ทุกเมื่อ
          </li>
          <li>
            <b>Slack</b> ในห้องที่เชื่อม Slack ผู้เริ่ม Daily ตรวจ แก้ไข และยืนยันส่งสรุปของทั้งห้องได้หลังจบรอบ
            เจ้าของบ้านในห้องนั้นยังเลือกส่งสรุปการประชุมนอกช่วง Daily ได้ ร่างอาจมีชื่อ สรุปจาก AI ข้อความที่คัดจากบทถอดเสียง อัปเดต ปัญหา
            ผู้ช่วยและรายละเอียดส่งต่องาน ผู้ที่เห็นช่อง Slack อาจไม่ได้อยู่ในบ้าน และจะเห็นหัวข้อพร้อมวันเวลาและข้อความที่ผู้ส่งยืนยัน
            ระบบไม่แนบเสียงหรือบทถอดเสียงทั้งฉบับ การลบข้อมูลในตั้งวงไม่ลบสำเนาบน Slack หากต้องการลบให้ติดต่อผู้ดูแลช่อง
          </li>
          <li>
            <b>YouTube</b> เมื่อเปิดดูคิวเพลง เบราว์เซอร์โหลดภาพปกจาก i.ytimg.com ทำให้ YouTube เห็น IP และชนิดเบราว์เซอร์ของคุณ
            เราไม่ส่งที่อยู่หน้าเว็บไปด้วย ตัวเล่นเปิดเมื่อกด “ฟังด้วย” เท่านั้น โดยโหลดสคริปต์จาก youtube.com และเล่นในโหมดไม่ใช้คุกกี้ผ่าน
            youtube-nocookie.com อาจมีโฆษณาตามนโยบายของ Google เซิร์ฟเวอร์ของเราส่งคำค้นและรหัสวิดีโอที่ต้องการเพิ่มไปยัง YouTube
            โดยไม่ส่ง IP ของคุณ
          </li>
          <li>
            <b>หน่วยงานของรัฐ</b> เฉพาะเมื่อกฎหมายบังคับ
          </li>
        </ul>

        <h2>การส่งข้อมูลไปต่างประเทศ</h2>
        <p>
          Cloudflare เก็บและประมวลผลข้อมูลบนเครือข่ายทั่วโลก ข้อมูลจึงอาจอยู่บนเซิร์ฟเวอร์นอกประเทศไทย โดยอยู่ภายใต้ข้อตกลงคุ้มครองข้อมูลของ
          Cloudflare ที่ใช้มาตรการคุ้มครองตามมาตรฐานสากล ฐานข้อมูลของบ้าน บัญชี และไฟล์ ถูกขอให้สร้างในภูมิภาคเอเชียแปซิฟิก
          แต่ไม่มีการรับประกันว่าจะอยู่ในประเทศไทย ผู้ให้บริการอื่นในหัวข้อก่อนหน้าก็อาจประมวลผลข้อมูลนอกประเทศไทยเช่นกัน
          ตามนโยบายของผู้ให้บริการนั้น
        </p>

        <h2>การรักษาความปลอดภัย</h2>
        <p>
          ทุกการเชื่อมต่อใช้ HTTPS คุกกี้ลงลายมือชื่อและสคริปต์ในหน้าเว็บอ่านไม่ได้ เข้าบ้านได้เฉพาะคนที่ได้รับลิงก์ชวนซึ่งมีวันหมดอายุ
          ไฟล์เปิดได้เฉพาะสมาชิกบ้านที่เห็นแชทที่ส่งไฟล์นั้น เสียงและวิดีโอเข้ารหัสระหว่างส่ง ถ้าเกิดเหตุละเมิดข้อมูลส่วนบุคคล
          เราจะแจ้งสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคลภายใน 72 ชั่วโมงตามที่กฎหมายกำหนด
        </p>

        <h2>สิทธิ์ของคุณ และวิธีใช้สิทธิ์</h2>
        <ul>
          <li>
            <b>ขอเข้าถึงและขอสำเนา</b> (มาตรา 30) และ <b>ขอรับหรือโอนข้อมูล</b> (มาตรา 31): ดูแชท ไฟล์ และประวัติชิปของคุณได้ในแอป
            หรือขอผ่านช่องทางติดต่อด้านบน
          </li>
          <li>
            <b>ขอแก้ไขให้ถูกต้อง</b> (มาตรา 35): แก้ชื่อและหน้าตาได้เองที่เมนูชื่อของคุณ → "โปรไฟล์" หน้าแรก
          </li>
          <li>
            <b>ขอให้ลบ</b> (มาตรา 33): ทำได้เองในแอป
            <ul>
              <li>
                ในบ้าน เปิดเมนู อื่น ๆ แล้วกด "ออกและลบข้อมูลของฉัน" (เจ้าของบ้านต้องโอนบ้านให้สมาชิกคนอื่นก่อน) สิ่งที่เป็นของบ้าน เช่น
                เส้นบนไวท์บอร์ด เฟอร์นิเจอร์ ห้อง และพื้นที่ที่คุณสร้าง ยังอยู่ในบ้าน
              </li>
              <li>ลบข้อความ โน้ต นัด และไฟล์ของตัวเองได้ทุกเมื่อ</li>
              <li>ถอดเข็มกลัดได้ในสมุดประจำบ้าน การลบข้อความหรือโน้ตไม่เปลี่ยนจำนวนวันที่นับแล้ว สมุดจะถูกลบเมื่อออกจากบ้าน</li>
              <li>ปิดแจ้งเตือนได้ที่กระดิ่งในบ้าน (ที่อยู่สำหรับส่งแจ้งเตือนของเครื่องนั้นถูกลบทันที)</li>
              <li>
                ยกเลิกผูกบัญชีที่ใช้เข้าสู่ระบบ (LINE, Google, Facebook, Discord, Microsoft หรือ GitHub) ได้ที่เมนูชื่อของคุณ → "บัญชีของฉัน"
                หน้าแรก
              </li>
              <li>เจ้าของบ้านลบบ้านทั้งหลังได้ที่ สมาชิก</li>
              <li>
                ถ้าถูกเชิญออกจากบ้านแล้วเข้าไปลบเองไม่ได้ ขอผ่านช่องทางติดต่อด้านบน ผู้ดูแลระบบลบให้ได้ (บ้านยังเก็บรหัสผู้ใช้ไว้เพื่อกันไม่ให้กลับเข้ามา
                แต่เปลี่ยนชื่อเป็น "ลบข้อมูลแล้ว")
              </li>
              <li>ลบทุกอย่างพร้อมกันที่ปุ่มท้ายหน้านี้</li>
            </ul>
          </li>
          <li>
            <b>คัดค้าน</b> (มาตรา 32) และ <b>ขอให้ระงับการใช้</b> (มาตรา 34): ขอผ่านช่องทางติดต่อด้านบน
          </li>
          <li>
            <b>ร้องเรียน</b> (มาตรา 73) ต่อสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.){' '}
            <a href="https://www.pdpc.or.th" target="_blank" rel="noopener noreferrer">
              pdpc.or.th
            </a>
          </li>
        </ul>
        <p>เราจะตอบคำขอภายใน 30 วันนับจากวันที่ได้รับ ถ้าทำตามคำขอไม่ได้ จะแจ้งเหตุผลให้ทราบ</p>

        <h2>ผู้เยาว์</h2>
        <p>ถ้าคุณยังเป็นผู้เยาว์ ควรให้ผู้ปกครองรับทราบก่อนใช้งาน</p>

        <h2>การเปลี่ยนแปลงนโยบายนี้</h2>
        <p>ถ้าเราแก้ไขนโยบายนี้ จะเปลี่ยนวันที่ "ปรับปรุงล่าสุด" ด้านบน และถ้าเป็นเรื่องสำคัญจะแจ้งในแอปด้วย</p>
      </article>
      {me.value && <EraseAll key={me.value.uid} uid={me.value.uid} />}
    </main>
  );
}
