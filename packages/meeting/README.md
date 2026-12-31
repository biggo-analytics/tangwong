# @tangwong/meeting

ตรรกะของห้องประชุม ([ADR 0016](../../docs/adr/0016-meeting-room.md)) เขียนเป็น pure reducer แบบเดียวกับโมดูลเกม ไม่มี I/O ไม่อ่านนาฬิกา และไม่เรียก `Math.random` เวลาและการสุ่มมาจาก `ctx` แพ็กเกจพึ่งเพียง `@tangwong/game-sdk`

| ไฟล์               | สิ่งที่มี                            |
| ----------------- | ------------------------------- |
| `src/index.ts`    | ห้องประชุม และ re-export อีกสองไฟล์ |
| `src/report.ts`   | รูปแบบของรายงานการประชุม          |
| `src/work.ts`     | งานประจำวันของแต่ละคน             |
| `vocabulary.json` | คำเฉพาะที่บทถอดเสียงมักเขียนผิด       |

## ห้องประชุม (`src/index.ts`)

- `meetInitial()` และ `meetRestore(saved)`: state เริ่มต้น และการโหลด state ที่บันทึกจากเวอร์ชันเก่า
- `meetApply(state, action, ctx)`: รับ `MeetAction` แล้วคืน state ใหม่หรือคำปฏิเสธ action ได้แก่
  - Daily standup: `start` (สุ่มลำดับ หรือเลือกคนที่พูดก่อนได้), `next`, `skip`, `join` (ต่อคิว) และ `end`
  - อัปเดตแบบเขียน (`update`: เมื่อวาน วันนี้ และสิ่งที่ติดขัด)
  - วาระและงานที่ต้องทำ (`add`, `done`, `del`) งานมีคนทำ (`assignee`) และวันส่ง (`due`) ได้
  - การ์ดบนบอร์ดงานที่สร้างจากงานในห้อง (`linked`, `unlinked`) เซิร์ฟเวอร์เป็นผู้ส่ง action สองอย่างนี้
  - ยกมือ (`hand`, `hands.clear`) และเอามือลงเมื่อออกจากห้อง (`away`)
  - เวลา Daily และวันประชุม (`config`)
  - ล็อกห้อง (`lock`) และเปิดห้องเองเมื่อไม่มีใครเหลือ (`empty`)
  - ลบข้อมูลของคนหนึ่งคนตามคำขอ (`forget`)
- `MeetCtx` มี `now`, `rng`, `inRoom`, `staff` และ `board` ซึ่ง SpaceDO เป็นผู้กำหนด ไม่ได้มาจาก client `inRoom` คือยืนอยู่ในห้อง `staff` คือคุมห้องจากข้างนอกได้ (ปลดล็อก ล้างคิวยกมือ และตั้งเวลา Daily) ตามสิทธิ์ `build` และ `board` คือลบวาระหรืองานที่คนอื่นเขียนได้ ตามสิทธิ์ `board` ของบทบาทของบ้าน ([ADR 0023](../../docs/adr/0023-house-roles-and-permissions.md))
- `meetView(state, now)`: สิ่งที่ทุกคนในบ้านเห็น อัปเดตแบบเขียนแสดงเฉพาะของ 3 วันล่าสุด (`VIEW_UPDATE_DAYS`) และเก็บไว้ 14 วัน (`KEEP_UPDATE_DAYS`)
- `currentTurn`, `nextDaily`, `validDaily`, `dayKey`: ผู้พูดปัจจุบัน เวลา Daily ถัดไป และวันตามเวลาไทย
- `summaryText`, `summaryPeriod`, `minutesText`, `daysText`, `thaiDay`, `bangkokClock`, `mmss`: ข้อความสรุปสแตนด์อัป บันทึกประชุม และการแสดงวันและเวลาตามเวลาไทย
- `cardPerson(item, members)`: สมาชิกคนใดของบอร์ดคือคนทำงานชิ้นนี้ ใช้ตอนส่งงานจากห้องประชุมไปบอร์ดงาน
- `MeetingCalculations` และ `meetingCalculations`: ส่วนคำนวณที่ Worker เปลี่ยนไปใช้ Rust ได้ ([`meeting-rust.ts`](../../apps/worker/src/meeting-rust.ts)) โดยผลต้องเหมือนกัน
- ค่าคงที่: `MEET_ZONE` (`meet`), `MEET_SEATS` (8), `TURN_CHOICES` (60, 90, 120 และ 180 วินาที), `DEFAULT_TURN_SECS` (90), ขีดจำกัดของรายการและข้อความ (`MAX_LIST`, `UPDATE_TEXT_MAX`, `ITEM_TEXT_MAX`, `WHO_MAX`, `CHAT_TEXT_MAX`, `MEET_CHAT_PAGE`, `MAX_WB_STROKES`), `MAX_TURNS` (คนหนึ่งอยู่ในคิวพูดได้ 10 ครั้งต่อรอบ), `KEEP_HISTORY` และ `STALE_STANDUP_MS` (สแตนด์อัปที่ค้างเกิน 3 ชั่วโมงเริ่มรอบใหม่ทับได้)

## รายงานการประชุม (`src/report.ts`)

รายงานเป็นข้อความธรรมดาที่คนแก้ได้ บรรทัดแรกของย่อหน้าคือชื่อคนหรือหัวข้อ เครื่องหมายใน `REPORT_MARKS` เริ่มกลุ่ม บรรทัดที่ขึ้นต้นด้วยจุดคือหนึ่งประเด็น และบรรทัดที่เว้นสองช่องคือรายละเอียดของประเด็นนั้น
`readReport` อ่านรูปแบบกลับจากข้อความด้วยกติกาชุดเดียว หน้าจอตรวจร่าง ข้อความใน Slack และ `reportHtml` ที่ใช้ตอนคัดลอกจึงแสดงเหมือนกัน ดู [ADR 0046](../../docs/adr/0046-speaker-recaps.md)

## งานประจำวัน (`src/work.ts`)

`applyWork(current, action, ctx)` รับการเปลี่ยนแปลงหนึ่งอย่างของงานหนึ่งชิ้น: สร้าง รายงานความคืบหน้า ขอคนช่วย รับช่วย ส่งต่อ เลื่อนไปพรุ่งนี้ ปิด หรือเปิดใหม่ แล้วคืนงานใหม่หรือข้อความภาษาไทยที่บอกว่าทำไม่ได้เพราะอะไร
งานมี `revision` การแก้ที่อ้างรุ่นเก่าจะถูกปฏิเสธ `forgetWork` ใช้ลบข้อมูลของคนหนึ่งคนตามคำขอ ฝั่งเซิร์ฟเวอร์เก็บงานใน [`work-store.ts`](../../apps/worker/src/work-store.ts)

## คำเฉพาะ (`vocabulary.json`)

แต่ละรายการมีคำที่ถูก (`term`) คำที่ถอดเสียงผิดบ่อย (`aliases`) และคำที่ต้องอยู่ในประโยคเดียวกันจึงจะแก้ได้ (`context`) ใช้ตอนร่างรายงานเท่านั้น บทถอดเสียงที่เก็บไว้ไม่เปลี่ยน อย่าใส่ชื่อคน
โมเดลเลือกได้เฉพาะคำในรายการนี้ และ Worker ตรวจซ้ำกับสำเนาของตัวเอง ([`standup-ai.ts`](../../apps/worker/src/standup-ai.ts)) เครื่อง GPU มีสำเนาอีกชุดที่ [`install.sh`](../../apps/asr/install.sh) คัดลอกไป เมื่อแก้รายการนี้ต้องติดตั้งบริการนั้นใหม่ด้วย

## ผู้ใช้แพ็กเกจ

- `apps/worker/src/space-do.ts` รับข้อความ `mt.*` และเก็บ state ของแต่ละห้องแยกกัน ห้องประชุมในตัวของบ้าน (zone `meet`) เก็บใน kv `meet` ส่วนห้องที่สร้างเองและตั้งเป็นห้องประชุม (zone `rm<id>`) เก็บใน kv `meet:rm<id>`
- ไฟล์อื่นของ Worker: `standup-report.ts` และ `standup-slack.ts` (รายงาน), `work-store.ts` (งานประจำวัน), `meet-plan.ts` (จากการประชุมไปบอร์ดงาน) และ `team-*.ts` (พื้นที่ทีม)
- `apps/web/src/ui/`: `Meeting.tsx`, `MeetingTools.tsx`, `MeetTasks.tsx`, `MeetSend.tsx`, `MeetPlan.tsx`, `StandupReview.tsx`, `DailyWorkPanel.tsx`, `Rooms.tsx`, `House.tsx` และ `team/` แสดงผล ส่วน `apps/web/src/lib/house.ts` ส่งข้อความ
- schema ของข้อความระหว่าง client กับ server อยู่ใน `@tangwong/protocol`

## เวลาและเสียงประชุมฝั่ง Worker

- [`nextDaily`](../../apps/worker/src/bangkok.ts) ตรวจรูปแบบเวลาด้วย `validDaily` ของแพ็กเกจนี้ แล้วใช้ Rust คำนวณตามเวลาไทย ถึงกำหนดแล้วไม่เกิน 60,000 มิลลิวินาทียังนับเป็นรอบเดิม หลังจากนั้นเลือกวันถัดไปที่ตั้งไว้ วันหยุดของบ้านไม่มีรอบ โดย `MeetView.off` บอกวันหยุดที่ใกล้ถึงให้หน้าเว็บด้วย ดู[เทสเทียบเวลา](../../apps/worker/test/numeric-rust.test.ts)
- [การรับเสียง](../../apps/worker/src/meeting-speech.ts) ใช้ Wasm ตรวจจำนวนไบต์และเวลาโดยไม่ส่งเสียงหรือข้อความเข้า Wasm คลิป PCM ต้องมีจำนวนไบต์เป็นเลขคู่ตั้งแต่ 3,200 ถึง 320,000 ไบต์ หลังปิดไมค์ ระบบรับคลิปสุดท้ายได้ภายใน 10 วินาทีเมื่อเวลาเริ่มคลิปไม่เกิน 500 มิลลิวินาทีหลังปิดไมค์
- `SpaceDO` ตรวจผู้พูดและห้องก่อนถอดเสียงและก่อนเก็บข้อความ กำหนดลบข้อความเมื่อครบ 90 วัน หรือเมื่อพ้นช่วงกู้คืนห้องที่ถูกลบ โดยเลือกเวลาที่ถึงก่อน ขณะครบกำหนดกู้คืนพอดียังคืนห้องได้ ดู[เทสขอบเขตเวลาและการรับคลิป](../../apps/worker/test/speech-rust.test.ts)

## เทส

```bash
pnpm --filter @tangwong/meeting test
```

เทสอยู่ใน `test/meeting.test.ts`, `test/report.test.ts` และ `test/work.test.ts` คำสั่งนี้วัด coverage ด้วย v8 และจะไม่ผ่านถ้าต่ำกว่าเกณฑ์ใน [`vitest.config.ts`](vitest.config.ts) (ปัจจุบัน lines, functions และ statements 90% และ branches 85%)
