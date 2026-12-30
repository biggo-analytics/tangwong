# ADR 0002: SpaceDO / TableDO / BankDO บน Durable Objects (SQLite) + WebSocket Hibernation

- สถานะ: ยอมรับ · 2026-11-21 · ปรับ 2026-12-10 และ 2026-12-31
- ตัดสินใจ: ใช้ raw Durable Object API แทน PartyServer เพราะต้องควบคุม hibernation, attachment, alarm และ RPC ข้าม DO เอง และโค้ดก็สั้นอยู่แล้ว
  - **SpaceDO** (1 ต่อบ้าน): presence เก็บใน `serializeAttachment`, relay การเดินเฉพาะคนในรัศมี 640px (interest area), แชทเก็บ 200 ข้อความล่าสุดใน SQLite, จำกัด 50 คนต่อบ้าน
  - **TableDO** (1 ต่อโต๊ะ, id = `space:table`): state เกมเป็น JSON ใน SQLite, ทุก action ผ่าน reducer จาก `@tangwong/games`, ส่ง `playerView` แยกรายคน, ใช้ alarm อย่างเดียวสำหรับ turn timer และบอท (ไม่มี setInterval), token สำหรับ reconnect
  - **BankDO** (1 ต่อก๊วน): ledger แบบ double-entry ใน SQLite ผ่าน `transactionSync`
- ทุก stub ใช้ `locationHint: 'apac'`
- ผลกระทบ: DO hibernate ได้ตอนว่าง ทำให้ใช้ GB-s ฟรีได้นาน ส่วน WebSocket message คิดเป็น request ที่อัตรา 20:1 การเดินจึงต้องจำกัด ≤ 8 Hz (server ตัดที่ 10 Hz)

## ปรับ 2026-12-10

- แนวทางหลักยังเหมือนเดิม คือใช้ raw Durable Object API, WebSocket hibernation, alarm และ `locationHint: 'apac'` (`apps/worker/src/index.ts`)
- แชทของบ้านไม่ตัดเหลือ 200 ข้อความแล้ว ตั้งแต่ 2026-12-02 SpaceDO เก็บประวัติแชททั้งหมดเพื่อรองรับการเลื่อนดูย้อนหลัง การค้นหา และรายการไฟล์กับลิงก์ (ดูความเห็นในตาราง `chat` ของ `apps/worker/src/space-do.ts`) ส่วนแชทในโต๊ะยังเก็บเฉพาะข้อความล่าสุด (`KEEP_CHAT` ใน `apps/worker/src/table-do.ts`)
- รัศมี relay การเดิน 640px (`INTEREST_RADIUS`), เพดานการเดิน 10 Hz (`MOVE_MIN_GAP_MS`) และเพดาน 50 การเชื่อมต่อต่อบ้าน (`MAX_PEERS`) ยังเป็นค่าเดิมใน `apps/worker/src/space-do.ts`
- TableDO เลือกเกมจาก registry ของโมดูลเกมตาม prefix ของ id โต๊ะ ไม่ได้ผูกกับป๊อกเด้งโดยตรงแล้ว (ADR 0015)
- มี Durable Object เพิ่มจากสามตัวแรก ได้แก่ `FileDO` (ADR 0009), `DummyDO` (ADR 0010 และ 0015), `AccountDO` (ADR 0011) และ `DirectoryDO` (ADR 0013) รายการทั้งหมดและ migration อยู่ใน `apps/worker/wrangler.jsonc`

## ปรับ 2026-12-31

- `MOVE_MIN_GAP_MS` ไม่มีแล้วตั้งแต่ 2026-12-13 เพดานการเดินของแต่ละการเชื่อมต่อคือไม่เกิน 10 ครั้งใน 1 วินาทีล่าสุด และไม่เกิน 3 ครั้งใน 200 มิลลิวินาทีล่าสุด (`spatial_admit_move` ใน `apps/worker/rust/src/spatial.rs`)
- การเลือกว่าใครได้รับตำแหน่งคำนวณใน Rust ตั้งแต่ 2026-12-24 ([ADR 0034](0034-rust-wasm.md)) และเรียกผ่าน `apps/worker/src/spatial.ts` รัศมีของการเดินยังเป็น 640px
- เพดาน 50 การเชื่อมต่อต่อบ้านยังเท่าเดิม แต่ตั้งแต่ 2026-12-22 หนึ่งบัญชีอยู่ในบ้านได้ทีละเครื่องและทีละแท็บ
- รายชื่อคลาสของ Durable Object ไม่เปลี่ยน ฟีเจอร์ใหม่ของบ้าน เช่น บอร์ดงาน ใบลา พื้นที่ทีม แผนจากประชุม และพื้นที่ข้างบ้าน ทำงานใน SpaceDO ตัวเดิม โดยแยกโค้ดเป็นไฟล์ของแต่ละเรื่องใน `apps/worker/src` (`tasks.ts`, `leave.ts`, `team-*.ts`, `meet-plan*.ts` และ `areas.ts`)
