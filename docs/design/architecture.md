> ภาษาไทย · [English](architecture.en.md)

# สถาปัตยกรรมของตั้งวง

> อัปเดต 2026-12-24 · ตรวจกับโค้ดใน `apps/worker/src`, `apps/worker/rust`, `apps/worker/wrangler.jsonc`, `apps/web/src` และ `packages/`
> ตัวเลขที่อาจเปลี่ยนได้ เช่น ขนาด เวลา และเพดาน ให้ถือค่าในไฟล์ต้นทางที่อ้างถึงเป็นหลัก

เอกสารนี้อธิบายว่าตั้งวงประกอบด้วยส่วนใดบ้าง แต่ละส่วนสื่อสารกันอย่างไร และข้อมูลเก็บไว้ที่ใด
ผู้อ่านเป้าหมายคือผู้ที่จะแก้โค้ดฝั่ง server หรือฝั่ง client เป็นครั้งแรก
รายการเครื่องมือและเวอร์ชันอยู่ใน [`tech-stack.md`](tech-stack.md) ส่วนเหตุผลของการตัดสินใจแต่ละเรื่องอยู่ใน [`docs/adr`](../adr)

## สารบัญ

- [ภาพรวม](#ภาพรวม)
- [Rust ใน Worker](#rust-ใน-worker)
- [Durable Objects](#durable-objects)
- [Worker และ HTTP API](#worker-และ-http-api)
- [WebSocket ของบ้านและของโต๊ะ](#websocket-ของบ้านและของโต๊ะ)
- [Web client](#web-client)
- [แพ็กเกจที่ใช้ร่วมกัน](#แพ็กเกจที่ใช้ร่วมกัน)
- [ลำดับการทำงานหลัก](#ลำดับการทำงานหลัก)
- [หลักการออกแบบ](#หลักการออกแบบ)

## ภาพรวม

ตั้งวงเป็นเว็บแอปแบบ PWA (Progressive Web App คือเว็บที่ติดตั้งเป็นแอปได้) ที่ทำงานบน Cloudflare ทั้งหมด แอปหลักแบ่งเป็น 3 ส่วน และมีบริการถอดเสียงส่วนตัวแยกต่างหาก

1. **Web client** (`apps/web`) เขียนด้วย Preact และวาดโลกพิกเซลบน Canvas 2D รายละเอียดอยู่ใน [`apps/web/README.md`](../../apps/web/README.md)
2. **Worker** (`apps/worker`) เขียนด้วย TypeScript ใช้ Hono รับคำขอใต้ `/api/*` ดูแล Durable Object 7 คลาส และเรียกโมดูล Rust/Wasm ที่มากับ Worker รายละเอียดอยู่ใน [`apps/worker/README.md`](../../apps/worker/README.md)
3. **แพ็กเกจที่ใช้ร่วมกัน** (`packages/*`) ได้แก่ protocol กติกาเกม และห้องประชุม ทั้งสองฝั่งใช้โค้ดชุดเดียวกัน

ไฟล์หน้าเว็บ (HTML, JS, CSS, รูป) เสิร์ฟจาก Workers Static Assets โดยตรง
`wrangler.jsonc` ตั้ง `run_worker_first: ["/api/*"]` จึงมีเพียงคำขอใต้ `/api/` ที่วิ่งเข้าโค้ดของ Worker
path อื่นที่ไม่มีไฟล์จะได้ `index.html` (`not_found_handling: single-page-application`) และ header ความปลอดภัยของหน้าเว็บมาจาก `apps/web/public/_headers`

```mermaid
flowchart LR
  subgraph Browser["เบราว์เซอร์ (PWA)"]
    UI["Preact UI + โลก Canvas 2D"]
    SW["Service worker"]
    RTC["WebRTC mesh / SFU"]
  end
  subgraph CF["Cloudflare"]
    AS["Static Assets<br/>apps/web/dist + _headers"]
    W["Worker (TypeScript + Hono)<br/>/api/*"]
    RS["Rust / Wasm<br/>คำนวณใน Worker"]
    ASR["tangwong-speech Container<br/>Rust/Wasm PCM → Paxa"]
    LIM["Rate limit binding<br/>LIMITER"]
    subgraph DOS["Durable Objects (SQLite)"]
      SP["SpaceDO<br/>1 ตัวต่อบ้าน"]
      TB["TableDO / DummyDO<br/>1 ตัวต่อโต๊ะ"]
      BK["BankDO<br/>1 ตัวต่อบ้าน"]
      FD["FileDO<br/>1 ตัวต่อบ้าน"]
      AC["AccountDO<br/>ตัวเดียวทั้งระบบ"]
      DR["DirectoryDO<br/>ตัวเดียวทั้งระบบ"]
    end
  end
  subgraph EXT["บริการภายนอก"]
    IDP["ผู้ให้บริการเข้าสู่ระบบ<br/>LINE, Google, Facebook,<br/>Discord, Microsoft, GitHub"]
    LMA["LINE Messaging API"]
    PS["Push service ของเบราว์เซอร์<br/>FCM, Mozilla, Apple, Microsoft"]
    TURN["Cloudflare Realtime<br/>STUN / TURN"]
    YT["YouTube oEmbed<br/>และ Data API"]
  end
  PEER["เบราว์เซอร์ของเพื่อน"]
  UI -->|"หน้าเว็บ JS CSS รูป"| AS
  UI -->|"HTTPS JSON + คุกกี้ tw_session"| W
  UI -->|"WebSocket บ้าน และ WebSocket โต๊ะ"| W
  W --> LIM
  W -.->|"เรียกภายใน"| RS
  DOS -.->|"เรียกภายใน"| RS
  SP -->|"SPEECH · PCM"| ASR
  W -->|"RPC + ส่งต่อ WebSocket"| SP
  W -->|"ส่งต่อ WebSocket + RPC"| TB
  W -->|"RPC"| BK
  W -->|"RPC"| FD
  W -->|"RPC"| AC
  W -->|"RPC"| DR
  TB -->|"buyIn, cashOut, recordRound"| BK
  TB -->|"tableUpdate"| SP
  SP -->|"configure, close, wipe, forget"| TB
  SP -->|"wipe เมื่อลบบ้าน"| BK
  SP -->|"wipe เมื่อลบบ้าน"| FD
  SP -->|"touch, remove"| DR
  W <-->|"OIDC หรือ OAuth 2.0"| IDP
  LMA -->|"webhook ลงลายเซ็น"| W
  W -->|"reply"| LMA
  SP -->|"push แจ้งนัดและเตือนนัด"| LMA
  SP -->|"Web Push เข้ารหัส + VAPID"| PS
  PS -->|"push"| SW
  W -->|"ขอ credential TURN"| TURN
  W -->|"ชื่อเพลงและค้นเพลง"| YT
  RTC <-.->|"signalling ผ่านข้อความ rtc ของบ้าน"| SP
  RTC <==>|"9+"| SFU["Cloudflare Realtime SFU"]
  RTC <==>|"เสียง วิดีโอ จอ แบบ P2P"| PEER
  RTC -.->|"STUN / TURN"| TURN
```

## Rust ใน Worker

[TypeScript](../../apps/worker/src/index.ts) รับคำขอ ตรวจตัวตนและสิทธิ์ ดูแล WebSocket ข้อมูลใน Durable Object และ alarm รวมถึงเรียกบริการภายนอก ส่วนที่ต้องคำนวณจะเรียก [Rust](../../apps/worker/rust/src/lib.rs) ผ่าน [WebAssembly](../../apps/worker/src/wasm.ts) แบบ synchronous ใน isolate เดียวกัน โมดูลนี้มากับ Worker ไม่มีการเรียกฟังก์ชันของโฮสต์ ไม่มี endpoint หรือพื้นที่เก็บข้อมูลแยก

- **บ้าน** Rust คำนวณขีดจำกัดการเดิน ขอบเขตพื้นที่ กลุ่มผู้รับ และแปลงเฟรมไบนารี ส่วน TypeScript จำแนกโซน เลือกรูปแบบที่เว็บแต่ละรุ่นรองรับ และจัดคิวส่งเฟรม
- **โต๊ะเกม** [โค้ดเชื่อมเกม](../../apps/worker/src/games-rust.ts) ใช้ Rust เลือกตาของบอตทั้งแปดเกม คำนวณตาที่เดินได้ในหมากฮอส หมากรุกไทยและหมากรุกสากล และเลือกการเล่นเมื่อหมดเวลาในดัมมี่ ส่วน TypeScript ใช้ reducer และแหล่งสุ่มเดิม เก็บสถานะ และเลือกข้อมูลที่ผู้เล่นแต่ละคนเห็น
- **ห้องประชุมและทีม** Rust คำนวณเส้นทางและขีดจำกัดแทร็ก SFU เวลารับคลิปและโควตาถอดเสียง รอบปฏิทินตามเวลาไทย เวลาว่างร่วมกัน ระยะเวลาของงาน และเงื่อนไขกฎอัตโนมัติ ส่วน TypeScript ตรวจสิทธิ์เข้าห้อง ดูแล session และส่งการแจ้งเตือน
- **ข้อมูลและการติดตามระบบ** Rust คำนวณโควตา ยอดรวมชิป ช่วงเวลาสรุปสถิติและเกณฑ์เตือน ส่วน TypeScript ดูแลธุรกรรม ป้องกันรายการซ้ำ และอ่านเขียนฐานข้อมูล

โค้ดเชื่อมคัดลอกผลจากบัฟเฟอร์ชั่วคราว 64 KiB ก่อนเรียกครั้งถัดไปหรือ `await` บัฟเฟอร์นี้ใช้ภายใน Worker เท่านั้น [โปรโตคอล v1](../../packages/protocol/README.md) และรูปแบบข้อมูลเดิมยังใช้ได้ ดู [ADR 0034](../adr/0034-rust-wasm.md) และ [วิธีตรวจสอบใน CI](../testing.md)

[การติดตามระบบ](../../apps/worker/src/metrics.ts) รวมตัวนับที่ไม่ระบุตัวบุคคลเป็นช่วงละ 5 นาที [ระบบตรวจเหตุ](../../apps/worker/src/monitor-operations.ts) ใช้ช่วงที่จบแล้วตรวจข้อผิดพลาดและเวลาตอบสนอง HTTP ความผันผวนของเวลาเดินทางแพ็กเก็ตเสียง (jitter) และการหลุดผิดปกติ โดยเทียบเวลาตอบสนอง HTTP กับชั่วโมงก่อนหน้า ดูวิธีอ่านสถิติสายเสียงที่รับไม่ได้ใน[คู่มือดูแลระบบ](../operations.md)

## Durable Objects

Durable Object (DO) คือ object บน Cloudflare ที่มีสถานะของตัวเองและมี instance เดียวต่อชื่อ ตั้งวงใช้ DO แบบเก็บข้อมูลใน SQLite ทุก class
Worker เรียก DO ผ่าน RPC (เรียก method ของ object โดยตรง) และส่งต่อ WebSocket ให้ DO รับเอง
Worker ส่ง `locationHint: 'apac'` (ขอให้สร้าง DO ในภูมิภาค Asia-Pacific) เมื่อเรียก DO ทุก class ยกเว้น `DirectoryDO`

| Class         | Binding     | ชื่อ instance                    | เก็บอะไร                                                                                                                                                                          | ไฟล์               |
| ------------- | ----------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------- |
| `SpaceDO`     | `SPACE`     | id ของบ้าน (ตัวอักษร 10 ตัว)       | สมาชิกและบทบาท, presence, แชท (ห้องแชท ข้อความส่วนตัว เธรด), บอร์ด, นัดวง, ไวท์บอร์ด, ของแต่งบ้าน, ผังห้องที่สร้าง, โต๊ะทำงาน, ห้องประชุม, คิวเพลง, วาดทายคำ, การสมัคร Web Push, กลุ่ม LINE ที่ผูก, สรุปโต๊ะ | `space-do.ts`     |
| `TableDO`     | `TABLE`     | `<บ้าน>:<โต๊ะ>` เช่น `abc…:pok-1` | สถานะเกม, ประวัติรอบ (replay), แชทของโต๊ะ                                                                                                                                           | `table-do.ts`     |
| `DummyDO`     | `DUMMY`     | `<บ้าน>:dum-<n>`                | เหมือน `TableDO` ทุกประการ ใช้เฉพาะโต๊ะดัมมี่ เพื่อให้โต๊ะที่สร้างก่อนมีระบบโมดูลเกมอยู่ใน namespace เดิม                                                                                            | `dummy-do.ts`     |
| `BankDO`      | `BANK`      | id ของบ้าน                      | บัญชีชิปแบบ double-entry, เงินเดือนรายวัน, โอน, escrow ของโต๊ะ, สถิติลีก, การยืมชิป                                                                                                          | `bank-do.ts`      |
| `FileDO`      | `FILES`     | id ของบ้าน                      | ไฟล์ที่แชร์ในบ้าน แบ่งเก็บชิ้นละ 1 MB                                                                                                                                                     | `file-do.ts`      |
| `AccountDO`   | `ACCOUNTS`  | `accounts` (ตัวเดียว)            | ตัวตนจากผู้ให้บริการเข้าสู่ระบบที่ผูก (เก็บเป็น HMAC), โปรไฟล์ล่าสุดของบัญชีที่ผูก, รหัสผูกกลุ่ม LINE                                                                                                     | `account-do.ts`   |
| `DirectoryDO` | `DIRECTORY` | `directory` (ตัวเดียว)           | รายชื่อบ้านทั้งหมด (id ชื่อ วันสร้าง เวลาใช้ล่าสุด), โควตาการค้นเพลงรายวัน                                                                                                                     | `directory-do.ts` |

`migrations` ใน `wrangler.jsonc` เพิ่ม class ตามลำดับ: `v1` สร้าง `SpaceDO`, `TableDO`, `BankDO` · `v2` สร้าง `FileDO`, `DummyDO`, `AccountDO` · `v3` สร้าง `DirectoryDO`
migration ย้อนกลับไม่ได้ ดังนั้น DO ใหม่ต้องมี ADR และต้องแจ้งใน pull request

โต๊ะเกมใช้ `tableStub()` ใน `apps/worker/src/house-wipe.ts` เพื่อเลือก namespace: เกมดัมมี่ใช้ `DUMMY` เกมอื่นทั้งหมดใช้ `TABLE`
id ของโต๊ะคือ `<prefix>-<n>` ตาม registry ใน `packages/games/src/registry.ts` เช่น `pok-1`, `dum-1`, `xo-2`, `hos-1`, `chs-1`, `mkr-1`, `spy-1`, `stp-1`

## Worker และ HTTP API

`apps/worker/src/index.ts` รวม router ของแต่ละโมดูล ทุกคำขอใต้ `/api/*` ผ่านการตรวจใน `http.ts`

1. ปฏิเสธ secret ที่ไม่ผ่านเกณฑ์และค่าทดสอบบนโฮสต์สาธารณะด้วย `500 server_misconfigured`
2. บังคับให้ WebSocket มี origin ตรงกับรายการที่อนุญาต ตรวจ origin ของคำขอเขียน และปฏิเสธคำขอเขียนข้ามไซต์ที่ไม่มี origin
3. คำขอเขียนทั่วไปใช้ JSON ส่วนไฟล์ รูปประกอบรายงาน และเสียง PCM ใช้ไบนารี คำขอจาก Slack shortcut ใช้ข้อมูลฟอร์ม
4. ตรวจลายเซ็นคุกกี้ `tw_session` และปฏิเสธการอัปโหลดที่ไม่มี session ก่อนอ่านข้อมูล
5. จำกัด JSON ทั่วไปที่ 8 KiB, webhook ของ LINE และทีม 64 KiB, เสียง PCM และคำขอตรวจสแตนด์อัป 320,000 ไบต์, รูปประกอบรายงาน 600,000 ไบต์ และไฟล์ 10 MiB
6. ตั้ง `nosniff` และนโยบาย referrer ค่าปกติเป็น `no-store` สำหรับไฟล์ให้ตรวจสิทธิ์ก่อนใช้แคชส่วนตัว

คำขอเขียนส่วนใหญ่และ WebSocket upgrade ใช้ `LIMITER` (30 ครั้งต่อ 60 วินาทีต่อผู้ใช้หรือ IP และต่อกลุ่ม endpoint)
`access.ts` มี `member(c)`, `member(c, { permission })` และ `ownerOnly(c)` โดย SpaceDO ตรวจสมาชิกและสิทธิ์ปัจจุบันพร้อมกัน
DO ตรวจสิทธิ์ที่ละเอียดกว่าอีกชั้นด้วย `can(uid, perm)` เช่น คนที่ไม่ใช่เจ้าของเชิญออกได้เฉพาะคนที่สิทธิ์ไม่เกินของตน ([ADR 0023](../adr/0023-house-roles-and-permissions.md))

| กลุ่ม        | Path                                                                                                                                                                                                                                               | หมายเหตุ                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| สถานะ      | `GET /api/health`, `GET /api/about`                                                                                                                                                                                                                | health รายงาน version id และ tag ที่ deploy, about ให้ชื่อแอปและช่องทางติดต่อของหน้า `/privacy`                            |
| ตัวเอง      | `/api/me`, `/api/me/links`, `/api/me/delete`, `/api/logout`                                                                                                                                                                                        | สร้างหรือแก้โปรไฟล์ guest, ดูและยกเลิกการผูกบัญชี, ลบบัญชี                                                                   |
| เข้าสู่ระบบ   | `/api/auth/providers`, `/api/auth/:provider/start`, `/api/auth/:provider/callback`                                                                                                                                                                 | LINE, Google, Microsoft แบบ OIDC · Facebook, Discord, GitHub แบบ OAuth 2.0 · แต่ละรายเปิดเมื่อตั้ง client id และ secret |
| บ้าน        | `/api/houses`, `/api/houses/:id` และ `/theme`, `/join`, `/invite`, `/leave`, `/forget-me`, `/members/:uid/kick`, `/members/:uid/roles`, `/members/:uid/role`, `/roles`, `/roles/:rid`, `/roles/:rid/delete`, `/transfer`, `/delete`, `/ice`, `/ws` | `/roles` และเส้นทางย่อยเป็นของเจ้าของบ้านเท่านั้น, `/ice` ให้ ICE server ของ WebRTC, `/ws` คือ WebSocket ของบ้าน             |
| ประชุม      | `POST /api/houses/:id/meeting-speech`                                                                                                                                                                                                              | เสียง PCM หรือข้อความที่ถอดแล้วจากแท็บประชุมของผู้พูด                                                                        |
| เพลง       | `/api/houses/:id/music/lookup`, `/music/search`                                                                                                                                                                                                    | ถาม YouTube ผ่าน Worker ส่วนคิวเพลงอยู่ใน `SpaceDO`                                                                    |
| โต๊ะ        | `/api/houses/:id/tables`, `/tables/:table`, `/tables/:table/delete`, `/tables/:table/ws`, `/tables/:table/rounds`                                                                                                                                  | ตั้งค่าโต๊ะต้องมีสิทธิ์ `tables`, `/ws` คือ WebSocket ของโต๊ะ                                                                |
| ชิป         | `/api/houses/:id/bank`, `/bank/salary`, `/bank/transfer`, `/league`, `/audit`                                                                                                                                                                      | `/audit` เฉพาะเจ้าของบ้าน                                                                                           |
| ยืมชิป       | `/api/houses/:id/loans`, `/loans/:loan/accept`, `/cancel`, `/repay`, `/nudge`, `/forgive`                                                                                                                                                          | ดู [ADR 0020](../adr/0020-chip-loans.md)                                                                           |
| LINE       | `/api/houses/:id/line`, `/line/link`, `/line/unlink`, `/api/line/webhook`                                                                                                                                                                          | webhook ตรวจลายเซ็น `x-line-signature`                                                                             |
| Web Push   | `/api/houses/:id/push`, `/push/delete`, `/push/test`                                                                                                                                                                                               | ปิดอยู่จนกว่าจะตั้ง `VAPID_PRIVATE_KEY`                                                                                 |
| ไฟล์        | `/api/houses/:id/files`, `/files/:fid`, `/files/:fid/delete`                                                                                                                                                                                       | อัปโหลดเป็น body แบบ binary                                                                                         |
| ผู้ดูแลระบบ   | `/api/admin/houses`, `/api/admin/houses/:id`, `/delete`, `/members/:uid/forget`, `/api/admin/accounts/:uid/forget`                                                                                                                                 | เปิดเฉพาะเมื่อตั้ง `ADMIN_TOKEN` ดู [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md)                           |
| ทดสอบเท่านั้น | `/api/e2e/push/:box`                                                                                                                                                                                                                               | push service ปลอม ใช้ได้เฉพาะเมื่อตั้ง `E2E_FAKE_PUSH`                                                                  |

method และสิทธิ์ของแต่ละเส้นอยู่ใน [`apps/worker/README.md`](../../apps/worker/README.md#routes) ส่วน secret และ binding ทั้งหมดอยู่ใน [`docs/configuration.md`](../configuration.md)

## WebSocket ของบ้านและของโต๊ะ

Worker ตรวจคุกกี้และสถานะสมาชิกก่อน แล้วจึงส่งต่อ WebSocket ไปยัง DO พร้อม header ระบุตัวตนที่ Worker ตั้งเอง (`x-tw-uid`, `x-tw-name`, `x-tw-look` และอื่น ๆ)
Worker ลบ header `x-tw-*` ที่มาจากเบราว์เซอร์ทิ้งก่อนเสมอ DO จึงเชื่อถือ header เหล่านี้ได้ และไม่เชื่อ id ที่อยู่ในข้อความ

**WebSocket ของบ้าน** (`/api/houses/:id/ws` ไปยัง `SpaceDO`)

- ข้อความ JSON ทุกชนิดมี `v: 1` และ `t` ตรวจด้วย `SpaceClientSchema` ใน `packages/protocol` ขนาดไม่เกิน 16 KiB ยกเว้นการเจรจา SFU ของผู้ร่วมคอลที่ได้รับอนุญาตซึ่งส่งได้ถึง 256 KiB
- การเดินส่งเป็น binary frame 6 byte (`encodeMove`) และ `SpaceDO` ส่งต่อเป็น frame 8 byte (`encodeRelay`) เฉพาะคนที่อยู่ในรัศมี 640 px เมื่อมีการเชื่อมต่อตั้งแต่ 12 รายจะรวมการเดินในช่วง 24 มิลลิวินาทีสูงสุด 49 รายการต่อเฟรมสำหรับ client ที่ระบุ `batch=1`
- [ขีดจำกัดต่อ socket](../../apps/worker/src/space-rate.ts) สำหรับข้อความทั่วไปคือ 20 ครั้งต่อวินาที ปากกากับ `rtc` ใช้ตัวนับร่วมกันอีกชุด ตรวจเพดาน 80 ครั้งสำหรับปากกาและ 240 ครั้งสำหรับ `rtc` ต่อวินาที ส่วนการเดินส่งได้สูงสุด 10 ครั้งในช่วง 1 วินาทีย้อนหลังและ 3 ครั้งในช่วง 200 มิลลิวินาทีย้อนหลัง
- client ส่งข้อความ `ping` ทุก `PING_MS` และ DO ตอบ `pong` โดยอัตโนมัติโดยไม่ต้องตื่น (`setWebSocketAutoResponse`)
- client ใส่ `?tab=<id>` เพื่อให้ socket ใหม่ของแท็บเดิมแทนที่ socket เก่าที่ค้าง และ `?dev=<id>` บอกเครื่อง บัญชีหนึ่งอยู่ในบ้านได้ทีละเครื่องและทีละแท็บ (เครื่องหรือแท็บที่สองจะถูกถามก่อนรับช่วง) บ้านหนึ่งรับได้สูงสุด 50 socket

**WebSocket ของโต๊ะ** (`/api/houses/:id/tables/:table/ws` ไปยัง `TableDO` หรือ `DummyDO`)

- ข้อความตรวจด้วย schema ที่รวมข้อความกลางของโต๊ะ (`@tangwong/game-sdk`) กับข้อความของเกมนั้น ขนาดไม่เกิน 4 KB
- โต๊ะหนึ่งรับได้สูงสุด 24 การเชื่อมต่อ คนที่ไม่ได้นั่งเป็นผู้ชม
- ทุกคนได้ `state` ที่ผ่าน `view(state, playerId)` ของเกม จึงไม่เห็นไพ่ของคนอื่น ลำดับสำรับ หรือ salt

## Web client

client อยู่ใน `apps/web/src` และแบ่งตามหน้าที่

| โฟลเดอร์  | หน้าที่                                                                                                                                                                                             |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `lib/`   | logic ที่ไม่มี UI: `api.ts` (HTTP), `house.ts` (WebSocket บ้าน), `table.ts` (WebSocket โต๊ะ), `rtc.ts` (WebRTC mesh), `sfu.ts` (Realtime SFU), `media.ts`, `push.ts`, `music.ts`, `store.ts` (signals) |
| `world/` | engine ของแผนที่: เดิน ชน กล้อง ระยะได้ยิน ที่นั่ง ท่าทาง ประตูอัตโนมัติ และการวาดผังห้องที่สร้าง                                                                                                                    |
| `art/`   | ข้อมูลภาพและการวาด: catalog ของภาพ LimeZu (`chars.json`, `decor.json`, `rooms.json`) และส่วนที่วาดด้วยโค้ด เช่น ไอคอนและเสียงเอฟเฟกต์                                                                      |
| `ui/`    | หน้าจอ Preact                                                                                                                                                                                     |
| `games/` | หน้าจอของแต่ละเกมและ kit กลาง (`games/kit`)                                                                                                                                                        |

ภาพไทล์ เฟอร์นิเจอร์ และตัวละครมาจากชุดภาพ LimeZu ที่ซื้อสิทธิ์ใช้งาน ภาพเหล่านี้ไม่อยู่ใน repository นี้ และ `pnpm art` คัดลอกเข้ามาจาก repository ส่วนตัว `biggo-analytics/tangwong-art`
บางส่วนวาดด้วยโค้ด เช่น ไอคอนในหน้าจอ สนามหญ้า และภาพประกอบบางชิ้นของเกมหาสายลับ ดู [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) และ [`docs/art.md`](../art.md)

**เสียง วิดีโอ และแชร์จอ** ใช้ WebRTC mesh เป็นค่าเริ่มต้น

- เมื่อกำหนดคีย์ [Realtime SFU](../adr/0024-realtime-sfu.md) คอลทั้งบ้านและห้องประชุมที่เปิดเสียงทั่วห้องตั้งแต่ 9 คนจะใช้การส่งสื่อออกชุดเดียวต่อคน SpaceDO ตรวจผู้เข้าร่วมทาง WebSocket และเรียก API ของ Cloudflare เฉพาะฝั่งเซิร์ฟเวอร์ หากต่อไม่ได้จะกลับมาใช้ mesh
- signalling ของ mesh (offer, answer, ICE candidate) ส่งเป็นข้อความ `rtc` ผ่าน WebSocket ของบ้าน
- ICE server ได้จาก `GET /api/houses/:id/ice`: STUN ของ Cloudflare เสมอ และ TURN ของ Cloudflare Realtime เมื่อตั้ง `TURN_KEY_ID` และ `TURN_KEY_API_TOKEN`
- นอกโซนส่วนตัว คนสองคนได้ยินกันเมื่ออยู่ในวงเสียง (voice circle) ของกัน ในโซนส่วนตัว (ห้องกระซิบ ห้องประชุม และห้องที่สร้าง) ได้ยินเฉพาะคนในโซนเดียวกัน กฎนี้อยู่ใน `apps/web/src/world/hearing.ts`
- คอลทั้งบ้านและกลุ่มคุย (talk group สูงสุด 8 คน) เชื่อมคนที่อยู่ห่างกันได้
- client ไม่รับ offer จากคนที่ไม่ได้ยิน จึงไม่มีใครดักฟังจากอีกฝั่งของบ้านได้
- แชทแบบ "ใกล้" ใช้กฎฝั่ง server (`canHear` ใน [`spatial.ts`](../../apps/worker/src/spatial.ts)): ระยะไม่เกิน 160 px หรืออยู่ในโซนส่วนตัวเดียวกัน

## แพ็กเกจที่ใช้ร่วมกัน

| แพ็กเกจ               | หน้าที่                                                                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@tangwong/protocol` | schema ของข้อความทุกชนิด (Valibot), binary movement, กติกาที่ server และ client ต้องตรงกัน เช่น ผังห้อง ห้องสำเร็จรูป โต๊ะทำงาน คิวเพลง ยืมชิป ดู [`packages/protocol/README.md`](../../packages/protocol/README.md) |
| `@tangwong/game-sdk` | สัญญาของโมดูลเกม ข้อความกลางของโต๊ะ ไพ่ RNG SHA-256 commit–reveal และชุดตรวจสัญญา                                                                                                                        |
| `@tangwong/game-*`   | เกมละแพ็กเกจ: `pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`, `stumps` ดู [`docs/games`](../games/README.md)                                                                             |
| `@tangwong/games`    | registry ของเกมที่ติดตั้ง และวาดทายคำ (draw & guess)                                                                                                                                                   |
| `@tangwong/meeting`  | ห้องประชุม: Daily standup, อัปเดต, วาระ, งาน, ยกมือ, ล็อกห้อง (pure function)                                                                                                                           |

ตัวสร้างห้อง (room builder) ใช้กติกาชุดเดียวใน `packages/protocol/src/layout.ts` และ `prefab.ts`
server ใช้ตรวจจริงก่อนบันทึก ส่วน client ใช้แสดงภาพตัวอย่าง (ghost) ก่อนวาง
เจ้าของบ้านและสมาชิกที่มีสิทธิ์ `build` แก้ผังได้ ส่วนสมาชิกที่มีสิทธิ์ `decor` วางของแต่งบ้านได้ การแก้ผังจำกัด 20 ครั้งต่อนาทีต่อคน
บ้านแต่ละหลังมี map version (`packages/protocol/src/map.ts`): บ้านที่สร้างก่อนมีระบบนี้ใช้ `v1` บ้านใหม่ใช้ `v2`

## ลำดับการทำงานหลัก

### เข้าบ้านด้วยลิงก์ชวน

```mermaid
sequenceDiagram
  participant B as เพื่อน (เบราว์เซอร์)
  participant W as Worker
  participant S as SpaceDO
  participant K as BankDO
  B->>W: POST /api/me {name, look}
  W-->>B: Set-Cookie tw_session (HMAC, อายุ 1 ปี)
  B->>W: GET /api/houses/:id
  W-->>B: 403 not_member
  B->>W: POST /api/houses/:id/join {invite}
  W->>W: ตรวจลายเซ็นและวันหมดอายุของ invite (1 ถึง 30 วัน)
  W->>S: enter(profile, invited)
  W->>K: open(uid) ได้ชิปเริ่มต้น START_CHIPS
  B->>W: WebSocket /api/houses/:id/ws?tab=... (Origin ต้องตรง)
  W->>S: ส่งต่อพร้อม x-tw-uid, x-tw-name, x-tw-look ที่ Worker ตั้งเอง
  S-->>B: welcome {peers, chat, channels, dms, decor, layout, map, desks, notes, events, tables, meet, music, ...}
```

### นั่งโต๊ะ แจกไพ่ ตัดไพ่ และ settle (ป๊อกเด้ง)

```mermaid
sequenceDiagram
  participant P as ผู้เล่น
  participant T as TableDO
  participant B as BankDO
  participant S as SpaceDO
  P->>T: sit {seat}
  T->>B: buyIn (ย้ายชิปจาก uid ไปบัญชี escrow ของโต๊ะ)
  T-->>P: state (view เฉพาะของผู้เล่นคนนั้น)
  T->>S: tableUpdate (ใครนั่ง กติกา และสถานะ)
  P->>T: start
  T->>T: สับไพ่ด้วย crypto RNG และ commit = SHA-256(preDeck|salt)
  P->>T: cut {at} หรือ reshuffle (บอทตัดผ่าน alarm)
  loop ตาของแต่ละคน
    P->>T: draw หรือ stand (หรือ alarm หมดเวลา หรือบอท)
  end
  T->>T: settle (ได้เสียรวมเป็นศูนย์ ไม่เกินชิปที่มี) และเปิด preDeck, salt, cut
  T->>B: recordRound (สถิติลีก)
  T-->>P: state (ผลและข้อมูลให้ตรวจการแจก)
  P->>T: leave
  T->>B: cashOut (escrow คืนให้ผู้เล่น)
```

### ห้องประชุม ([ADR 0016](../adr/0016-meeting-room.md))

ห้องประชุมเป็นโซนส่วนตัวในบ้าน ไม่มี DO ของตัวเอง โซนอาจเป็นห้องประชุมเดิม (`meet` ในบ้านที่ใช้ map `v1`) หรือห้องที่สร้างและตั้งเป็นห้องประชุม (`rm<id>`)
เสียง กล้อง และจอส่งผ่าน mesh เป็นค่าเริ่มต้น หรือผ่าน SFU ที่ตั้งค่าไว้เมื่อประชุมแบบได้ยินทั้งห้องตั้งแต่ 9 คนขึ้นไป ส่วนที่ต้องเก็บ (สแตนด์อัป อัปเดต วาระ งาน มือที่ยก ล็อก) เป็น pure reducer ใน `@tangwong/meeting` ที่ `SpaceDO` เก็บและกระจาย
แชทและไวท์บอร์ดของห้องประชุมส่งถึงเฉพาะคนในห้อง

[การถอดเสียง](office-brief.md) ทำงานแยกจาก WebRTC โดย Worker แจ้งว่าใช้งานได้เมื่อมีทั้ง binding `SPEECH` และแท็กของรุ่นที่ deploy แล้วเท่านั้น บนเว็บที่เปิดบริการ การเปิดไมค์ในห้องประชุมจะเริ่มถอดเสียง โหมดคลาวด์ส่งคลิป PCM สั้น ๆ ไปยัง[บริการ Paxa ส่วนตัว](../../apps/speech/worker.mjs) ส่วนโหมดในเครื่องส่งข้อความที่ถอดแล้ว [ฟังก์ชัน Rust ใน Worker หลัก](../../apps/worker/rust/src/speech.rs) รับเฉพาะค่าตัวเลขเพื่อตรวจขนาด เวลา และโควตา `SpaceDO` ตรวจแท็บ ผู้พูด และห้องก่อนประมวลผลและก่อนบันทึก แล้วส่งข้อความเฉพาะในห้องนั้น ผู้ร่วมประชุมอ่านบทถอดเสียงย้อนหลังได้สูงสุด 90 วัน

เมื่อถอดเสียงบนคลาวด์ คอนเทนเนอร์ส่วนตัวจะโหลด[ตัวแปลง Rust/Wasm แยกต่างหาก](../../apps/speech/pcm.rs) ที่ไม่นำเข้าฟังก์ชันจากโฮสต์ เพื่อแปลงคลิป PCM16LE โมโน 16 kHz ยาวตั้งแต่ 100 มิลลิวินาทีถึง 10 วินาทีเป็น Float32 [โค้ดเชื่อมต่อใน Node](../../apps/speech/pcm.mjs) คัดลอกผลไปยังอาร์เรย์ใหม่สำหรับ Paxa แล้วล้างส่วนที่ใช้ในบัฟเฟอร์รับเข้าและส่งออกก่อนเริ่มถอดเสียง คอนเทนเนอร์ทำงานโดยปิดการเข้าถึงอินเทอร์เน็ต

```mermaid
sequenceDiagram
  participant A as ต้น (ในห้อง)
  participant S as SpaceDO
  participant B as แพรว (ในห้อง)
  participant C as บอย (นอกห้อง)
  A->>S: state {zone: meet}
  B->>S: state {zone: meet}
  A-->>B: เสียงและวิดีโอ P2P (รับสายเฉพาะคนโซนเดียวกัน)
  C->>S: mt.update {yesterday, today, blockers} (เขียนจากนอกห้องได้)
  S-->>A: mt (meet view)
  S-->>B: mt (meet view)
  S-->>C: mt (meet view)
  A->>S: mt.start {shuffle, secs}
  S->>S: meetApply(start, present = คนในโซน, inRoom = true)
  S-->>C: mt (ทุกคนในบ้านเห็นคิวพูด)
  B->>S: mt.stroke
  S-->>A: mt.stroke (เฉพาะคนในห้อง)
  C->>S: mt.next
  S-->>C: error mt_not_in_room
```

### ยืมชิป ([ADR 0020](../adr/0020-chip-loans.md))

ผู้ให้ยืมเสนอ และผู้ยืมต้องกดรับก่อนชิปจะย้าย การย้ายชิปทุกครั้งเป็นรายการใน ledger ที่มี key ของตัวเอง จึงส่งซ้ำได้โดยไม่ย้ายซ้ำ
อีกฝ่ายได้ข้อความ `loan` ผ่าน WebSocket ของบ้าน ถ้าไม่ได้เปิดบ้านอยู่และเปิดการแจ้งเตือนไว้ จะได้ Web Push แทน

```mermaid
sequenceDiagram
  participant A as ต้น (ผู้ให้ยืม)
  participant W as Worker
  participant K as BankDO
  participant S as SpaceDO
  participant B as แพรว (ผู้ยืม)
  A->>W: POST /api/houses/:id/loans {to, amount, days, key}
  W->>S: access(to)
  W->>K: offerLoan (ตรวจยอด เพดาน และข้อเสนอค้าง) ชิปยังไม่ย้าย
  W->>S: loanNotice(แพรว, offer)
  S-->>B: loan {ev: offer} หรือ Web Push
  B->>W: POST /api/houses/:id/loans/:loan/accept
  W->>S: access(ต้น) (ผู้ให้ยืมยังอยู่ในบ้านหรือไม่)
  W->>K: acceptLoan รายการ ledger loan:id (ต้น ลด, แพรว เพิ่ม) และเริ่มนับวันครบกำหนด
  W->>S: loanNotice(ต้น, accept)
  B->>W: POST /api/houses/:id/loans/:loan/repay {amount, key}
  W->>K: repay รายการ ledger rp:id:key (ส่งซ้ำได้ผลครั้งเดียว)
  W->>S: loanNotice(ต้น, repay)
  A->>W: POST /api/houses/:id/loans/:loan/nudge (ได้ครั้งเดียวในทุก 24 ชั่วโมง)
  W->>S: loanNotice(แพรว, nudge)
```

### แชร์ไฟล์ ([ADR 0009](../adr/0009-files-in-durable-objects.md))

ไฟล์เก็บใน SQLite ของ `FileDO` ไม่ใช้ R2 ไฟล์หนึ่งไม่เกิน 10 MB และแบ่งเก็บเป็นแถวละ 1 MB เพราะแถวของ SQLite ใน DO จำกัดที่ 2 MB
บ้านหนึ่งมีโควตารวมตาม `HOUSE_FILE_QUOTA` (หน้าจอแสดงว่า 10 GB) เมื่อเต็มแล้วการอัปโหลดถูกปฏิเสธ ระบบไม่ลบไฟล์เก่าเอง

```mermaid
sequenceDiagram
  participant B as สมาชิก
  participant W as Worker
  participant S as SpaceDO
  participant F as FileDO
  B->>W: POST /api/houses/:id/files?name=...&type=...&ch=... (application/octet-stream)
  W->>S: access(uid) และ canShareFile(uid, target) เมื่อส่งเข้าห้องหรือเธรด
  W->>F: put (ตรวจขนาดและโควตา แบ่งเป็นชิ้นละ 1 MB)
  W->>S: shareFile ตรวจสิทธิ์และปลายทางอีกครั้งก่อนโพสต์
  S-->>B: chat {msg} เฉพาะคนที่เห็นห้องนั้น
  B->>W: GET /api/houses/:id/files/:fid
  W->>S: access(uid, {files: true})
  W->>F: get(fid, rooms, metadataOnly)
  W-->>B: รูปแบบ raster แสดงในหน้า ไฟล์ชนิดอื่นเป็น attachment (CSP sandbox)
```

### แจ้งเตือนด้วย Web Push ([ADR 0019](../adr/0019-web-push.md))

Worker เข้ารหัสข้อความตาม RFC 8291 และลงลายเซ็นตาม RFC 8292 (VAPID) ด้วย WebCrypto เอง โค้ดอยู่ใน `apps/worker/src/push.ts`
บ้านส่งได้เฉพาะ push service ที่รู้จัก (`PUSH_HOSTS`) ข้อความในบทสนทนาเดียวกันที่มาภายใน 3 นาทีถูกรวมเป็นการแจ้งเตือนเดียว และคนที่เปิดบ้านอยู่จะไม่ได้รับ push ของแชท

```mermaid
sequenceDiagram
  participant B as เบราว์เซอร์ของสมาชิก
  participant W as Worker
  participant S as SpaceDO
  participant P as Push service
  B->>W: GET /api/houses/:id/push
  W-->>B: {on, key} (public key คำนวณจาก VAPID_PRIVATE_KEY)
  B->>B: pushManager.subscribe(key)
  B->>W: POST /api/houses/:id/push {endpoint, keys}
  W->>S: pushSubscribe (ตรวจโฮสต์ของ endpoint)
  Note over S: สมาชิกไม่ได้เปิดบ้านอยู่
  S->>S: ข้อความส่วนตัว การกล่าวถึง คำตอบในเธรด ยืมชิป นัดวง หรือ Daily standup
  S->>P: POST endpoint (aes128gcm + VAPID JWT)
  P-->>B: push
  B->>B: service worker แสดง notification (tag เดียวกันแทนที่ของเดิม)
```

### ผูกกลุ่ม LINE ([ADR 0011](../adr/0011-optional-sign-in-and-line-bot.md))

```mermaid
sequenceDiagram
  participant M as เจ้าของบ้าน
  participant W as Worker
  participant A as AccountDO
  participant L as LINE Messaging API
  participant S as SpaceDO
  M->>W: POST /api/houses/:id/line/link
  W->>A: newLineCode(house) (อายุ 30 นาที)
  W-->>M: {code}
  Note over L: สมาชิกพิมพ์ ตั้งวง ตามด้วยรหัส ในกลุ่ม LINE ที่มีบอท
  L->>W: POST /api/line/webhook (x-line-signature)
  W->>W: ตรวจ HMAC-SHA256 ด้วย channel secret
  W->>A: useLineCode(code) (ใช้ได้ครั้งเดียว)
  W->>S: setLineGroup(groupId)
  W->>L: reply ยืนยันการผูก
  S->>L: push ทันทีเมื่อมีนัดใหม่
  S->>L: push เตือนก่อนเริ่ม 30 นาที (ผ่าน alarm)
```

### เข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ ([ADR 0011](../adr/0011-optional-sign-in-and-line-bot.md), [ADR 0021](../adr/0021-more-sign-in-providers.md))

การเข้าสู่ระบบไม่บังคับ ใช้เพื่อเปิดบัญชีเดียวกันบนหลายเครื่อง Worker ไม่เก็บ id ของผู้ให้บริการตรง ๆ แต่เก็บ HMAC ของ id นั้น
ผู้ให้บริการมีสองแบบ: LINE, Google และ Microsoft ใช้ OpenID Connect ซึ่ง token endpoint ให้ ID token ที่ระบุตัวผู้ใช้
ส่วน Facebook, Discord และ GitHub ใช้ OAuth 2.0 ธรรมดา Worker ใช้ access token เรียก API โปรไฟล์ครั้งเดียวแล้วทิ้ง
PKCE ใช้กับ LINE, Google, Microsoft และ GitHub ค่าของแต่ละรายอยู่ใน `CONF` ของ `apps/worker/src/oauth.ts`

```mermaid
sequenceDiagram
  participant B as เบราว์เซอร์
  participant W as Worker
  participant P as ผู้ให้บริการ
  participant A as AccountDO
  B->>W: GET /api/auth/:provider/start?next=...
  W-->>B: 302 ไปหน้า login + คุกกี้ tw_oauth (state, nonce, PKCE verifier ลงลายเซ็น อายุ 10 นาที)
  Note over W,B: ส่ง nonce เฉพาะ OIDC และ code_challenge เฉพาะรายที่ใช้ PKCE
  B->>P: login และยินยอม
  P-->>B: 302 กลับไปที่ /api/auth/:provider/callback?code=...&state=...
  B->>W: callback พร้อมคุกกี้ tw_oauth
  W->>P: แลก code เป็น token (แนบ code_verifier เมื่อใช้ PKCE)
  alt OpenID Connect: LINE, Google, Microsoft
    W->>W: ตรวจ iss, aud, exp และ nonce ของ ID token
  else OAuth 2.0: Facebook, Discord, GitHub
    W->>P: GET โปรไฟล์ด้วย access token หนึ่งครั้ง (id และชื่อที่แสดง)
    W->>W: ทิ้ง access token ไม่เก็บ
  end
  W->>A: resolve(key = HMAC ของ provider และ sub)
  A-->>W: บัญชีเดิม, ผูกกับ guest บนเครื่องนี้ หรือบัญชีใหม่
  W-->>B: Set-Cookie tw_session ใหม่ และ 302 ไปที่ next?login=...
```

### ลบบ้านและลบข้อมูลส่วนตัว ([ADR 0012](../adr/0012-privacy-notice-and-erasure.md), [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md))

เจ้าของบ้านลบบ้านได้โดยพิมพ์ชื่อบ้านยืนยัน ผู้ดูแลระบบลบได้ผ่าน `/api/admin` ทั้งสองทางใช้ `eraseHouse` ใน `SpaceDO` ชุดเดียวกัน
บ้านที่ไม่มีคนเข้านานจะไม่ถูกลบอัตโนมัติ `SpaceDO` บันทึกเวลาใช้ล่าสุดลง `DirectoryDO` อย่างมากทุก 6 ชั่วโมง เพื่อให้ผู้ดูแลเห็นรายชื่อบ้านโดยเรียงจากบ้านที่ไม่มีคนใช้นานที่สุด

```mermaid
sequenceDiagram
  participant O as เจ้าของบ้าน
  participant W as Worker
  participant S as SpaceDO
  participant T as TableDO ทุกโต๊ะ
  participant K as BankDO
  participant F as FileDO
  participant D as DirectoryDO
  O->>W: POST /api/houses/:id/delete {name}
  W->>S: destroy(uid, name) (ชื่อต้องตรง)
  S->>T: wipe()
  S->>K: wipe()
  S->>F: wipe()
  S->>S: ส่ง deleted ปิด WebSocket ทุกตัว และลบ storage
  S->>D: remove(id)
```

สมาชิกที่ไม่ใช่เจ้าของเรียก `POST /api/houses/:id/forget-me` เพื่อออกจากบ้านและลบสิ่งที่ตนเขียน
Worker ลบข้อมูลใน `SpaceDO` ไฟล์ใน `FileDO` แถวลีกใน `BankDO` และแชทของโต๊ะทุกโต๊ะ (`forgetAtTables`)

## หลักการออกแบบ

- **เกมเป็นโมดูล pure** ใน `packages/game-<id>`: reducer รับ `(state, action, {rng, now})` แล้วคืน state ใหม่หรือ reject โฮสต์ตัวเดียว (`TableDO`) รันได้ทุกเกม ดู [ADR 0015](../adr/0015-game-modules.md)
- **client เห็นเฉพาะ view ของตัวเอง**: `view(state, playerId)` ของเกมคือสิ่งเดียวที่ส่งออกจากโต๊ะ มี test ยืนยันว่าไพ่ของคนอื่น ลำดับสำรับ และ salt ไม่หลุด
- **DO ทำงานตาม event เท่านั้น**: ใช้ WebSocket Hibernation และ alarm ไม่ใช้ `setInterval` หรือ tick loop DO จึงพักเมื่อไม่มีงาน `SpaceDO` ใช้ alarm ตัวเดียวสำหรับวาดทายคำ เตือนนัด Web Push โต๊ะทำงาน วันครบกำหนดบนบอร์ดงาน บันทึกตำแหน่งเพลง เขียนยอดการใช้งาน และตรวจ socket ที่ค้าง alarm ตั้งตามงานที่ถึงเวลาก่อน ไม่ได้ตั้งเป็นช่วงคงที่ งานทุกอย่างจึงต้องระบุเวลาของตัวเองใน `scheduleAlarm()` บอร์ดงานขอเวลาเองเมื่อวันที่หรือคำสั่งอัตโนมัติเปลี่ยน ส่วนการแก้อื่นบนบอร์ดทำให้ตรวจวันครบกำหนดอีกครั้งภายใน 30 วินาที
- **ตรวจข้อความขาเข้า** ฝั่งเซิร์ฟเวอร์จำกัดขนาดและความถี่ ใช้ Valibot ตรวจ JSON และข้อความของโต๊ะที่ถอดรหัสแล้ว ส่วน[ตัวอ่านไบนารี](../../apps/worker/src/wire.ts) ตรวจรูปแบบเฟรมของบ้าน
- **ตัวตนมาจาก Worker เท่านั้น**: DO ใช้ uid จาก header ที่ Worker ตั้ง ไม่ใช้ id ที่อยู่ในข้อความ
- **ชิปทุกการเคลื่อนไหวเป็น ledger แบบ double-entry** ที่มี idempotency key และไม่มีมูลค่าเป็นเงิน ดู [ADR 0004](../adr/0004-chip-escrow.md)
- **หน้าเว็บอ่านยอดชิปเมื่อยอดเปลี่ยน**: หลังลง ledger แล้ว `BankDO` แจ้งบ้านว่าชิปของใครเปลี่ยน และ `SpaceDO` ส่งข้อความ `chips` ที่ไม่มีจำนวนชิปให้หน้าที่คนนั้นเปิดอยู่ หน้าที่มองเห็นอยู่ยังอ่านซ้ำทุก 5 นาทีเผื่อข้อความหาย และอ่านทุก 30 วินาทีขณะที่ WebSocket ของบ้านหลุดหรือเซิร์ฟเวอร์เป็นรุ่นเก่า
- **client แยก logic ออกจาก UI**: `lib/` และ `world/` ทดสอบได้ด้วย unit test (WebSocket ปลอม) ส่วน `ui/` ทดสอบด้วย Playwright
- **deploy ได้อย่างปลอดภัย**: ข้อมูลเก่าใน DO ต้องอ่านได้ (migration ใน `SpaceDO` เป็นแบบเพิ่มต่อท้ายเท่านั้น) และ client เก่าที่เปิดค้างต้องไม่พังเมื่อ server ส่งข้อความใหม่
