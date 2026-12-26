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
        <p>ลุกยืดเส้น ดื่มน้ำ แล้วค่อยกลับมา</p>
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
                <b>เดิน</b> คลิกที่พื้นหรือกด WASD / ลูกศร กด Shift ค้างเพื่อวิ่ง
              </li>
              <li>
                <b>คุยเสียง</b> เปิดไมค์แล้วเดินเข้าไปในวงเสียงของกันและกัน
              </li>
              <li>
                <b>ขนาดวงเสียง</b> เลือกที่ “ตั้งค่าเสียง” ถ้าวงต่างกันให้ยึดวงเล็กกว่า โหมด “สองคน” จะเลือกคนใกล้ที่สุดในวง
              </li>
              <li>
                <b>สถานะ</b> ทุกคนในบ้านเห็นป้ายเหนือชื่อคุณนาน 8 ชั่วโมง
              </li>
              <li>
                <b>ปาของ · ความรู้สึก</b> ใช้แถบล่างเพื่อปาของใส่เพื่อนใกล้ ๆ หรือแสดงอารมณ์เหนือหัว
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
              <b>ห้องประชุม</b> สลับได้ระหว่าง <b>ประชุมออนไลน์</b> แบบเต็มจอ กับ <b>นั่งในห้อง</b> รอบโต๊ะบนแผนที่
            </li>
            <li>
              <b>ในห้องประชุม</b> แชร์จอ แชท ยกมือ หรือกดกระดานบนผนังเพื่อวาด ใช้ Daily standup จับเวลาทีละคน จดวาระและงาน
            </li>
            <li>
              <b>ล็อกห้องประชุม</b> คนในห้องล็อกได้ คนข้างนอกต้องเคาะขอเข้า ห้องจะปลดล็อกเมื่อทุกคนออก
            </li>
            <li>
              <b>คอลรวม</b> คนในคอลทั้งบ้านและคนที่เล่นเกมโต๊ะเดียวกันอาจได้ยินกันข้ามห้อง
            </li>
            <li>
              <b>คุยส่วนตัว</b> กดที่เพื่อนแล้วเลือก “คุยกับคนนี้” เมื่อเพื่อนรับจะได้ยินกันแค่สองคน
            </li>
            <li>
              <b>แชท</b> กด Enter เพื่อคุยทั้งบ้านหรือส่งส่วนตัว ตอบเป็นเธรด แนบไฟล์ และค้นข้อความเก่าได้
            </li>
            <li>
              <b>ป้องกันลืมปิด</b> แถบบนบอกเวลาเปิดไมค์ กล้อง และแชร์จอ กดปิดทีละอย่างหรือ “ปิดทั้งหมด” ตั้งเตือนที่ “อื่น ๆ” → “ป้องกันลืมปิด”
              หรือกดรูปโล่ในมุมมองแบบง่าย
            </li>
            <li>
              <b>กล้อง</b> กด × เพื่อซ่อนภาพบนเครื่องคุณ กล้องยังเปิดอยู่
            </li>
            <li>
              <b>โฟกัส</b> ปิดเสียงรอบตัว ยกเว้นคุยส่วนตัว คุยกลุ่ม และประชุมออนไลน์ ไมค์ยังส่งเสียงได้
            </li>
            {PIP_SUPPORTED && (
              <li>
                <b>หน้าต่างลอย</b> ไปที่ “อื่น ๆ” → “เปิดหน้าต่างลอย” เพื่อเช็กและปิดไมค์ กล้อง หรือแชร์จอขณะใช้แอปอื่น ถ้าเปิดไมค์ กล้อง
                หรือแชร์จออยู่ เบราว์เซอร์อาจเปิดหน้าต่างลอยเองเมื่อสลับแท็บ
              </li>
            )}
            <li>
              <b>เพลงในบ้าน</b> กด “ฟังด้วย” เพื่อฟังพร้อมกัน เพิ่มเพลงในคิวด้วยการค้นหาหรือวางลิงก์ YouTube เพลงจะเบาลงตอนพูด
            </li>
          </ul>
        )}
        {tab === 'home' && (
          <ul role="tabpanel" aria-label="บ้านและห้อง">
            <li>
              <b>ห้องส่วนตัว</b> จองห้องว่างจากแถบข้างได้คนละ 1 ห้อง แต่งเองได้ ถ้ายกให้เพื่อนต้องรอเพื่อนกดรับ
            </li>
            <li>
              <b>ล็อกห้อง</b> เจ้าของห้องล็อกได้ คนนอกต้องเคาะขอเข้า
            </li>
            <li>
              <b>จัดการบ้าน</b> ถ้ามีสิทธิ์ ให้กด “จัดการ” ข้างหัวข้อ “ห้อง” เพื่อแต่งบ้าน สร้างหรือปรับขนาดห้อง และเพิ่ม ลบ หรือตั้งกติกาวงเกม
            </li>
            <li>
              <b>แถบซ้าย</b> นัดเล่นเกมหรือประชุม ดูอันดับและรับชิปรายวันที่ “ลีก” ใช้ “บอร์ด” แปะโน้ต วาดรูป ทายคำ และแชร์ไฟล์
            </li>
            <li>
              <b>ชวนเพื่อน</b> กด “ชวน” ที่แถบข้างหรือเมนู “อื่น ๆ” แล้วส่งลิงก์ให้เพื่อน
            </li>
          </ul>
        )}
        {tab === 'games' && (
          <div role="tabpanel" aria-label="เกม">
            <ul>
              <li>
                <b>ตั้งวง</b> กด “ตั้งวง” หรือกด E ที่เสื่อแล้วชวนเพื่อน ถ้าวงอนุญาตให้เติมบอท เลือกได้ 3 ระดับ
              </li>
              <li>
                <b>ชิป</b> รับเงินเดือนวันละ 200 ชิปที่ “ลีก” ชิปไม่มีมูลค่าเป็นเงินและแลกเงินไม่ได้
              </li>
              <li>
                <b>ตรวจไพ่</b> ระบบล็อกลำดับไพ่ด้วย SHA-256 ก่อนตัดไพ่ กดรูปโล่เพื่อตรวจหลังจบตา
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
