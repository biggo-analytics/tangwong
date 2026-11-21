# Architecture · ตั้งวง

```mermaid
flowchart LR
  subgraph Browser[PWA ใน Chrome]
    UI[Preact UI + Canvas world]
    SW[Service worker]
    RTC[WebRTC mesh]
  end
  UI -- HTTPS JSON + คุกกี้ลงลายเซ็น --> W[Worker · Hono\nauth · origin check · rate limit]
  UI -- WebSocket: JSON + binary move --> SP[SpaceDO\nบ้าน 1 หลัง]
  UI -- WebSocket JSON --> TB[TableDO\ntable host 1 ตัวต่อวง ทุกเกม\nDummyDO คือ host เดียวกัน]
  UI -- อัปโหลด/ดาวน์โหลดไฟล์ --> W
  W --> SP & TB & BK
  W --> FD[FileDO\nไฟล์ของบ้าน]
  W --> AC[AccountDO\nตัวตน Google/LINE · รหัสผูกกลุ่ม]
  W <-- OIDC --> IDP[Google / LINE Login]
  LINE[LINE Messaging API] -- webhook ลงลายเซ็น --> W
  SP -- push นัด/เตือน --> LINE
  TB -- RPC buyIn / cashOut / recordRound --> BK[BankDO\nชิปของก๊วน]
  TB -- RPC tableUpdate --> SP
  RTC <-. signalling ผ่าน SpaceDO .-> SP
  RTC <== เสียง/วิดีโอ/จอ P2P (STUN/TURN) ==> RTC
  W -- static assets + _headers --> UI
```

## เข้าบ้านด้วยลิงก์ชวน

```mermaid
sequenceDiagram
  participant B as เพื่อน (เบราว์เซอร์)
  participant W as Worker
  participant S as SpaceDO
  participant K as BankDO
  B->>W: POST /api/me {ชื่อ, หน้าตา}
  W-->>B: Set-Cookie tw_session (HMAC)
  B->>W: GET /api/houses/:id → 403 not_member
  B->>W: POST /api/houses/:id/join {invite}
  W->>W: ตรวจลายเซ็นและวันหมดอายุของ invite
  W->>S: join(uid, ชื่อ, หน้าตา)
  W->>K: open(uid) → ชิปเริ่มต้น 1,000
  B->>W: WebSocket /api/houses/:id/ws (Origin ต้องตรง)
  W->>S: forward + x-tw-uid (ตั้งโดย Worker)
  S-->>B: welcome {peers, chat, notes, events, strokes, tables}
```

## นั่งโต๊ะ → แจก → ตัด → settle

```mermaid
sequenceDiagram
  participant P as ผู้เล่น
  participant T as TableDO
  participant B as BankDO
  participant S as SpaceDO
  P->>T: sit {seat}
  T->>B: buyIn(uid → escrow:table)
  T-->>P: state (view เฉพาะคุณ)
  T->>S: tableUpdate (ใครนั่งบ้าง)
  P->>T: start
  T->>T: shuffle (crypto) + commit = SHA-256(preDeck|salt)
  P->>T: cut {at} / reshuffle   (หรือบอทตัดผ่าน alarm)
  loop ตาของแต่ละคน
    P->>T: draw / stand (หรือ alarm timeout / บอท)
  end
  T->>T: settle (zero-sum, cap ตามชิป) + reveal
  T->>B: recordRound (สถิติลีก)
  T-->>P: state (ผล + preDeck, salt, cut ให้ตรวจ)
```

## หลักการ

- แต่ละเกมเป็นโมดูลใน `packages/game-<id>` (ดู `docs/games`): reducer เป็น pure function `(state, action, {rng, now}) → state | reject` และ TableDO ตัวเดียวรันได้ทุกเกม
- `viewPok(state, playerId)` คือสิ่งเดียวที่ส่งไป client มี test ยืนยันว่าไม่มีไพ่คนอื่น ลำดับสำรับ หรือ salt หลุด
- DO ทำงานแบบ event-driven ล้วน (WebSocket Hibernation + alarm) ไม่มี setInterval
- ข้อความทุกชนิดผ่าน Valibot และ rate limit
- client แยก `lib/` (logic + connection, ทดสอบด้วย fake WebSocket) ออกจาก `ui/` (component)
