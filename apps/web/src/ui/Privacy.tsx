import { useEffect, useState } from 'preact/hooks';
import { api, errorText } from '../lib/api';
import { knownHouses, me, navigate, toast } from '../lib/store';
import { ConfirmButton, Icon } from './common';

/** Date of the latest change to this notice. Update it whenever the text below changes. */
const UPDATED = '2026-11-21';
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
      ผู้ให้บริการยังไม่ได้ระบุช่องทางเฉพาะ ติดต่อผ่านหน้าโครงการ{' '}
      <a href={SOURCE} target="_blank" rel="noopener noreferrer">
        บน GitHub
      </a>{' '}
      ได้ (ขอให้แจ้งแค่ว่าต้องการติดต่อเรื่องข้อมูลส่วนบุคคล อย่าเขียนข้อมูลส่วนตัวลงในหน้าสาธารณะ)
    </>
  );
}

/** In-app link to /privacy that keeps the single-page app (and an open call) alive. */
export function PrivacyLink({ children = 'นโยบายความเป็นส่วนตัว' }: { children?: string }) {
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

/** Erase everything this device knows about: leave each house with erasure, then delete the account. */
function EraseAll() {
  const [busy, setBusy] = useState(false);
  if (!me.value) return null;
  const owned = knownHouses.value.filter((h) => h.role === 'owner');
  const run = async () => {
    setBusy(true);
    try {
      for (const h of knownHouses.value) {
        await api.forgetMe(h.id).catch((e: unknown) => {
          // a house that is gone, or one we were already removed from, has nothing left to erase
          const code = (e as { code?: string }).code;
          if (code !== 'no_house' && code !== 'not_member' && code !== 'banned') throw e;
        });
      }
      await api.deleteAccount();
      try {
        for (const k of Object.keys(localStorage)) if (k.startsWith('tw-')) localStorage.removeItem(k);
      } catch {
        // storage disabled: nothing was kept there
      }
      knownHouses.value = [];
      me.value = null;
      toast('ลบข้อมูลของคุณแล้ว');
      navigate('/');
    } catch (e) {
      toast(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <section class="px home-card erase-all" aria-labelledby="erase-all">
      <h2 id="erase-all">ลบข้อมูลของฉันทั้งหมด</h2>
      <p>
        ออกจากทุกบ้านที่เครื่องนี้รู้จัก พร้อมลบแชท โน้ต นัด การตอบนัด ไฟล์ และแถวในตารางลีกของคุณ แล้วลบบัญชีที่ผูกกับ Google/LINE และออกจากระบบ
      </p>
      {owned.length > 0 ? (
        <p class="warn">
          คุณยังเป็นเจ้าของ {owned.map((h) => h.name).join(', ')} · เข้าไปที่ สมาชิก แล้วโอนบ้านให้เพื่อน หรือลบบ้านก่อน
        </p>
      ) : (
        <ConfirmButton
          class="btn danger"
          label={busy ? 'กำลังลบ…' : 'ลบข้อมูลของฉันทั้งหมด'}
          confirm="กดอีกครั้งเพื่อลบ (ย้อนกลับไม่ได้)"
          onConfirm={() => void run()}
        />
      )}
      <p class="fine">
        บ้านที่เคยเข้าจากเครื่องอื่นแต่ไม่อยู่ในรายการของเครื่องนี้ ให้เปิดบ้านนั้นแล้วใช้ "ออกและลบข้อมูลของฉัน" ในเมนู อื่น ๆ หรือติดต่อผู้ให้บริการ
      </p>
    </section>
  );
}

/** Privacy notice under Thailand's Personal Data Protection Act B.E. 2562 (2019), section 23. */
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
    <main class="home privacy">
      <header class="home-head">
        <button type="button" class="btn sm" onClick={() => navigate('/')}>
          <Icon name="back" /> กลับหน้าแรก
        </button>
      </header>
      <article class="px home-card policy">
        <h1>นโยบายความเป็นส่วนตัว</h1>
        <p class="muted">ปรับปรุงล่าสุด {updated}</p>
        <p>
          {app} เป็นบ้านออนไลน์ให้ก๊วนเพื่อนมาคุยและเล่นไพ่ด้วยกัน หน้านี้บอกว่าเราเก็บข้อมูลอะไร ใช้ทำอะไร เก็บนานแค่ไหน ใครเห็นได้บ้าง
          และคุณทำอะไรกับข้อมูลของตัวเองได้ ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล พ.ศ. 2562 (PDPA)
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
        <div class="ltwrap">
          <table class="policy-table">
            <thead>
              <tr>
                <th>ข้อมูล</th>
                <th>ใช้ทำอะไร</th>
                <th>เก็บนานแค่ไหน</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>ชื่อที่แสดง หน้าตาตัวละคร และรหัสผู้ใช้แบบสุ่ม</td>
                <td>ให้เพื่อนรู้ว่าเป็นคุณ และจำคุณได้เมื่อกลับมา</td>
                <td>ในคุกกี้ของเครื่องคุณ 1 ปี · ในรายชื่อสมาชิกของบ้าน จนกว่าคุณจะออกหรือบ้านถูกลบ</td>
              </tr>
              <tr>
                <td>แชท (ทั้งบ้านและคนใกล้ ๆ)</td>
                <td>ส่งข้อความถึงเพื่อนในบ้าน</td>
                <td>300 ข้อความล่าสุดของแต่ละบ้าน ข้อความที่เก่ากว่านั้นถูกลบเอง</td>
              </tr>
              <tr>
                <td>โน้ตบนบอร์ด ภาพบนไวท์บอร์ด และภาพวาดทายคำ</td>
                <td>ใช้ร่วมกันในบ้าน</td>
                <td>โน้ต 60 อันล่าสุด · ไวท์บอร์ด 800 เส้นล่าสุด ไม่ระบุว่าใครวาด · ภาพวาดทายคำล้างทุกตา</td>
              </tr>
              <tr>
                <td>นัดวงและการตอบนัด</td>
                <td>นัดเวลาเล่นกัน</td>
                <td>ลบเองหลังเวลานัดผ่านไป 7 วัน</td>
              </tr>
              <tr>
                <td>ไฟล์ที่แชร์</td>
                <td>ส่งไฟล์ให้เพื่อนในบ้าน</td>
                <td>30 วัน หรือจนกว่าพื้นที่บ้านเกิน 100 MB แล้วไฟล์เก่าสุดถูกลบก่อน</td>
              </tr>
              <tr>
                <td>ชิปในเกม ประวัติชิป ผลแต่ละตา และตารางลีก</td>
                <td>เล่นเกมและนับคะแนนในบ้าน ชิปไม่มีมูลค่าเป็นเงิน</td>
                <td>จนกว่าบ้านถูกลบ · ผลย้อนหลังสูงสุด 200 ตาต่อโต๊ะ · สรุปรายวัน 60 วัน</td>
              </tr>
              <tr>
                <td>เสียง วิดีโอ และการแชร์จอ</td>
                <td>คุยกับเพื่อนที่อยู่ใกล้กันในบ้าน</td>
                <td>
                  ไม่บันทึก ส่งตรงระหว่างเครื่องแบบเข้ารหัส ถ้าต่อตรงไม่ได้และเว็บนี้เปิดใช้เครื่องส่งต่อ (TURN) ของ Cloudflare
                  จะส่งผ่านเครื่องนั้นแบบเข้ารหัส ซึ่งไม่บันทึกเช่นกัน
                </td>
              </tr>
              <tr>
                <td>ตำแหน่งตัวละครในบ้าน</td>
                <td>ให้เพื่อนเห็นว่าคุณอยู่ตรงไหน</td>
                <td>ไม่บันทึก ส่งให้คนในบ้านตอนนั้นเท่านั้น</td>
              </tr>
              <tr>
                <td>ถ้าเข้าสู่ระบบด้วย Google หรือ LINE: รหัสผู้ใช้จากผู้ให้บริการนั้นและชื่อที่แสดง</td>
                <td>ใช้บัญชีเดิมในเครื่องอื่น เราไม่ขออีเมลและไม่โพสต์อะไรแทนคุณ</td>
                <td>เก็บรหัสในรูปที่แปลงกลับไม่ได้ (HMAC) จนกว่าคุณจะลบบัญชี</td>
              </tr>
              <tr>
                <td>ถ้าบ้านผูกกลุ่ม LINE: รหัสกลุ่ม LINE</td>
                <td>ส่งข้อความนัดและเตือนก่อนเริ่มเข้ากลุ่ม บอทอ่านเฉพาะคำสั่งผูกกลุ่ม ไม่เก็บข้อความอื่นในกลุ่ม</td>
                <td>จนกว่าจะเลิกผูกหรือลบบ้าน</td>
              </tr>
              <tr>
                <td>ข้อมูลทางเทคนิค เช่น IP address และรายละเอียดคำขอ</td>
                <td>กันการใช้งานถี่ผิดปกติ ดูแลความปลอดภัย และแก้ปัญหาระบบ</td>
                <td>บันทึกการทำงานของระบบเก็บไม่เกิน 7 วัน</td>
              </tr>
              <tr>
                <td>ในเครื่องของคุณ: รายชื่อบ้านที่เคยเข้า การตั้งค่าไมค์ กล้อง เสียง และโหมดสี</td>
                <td>จำการตั้งค่าของคุณ ไม่ถูกส่งมาที่เซิร์ฟเวอร์</td>
                <td>จนกว่าคุณจะล้างข้อมูลเว็บไซต์ในเบราว์เซอร์</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p>
          คุกกี้ที่ใช้มีเฉพาะที่จำเป็น: <code>tw_session</code> จำว่าคุณคือใคร (1 ปี) และ <code>tw_oauth</code> ใช้ระหว่างเข้าสู่ระบบ (10
          นาที) ไม่มีคุกกี้โฆษณาหรือคุกกี้วิเคราะห์ เราไม่ขายข้อมูล ไม่ใช้ทำโฆษณา และไม่ทำโปรไฟล์ของคุณ
        </p>

        <h2>ฐานทางกฎหมาย</h2>
        <ul>
          <li>
            <b>เพื่อให้บริการตามที่คุณขอ</b> (มาตรา 24(3)): สร้างและเข้าบ้าน แชท คุย เล่นเกม แชร์ไฟล์ นัดวง
          </li>
          <li>
            <b>ประโยชน์โดยชอบด้วยกฎหมาย</b> (มาตรา 24(5)): ความปลอดภัย กันสแปม และแก้ปัญหาระบบ
          </li>
        </ul>
        <p>คุณต้องตั้งชื่อที่แสดงก่อนใช้งาน เพื่อให้เพื่อนในบ้านรู้ว่าเป็นใคร จะใช้ชื่อเล่นหรือชื่อสมมติก็ได้ ถ้าไม่ตั้งชื่อจะเข้าบ้านไม่ได้</p>

        <h2>ใครเห็นข้อมูลของคุณ</h2>
        <ul>
          <li>
            <b>สมาชิกในบ้านเดียวกัน</b> เห็นชื่อ หน้าตา แชท โน้ต ไฟล์ นัด ชิป และตารางลีกในบ้านนั้น
            คนที่อยู่ใกล้กันในบ้านได้ยินเสียงและเห็นวิดีโอของคุณเมื่อคุณเปิดไมค์หรือกล้อง
          </li>
          <li>
            <b>เพื่อนที่คุยด้วยเสียงหรือวิดีโอ</b> อาจเห็น IP address ของคุณ เพราะการเชื่อมต่อส่งตรงระหว่างเครื่อง
          </li>
          <li>
            <b>ผู้ให้บริการที่เราใช้</b>: Cloudflare (เซิร์ฟเวอร์ ฐานข้อมูล และเครื่องส่งต่อสัญญาณเสียง), Google Fonts
            (เบราว์เซอร์ของคุณโหลดฟอนต์จาก Google), Google หรือ LINE (เฉพาะเมื่อคุณเลือกเข้าสู่ระบบด้วยบัญชีนั้น) และ LINE
            (ข้อความแจ้งเตือนนัดในกลุ่มที่ผูกไว้)
          </li>
          <li>
            <b>หน่วยงานของรัฐ</b> เฉพาะเมื่อกฎหมายบังคับ
          </li>
        </ul>

        <h2>การส่งข้อมูลไปต่างประเทศ</h2>
        <p>
          Cloudflare เก็บและประมวลผลข้อมูลบนเครือข่ายทั่วโลก ข้อมูลจึงอาจอยู่บนเซิร์ฟเวอร์นอกประเทศไทย โดยอยู่ภายใต้ข้อตกลงคุ้มครองข้อมูลของ
          Cloudflare ที่ใช้มาตรการคุ้มครองตามมาตรฐานสากล
        </p>

        <h2>การรักษาความปลอดภัย</h2>
        <p>
          ทุกการเชื่อมต่อใช้ HTTPS คุกกี้ลงลายมือชื่อและสคริปต์ในหน้าเว็บอ่านไม่ได้ เข้าบ้านได้เฉพาะคนที่ได้รับลิงก์ชวน ไฟล์เปิดได้เฉพาะสมาชิกบ้าน
          เสียงและวิดีโอเข้ารหัสระหว่างเครื่อง ถ้าเกิดเหตุละเมิดข้อมูลส่วนบุคคล เราจะแจ้งสำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคลภายใน 72
          ชั่วโมงตามที่กฎหมายกำหนด
        </p>

        <h2>สิทธิ์ของคุณ และวิธีใช้สิทธิ์</h2>
        <ul>
          <li>
            <b>ขอเข้าถึงและขอสำเนา</b> (มาตรา 30) และ <b>ขอรับหรือโอนข้อมูล</b> (มาตรา 31): ดูแชท ไฟล์ และประวัติชิปของคุณได้ในแอป
            หรือขอผ่านช่องทางติดต่อด้านบน
          </li>
          <li>
            <b>ขอแก้ไขให้ถูกต้อง</b> (มาตรา 35): แก้ชื่อและหน้าตาได้เองที่ "แก้โปรไฟล์" หน้าแรก
          </li>
          <li>
            <b>ขอให้ลบ</b> (มาตรา 33): ทำได้เองในแอป
            <ul>
              <li>ในบ้าน เปิดเมนู อื่น ๆ แล้วกด "ออกและลบข้อมูลของฉัน"</li>
              <li>ลบไฟล์ที่ตัวเองแชร์ได้ทุกเมื่อ</li>
              <li>เจ้าของบ้านลบบ้านทั้งหลังได้ที่ สมาชิก</li>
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
      <EraseAll />
    </main>
  );
}
