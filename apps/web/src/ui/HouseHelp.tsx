import { useState } from 'preact/hooks';
import { storeGet, storeSet } from '../lib/util';
import { Icon, Modal } from './common';
import { GAME_ENTRIES, GAME_INFO } from './Games';
import { PIP_SUPPORTED } from './PipPopup';

export function BreakModal({ onClose, onBreak }: { onClose: () => void; onBreak: () => void }) {
  const [every, setEvery] = useState(() => storeGet<number>('tw-break', 120));
  return (
    <Modal open onClose={onClose} icon="coffee" title="พักสายตาหน่อยไหม" size="sm">
      <div class="breakc">
        <p>อยู่ในบ้านมาสักพักแล้ว ลุกยืดเส้น ดื่มน้ำ แล้วค่อยกลับมาล้อมวงต่อ</p>
        <fieldset class="chipset">
          <legend>เตือนให้พักทุก</legend>
          {[
            [60, '1 ชั่วโมง'],
            [120, '2 ชั่วโมง'],
            [0, 'ไม่ต้องเตือน'],
          ].map(([v, name]) => (
            <button
              type="button"
              key={v}
              aria-pressed={every === v}
              onClick={() => {
                setEvery(v as number);
                storeSet('tw-break', v as number);
              }}
            >
              {name}
            </button>
          ))}
        </fieldset>
        <div class="breakc-acts">
          <button type="button" class="btn" onClick={onClose}>
            เล่นต่อ
          </button>
          <button type="button" class="btn primary" onClick={onBreak}>
            พักสักครู่
          </button>
        </div>
      </div>
    </Modal>
  );
}

const HELP_TABS = [
  ['start', 'เริ่มต้น', 'compass'],
  ['talk', 'คุยกัน', 'chat'],
  ['home', 'บ้านและห้อง', 'door'],
  ['games', 'เกม', 'cards'],
] as const;
type HelpTab = (typeof HELP_TABS)[number][0];
export function HelpModal({ onClose }: { onClose: () => void }) {
  // opens on the tab read last time
  const [tab, setTabState] = useState<HelpTab>(() => {
    const t = storeGet<string>('tw-help-tab', 'start');
    return HELP_TABS.some(([k]) => k === t) ? (t as HelpTab) : 'start';
  });
  const setTab = (t: HelpTab) => {
    setTabState(t);
    storeSet('tw-help-tab', t);
  };
  return (
    <Modal open onClose={onClose} icon="help" title="วิธีเล่น" size="md">
      <div class="help">
        <div class="tabs htabs" role="tablist" aria-label="หัวข้อวิธีเล่น">
          {HELP_TABS.map(([k, label, icon]) => (
            <button
              key={k}
              type="button"
              role="tab"
              aria-label={label}
              aria-selected={tab === k}
              onClick={() => setTab(k)}
            >
              <Icon name={icon} />
              <span>{label}</span>
            </button>
          ))}
        </div>
        {tab === 'start' && (
          <div role="tabpanel" aria-label="เริ่มต้น">
            <ul>
              <li>
                <b>เดิน</b> WASD หรือลูกศร (กด Shift ค้างเพื่อวิ่ง) หรือคลิกที่พื้น
              </li>
              <li>
                <b>คุยเสียง</b> เปิดไมค์แล้วเดินเข้าใกล้เพื่อน คนที่อยู่ในวงรอบตัวจะได้ยินกัน ยิ่งใกล้ยิ่งดัง
              </li>
              <li>
                <b>ขนาดวงเสียง</b> ปรับได้ที่ "ตั้งค่าเสียง" (สองคน · เล็ก · กลาง · กว้าง) ถ้าวงของใครเล็กกว่า
                ทั้งสองฝั่งจะได้ยินกันแค่ในวงที่เล็กกว่านั้น
              </li>
              <li>
                <b>สถานะ</b> ตั้งป้ายเหนือชื่อ คนในบ้านเห็น หายเองใน 8 ชั่วโมง · <b>โฟกัส</b> ไม่ต้องได้ยินเสียงคนรอบตัว
              </li>
              <li>
                <b>ปาของ · ความรู้สึก</b> ปุ่มที่แถบล่าง ปาของใส่เพื่อนที่อยู่ใกล้ หรือแสดงความรู้สึกเหนือหัวตัวเอง
              </li>
            </ul>
            <p class="help-keys">
              <span>
                <kbd>E</kbd> ใช้ของตรงหน้า
              </span>
              <span>
                <kbd>Enter</kbd> เปิดแชท
              </span>
              <span>
                <kbd>Space</kbd> ค้างเพื่อพูด (โหมดกดค้าง)
              </span>
              <span>
                <kbd>Esc</kbd> ปิดเมนู
              </span>
            </p>
          </div>
        )}
        {tab === 'talk' && (
          <ul role="tabpanel" aria-label="คุยกัน">
            <li>
              <b>ห้องประชุม</b> คุยพร้อมกันได้สูงสุด 8 คน คนนอกห้องไม่ได้ยิน มี 2 แบบ: <b>ประชุมออนไลน์</b> จอประชุมเต็มจอ หรือ{' '}
              <b>นั่งในห้อง</b> นั่งรอบโต๊ะบนแผนที่ (เดินเข้าประตูก็เป็นแบบนี้) สลับได้ตลอด
            </li>
            <li>
              <b>ในห้องประชุม</b> แชร์จอ · ไวท์บอร์ด (กดที่กระดานบนผนัง) · แชทของห้อง · ยกมือ · Daily standup จับเวลาคนละรอบ
              พร้อมจดวาระและงาน
            </li>
            <li>
              <b>ล็อกห้องประชุม</b> คนในห้องกดล็อกได้ คนข้างนอกต้องเคาะประตูให้คนในห้องเปิด ออกกันหมดแล้วปลดล็อกเอง
            </li>
            <li>
              <b>คอลรวม</b> ทุกคนที่กดเข้าคอลได้ยินกันทั้งบ้าน ไม่ว่าจะอยู่ตรงไหน
            </li>
            <li>
              <b>คุยส่วนตัว</b> กดที่เพื่อนแล้วเลือก "คุยกับคนนี้" พอเขารับ คนอื่นจะไม่ได้ยิน
            </li>
            <li>
              <b>แชท</b> กด Enter เปิด คุยทั้งบ้านหรือส่งข้อความส่วนตัว ตอบกลับเป็นเธรด แนบไฟล์ และค้นหาข้อความเก่าได้
            </li>
            <li>
              <b>ป้องกันลืมปิด</b> ดูเวลาเปิดไมค์ กล้อง หรือแชร์จอที่แถบด้านบน กดที่อุปกรณ์เพื่อปิดทีละอย่าง หรือกด “ปิดทั้งหมด”
              เลือกระดับการเตือนได้ที่ “อื่น ๆ” → “ป้องกันลืมปิด” หรือปุ่มรูปโล่ในมุมมองแบบง่าย
            </li>
            <li>ปุ่ม × บนกล่องกล้องซ่อนภาพในเครื่องเท่านั้น โหมดโฟกัสปิดเสียงที่คุณได้ยิน ไมค์ของคุณยังส่งเสียงได้</li>
            {PIP_SUPPORTED && (
              <li>
                <b>หน้าต่างลอย</b> ไปที่ “อื่น ๆ” → “เปิดหน้าต่างลอย” เพื่อดูและปิดไมค์ กล้อง หรือแชร์จอขณะใช้แอปอื่น หากเบราว์เซอร์อนุญาต
                หน้าต่างนี้จะเปิดให้เมื่อสลับแท็บ
              </li>
            )}
            <li>
              <b>เพลงในบ้าน</b> ทุกคนใช้คิวเพลงเดียวกัน กด "ฟังด้วย" เพื่อฟังพร้อมกัน วางลิงก์ YouTube หรือพิมพ์ค้นหาเพื่อเพิ่มเพลง
              ตอนพูดเสียงเพลงจะเบาลงให้เอง
            </li>
          </ul>
        )}
        {tab === 'home' && (
          <ul role="tabpanel" aria-label="บ้านและห้อง">
            <li>
              <b>ห้องส่วนตัว</b> กด "จองห้องนี้" ที่ห้องว่างในแถบข้าง ได้คนละ 1 ห้อง แต่งห้องตัวเองได้ และยกห้องให้คนอื่นได้ (เขาต้องกดรับก่อน)
            </li>
            <li>
              <b>ล็อกห้อง · เคาะประตู</b> เจ้าของล็อกห้องได้ คนข้างนอกจะไม่ได้ยินและเข้าไม่ได้ ต้องเคาะประตู
            </li>
            <li>
              <b>จัดการบ้าน</b> ปุ่ม "จัดการ" ข้างหัว "ห้อง" สำหรับคนที่มีสิทธิ์: แต่งบ้าน (วางของ ย้ายของ) · สร้างห้อง (ตั้งห้องใหม่ ปรับขนาด) ·
              จัดวง (เพิ่ม ลบ ตั้งกติกาวงเกม)
            </li>
            <li>
              <b>แถบซ้าย</b> นัดวง (นัดเวลาเล่นหรือประชุม) · ลีก (อันดับและรับชิปรายวัน) · บอร์ด (แปะโน้ต วาดเล่น วาดทายคำ แชร์ไฟล์) ·
              ประชุม · สมาชิก
            </li>
            <li>
              <b>ชวนเพื่อน</b> ปุ่ม "ชวน" มุมบนของแถบข้าง หรือเมนู "อื่น ๆ" ได้ลิงก์ไปส่งให้เพื่อน
            </li>
          </ul>
        )}
        {tab === 'games' && (
          <div role="tabpanel" aria-label="เกม">
            <ul>
              <li>
                <b>ตั้งวง</b> เดินไปที่เสื่อแล้วกด E หรือกดปุ่ม "ตั้งวง" ชวนเพื่อนนั่ง หรือเติมบอท 3 ระดับ (เจ้าของบ้านตั้งวงให้เล่นกับคนเท่านั้นได้)
              </li>
              <li>
                <b>ชิป</b> รับเงินเดือนวันละ 200 ชิปที่หน้า "ลีก" ชิปไม่มีมูลค่าเป็นเงินและแลกเป็นเงินไม่ได้
              </li>
              <li>
                <b>ความยุติธรรม</b> ระบบล็อกลำดับไพ่ด้วย SHA-256 ก่อนให้ผู้เล่นตัดไพ่ จบตาแล้วตรวจได้ที่ปุ่มโล่
              </li>
            </ul>
            <h3 class="help-sub">เกมในบ้าน</h3>
            <div class="help-games">
              {GAME_ENTRIES.map(({ id, name }) => {
                const info = GAME_INFO[id];
                return (
                  <div key={id} class="help-game">
                    <b>{name}</b>
                    {info && (
                      <>
                        <span>{info.how}</span>
                        <small>{info.pills.join(' · ')}</small>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
            <p class="help-more">กติกาละเอียดของแต่ละเกม เช่น ลำดับไพ่ป๊อกเด้ง ดูได้ในหน้าเกมตอนนั่งเล่น</p>
          </div>
        )}
      </div>
    </Modal>
  );
}
