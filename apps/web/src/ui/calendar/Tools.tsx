import type { CalAnswer, CalCfg, CalLeave, CalViewName } from '@tangwong/protocol';
import { CAL_VIEWS } from '@tangwong/protocol/calendar';
import { calClock } from '@tangwong/protocol/calendar-words';
import { useEffect, useState } from 'preact/hooks';
import type { HouseSession } from '../../lib/house';
import { toast } from '../../lib/store';
import { ConfirmButton, Icon, Modal } from '../common';
import { Card2, Pick, Row, Switch } from '../LeaveKit';
import { act } from './data';
import { VIEW_NAMES } from './look';

/** My calendar in other programs, the short list of every morning, and how the house shows its calendar. */

const LEAVE: Record<CalLeave, [string, string]> = {
  away: ['ชื่อ และคำว่า “ลา”', 'ทุกคนเห็นว่าใครไม่อยู่ โดยไม่บอกประเภทและเหตุผล'],
  type: ['ชื่อ และประเภทการลา', 'ไม่บอกเหตุผล'],
  none: ['ไม่แสดง', 'เห็นเฉพาะคนที่ดูใบลานั้นได้อยู่แล้ว'],
};
const HOURS = Array.from({ length: 25 }, (_, h) => h * 60);
type Mine = Extract<CalAnswer, { is: 'me' }>;

function Feed({ url, onNew, onOff }: { url: string; onNew: () => void; onOff: () => void }) {
  const cal = url.replace(/^https?:/, 'webcal:');
  return (
    <div class="cal-feed">
      <input readOnly aria-label="ลิงก์ปฏิทินของฉัน" value={url} onFocus={(e) => e.currentTarget.select()} />
      <div>
        <button
          type="button"
          class="btn sm"
          onClick={() => {
            // a page that may not write there leaves the address in its box, to be copied by hand
            navigator.clipboard?.writeText(url).then(
              () => toast('คัดลอกลิงก์แล้ว'),
              () => toast('คัดลอกจากช่องลิงก์ได้เลย'),
            );
          }}
        >
          <Icon name="copy" />
          คัดลอก
        </button>
        <a
          class="btn sm"
          target="_blank"
          rel="noopener noreferrer"
          href={`https://calendar.google.com/calendar/r?cid=${encodeURIComponent(cal)}`}
        >
          เพิ่มใน Google
        </a>
        <a class="btn sm" href={cal}>
          เพิ่มใน Apple หรือ Outlook
        </a>
      </div>
      <p>
        ใครมีลิงก์นี้จะเห็นนัด งานของคุณ และวันหยุดในปฏิทินได้ เก็บไว้กับตัว ถ้าหลุดไปให้เปลี่ยนลิงก์ โปรแกรมอื่นมาดึงข้อมูลเป็นรอบ
        บางโปรแกรมอาจใช้เวลาหลายชั่วโมงกว่านัดที่เปลี่ยนจะตามไป
      </p>
      <div>
        <ConfirmButton label="เปลี่ยนลิงก์" confirm="ลิงก์เดิมจะใช้ไม่ได้ ยืนยัน" onConfirm={onNew} />
        <ConfirmButton label="ปิดลิงก์" confirm="ปฏิทินที่เพิ่มไว้จะหยุด ยืนยัน" onConfirm={onOff} />
      </div>
    </div>
  );
}

export function CalendarTools({ house, onClose }: { house: HouseSession; onClose: () => void }) {
  const [mine, setMine] = useState<Mine | null>(null);
  const online = house.status.value === 'open';
  const ask = async (action: Parameters<typeof act>[1]) => {
    const done = await act(house, action);
    if (done?.is === 'me') setMine(done);
    return !!done;
  };
  useEffect(() => {
    if (online) void ask({ op: 'me' });
  }, [online]);
  const set = async (part: Partial<CalCfg>) => {
    if (mine && (await ask({ op: 'cfg', ...mine.cfg, ...part }))) toast('บันทึกให้ทั้งบ้านแล้ว');
  };
  const cfg = mine?.cfg;
  return (
    <Modal open title="เชื่อมต่อและตั้งค่าปฏิทิน" icon="calendar" size="md" sheet onClose={onClose}>
      <div class="lv cal-form">
        {!mine && <p class="lvnote">กำลังโหลด…</p>}
        {mine && cfg && (
          <>
            <Card2 title="ดูในปฏิทินอื่น">
              <p class="lvnote lvpad">
                เพิ่มปฏิทินของคุณใน Google Calendar, Apple หรือ Outlook ครั้งเดียว นัดที่เพิ่มหรือเปลี่ยนในบ้านจะตามไปเอง
              </p>
              {mine.me.feed ? (
                <Feed
                  url={new URL(mine.me.feed, location.origin).href}
                  onNew={() => ask({ op: 'me', feed: 'new' })}
                  onOff={() => ask({ op: 'me', feed: 'off' })}
                />
              ) : (
                <button type="button" class="lvdel add" onClick={() => ask({ op: 'me', feed: 'new' })}>
                  <Icon name="link" />
                  สร้างลิงก์ของฉัน
                </button>
              )}
            </Card2>
            <Card2 title="แจ้งฉัน">
              <Switch
                label="สรุปของวันทุกเช้า"
                hint="07:30 น. ของวันทำงาน: นัด งานครบกำหนด และใครลา ส่งทางแจ้งเตือนและอีเมลตามที่คุณเปิดไว้"
                on={mine.me.morning}
                onChange={(morning) => ask({ op: 'me', morning })}
              />
            </Card2>
            {mine.me.manage && (
              <Card2 title="ของทั้งบ้าน">
                <Row label="มุมมองเริ่มต้น" hint="สำหรับคนที่ยังไม่ได้เลือกเอง">
                  <Pick
                    label="มุมมองเริ่มต้น"
                    value={VIEW_NAMES[cfg.view]}
                    items={CAL_VIEWS.map((id) => ({ id, text: VIEW_NAMES[id], on: id === cfg.view }))}
                    onPick={(id) => set({ view: id as CalViewName })}
                  />
                </Row>
                <Row label="เวลาทำการ" hint="ใช้หาเวลาว่างและแรเงาปฏิทิน">
                  <Pick
                    label="เวลาเริ่ม"
                    value={calClock(cfg.open)}
                    items={HOURS.filter((h) => h < cfg.close).map((h) => ({
                      id: String(h),
                      text: calClock(h),
                      on: h === cfg.open,
                    }))}
                    onPick={(id) => set({ open: Number(id) })}
                  />
                  <Pick
                    label="เวลาเลิก"
                    value={calClock(cfg.close)}
                    items={HOURS.filter((h) => h > cfg.open).map((h) => ({
                      id: String(h),
                      text: calClock(h),
                      on: h === cfg.close,
                    }))}
                    onPick={(id) => set({ close: Number(id) })}
                  />
                </Row>
                <Row label="วันลาของคนอื่น" hint={LEAVE[cfg.leave][1]}>
                  <Pick
                    up
                    label="วันลาของคนอื่น"
                    value={LEAVE[cfg.leave][0]}
                    items={(Object.keys(LEAVE) as CalLeave[]).map((id) => ({
                      id,
                      text: LEAVE[id][0],
                      hint: LEAVE[id][1],
                      on: id === cfg.leave,
                    }))}
                    onPick={(id) => set({ leave: id as CalLeave })}
                  />
                </Row>
                <p class="lvnote lvpad">วันทำงานและวันหยุดของบ้านตั้งในหน้าลางาน</p>
              </Card2>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
