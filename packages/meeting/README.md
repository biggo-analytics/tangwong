# @tangwong/meeting

ห้องประชุม (ADR 0016): ส่วนที่ต้องเก็บของการประชุม เป็น pure reducer แบบเดียวกับเกม ไม่มี I/O นาฬิกา หรือ `Math.random`

- `meetApply(state, action, ctx)`: Daily standup (เริ่ม, คนถัดไป, ข้าม, ต่อคิว, จบ), อัปเดตแบบเขียน, วาระ, งานที่ต้องทำ, ยกมือ, เวลา Daily, ล็อกห้อง, ลบข้อมูลของคนหนึ่งคน
  - `ctx.inRoom` และ `ctx.staff` มาจากการเชื่อมต่อใน SpaceDO ไม่ใช่จาก client
- `meetView(state, now)`: สิ่งที่ทุกคนในบ้านเห็น (อัปเดตล่าสุดของแต่ละคนใน 3 วัน)
- `nextDaily`, `summaryText`, `minutesText`, `dayKey`: เวลา Daily ถัดไป สรุปสแตนด์อัป และบันทึกประชุมเป็นข้อความ (วันและเวลาตามเวลาไทย)
- ค่าคงที่: `MEET_ZONE` (`meet`), `MEET_SEATS` (8), `TURN_CHOICES`, ขีดจำกัดของรายการและข้อความ

ใครใช้: `apps/worker/src/space-do.ts` เก็บ state ใน kv `meet` และรับข้อความ `mt.*` · `apps/web/src/ui/Meeting.tsx` แสดงผล · schema ของข้อความอยู่ใน `@tangwong/protocol`

ทดสอบ: `pnpm --filter @tangwong/meeting test` (coverage ≥ 90%)
