# @tangwong/meeting

ตรรกะของห้องประชุม ([ADR 0016](../../docs/adr/0016-meeting-room.md)) เขียนเป็น pure reducer แบบเดียวกับโมดูลเกม ไม่มี I/O ไม่อ่านนาฬิกา และไม่เรียก `Math.random` เวลาและการสุ่มมาจาก `ctx` แพ็กเกจพึ่งเพียง `@tangwong/game-sdk` ทุกอย่างอยู่ใน `src/index.ts`

## สิ่งที่ export

- `meetInitial()` และ `meetRestore(saved)`: state เริ่มต้น และการโหลด state ที่บันทึกจากเวอร์ชันเก่า
- `meetApply(state, action, ctx)`: รับ `MeetAction` แล้วคืน state ใหม่หรือคำปฏิเสธ action ได้แก่
  - Daily standup: `start` (สุ่มลำดับได้), `next`, `skip`, `join` (ต่อคิว) และ `end`
  - อัปเดตแบบเขียน (`update`: เมื่อวาน วันนี้ และสิ่งที่ติดขัด)
  - วาระและงานที่ต้องทำ (`add`, `done`, `del`)
  - ยกมือ (`hand`, `hands.clear`) และเอามือลงเมื่อออกจากห้อง (`away`)
  - เวลา Daily และวันประชุม (`config`)
  - ล็อกห้อง (`lock`) และเปิดห้องเองเมื่อไม่มีใครเหลือ (`empty`)
  - ลบข้อมูลของคนหนึ่งคนตามคำขอ (`forget`)
- `MeetCtx` มี `now`, `rng`, `inRoom`, `staff` และ `board` ซึ่ง SpaceDO เป็นผู้กำหนด ไม่ได้มาจาก client `inRoom` คือยืนอยู่ในห้อง `staff` คือคุมห้องจากข้างนอกได้ (ปลดล็อก ล้างคิวยกมือ และตั้งเวลา Daily) ตามสิทธิ์ `build` และ `board` คือลบวาระหรืองานที่คนอื่นเขียนได้ ตามสิทธิ์ `board` ของบทบาทของบ้าน ([ADR 0023](../../docs/adr/0023-house-roles-and-permissions.md))
- `meetView(state, now)`: สิ่งที่ทุกคนในบ้านเห็น อัปเดตแบบเขียนแสดงเฉพาะของ 3 วันล่าสุด (`VIEW_UPDATE_DAYS`) และเก็บไว้ 14 วัน (`KEEP_UPDATE_DAYS`)
- `currentTurn`, `nextDaily`, `validDaily`, `dayKey`: ผู้พูดปัจจุบัน เวลา Daily ถัดไป และวันตามเวลาไทย
- `summaryText`, `minutesText`, `daysText`, `thaiDay`, `bangkokClock`, `mmss`: ข้อความสรุปสแตนด์อัป บันทึกประชุม และการแสดงวันและเวลาตามเวลาไทย
- ค่าคงที่: `MEET_ZONE` (`meet`), `MEET_SEATS` (8), `TURN_CHOICES` (60, 90, 120 และ 180 วินาที), `DEFAULT_TURN_SECS` (90), ขีดจำกัดของรายการและข้อความ (`MAX_LIST`, `UPDATE_TEXT_MAX`, `ITEM_TEXT_MAX`, `WHO_MAX`, `CHAT_TEXT_MAX`, `MEET_CHAT_PAGE`, `MAX_WB_STROKES`) และ `KEEP_HISTORY`

## ผู้ใช้แพ็กเกจ

- `apps/worker/src/space-do.ts` รับข้อความ `mt.*` และเก็บ state ของแต่ละห้องแยกกัน ห้องประชุมในตัวของบ้าน (zone `meet`) เก็บใน kv `meet` ส่วนห้องที่สร้างเองและตั้งเป็นห้องประชุม (zone `rm<id>`) เก็บใน kv `meet:rm<id>`
- `apps/web/src/ui/Meeting.tsx`, `apps/web/src/ui/Rooms.tsx`, `apps/web/src/ui/House.tsx` และ `apps/web/src/lib/house.ts` แสดงผลและส่งข้อความ
- schema ของข้อความระหว่าง client กับ server อยู่ใน `@tangwong/protocol`

## เวลาและเสียงประชุมฝั่ง Worker

- [`nextDaily`](../../apps/worker/src/bangkok.ts) ตรวจรูปแบบเวลาด้วย `validDaily` ของแพ็กเกจนี้ แล้วใช้ Rust คำนวณตามเวลาไทย ถึงกำหนดแล้วไม่เกิน 60,000 มิลลิวินาทียังนับเป็นรอบเดิม หลังจากนั้นเลือกวันถัดไปที่ตั้งไว้ ดู[เทสเทียบเวลา](../../apps/worker/test/numeric-rust.test.ts)
- [การรับเสียง](../../apps/worker/src/meeting-speech.ts) ใช้ Wasm ตรวจจำนวนไบต์และเวลาโดยไม่ส่งเสียงหรือข้อความเข้า Wasm คลิป PCM ต้องมีจำนวนไบต์เป็นเลขคู่ตั้งแต่ 3,200 ถึง 320,000 ไบต์ หลังปิดไมค์ ระบบรับคลิปสุดท้ายได้ภายใน 10 วินาทีเมื่อเวลาเริ่มคลิปไม่เกิน 500 มิลลิวินาทีหลังปิดไมค์
- `SpaceDO` ตรวจผู้พูดและห้องก่อนถอดเสียงและก่อนเก็บข้อความ กำหนดลบข้อความเมื่อครบ 90 วัน หรือเมื่อพ้นช่วงกู้คืนห้องที่ถูกลบ โดยเลือกเวลาที่ถึงก่อน ขณะครบกำหนดกู้คืนพอดียังคืนห้องได้ ดู[เทสขอบเขตเวลาและการรับคลิป](../../apps/worker/test/speech-rust.test.ts)

## เทส

```bash
pnpm --filter @tangwong/meeting test
```

เทสอยู่ใน `test/meeting.test.ts` คำสั่งนี้วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%)
