> ภาษาไทย · [English](architecture.en.md)

# สถาปัตยกรรมของตั้งวง

> อัปเดต 2026-12-31 · ตรวจกับโค้ดใน `apps/worker/src`, `apps/worker/rust`, `apps/worker/wrangler.jsonc`, `apps/web/src`, `apps/speech` และ `packages/`
> ตัวเลขที่อาจเปลี่ยนได้ เช่น ขนาด เวลา และเพดาน ให้ถือค่าในไฟล์ต้นทางที่อ้างถึงเป็นหลัก

เอกสารนี้อธิบายว่าตั้งวงประกอบด้วยส่วนใดบ้าง แต่ละส่วนสื่อสารกันอย่างไร และข้อมูลเก็บไว้ที่ใด
ผู้อ่านเป้าหมายคือผู้ที่จะแก้โค้ดฝั่ง server หรือฝั่ง client เป็นครั้งแรก
รายการเครื่องมือและเวอร์ชันอยู่ใน [`tech-stack.md`](tech-stack.md) ส่วนเหตุผลของการตัดสินใจแต่ละเรื่องอยู่ใน [`docs/adr`](../adr)
ถ้าต้องการหาไฟล์ของฟีเจอร์ใดฟีเจอร์หนึ่ง ให้เริ่มจากตารางฟีเจอร์ใน [README ของ Worker](../../apps/worker/README.md#where-each-feature-lives) และ [README ของ web client](../../apps/web/README.md#where-each-feature-lives)

## สารบัญ

- [ภาพรวม](#ภาพรวม)
- [บริการภายนอก](#บริการภายนอก)
- [Rust และ WebAssembly](#rust-และ-webassembly)
- [Durable Objects](#durable-objects)
- [Worker และ HTTP API](#worker-และ-http-api)
- [WebSocket ของบ้านและของโต๊ะ](#websocket-ของบ้านและของโต๊ะ)
- [Web client](#web-client)
- [แพ็กเกจที่ใช้ร่วมกัน](#แพ็กเกจที่ใช้ร่วมกัน)
- [ลำดับการทำงานหลัก](#ลำดับการทำงานหลัก)
- [หลักการออกแบบ](#หลักการออกแบบ)

## ภาพรวม

ตั้งวงเป็นเว็บแอปแบบ PWA (Progressive Web App คือเว็บที่ติดตั้งเป็นแอปได้) ที่ทำงานบน Cloudflare แอปหลักแบ่งเป็น 3 ส่วน

1. **Web client** (`apps/web`) เขียนด้วย Preact และวาดโลกพิกเซลบน Canvas 2D ผู้ใช้เลือกมุมมองแบบง่ายที่ไม่มีแผนที่ หรือออฟฟิศ 3D ที่วาดด้วย WebGL ก็ได้ รายละเอียดอยู่ใน [`apps/web/README.md`](../../apps/web/README.md)
2. **Worker** (`apps/worker`) เขียนด้วย TypeScript ใช้ Hono รับคำขอใต้ `/api/*` เปิดให้แอป AI อ่านข้อมูลของบ้านผ่าน MCP ดูแล Durable Object 7 คลาส และเรียกโมดูล Rust/Wasm ที่มากับ Worker รายละเอียดอยู่ใน [`apps/worker/README.md`](../../apps/worker/README.md)
3. **แพ็กเกจที่ใช้ร่วมกัน** (`packages/*`) ได้แก่ protocol กติกาเกม และห้องประชุม ทั้งสองฝั่งใช้โค้ดชุดเดียวกัน

นอกจากแอปหลักยังมีอีกสองส่วน

- **แอปบนเครื่อง** สำหรับ [Mac และ iPhone](../../apps/apple/README.md), [Android](../../apps/android/README.md) และ [Windows](../../apps/windows/README.md) แต่ละแอปเปิดเว็บเดียวกันใน web view ของระบบนั้น เมื่อ web client เปลี่ยน แอปจึงได้ของใหม่ด้วยโดยไม่ต้องออกรุ่นใหม่
- **การถอดเสียงและผู้ช่วยประชุม** มี Worker ส่วนตัวพร้อมคอนเทนเนอร์ ([`apps/speech`](../../apps/speech/README.th.md)) และบริการสำหรับเครื่อง GPU ส่วนตัว ([`apps/asr`](../../apps/asr/README.th.md)) ใช้แปลงคำพูดในห้องประชุมเป็นข้อความ สรุป และเสนอการเปลี่ยนแปลงให้บอร์ดงาน ทั้งสองอย่างมีหรือไม่มีก็ได้ ถ้าไม่มี เว็บจะซ่อนความสามารถเหล่านี้และส่วนอื่นทำงานตามปกติ

ไฟล์หน้าเว็บ (HTML, JS, CSS, รูป) เสิร์ฟจาก Workers Static Assets โดยตรง
`wrangler.jsonc` ตั้ง `run_worker_first` เป็น `/api/*`, `/mcp`, `/oauth/*` และ `/.well-known/*` จึงมีเพียงคำขอใต้ path เหล่านี้ที่วิ่งเข้าโค้ดของ Worker
path อื่นที่ไม่มีไฟล์จะได้ `index.html` (`not_found_handling: single-page-application`) และ header ความปลอดภัยของหน้าเว็บมาจาก `apps/web/public/_headers`

```mermaid
flowchart LR
  subgraph Device["เครื่องของผู้ใช้"]
    UI["Web client ในเบราว์เซอร์ PWA หรือแอปบนเครื่อง<br/>Preact UI, แผนที่ 2D, แบบง่าย, ออฟฟิศ 3D"]
    SW["Service worker"]
    RTC["WebRTC mesh / SFU"]
  end
  AI["แอป AI<br/>MCP client"]
  subgraph CF["Cloudflare"]
    AS["Static Assets<br/>apps/web/dist + _headers"]
    W["Worker (TypeScript + Hono)<br/>/api, /mcp, /oauth, /.well-known"]
    RS["Rust / Wasm<br/>คำนวณใน Worker"]
    LIM["Rate limit binding<br/>LIMITER"]
    subgraph DOS["Durable Objects (SQLite)"]
      SP["SpaceDO<br/>1 ตัวต่อบ้าน"]
      TB["TableDO / DummyDO<br/>1 ตัวต่อโต๊ะ"]
      BK["BankDO<br/>1 ตัวต่อบ้าน"]
      FD["FileDO<br/>1 ตัวต่อบ้าน"]
      AC["AccountDO<br/>ตัวหลัก 1 ตัว และตัวเล็กสำหรับรายการ"]
      DR["DirectoryDO<br/>ตัวเดียวทั้งระบบ"]
    end
    SG["tangwong-speech<br/>Worker ส่วนตัว"]
    PX["คอนเทนเนอร์<br/>Rust/Wasm PCM → Paxa"]
    RT["Cloudflare Realtime<br/>STUN / TURN / SFU"]
  end
  GPU["เครื่อง GPU ส่วนตัว<br/>ถอดเสียงและสรุป"]
  EXT["บริการภายนอก<br/>ดูหัวข้อถัดไป"]
  PEER["เบราว์เซอร์ของเพื่อน"]
  UI -->|"หน้าเว็บ JS CSS รูป"| AS
  UI -->|"HTTPS JSON + คุกกี้ tw_session"| W
  UI -->|"WebSocket บ้าน และ WebSocket โต๊ะ"| W
  AI -->|"OAuth 2.1 + MCP อ่านอย่างเดียว"| W
  W --> LIM
  W -.->|"เรียกภายใน"| RS
  DOS -.->|"เรียกภายใน"| RS
  W -->|"RPC + ส่งต่อ WebSocket"| SP
  W -->|"ส่งต่อ WebSocket + RPC"| TB
  W -->|"RPC"| BK
  W -->|"RPC"| FD
  W -->|"RPC"| AC
  W -->|"RPC"| DR
  TB -->|"buyIn, cashOut, recordRound"| BK
  TB -->|"tableUpdate"| SP
  BK -->|"chipsChanged"| SP
  SP -->|"configure, close, wipe, forget"| TB
  SP -->|"ใช้ชิปในร้านโหมดต่อสู้, wipe"| BK
  SP -->|"ไฟล์แนบของการ์ดงาน, wipe"| FD
  SP -->|"touch, remove, พื้นที่ไฟล์, repository"| DR
  DR -->|"นับไบต์ที่เก็บใหม่ทุกวัน"| FD
  SP -->|"SPEECH · คลิป PCM และข้อความ"| SG
  SG -->|"ใช้ก่อน"| GPU
  SG -->|"เมื่อเครื่อง GPU ไม่ตอบ · เฉพาะ PCM"| PX
  W <-->|"เข้าสู่ระบบ, webhook"| EXT
  SP -->|"push, เตือนนัด, ข้อมูลทีม"| EXT
  EXT -->|"push"| SW
  W -->|"ขอ credential TURN"| RT
  SP -->|"session ของ SFU"| RT
  RTC <-.->|"signalling ผ่านข้อความ rtc และ sfu ของบ้าน"| SP
  RTC <==>|"9 คนขึ้นไป หรืออยู่หลังเครือข่ายที่เข้มงวด"| RT
  RTC <==>|"เสียง วิดีโอ จอ แบบ P2P"| PEER
```

## บริการภายนอก

Worker หรือ Durable Object เรียกบริการเหล่านี้ และบางบริการเรียกกลับมา STUN กับชื่อเพลงของลิงก์ YouTube ใช้ได้เสมอ นอกนั้นปิดอยู่จนกว่าผู้ดูแลระบบจะตั้งค่าตามคอลัมน์สุดท้าย วิธีหาค่าแต่ละตัวอยู่ใน [`docs/configuration.md`](../configuration.md)

| บริการ                                              | ใช้ทำอะไร                                                                | โค้ด                                        | เปิดด้วย                                                                                         |
| -------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| LINE, Google, Microsoft, Facebook, Discord, GitHub | เข้าสู่ระบบ เพื่อเปิดบัญชีเดียวกันบนหลายเครื่อง                                     | `oauth.ts`                                 | client id และ secret ของแต่ละราย                                                                |
| Google Calendar                                    | เพิ่มการจองห้องลงปฏิทินของตัวเอง หรือแชร์เวลาว่างกับพื้นที่ทีม แต่ละครั้งขอความยินยอมแยกกัน | `calendar.ts`, `team-availability.ts`      | การเข้าสู่ระบบด้วย Google                                                                          |
| LINE Messaging API                                 | แจ้งนัดและเตือนนัดวงในกลุ่ม LINE ของบ้าน และส่งสรุปของพื้นที่ทีม                      | `line.ts`, `team-integrations.ts`          | นัดวง: `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN` · พื้นที่ทีม: รายการใน `TEAM_INTEGRATIONS` |
| Push service ของเบราว์เซอร์                          | แจ้งเตือนในเบราว์เซอร์และ PWA ที่ติดตั้งไว้                                       | `push.ts`                                  | `VAPID_PRIVATE_KEY`                                                                            |
| Firebase Cloud Messaging                           | แจ้งเตือนในแอป Android                                                    | `fcm.ts`                                   | `FCM_SERVICE_ACCOUNT`                                                                          |
| Cloudflare Realtime                                | STUN สำหรับทุกคน, TURN สำหรับเครือข่ายที่เข้มงวด, SFU สำหรับคอลใหญ่               | `ice.ts`, `sfu.ts`                         | TURN: `TURN_KEY_ID`, `TURN_KEY_API_TOKEN` · SFU: `SFU_APP_ID`, `SFU_APP_SECRET`                |
| YouTube                                            | ชื่อเพลงของลิงก์ที่วาง, เพลย์ลิสต์ และการค้นด้วยคำ                                 | `youtube.ts`                               | เพลย์ลิสต์และการค้น: `YOUTUBE_API_KEY`                                                             |
| GitHub                                             | issue และ pull request ในพื้นที่ทีม, การ์ดในห้องแชท                            | `team-github.ts`, `team-connect.ts`        | `TEAM_GITHUB_*` (GitHub App ตัวเดียวของทั้งเว็บ) หรือรายการใน `TEAM_INTEGRATIONS`                    |
| Trello                                             | บอร์ดในพื้นที่ทีม                                                             | `team-trello.ts`, `team-connect.ts`        | `TEAM_TRELLO_KEY`, `TEAM_TOKEN_KEY` หรือรายการใน `TEAM_INTEGRATIONS`                            |
| Slack                                              | สรุปของพื้นที่ทีม, งานที่เสนอจากข้อความใน Slack และรายงานการประชุม                | `team-integrations.ts`, `standup-slack.ts` | พื้นที่ทีม: รายการใน `TEAM_INTEGRATIONS` · รายงาน: `SLACK_STANDUP` สำหรับห้องประชุมห้องเดียว             |
| เครื่อง GPU ส่วนตัว                                    | ถอดเสียง, สรุปแยกตามผู้พูด, เสนอการเปลี่ยนแปลงให้บอร์ดงาน                        | `apps/speech/gateway.mjs`                  | secret สองตัวของ [Worker ถอดเสียงส่วนตัว](../configuration.md#worker-ถอดเสียงส่วนตัว)                 |
| Cloudflare Access                                  | กำหนดว่าใครเปิดหน้าติดตามระบบที่ `/admin` ได้                                  | `monitor.ts`                               | `MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`                                                    |
| สถิติของ Cloudflare                                  | ปริมาณข้อมูลของ TURN และ SFU ในหน้าติดตามระบบ                                | `cloud.ts`                                 | `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN`                                                          |
| Google Analytics 4                                 | จำนวนการเปิดหน้าและการใช้ฟีเจอร์ เบราว์เซอร์เป็นผู้ส่ง ไม่ใช่ Worker                 | `apps/web/src/lib/analytics.ts`            | `GA_MEASUREMENT_ID`                                                                            |

ไฟล์ที่ไม่ได้ระบุโฟลเดอร์อยู่ใน `apps/worker/src`

## Rust และ WebAssembly

[TypeScript](../../apps/worker/src/index.ts) รับคำขอ ตรวจตัวตนและสิทธิ์ ดูแล WebSocket ข้อมูลใน Durable Object และ alarm รวมถึงเรียกบริการภายนอก ส่วนที่ต้องคำนวณจะเรียก [Rust](../../apps/worker/rust/src/lib.rs) ผ่าน [WebAssembly](../../apps/worker/src/wasm.ts) แบบ synchronous ใน isolate เดียวกัน โมดูลนี้มากับ Worker ไม่มีการเรียกฟังก์ชันของโฮสต์ ไม่มี endpoint หรือพื้นที่เก็บข้อมูลแยก

- **บ้าน** Rust คำนวณขีดจำกัดการเดิน ขอบเขตพื้นที่ กลุ่มผู้รับ และแปลงเฟรมไบนารี ส่วน TypeScript จำแนกโซน เลือกรูปแบบที่เว็บแต่ละรุ่นรองรับ และจัดคิวส่งเฟรม
- **โต๊ะเกม** [โค้ดเชื่อมเกม](../../apps/worker/src/games-rust.ts) ใช้ Rust เลือกตาของบอททั้งแปดเกม คำนวณตาเดินในหมากฮอส หมากรุกไทยและหมากรุกสากล ตรวจชุดไพ่ การน็อค และแต้ม และเลือกการเล่นเมื่อหมดเวลาในดัมมี่ ประเมินไพ่และจำนวนชิปที่จ่ายในป๊อกเด้ง และคิดผลแต่ละรอบในตอไม้กลางป่า ส่วน TypeScript ใช้ reducer และแหล่งสุ่มเดิม เก็บสถานะ และเลือกข้อมูลที่ผู้เล่นแต่ละคนเห็น
- **ห้องประชุมและทีม** Rust คำนวณเส้นทางและขีดจำกัดแทร็ก SFU เวลารับคลิปและโควตาถอดเสียง รอบปฏิทินตามเวลาไทย เวลาว่างร่วมกัน ระยะเวลาของงาน และเงื่อนไขกฎอัตโนมัติ ส่วน TypeScript ตรวจสิทธิ์เข้าห้อง ดูแล session และส่งการแจ้งเตือน
- **การลาและปฏิทิน** Rust นับวันทำงาน ตัดสินการเปลี่ยนสถานะของใบลา คำนวณว่าใครลาวันไหนช่วงไหน วางเวลาของพื้นที่ทีมและการ์ด Trello ลงในวัน คำนวณวันของรายการที่ซ้ำ หาเวลาว่าง และเขียนข้อความ iCalendar ส่วน TypeScript ตัดสินว่าใครเห็นและแก้อะไรได้ เก็บข้อมูล และแจ้งคน
- **ข้อมูลและการติดตามระบบ** Rust คำนวณโควตา ยอดรวมชิป ช่วงเวลาสรุปสถิติและเกณฑ์เตือน ส่วน TypeScript ดูแลธุรกรรม ป้องกันรายการซ้ำ และอ่านเขียนฐานข้อมูล

โค้ดเชื่อมคัดลอกผลจากบัฟเฟอร์ชั่วคราว 64 KiB ก่อนเรียกครั้งถัดไปหรือ `await` บัฟเฟอร์นี้ใช้ภายใน Worker เท่านั้น [โปรโตคอล v1](../../packages/protocol/README.md) และรูปแบบข้อมูลเดิมยังใช้ได้ ดู [ADR 0034](../adr/0034-rust-wasm.md) และ [วิธีตรวจสอบใน CI](../testing.md)

โค้ด Rust ชุดเดียวกันยังสร้างโมดูลเล็กให้เบราว์เซอร์อีก 4 ตัว แต่ละตัวใช้ Cargo feature ของตัวเอง: `world` สำหรับเรขาคณิตของแผนที่, `audio` สำหรับตัวกรองเสียงไมค์ตอนถอดเสียง ([ADR 0039](../adr/0039-browser-wasm.md)), `hint` สำหรับคำใบ้ในดัมมี่ ([ADR 0042](../adr/0042-dummy-hints.md)) และ `agenda` สำหรับปฏิทิน ([ADR 0057](../adr/0057-house-calendar.md)) หน้าเว็บดาวน์โหลดแต่ละตัวเมื่อต้องใช้ ระหว่างรอหรือเมื่อโหลดไม่สำเร็จจะใช้โค้ดอ้างอิงใน TypeScript และ Worker ยังตรวจทุกการกระทำเองเสมอ ส่วนปฏิทินไม่มีโค้ดอ้างอิง จึงแสดงเป็นรายการแทน คอนเทนเนอร์ถอดเสียงมี[โมดูลอีกตัว](../../apps/speech/pcm.rs)สำหรับแปลงเสียง [คู่มือ backend](../rust-wasm.md) บอกว่างานใดคำนวณที่ใด

[การติดตามระบบ](../../apps/worker/src/metrics.ts) รวมตัวนับที่ไม่ระบุตัวบุคคลเป็นช่วงละ 5 นาที [ระบบตรวจเหตุ](../../apps/worker/src/monitor-operations.ts) ใช้ช่วงที่จบแล้วตรวจข้อผิดพลาดและเวลาตอบสนอง HTTP ความผันผวนของเวลาเดินทางแพ็กเก็ตเสียง (jitter) การหลุดผิดปกติ และบ้านที่การเชื่อมต่อเต็ม โดยเทียบเวลาตอบสนอง HTTP กับชั่วโมงก่อนหน้า ดูวิธีอ่านสถิติสายเสียงที่รับไม่ได้ใน[คู่มือดูแลระบบ](../operations.md)

## Durable Objects

Durable Object (DO) คือ object บน Cloudflare ที่มีสถานะของตัวเองและมี instance เดียวต่อชื่อ ตั้งวงใช้ DO แบบเก็บข้อมูลใน SQLite ทุก class
Worker เรียก DO ผ่าน RPC (เรียก method ของ object โดยตรง) และส่งต่อ WebSocket ให้ DO รับเอง
Worker ส่ง `locationHint: 'apac'` (ขอให้สร้าง DO ในภูมิภาค Asia-Pacific) เมื่อเรียก DO ทุก class ยกเว้น `DirectoryDO`

| Class         | Binding     | ชื่อ instance                                                                     | เก็บอะไร                                                                                                                                                                                                                                                                                    | ไฟล์                                               |
| ------------- | ----------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| `SpaceDO`     | `SPACE`     | id ของบ้าน (ตัวอักษร 10 ตัว)                                                        | สมาชิกและบทบาท, presence, แชท (ห้องแชท ข้อความส่วนตัว เธรด), บอร์ด, นัดวง, ไวท์บอร์ด, ของแต่งบ้าน, ผังห้องที่สร้าง, โต๊ะทำงาน, พื้นที่ข้างบ้าน, ห้องประชุมและบทถอดเสียง, บอร์ดงาน, ใบลา, ปฏิทิน, พื้นที่ทีม, สายที่โทรหา, คิวเพลง, วาดทายคำ, การสมัครรับ push, กลุ่ม LINE ที่ผูก, แพ็กเกจของบ้าน, สรุปโต๊ะ                                 | `space-do.ts` และไฟล์ย่อย                           |
| `TableDO`     | `TABLE`     | `<บ้าน>:<โต๊ะ>` เช่น `abc…:pok-1`                                                  | สถานะเกม, ประวัติรอบ (replay), แชทของโต๊ะ                                                                                                                                                                                                                                                     | `table-do.ts`                                     |
| `DummyDO`     | `DUMMY`     | `<บ้าน>:dum-<n>`                                                                 | เหมือน `TableDO` ทุกประการ ใช้เฉพาะโต๊ะดัมมี่ เพื่อให้โต๊ะที่สร้างก่อนมีระบบโมดูลเกมอยู่ใน namespace เดิม                                                                                                                                                                                                      | `dummy-do.ts`                                     |
| `BankDO`      | `BANK`      | id ของบ้าน                                                                       | บัญชีชิปแบบ double-entry, เงินเดือนรายวัน, โอน, escrow ของโต๊ะ, สถิติลีก, การยืมชิป                                                                                                                                                                                                                    | `bank-do.ts`                                      |
| `FileDO`      | `FILES`     | id ของบ้าน                                                                       | ไฟล์ที่แชร์ในบ้าน ไฟล์แนบของการ์ดงาน และเอกสารของใบลา แบ่งเก็บชิ้นละ 1 MB                                                                                                                                                                                                                             | `file-do.ts`                                      |
| `AccountDO`   | `ACCOUNTS`  | `accounts` (ตัวเดียว), `mail` (ตัวเดียว), `sessions:<2 ตัวอักษร>`, `homes:<2 ตัวอักษร>` | `accounts`: ตัวตนจากผู้ให้บริการเข้าสู่ระบบที่ผูก (เก็บเป็น HMAC), โปรไฟล์ล่าสุดของบัญชีที่ผูก, รหัสผูกกลุ่ม LINE, ตั๋วใช้ครั้งเดียวสำหรับเข้าสู่ระบบจากแอปบนเครื่อง, แอป AI ที่เชื่อมและบันทึกการใช้ · `mail`: อีเมลและตัวเลือกของคนที่รับแจ้งเตือนทางอีเมล และคิวส่ง · `sessions:*`: session ที่ออกจากระบบแล้ว · `homes:*`: แต่ละคนเป็นสมาชิกบ้านใดบ้าง | `account-do.ts`, `mcp-store.ts`, `mail-office.ts` |
| `DirectoryDO` | `DIRECTORY` | `directory` (ตัวเดียว)                                                            | รายชื่อบ้านทั้งหมด (id ชื่อ วันสร้าง เวลาใช้ล่าสุด), โควตาการค้นเพลงรายวัน, สวิตช์เปิดปิดฟีเจอร์, จำนวนไบต์ที่เก็บของทั้งเว็บ, บ้านใดติดตาม repository ใดใน GitHub, รายงานจากผู้ใช้, ตัวนับและเหตุการณ์ของหน้าติดตามระบบ                                                                                                         | `directory-do.ts` และไฟล์ย่อย                       |

`sessions:*` และ `homes:*` กระจายสองรายการนี้ไปยัง object เล็กหลายตัว เพราะ session ถูกตรวจทุกคำขอและไม่ควรต้องรอ object บัญชีตัวเดียว

`migrations` ใน `wrangler.jsonc` เพิ่ม class ตามลำดับ: `v1` สร้าง `SpaceDO`, `TableDO`, `BankDO` · `v2` สร้าง `FileDO`, `DummyDO`, `AccountDO` · `v3` สร้าง `DirectoryDO`
migration ย้อนกลับไม่ได้ ดังนั้น DO ใหม่ต้องมี ADR และต้องแจ้งใน pull request
ตารางใหม่ของบ้านไม่ต้องใช้ migration แบบนี้ ให้เพิ่มต่อท้าย `MIGRATIONS` ใน [`space-schema.ts`](../../apps/worker/src/space-schema.ts)

โต๊ะเกมใช้ `tableStub()` ใน `apps/worker/src/house-wipe.ts` เพื่อเลือก namespace: เกมดัมมี่ใช้ `DUMMY` เกมอื่นทั้งหมดใช้ `TABLE`
id ของโต๊ะคือ `<prefix>-<n>` ตาม registry ใน `packages/games/src/registry.ts` เช่น `pok-1`, `dum-1`, `xo-2`, `hos-1`, `chs-1`, `mkr-1`, `spy-1`, `stp-1`

## Worker และ HTTP API

`apps/worker/src/index.ts` รวม router ของแต่ละโมดูล ทุกคำขอใต้ `/api/*` ผ่านการตรวจใน `http.ts`

1. ปฏิเสธ secret ที่ไม่ผ่านเกณฑ์และค่าทดสอบบนโฮสต์สาธารณะด้วย `500 server_misconfigured`
2. บังคับให้ WebSocket มี origin ตรงกับรายการที่อนุญาต ตรวจ origin ของคำขอเขียน และปฏิเสธคำขอเขียนข้ามไซต์ที่ไม่มี origin
3. คำขอเขียนทั่วไปใช้ JSON ส่วนไฟล์ ไฟล์แนบ รูปประกอบรายงาน และเสียง PCM ใช้ไบนารี คำขอจาก Slack shortcut และการปิดรายงานพร้อมรูปใช้ข้อมูลฟอร์ม
4. ตรวจลายเซ็นคุกกี้ `tw_session` และตรวจว่า session นั้นยังไม่ได้ออกจากระบบ ปฏิเสธการอัปโหลดที่ไม่มี session ก่อนอ่านข้อมูล
5. จำกัด JSON ทั่วไปที่ 8 KiB เส้นทางที่ต้องใช้มากกว่านั้นมีเพดานของตัวเอง ตั้งแต่ 1 KiB สำหรับรายงานข้อผิดพลาดจนถึง 25 MiB สำหรับวิดีโอในการ์ดงาน รายการทั้งหมดอยู่ใน [README ของ Worker](../../apps/worker/README.md#routes)
6. ตั้ง `nosniff` และนโยบาย referrer ค่าปกติเป็น `no-store` สำหรับไฟล์ให้ตรวจสิทธิ์ก่อนใช้แคชส่วนตัว

คำขอเขียนส่วนใหญ่และ WebSocket upgrade ใช้ `LIMITER` (30 ครั้งต่อ 60 วินาทีต่อผู้ใช้หรือ IP และต่อกลุ่ม endpoint)
`access.ts` มี `member(c)`, `member(c, { permission })` และ `ownerOnly(c)` โดย SpaceDO ตรวจสมาชิกและสิทธิ์ปัจจุบันพร้อมกัน
DO ตรวจสิทธิ์ที่ละเอียดกว่าอีกชั้นด้วย `can(uid, perm)` เช่น คนที่ไม่ใช่เจ้าของเชิญออกได้เฉพาะคนที่สิทธิ์ไม่เกินของตน ([ADR 0023](../adr/0023-house-roles-and-permissions.md))

ในตารางนี้ `:h` แทน `/api/houses/:id`

| กลุ่ม              | Path                                                                                                                                                                                              | หมายเหตุ                                                                                                                                                      |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| สถานะและข้อผิดพลาด | `/api/health`, `/api/health/files`, `/api/about`, `/api/client-errors`, `/api/quality`                                                                                                            | health รายงาน version id และ tag ที่ deploy, about ให้ชื่อแอปและช่องทางติดต่อของหน้า `/privacy`, [รายงานข้อผิดพลาด](../client-errors.md)มาจากหน้าเว็บและแอป               |
| ตัวเอง            | `/api/me` กับ `/links`, `/houses`, `/mcp-apps`, `/erase-houses`, `/delete`, และ `/api/logout`, `/api/logout/all`                                                                                   | สร้างหรือแก้โปรไฟล์ guest, ดูบ้าน บัญชีที่ผูก และแอป AI ของตัวเอง, ลบบัญชี                                                                                                 |
| เข้าสู่ระบบ         | `/api/auth/*`, `/api/apple/*`                                                                                                                                                                     | LINE, Google, Microsoft แบบ OIDC · Facebook, Discord, GitHub แบบ OAuth 2.0 · แต่ละรายเปิดเมื่อตั้ง client id และ secret ส่วน `/api/apple/*` ใช้กับแอปบนเครื่องทุกระบบ    |
| แอป AI           | `/mcp`, `/oauth/*`, `/.well-known/*`, `/api/mcp/*`, `:h/ai-read`, `:h/ai-audit`                                                                                                                   | อ่านอย่างเดียว และปิดอยู่ในแต่ละบ้านจนกว่าเจ้าของบ้านหรือเจ้าของร่วมจะอนุญาต                                                                                                |
| บ้าน              | `/api/houses`, `:h` กับ `/join`, `/invite`, `/leave`, `/forget-me`, `/members/*`, `/roles/*`, `/theme`, `/fight`, `/festival`, `/security-log`, `/calendar`, `/transfer`, `/delete`, `/ice`, `/ws` | `/roles/*` เป็นของเจ้าของบ้านเท่านั้น, `/ice` ให้ ICE server ของ WebRTC, `/ws` คือ WebSocket ของบ้าน                                                                  |
| ประชุม            | `:h/meeting-speech`, `:h/standup-review`, `:h/meet-plan`                                                                                                                                          | เสียง PCM หรือข้อความที่ถอดแล้วจากแท็บประชุมของผู้พูด, รายงานสำหรับ Slack และทางจากห้องประชุมไปบอร์ดงาน                                                                     |
| บอร์ดงาน          | `:h/task-files/*`, `:h/tasks/boards/:board/export`                                                                                                                                                | ใช้กับไฟล์แนบ การนำเข้า และการส่งออกเท่านั้น เรื่องอื่นของบอร์ดไปทาง WebSocket ของบ้าน                                                                                     |
| ปฏิทิน             | `:h/cal/:item`, `/api/cal/:id/:file`                                                                                                                                                              | นัดเดียวเป็นไฟล์ `.ics` สำหรับสมาชิก และปฏิทินของสมาชิกสำหรับโปรแกรมอื่นผ่านลิงก์ลับ อย่างอื่นทั้งหมดไปทาง WebSocket ของบ้าน                                                       |
| พื้นที่ทีม            | `:h/team/*`, `:h/team-overview`, `:h/team-executive`, `:h/github/start`, `/api/team/*`                                                                                                            | GitHub, Trello, Slack และ Google เรียกกลับมาที่ `/api/team/*`                                                                                                    |
| เพลง             | `:h/music/lookup`, `/playlist`, `/search`                                                                                                                                                         | ถาม YouTube ผ่าน Worker ส่วนคิวเพลงอยู่ใน `SpaceDO`                                                                                                               |
| โต๊ะ              | `:h/tables/*`                                                                                                                                                                                     | ตั้งค่าโต๊ะต้องมีสิทธิ์ `tables`, `:h/tables/:table/ws` คือ WebSocket ของโต๊ะ                                                                                           |
| ชิปและการยืม       | `:h/bank/*`, `:h/league`, `:h/audit`, `:h/loans/*`                                                                                                                                                | `/audit` เฉพาะเจ้าของบ้าน, เรื่องยืมชิปอยู่ใน [ADR 0020](../adr/0020-chip-loans.md)                                                                                  |
| ไฟล์              | `:h/files/*`                                                                                                                                                                                      | อัปโหลดเป็น body แบบ binary                                                                                                                                    |
| Push และ LINE    | `:h/push/*`, `:h/line/*`, `/api/line/webhook`                                                                                                                                                     | push ปิดอยู่จนกว่าจะตั้ง `VAPID_PRIVATE_KEY` หรือ `FCM_SERVICE_ACCOUNT`, webhook ของ LINE ตรวจลายเซ็น `x-line-signature`                                             |
| แพ็กเกจ           | `:h/subscription`                                                                                                                                                                                 | การจำกัดตามแพ็กเกจปิดอยู่เป็นค่าเริ่มต้น ดู [`subscriptions.md`](../subscriptions.md)                                                                                   |
| รายงานจากผู้ใช้     | `/api/reports/*`                                                                                                                                                                                  | สิ่งที่ผู้ใช้แจ้งถึงผู้ดูแลระบบ                                                                                                                                          |
| ผู้ดูแลระบบ         | `/api/admin/*`, `/api/monitor/*`                                                                                                                                                                  | `/api/admin/*` เปิดเฉพาะเมื่อตั้ง `ADMIN_TOKEN` ([ADR 0013](../adr/0013-operator-tools-and-idle-houses.md)), `/api/monitor/*` ใช้ได้เฉพาะเมื่ออยู่หลัง Cloudflare Access |
| ทดสอบเท่านั้น       | `/api/e2e/*`                                                                                                                                                                                      | push service ปลอมและแผนที่รุ่นเก่า ใช้ได้เฉพาะเมื่อตั้งค่าทดสอบ `E2E_*`                                                                                                  |

method และสิทธิ์ของแต่ละเส้นอยู่ใน [`apps/worker/README.md`](../../apps/worker/README.md#routes) ส่วน secret และ binding ทั้งหมดอยู่ใน [`docs/configuration.md`](../configuration.md)

## WebSocket ของบ้านและของโต๊ะ

Worker ตรวจคุกกี้และสถานะสมาชิกก่อน แล้วจึงส่งต่อ WebSocket ไปยัง DO พร้อม header ระบุตัวตนที่ Worker ตั้งเอง (`x-tw-uid`, `x-tw-name`, `x-tw-look` และอื่น ๆ)
Worker ลบ header `x-tw-*` ที่มาจากเบราว์เซอร์ทิ้งก่อนเสมอ DO จึงเชื่อถือ header เหล่านี้ได้ และไม่เชื่อ id ที่อยู่ในข้อความ

**WebSocket ของบ้าน** (`/api/houses/:id/ws` ไปยัง `SpaceDO`)

- ข้อความ JSON ทุกชนิดมี `v: 1` และ `t` ตรวจด้วย `SpaceClientSchema` ใน `packages/protocol` ขนาดไม่เกิน 16 KiB ยกเว้นการเจรจา SFU ของผู้ร่วมคอลที่ได้รับอนุญาตซึ่งส่งได้ถึง 256 KiB คำนำหน้าของ `t` บอกเรื่อง เช่น `mt.` คือห้องประชุม `tk.` คือบอร์ดงาน `cal` คือปฏิทิน `area.` คือพื้นที่ข้างบ้าน และ `music.` คือเพลง
- สิ่งที่ส่งบ่อยมีรูปแบบไบนารีด้วย ได้แก่ การเดิน เส้นปากกา การปาของ และอีโมต
- การเดินส่งเป็น binary frame 6 byte (`encodeMove`) และ `SpaceDO` ส่งต่อเป็น frame 8 byte (`encodeRelay`) เฉพาะคนที่อยู่ในพื้นที่เดียวกันและในรัศมี 640 px เมื่อมีการเชื่อมต่อตั้งแต่ 12 รายจะรวมการเดินในช่วง 24 มิลลิวินาทีสูงสุด 49 รายการต่อเฟรมสำหรับ client ที่ระบุ `batch=1`
- [ขีดจำกัดต่อ socket](../../apps/worker/src/space-rate.ts) สำหรับข้อความทั่วไปคือ 20 ครั้งต่อวินาที ปากกากับ `rtc` ใช้ตัวนับร่วมกันอีกชุด ตรวจเพดาน 80 ครั้งสำหรับปากกาและ 240 ครั้งสำหรับ `rtc` ต่อวินาที ส่วนการเดินส่งได้สูงสุด 10 ครั้งในช่วง 1 วินาทีย้อนหลังและ 3 ครั้งในช่วง 200 มิลลิวินาทีย้อนหลัง
- client ส่งข้อความ `ping` ทุก `PING_MS` และ DO ตอบ `pong` โดยอัตโนมัติโดยไม่ต้องตื่น (`setWebSocketAutoResponse`)
- client ใส่ `?tab=<id>` เพื่อให้ socket ใหม่ของแท็บเดิมแทนที่ socket เก่าที่ค้าง และ `?dev=<id>` บอกเครื่อง บัญชีหนึ่งอยู่ในบ้านได้ทีละเครื่องและทีละแท็บ (เครื่องหรือแท็บที่สองจะถูกถามก่อนรับช่วง) บ้านหนึ่งรับได้สูงสุด 50 socket

**WebSocket ของโต๊ะ** (`/api/houses/:id/tables/:table/ws` ไปยัง `TableDO` หรือ `DummyDO`)

- ข้อความตรวจด้วย schema ที่รวมข้อความกลางของโต๊ะ (`@tangwong/game-sdk`) กับข้อความของเกมนั้น ขนาดไม่เกิน 4 KB client ที่ระบุ `bin=1` ส่งข้อความเป็น binary frame ได้
- โต๊ะหนึ่งรับได้สูงสุด 24 การเชื่อมต่อ คนที่ไม่ได้นั่งเป็นผู้ชม
- ทุกคนได้ `state` ที่ผ่าน `view(state, playerId)` ของเกม จึงไม่เห็นไพ่ของคนอื่น ลำดับสำรับ หรือ salt

## Web client

client อยู่ใน `apps/web/src` และแบ่งตามหน้าที่

| โฟลเดอร์    | หน้าที่                                                                                                                                                                                                                   |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lib/`     | logic ที่ไม่มี UI: `api.ts` (HTTP), `house.ts` (WebSocket บ้าน), `table.ts` (WebSocket โต๊ะ), `rtc.ts` (WebRTC mesh), `sfu.ts` (Realtime SFU), `media.ts`, `push.ts`, `music.ts`, `tasks.ts` (บอร์ดงาน), `store.ts` (signals) |
| `world/`   | engine ของแผนที่: เดิน ชน กล้อง ระยะได้ยิน ที่นั่ง ท่าทาง ประตูอัตโนมัติ ทางเข้าพื้นที่ข้างบ้าน รถ โหมดต่อสู้ และการวาดผังห้องที่สร้าง ส่วน `office-*.ts` คือออฟฟิศ 3D                                                                                  |
| `art/`     | ข้อมูลภาพและการวาด: catalog ของภาพ LimeZu (`chars.json`, `decor.json`, `rooms.json`) และส่วนที่วาดด้วยโค้ด เช่น ไอคอนและเสียงเอฟเฟกต์                                                                                            |
| `ui/`      | หน้าจอ Preact โดย `tasks/` คือบอร์ดงาน และ `team/` คือพื้นที่ทีม                                                                                                                                                                |
| `games/`   | หน้าจอของแต่ละเกมและ kit กลาง (`games/kit`)                                                                                                                                                                              |
| `modules/` | ฟีเจอร์ที่มีทางเข้าไฟล์เดียวและมี style ของตัวเอง สร้างด้วย `pnpm module` ([วิธีใช้](../modules.md))                                                                                                                                  |

หน้าแรกมีเพียงการเข้าสู่ระบบและรายชื่อบ้านเป็นหลัก ตัวบ้าน เกมแต่ละเกม บอร์ดงาน ออฟฟิศ 3D และหน้าต่างส่วนใหญ่เป็นไฟล์แยกที่เบราว์เซอร์ดาวน์โหลดเมื่อต้องใช้ CI ไม่ให้ผ่านเมื่อส่วนใดใหญ่เกินเพดาน วิธีแยกโค้ดและเพดานทั้งหมดอยู่ใน [README ของ web client](../../apps/web/README.md#code-that-loads-on-demand)

แท็บที่เปิดค้างไว้อาจเก่ากว่าเว็บ หน้าเว็บจึงเทียบ `/build.json` กับเลข build ของตัวเอง แล้วเสนอให้โหลดรุ่นใหม่ โดยไม่โหลดเองขณะที่ใครอยู่ในบ้าน

ภาพไทล์ เฟอร์นิเจอร์ และตัวละครมาจากชุดภาพ LimeZu ที่ซื้อสิทธิ์ใช้งาน ภาพเหล่านี้ไม่อยู่ใน repository นี้ และ `pnpm art` คัดลอกเข้ามาจาก repository ส่วนตัว `biggo-analytics/tangwong-art`
บางส่วนวาดด้วยโค้ด เช่น ไอคอนในหน้าจอ กระดานของเกมกระดาน และภาพประกอบบางชิ้นของเกมหาสายลับ ดู [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) และ [`docs/art.md`](../art.md)

**เสียง วิดีโอ และแชร์จอ** ใช้ WebRTC mesh เป็นค่าเริ่มต้น

- เมื่อกำหนดคีย์ [Realtime SFU](../adr/0024-realtime-sfu.md) คอลทั้งบ้านและห้องประชุมที่เปิดเสียงทั่วห้องตั้งแต่ 9 คนจะใช้การส่งสื่อออกชุดเดียวต่อคน SpaceDO ตรวจผู้เข้าร่วมทาง WebSocket และเรียก API ของ Cloudflare เฉพาะฝั่งเซิร์ฟเวอร์ หากต่อไม่ได้จะกลับมาใช้ mesh
- signalling ของ mesh (offer, answer, ICE candidate) ส่งเป็นข้อความ `rtc` ผ่าน WebSocket ของบ้าน
- ICE server ได้จาก `GET /api/houses/:id/ice`: STUN ของ Cloudflare เสมอ และ TURN ของ Cloudflare Realtime เมื่อตั้ง `TURN_KEY_ID` และ `TURN_KEY_API_TOKEN`
- นอกโซนส่วนตัว คนสองคนได้ยินกันเมื่ออยู่ในวงเสียง (voice circle) ของกันและกัน แต่ละคนเลือกขนาดวงได้: 40, 72, 112 หรือ 160 px วงเล็กที่สุดเชื่อมกับคนที่อยู่ใกล้ที่สุดเพียงคนเดียว
- ในโซนส่วนตัว (ห้องกระซิบ ห้องประชุม และห้องที่สร้าง) ได้ยินเฉพาะคนในโซนเดียวกัน ถ้าห้องที่สร้างตั้งให้ได้ยินเฉพาะคนใกล้ ๆ ต้องอยู่ในวงเสียงด้วย ส่วนพื้นที่ข้างบ้านใช้วงเสียงเหมือนที่โล่ง แต่ได้ยินเฉพาะคนที่อยู่ในพื้นที่นั้นด้วยกัน กฎนี้อยู่ใน `apps/web/src/world/hearing.ts`
- คอลทั้งบ้าน กลุ่มคุย (talk group สูงสุด 8 คน) การคุยกันสองคน และคนที่นั่งโต๊ะเกมเดียวกัน เชื่อมกันได้ทุกระยะ
- client ไม่รับ offer จากคนที่ไม่ได้ยิน จึงไม่มีใครดักฟังจากอีกฝั่งของบ้านได้
- แชทแบบ "ใกล้" ใช้กฎฝั่ง server (`canHear` ใน [`spatial.ts`](../../apps/worker/src/spatial.ts)): ระยะไม่เกิน 160 px หรืออยู่ในโซนส่วนตัวเดียวกัน

## แพ็กเกจที่ใช้ร่วมกัน

| แพ็กเกจ               | หน้าที่                                                                                                                                                                                                                                                          |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@tangwong/protocol` | schema ของข้อความทุกชนิด (Valibot), binary frame และกติกาที่ server กับ client ต้องตรงกัน เช่น ผังห้อง ผังสำเร็จรูป พื้นที่ข้างบ้าน โต๊ะทำงาน คิวเพลง ยืมชิป บอร์ดงาน ใบลา ปฏิทิน และพื้นที่ทีม ส่วนที่ใหญ่มีทางเข้าแยกของตัวเอง ดู [`packages/protocol/README.md`](../../packages/protocol/README.md) |
| `@tangwong/game-sdk` | สัญญาของโมดูลเกม ข้อความกลางของโต๊ะ ไพ่ RNG SHA-256 commit–reveal และชุดตรวจสัญญา                                                                                                                                                                                    |
| `@tangwong/game-*`   | เกมละแพ็กเกจ: `pokdeng`, `dummy`, `xo`, `hos`, `chess`, `makruk`, `spy`, `stumps` ดู [`docs/games`](../games/README.md)                                                                                                                                         |
| `@tangwong/games`    | registry ของเกมที่ติดตั้ง และวาดทายคำ (draw & guess)                                                                                                                                                                                                               |
| `@tangwong/meeting`  | ห้องประชุม: Daily standup, อัปเดต, วาระ, งาน, ยกมือ, ล็อกห้อง (pure function), รูปแบบของรายงานการประชุม และรายการคำเฉพาะสำหรับบทถอดเสียง                                                                                                                                |

ตัวสร้างห้อง (room builder) ใช้กติกาชุดเดียวใน `packages/protocol/src/layout.ts` และ `prefab.ts`
server ใช้ตรวจจริงก่อนบันทึก ส่วน client ใช้แสดงภาพตัวอย่าง (ghost) ก่อนวาง
เจ้าของบ้านและสมาชิกที่มีสิทธิ์ `build` แก้ผังและระบายพื้นดินได้ ([ADR 0049](../adr/0049-land-brush.md)) ไม่เกิน 20 ครั้งต่อนาทีต่อคน ส่วนสมาชิกที่มีสิทธิ์ `decor` วางของแต่งบ้านได้

บ้านแต่ละหลังใช้ map version เดิมที่ได้ตอนสร้าง (`packages/protocol/src/map.ts`)

- `v3` คือบ้านใหม่ มีเฉพาะผังสำเร็จรูปที่เจ้าของเลือก บนที่ดินว่าง ([ADR 0047](../adr/0047-new-house-plan.md), [ADR 0048](../adr/0048-houses-without-base.md))
- `v2` คือบ้านที่มีชั้นล่างขนาดเล็กแบบเดิม หน้าเว็บรุ่นที่ยังเลือกผังไม่ได้ยังสร้างบ้านแบบนี้
- `v1` คือบ้านทุกหลังที่สร้างก่อนมี map version และมีห้องประชุมเดิมอยู่ข้างบ้าน

พื้นที่ข้างบ้านเป็นแผนที่แยก มีพื้นดินของตัวเอง (`area-ground.ts`) และไม่ได้อยู่ในผังของบ้าน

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
  W->>S: enter(profile, เลขชุดของลิงก์)
  S->>S: ไม่รับลิงก์ที่สร้างก่อนการเชิญออกครั้งล่าสุด
  W->>K: open(uid) ได้ชิปเริ่มต้น START_CHIPS
  B->>W: WebSocket /api/houses/:id/ws?tab=... (Origin ต้องตรง)
  W->>S: ส่งต่อพร้อม x-tw-uid, x-tw-name, x-tw-look ที่ Worker ตั้งเอง
  S-->>B: welcome {peers, chat, channels, dms, decor, areas, layout, map, desks, notes, events, tables, meet, music, ...}
```

Worker ยังจดบ้านนี้ไว้ในรายชื่อบ้านของคนนั้น (object `homes:*` ของ `AccountDO`) เพื่อให้เห็นบนเครื่องอื่นด้วย รายชื่อนี้ไม่ได้ให้สิทธิ์เข้าบ้าน `SpaceDO` เป็นผู้ตัดสินว่าใครเป็นสมาชิก

### เข้าพื้นที่ข้างบ้าน ([ADR 0053](../adr/0053-house-areas.md))

เจ้าของเพิ่มพื้นที่ข้างบ้านได้หนึ่งแห่ง เช่น สวนหรือลานเล่น พื้นที่นี้เป็นแผนที่แยกและมีของแต่งของตัวเอง ทุกคนเดินผ่านประตูที่ผนังบ้าน แล้วจอจะมืดลงระหว่างเปลี่ยนแผนที่
คนที่อยู่ในพื้นที่มีโซนเป็น `rm` ตามด้วย 500,000,000 บวก id ของพื้นที่ หน้าเว็บรุ่นที่ยังไม่รู้จักพื้นที่จึงเห็นเป็นห้องส่วนตัว และไม่เล่นเสียงของคนในนั้น

```mermaid
sequenceDiagram
  participant A as ต้น (ที่ประตู)
  participant S as SpaceDO
  participant B as คนอื่นทุกคน
  A->>A: ยืนที่ประตู จอมืดลง
  A->>S: area.go {id}
  alt พื้นที่ยังอยู่
    S->>S: คืนโต๊ะทำงานและรถ ออกจากห้องประชุม แล้วตั้งโซน
    S-->>A: area.in {id, decor, at} (ของแต่งในพื้นที่และตำแหน่งของคนในนั้น)
    S-->>B: state {sid, zone}
    A->>A: วาดแผนที่ใหม่ ยืนด้านในประตู จอสว่างขึ้น
    A->>S: การเดิน
    S-->>B: การเดิน เฉพาะคนในพื้นที่เดียวกัน
  else พื้นที่ถูกลบแล้ว
    S-->>A: error no_area
    A->>A: อยู่แผนที่เดิมและเห็นข้อความแจ้ง
  end
```

โค้ดของประตู (`world/area-door.ts`) โหลดเฉพาะบ้านที่มีพื้นที่ การกลับเข้าบ้านใช้ข้อความเดียวกันโดยส่ง `id: 0`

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

### จากเสียงพูดเป็นข้อความ ([ADR 0030](../adr/0030-meeting-speech.md), [ADR 0044](../adr/0044-gpu-speech.md))

[การถอดเสียง](office-brief.md) ทำงานแยกจาก WebRTC โดย Worker แจ้งว่าใช้งานได้เมื่อมีทั้ง binding `SPEECH` และแท็กของรุ่นที่ deploy แล้วเท่านั้น จึงไม่เปิดเมื่อรันในเครื่องของนักพัฒนา บนเว็บที่เปิดบริการ การเปิดไมค์ในห้องประชุมจะเริ่มถอดเสียง

1. หน้าเว็บตัดเสียงจากไมค์ของผู้พูดเองเป็นคลิปสั้น ๆ โหมดคลาวด์ส่ง PCM ไปที่ `POST /api/houses/:id/meeting-speech` ส่วนโหมดในเครื่องส่งข้อความที่ถอดแล้วไปที่อยู่เดียวกัน
2. `SpaceDO` ตรวจแท็บ ผู้พูด และห้อง [ฟังก์ชัน Rust ใน Worker หลัก](../../apps/worker/rust/src/speech.rs) รับเฉพาะค่าตัวเลขเพื่อตรวจขนาด เวลา และโควตา
3. คลิปส่งผ่าน binding `SPEECH` ไปยัง Worker ส่วนตัว [`tangwong-speech`](../../apps/speech/gateway.mjs) ซึ่งถามเครื่อง GPU ส่วนตัวก่อน ถ้าไม่ได้ตั้งค่าเครื่องนั้นไว้ เครื่องไม่ว่าง หรือไม่ตอบ คอนเทนเนอร์ที่มี[โมเดล Paxa](../../apps/speech/worker.mjs) จะรับคลิปแทน หน้าเว็บรุ่นก่อนมีเครื่อง GPU ใช้คอนเทนเนอร์เสมอ เพราะข้อความในหน้านั้นแจ้งผู้ใช้ไว้เพียงบริการนั้น
4. `SpaceDO` ตรวจแท็บ ผู้พูด และห้องอีกครั้ง บันทึกข้อความ แล้วส่งเฉพาะในห้องนั้น (`mt.speech`) ไม่เก็บเสียง ผู้ร่วมประชุมอ่านบทถอดเสียงย้อนหลังได้สูงสุด 90 วัน

คอนเทนเนอร์โหลด[ตัวแปลง Rust/Wasm แยกต่างหาก](../../apps/speech/pcm.rs) ที่ไม่นำเข้าฟังก์ชันจากโฮสต์ เพื่อแปลงคลิป PCM16LE โมโน 16 kHz ยาวตั้งแต่ 100 มิลลิวินาทีถึง 10 วินาทีเป็น Float32 [โค้ดเชื่อมต่อใน Node](../../apps/speech/pcm.mjs) คัดลอกผลไปยังอาร์เรย์ใหม่สำหรับ Paxa แล้วล้างส่วนที่ใช้ในบัฟเฟอร์รับเข้าและส่งออกก่อนเริ่มถอดเสียง คอนเทนเนอร์ทำงานโดยปิดการเข้าถึงอินเทอร์เน็ต

นอกจากให้อ่าน บทถอดเสียงยังใช้ได้อีกสองทาง ทั้งสองทางส่งไปเครื่อง GPU ผ่าน Worker ส่วนตัวตัวเดียวกัน (`/summarize`) และใช้ไม่ได้ถ้าไม่มีเครื่องนั้น

- **รายงานสำหรับ Slack** แยกตามผู้พูด ([ADR 0046](../adr/0046-speaker-recaps.md)) คนตรวจและแก้ร่างก่อน แล้วจึงกดส่งเอง secret `SLACK_STANDUP` กำหนดว่าห้องประชุมใดส่งได้ และส่งไปช่องใด
- **การเปลี่ยนแปลงสำหรับบอร์ดงาน** อธิบายในหัวข้อถัดไป

### จากการประชุมไปบอร์ดงาน ([ADR 0051](../adr/0051-meeting-to-boards.md))

สมาชิกของบอร์ดงานเชื่อมบอร์ดกับห้องประชุมที่ตนอยู่ได้ คำขอไปทาง HTTP (`POST /api/houses/:id/meet-plan`) เพราะสรุปหนึ่งชุดใหญ่กว่าข้อความของ WebSocket ส่วน socket แจ้งเพียงว่ามีอะไรเปลี่ยน

```mermaid
sequenceDiagram
  participant P as คนในห้องประชุม
  participant S as SpaceDO
  participant G as tangwong-speech
  participant H as เครื่อง GPU ส่วนตัว
  participant B as คนที่เปิดบอร์ดอยู่
  P->>S: meet-plan {action: link, room, board, mode}
  P->>S: คำพูด เก็บเป็นข้อความ
  Note over S: 45 วินาทีหลังจบ Daily, 2 นาทีหลังทุกคนออกจากห้อง หรือเมื่อมีคนกดขอ
  S->>S: alarm เริ่มสรุปคำพูดที่ยังไม่ได้อ่าน
  loop บทถอดเสียงทีละส่วน
    S->>G: POST /summarize {format: tasks, clips, people, cards}
    G->>H: คำขอเดียวกัน
    H-->>G: การเปลี่ยนแปลงที่เสนอ
    G-->>S: การเปลี่ยนแปลงที่เสนอ หลังตรวจรูปแบบแล้ว
    S->>S: ตรวจทีละรายการกับคำพูดและการ์ด แล้วเก็บไว้
  end
  opt โหมด auto
    S->>S: ลงรายการที่แน่ใจบนบอร์ด
    S-->>B: ข้อความ tk เหมือนการแก้บอร์ดตามปกติ
  end
  S-->>P: mt.plan (มีของใหม่)
  P->>S: meet-plan {action: get} แล้ว apply หรือ undo
  S-->>B: ข้อความ tk
```

- **โมเดลเสนอได้อย่างเดียว** โมเดลได้ข้อความ คน และการ์ดเป็นหมายเลขพร้อมชื่อ จากนั้น `meet-plan-check.ts` และไฟล์ช่วยตัดหรือตั้งข้อสงสัยกับทุกรายการที่คำพูดที่อ้างถึงไม่ได้บอกไว้ รายการที่ไม่แน่ใจรอให้คนตรวจ
- **มีสองโหมด** **ลงบอร์ดให้เลย** ลงรายการที่แน่ใจให้ทันที และเลือกได้เฉพาะผู้ดูแลบอร์ด ส่วน **ให้ฉันตรวจก่อน** ไม่ลงอะไรเอง
- **ทุกขั้นถูกเก็บไว้** บ้านที่พักหรือเริ่มใหม่ระหว่างทางจึงทำต่อได้ เมื่อเครื่อง GPU ไม่ว่างหรือไม่ตอบ alarm จะลองใหม่ 5 ครั้งภายในประมาณ 45 นาที
- **ใครอ่านสรุปได้** สมาชิกของบอร์ดที่อยู่ในประชุมนั้นหรืออยู่ในห้องตอนนี้ สรุปเก็บไว้ 30 วัน

### บอร์ดงาน ([ADR 0038](../adr/0038-task-boards.md), [ADR 0050](../adr/0050-agile-boards.md))

บอร์ดอยู่ใน `SpaceDO` ในตารางที่ขึ้นต้นด้วย `tk_` และใช้ WebSocket ของบ้าน

1. หน้าเว็บเปิดบอร์ดด้วย `tk.open` และได้ทุกอย่างบนบอร์ดในคำตอบเดียว (`tk.board`)
2. การแก้แต่ละครั้งเป็นหนึ่งข้อความ เช่น `tk.card.move` `SpaceDO` ตรวจว่าใครทำได้ บันทึก แล้วทำคำสั่งอัตโนมัติของบอร์ด
3. การ์ดและคอลัมน์ที่เปลี่ยนส่งไปเฉพาะหน้าที่เปิดบอร์ดนั้นอยู่และเจ้าของหน้ามีสิทธิ์เห็น การ์ดที่ขึ้นบนบอร์ดอื่นด้วยจะไม่แสดงอะไรให้คนที่ไม่มีสิทธิ์เห็นบอร์ดต้นทาง ([ADR 0052](../adr/0052-mirror-cards.md))
4. หน้าที่หลุดแล้วต่อใหม่จะเปิดบอร์ดอีกครั้ง ไม่มีบันทึกให้เล่นซ้ำ

วันส่ง การเตือน การ์ดที่ทำซ้ำ และคำสั่งอัตโนมัติที่ตั้งเวลา ทำงานจาก alarm ของบ้าน ส่วนไฟล์แนบอยู่ใน `FileDO` ดู[แชร์ไฟล์](#แชร์ไฟล์-adr-0009)

### ใบลา ([ADR 0043](../adr/0043-leave-requests.md), [ADR 0056](../adr/0056-leave-flow.md))

ตารางขึ้นต้นด้วย `lv_` ทุกการกระทำเป็นข้อความ `lv` ที่มี `op` และ `SpaceDO` ตอบด้วยข้อมูลเท่าที่คนนั้นเห็นได้

```mermaid
stateDiagram-v2
  state "รออนุมัติ (ทีละขั้น)" as wait
  state "ส่งกลับให้แก้" as back
  state "ขอยกเลิก" as undo
  state "อนุมัติแล้ว" as approved
  state "ไม่อนุมัติ" as refused
  state "ยกเลิกแล้ว" as cancelled
  [*] --> wait: ยื่นคำขอ
  [*] --> approved: ประเภทที่ไม่ต้องอนุมัติ
  wait --> wait: อนุมัติ ไปขั้นถัดไป
  wait --> approved: อนุมัติขั้นสุดท้าย
  wait --> refused: ไม่อนุมัติ
  wait --> back: ขอให้แก้
  back --> wait: แก้แล้ว เริ่มที่ขั้นแรก
  wait --> cancelled: ผู้ขอยกเลิก
  back --> cancelled: ผู้ขอยกเลิก
  approved --> cancelled: ยกเลิกก่อนวันลา
  approved --> undo: ยกเลิกหลังวันลาเริ่ม
  undo --> cancelled: ผู้อนุมัติขั้นสุดท้ายยอม
  undo --> approved: ไม่ยกเลิก
```

1. ฟอร์มแสดงจำนวนวันและเส้นทางของคำขอด้วยกฎ TypeScript ใน `packages/protocol/src/leave.ts` แล้ว `SpaceDO` นับและตัดสินใหม่ด้วยกฎเดียวกันใน Rust (`leave.rs`)
2. คำขอ ประวัติ (`lv_log`) แจ้งเตือนในกระดิ่ง และเวลาเตือนครั้งถัดไปบันทึกใน transaction เดียว จากนั้นจึงอัปเดตการ์ดในห้องแชท และส่ง push กับอีเมล
3. alarm ของบ้านเตือนคนที่คำขอกำลังรอในเช้าวันทำงาน และถามเจ้าของบ้านด้วยเมื่อบ้านตั้งไว้
4. เอกสารอัปโหลดก่อน แล้วคำขอจึงอ้างถึง ทุกครั้งที่ดาวน์โหลด Worker ถามบ้านว่าคนนี้อ่านเหตุผลได้หรือไม่

### ปฏิทิน ([ADR 0057](../adr/0057-house-calendar.md), [ADR 0058](../adr/0058-calendar-leave-teams.md))

ปฏิทินเก็บนัดหมายและวันสำคัญไว้ในตารางที่ขึ้นต้นด้วย `cal_` ส่วนอย่างอื่นที่แสดงอ่านจากที่ที่ข้อมูลนั้นอยู่ ทุกครั้งที่มีคนดู

```mermaid
flowchart LR
  subgraph SP["SpaceDO"]
    OWN["cal_* · นัดหมาย วันสำคัญ"]
    MEET["standup ห้องที่จอง"]
    PLAN["นัดวง"]
    TASK["tk_* · การ์ด โครงการ สปรินต์"]
    LV["lv_* · การลา วันหยุด"]
    TEAM["team_* · นัด งาน การลา และการ์ด Trello ของพื้นที่ทีม"]
    CAL["HouseCalendar"]
    OWN --> CAL
    MEET --> CAL
    PLAN --> CAL
    TASK -->|"บอร์ดที่คนนี้เปิดได้"| CAL
    LV -->|"ชื่อและวันที่"| CAL
    TEAM -->|"ห้องที่คนนี้เปิดได้"| CAL
  end
  CAL -->|"cal, cal.off"| PAGE["หน้าเว็บของสมาชิก"]
  CAL -->|"กระดิ่ง push อีเมล"| GUEST["คนที่ถูกชวน"]
  CAL -->|".ics ที่ลิงก์ลับ"| OTHER["Google, Apple, Outlook"]
```

1. หน้าเว็บส่ง `cal` ที่มี action `view` กับวันเริ่มและวันสิ้นสุด แล้วได้คำตอบเดียวที่มีทุกอย่างในช่วงนั้นเท่าที่คนนี้เห็นได้ หน้าเว็บบอกใน `also` ว่าแสดงรายการชนิดใหม่ชนิดไหนได้ หน้าเก่าที่ไม่ได้บอกจึงได้แค่ชนิดชุดแรก การสร้าง แก้ ตอบ และหาเวลาว่างเป็น action อื่นของข้อความเดียวกัน
2. `SpaceDO` คำนวณวันของรายการที่ซ้ำ เวลาว่าง และห้องที่มีคนใช้ด้วย Rust (`calendar.rs`) หน้าเว็บมีโค้ดส่วนหนึ่งชุดเดียวกันในโมดูล `agenda` สำหรับตัวอย่างวันในฟอร์มและการจัดรายการที่เวลาทับกัน
3. เมื่อมีการเปลี่ยนแปลง ทุกหน้าที่เคยดูได้รับ `cal.moved` หนึ่งครั้ง แล้วขอข้อมูลใหม่ถ้ายังแสดงปฏิทินอยู่ กระดิ่งของแต่ละคนมากับ `cal.notices`
4. ทุกหน้าที่เปิดอยู่ได้รับวันหยุดและคนที่ลาของวันนี้กับอีกเจ็ดวันใน `cal.off` ตอนเชื่อมต่อและเมื่อมีการเปลี่ยนแปลง `calendar-off.ts` ทำข้อความให้แต่ละคน Rust (`leave/away.rs`) คำนวณช่วงเวลา หน้าเว็บแค่เทียบกับนาฬิกา
5. เมื่อเปิดหรือกลับมาที่ปฏิทิน ระบบอ่านบอร์ด Trello ของห้องที่คนนี้เปิดได้ใหม่ ถ้าอ่านครั้งก่อนเกิน 15 วินาทีแล้ว คำตอบไม่รอบอร์ด เมื่อมีอะไรเปลี่ยน `cal.moved` จะตามไป
6. การเตือนและสรุปของวันตอน 07:30 ทำงานจาก alarm ของบ้าน
7. โปรแกรมปฏิทินอื่นเข้าสู่ระบบไม่ได้ จึงอ่านที่ `/api/cal/:id/:file` ซึ่งชื่อไฟล์เป็นรหัสลับ Worker จำกัดจำนวนคำขอ แล้ว `SpaceDO` หาว่ารหัสนั้นเป็นของใคร ลิงก์ขึ้นต้นด้วยค่าของ `FEED_ORIGIN`

### พื้นที่ทีมและการ์ดจาก GitHub ([ADR 0037](../adr/0037-team-connections.md), [ADR 0040](../adr/0040-github-chat-rooms.md))

ห้องประชุมมีพื้นที่ทีมที่แสดงข้อมูลจาก GitHub และ Trello ได้ ผู้ดูแลพื้นที่เป็นคนเชื่อม หรือผู้ดูแลระบบตั้งให้ด้วย `TEAM_INTEGRATIONS` `SpaceDO` เก็บสำเนาของข้อมูลไว้และไม่ส่ง token ไปที่หน้าเว็บ

GitHub ส่งเหตุการณ์ของทุกบ้านมาที่อยู่เดียวคือ `/api/team/hooks/github-app` Worker ตรวจลายเซ็น ถาม `DirectoryDO` ว่าบ้านใดติดตาม repository นั้น แล้วเรียก `SpaceDO` ของแต่ละบ้าน บ้านตั้งเวลาให้พื้นที่ทีมดึงข้อมูลใหม่ และโพสต์การ์ดในห้องแชทที่ติดตาม repository นั้น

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
พื้นที่เต็มได้สองชั้น บ้านหนึ่งมีโควตาตาม `HOUSE_FILE_QUOTA` (หน้าจอแสดงว่า 10 GB) หรือตามพื้นที่ของแพ็กเกจเมื่อเปิดใช้แพ็กเกจ ส่วนไฟล์ของทุกบ้านรวมกันหยุดที่ 4 GB (`SITE_FILE_STOP`) ซึ่ง `DirectoryDO` เป็นผู้นับ เมื่อชั้นใดเต็ม การอัปโหลดถูกปฏิเสธ ระบบไม่ลบไฟล์เก่าเอง

```mermaid
sequenceDiagram
  participant B as สมาชิก
  participant W as Worker
  participant S as SpaceDO
  participant D as DirectoryDO
  participant F as FileDO
  B->>W: POST /api/houses/:id/files?name=...&type=...&ch=... (application/octet-stream)
  W->>S: access(uid) และ canShareFile(uid, target) เมื่อส่งเข้าห้องหรือเธรด
  W->>D: reserveFileSpace (ทั้งเว็บยังมีที่ว่างหรือไม่)
  W->>F: put (ตรวจขนาดและโควตา แบ่งเป็นชิ้นละ 1 MB)
  W->>D: setFileUsage (ตอนนี้บ้านนี้เก็บอยู่เท่าใด)
  W->>S: shareFile ตรวจสิทธิ์และปลายทางอีกครั้งก่อนโพสต์
  S-->>B: chat {msg} เฉพาะคนที่เห็นห้องนั้น
  B->>W: GET /api/houses/:id/files/:fid
  W->>S: access(uid, {files: true})
  W->>F: get(fid, rooms, metadataOnly)
  W-->>B: รูปแบบ raster แสดงในหน้า ไฟล์ชนิดอื่นเป็น attachment (CSP sandbox)
```

ไฟล์แนบของการ์ดงานใช้ทางเดียวกันผ่าน `POST /api/houses/:id/task-files` โดย `SpaceDO` จองไฟล์แนบก่อน และดูจากบอร์ดว่าใครอ่านได้ วิดีโอมีขนาดได้ 25 MB ไฟล์อื่น 10 MB และไฟล์แนบทั้งบ้านรวมกัน 2 GB ([ADR 0041](../adr/0041-task-attachments.md))

### แจ้งเตือนด้วย Web Push ([ADR 0019](../adr/0019-web-push.md))

Worker เข้ารหัสข้อความตาม RFC 8291 และลงลายเซ็นตาม RFC 8292 (VAPID) ด้วย WebCrypto เอง โค้ดอยู่ใน `apps/worker/src/push.ts`
บ้านส่งได้เฉพาะ push service ที่รู้จัก (`PUSH_HOSTS`) ข้อความในบทสนทนาเดียวกันที่มาภายใน 3 นาทีถูกรวมเป็นการแจ้งเตือนเดียว และคนที่เปิดบ้านอยู่จะไม่ได้รับ push ของแชท
ส่วนสายเรียก การเคาะห้อง และคำชวน ส่งไปที่เครื่องของคนนั้นแม้จะเปิดบ้านอยู่บนเครื่องอื่น ([ADR 0045](../adr/0045-calls-to-people-away.md)) แต่ละคนเลือกในแอปได้ว่าจะรับเรื่องใด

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
  S->>S: ข้อความส่วนตัว การกล่าวถึง คำตอบในเธรด สายเรียก งาน ยืมชิป นัดวง หรือ Daily standup
  S->>P: POST endpoint (aes128gcm + VAPID JWT)
  P-->>B: push
  B->>B: service worker แสดง notification (tag เดียวกันแทนที่ของเดิม)
```

แอป Android รับ Web Push ใน web view ไม่ได้ จึงลงทะเบียน token ของ Firebase Cloud Messaging ที่เส้นทางเดียวกัน และ `SpaceDO` ส่งผ่าน `fcm.ts` ข้อความนี้ไม่ได้เข้ารหัสถึงปลายทาง จึงมีเพียงชื่อบ้าน ประโยคทั่วไป และหน้าที่จะเปิด ไม่มีสิ่งที่ใครเขียน

### แจ้งเตือนทางอีเมล ([ADR 0055](../adr/0055-notices-by-email.md))

บ้าน กล่องแจ้งปัญหา หรือ Worker เขียนข่าวถึง uid และ MailOffice เป็นที่เดียวที่รู้อีเมล

```mermaid
sequenceDiagram
  participant S as SpaceDO
  participant M as MailOffice (AccountDO "mail")
  participant R as Rust
  participant C as Cloudflare Email Service
  S->>S: บันทึกข่าวใน transaction เดียวกับเรื่องที่เกิด
  S->>M: mailPost(house, notices) และส่งซ้ำด้วย alarm จนกว่าจะรับไป
  M->>M: มีอีเมล เปิดเรื่องนี้และบ้านนี้อยู่ไหม เคยรับรหัสนี้แล้วหรือยัง
  Note over M: ข่าวที่มี thread รอ 20 วินาที ข่าวใหม่กว่าเข้าแทนที่
  M->>M: alarm: ดูสวิตช์อีกครั้ง และนับจำนวนของวัน
  M->>R: ข้อความพร้อมป้ายกำกับ
  R-->>M: HTML และข้อความล้วน
  M->>C: ส่ง (binding EMAIL จาก noreply@)
  C-->>M: ส่งแล้ว หรือรหัส: ไม่ว่าง ครบจำนวน ยังไม่ได้ตั้งค่า อีเมลรับไม่ได้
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

การเข้าสู่ระบบไม่บังคับ ใช้เพื่อเปิดบัญชีเดียวกันบนหลายเครื่อง Worker ไม่เก็บ id ของผู้ให้บริการตรง ๆ แต่เก็บ HMAC ของ id นั้น พร้อมชื่อของบัญชีนั้น และอีเมลถ้าเป็น Google เพื่อให้เจ้าของแยกได้ว่าผูกบัญชีใดไว้ คนอื่นไม่เห็นข้อมูลนี้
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

แอปบน Mac, iPhone, Android และ Windows เข้าสู่ระบบผ่านเบราว์เซอร์ของเครื่อง ซึ่งใช้คุกกี้คนละชุดกับแอป (`apple-auth.ts` ใช้ร่วมกันทุกระบบ)

1. แอปส่ง challenge ไปที่ `POST /api/apple/start` และได้ path ที่ใช้ได้ครั้งเดียว
2. แอปเปิด path นั้นในเบราว์เซอร์ แล้วทำตามลำดับด้านบน
3. เมื่อเสร็จ Worker ส่งเบราว์เซอร์กลับเข้าแอปผ่าน address scheme ของแอป พร้อมรหัสแทนคุกกี้
4. แอปส่งรหัสกับ verifier ของ challenge ไปที่ `POST /api/apple/finish` แล้วได้คุกกี้ `tw_session`

path และรหัสใช้ได้อย่างละครั้งเดียวและมีอายุ 90 วินาที `AccountDO` เก็บสิ่งที่ทั้งสองแทนอยู่แบบเข้ารหัสเท่านั้น

### ให้แอป AI อ่านข้อมูลของบ้าน ([ADR 0036](../adr/0036-mcp-read-only.md))

แอป AI ที่รองรับ MCP (Model Context Protocol) อ่านข้อมูลของบ้านแทนสมาชิกคนหนึ่งได้ ไม่มีเครื่องมือใดเขียนข้อมูล บ้านอนุญาตเรื่องนี้ก็ต่อเมื่อเจ้าของบ้านหรือเจ้าของร่วมเปิดไว้แล้ว

1. แอปหาที่อยู่จาก `/.well-known/*` และลงทะเบียนตัวเองที่ `/oauth/register`
2. `/oauth/authorize` พาผู้ใช้ไปหน้า `/connect` เพื่อเข้าสู่ระบบ เลือกบ้าน และยินยอม
3. แอปแลกรหัสที่ `/oauth/token` โดยใช้ PKCE access token มีอายุ 1 ชั่วโมง ส่วน refresh token มีอายุ 30 วันและเปลี่ยนใหม่ทุกครั้งที่ใช้
4. ทุกครั้งที่เรียก `/mcp` บ้านตรวจอีกครั้งว่าคนนั้นยังเป็นสมาชิก บ้านยังอนุญาตให้อ่าน และคนนั้นเห็นห้องที่ขอได้

`AccountDO` เก็บ token เป็นแฮช และเก็บบันทึกการใช้ 90 วัน: ใครใช้เครื่องมือใดกับบ้านใดและเมื่อใด ไม่เก็บสิ่งที่อ่าน

### ลบบ้านและลบข้อมูลส่วนตัว ([ADR 0012](../adr/0012-privacy-notice-and-erasure.md), [ADR 0013](../adr/0013-operator-tools-and-idle-houses.md))

เจ้าของบ้านลบบ้านได้โดยพิมพ์ชื่อบ้านยืนยัน ผู้ดูแลระบบลบได้ผ่าน `/api/admin` ทั้งสองทางใช้ `eraseHouse` ใน `SpaceDO` ชุดเดียวกัน
บ้านที่ไม่มีคนเข้านานจะไม่ถูกลบอัตโนมัติ `SpaceDO` บันทึกเวลาใช้ล่าสุดลง `DirectoryDO` อย่างมากทุก 6 ชั่วโมง เพื่อให้ผู้ดูแลเห็นรายชื่อบ้านโดยเรียงจากบ้านที่ไม่มีคนใช้นานที่สุด

```mermaid
sequenceDiagram
  participant O as เจ้าของบ้าน
  participant W as Worker
  participant S as SpaceDO
  participant T as TableDO ทุกโต๊ะ
  participant A as AccountDO
  participant K as BankDO
  participant F as FileDO
  participant D as DirectoryDO
  O->>W: POST /api/houses/:id/delete {name}
  W->>S: destroy(uid, name) (ชื่อต้องตรง)
  S->>T: wipe()
  S->>A: mcpLeave (แอป AI เข้าบ้านนี้ไม่ได้อีก)
  S->>K: wipe()
  S->>F: wipe()
  S->>D: teamBindings (repository ของ GitHub), setFileUsage
  S->>S: ส่ง deleted ปิด WebSocket ทุกตัว และลบ storage
  S->>D: remove(id)
```

สมาชิกที่ไม่ใช่เจ้าของเรียก `POST /api/houses/:id/forget-me` เพื่อออกจากบ้านและลบสิ่งที่ตนเขียน
Worker ลบข้อมูลใน `SpaceDO` ไฟล์ใน `FileDO` แถวลีกใน `BankDO` แชทของโต๊ะทุกโต๊ะ (`forgetAtTables`) และบันทึกของแอป AI ที่เกี่ยวกับบ้านนี้ (`eraseHouseData` ใน `erase-houses.ts`)
การลบทั้งบัญชีเริ่มจากหน้าเว็บเรียก `/api/me/erase-houses` ซึ่งทำแบบเดียวกันทีละบ้านตามรายชื่อบ้านของคนนั้น รวมบ้านที่ออกไปแล้ว จากนั้น `/api/me/delete` ลบบัญชีที่ผูก โปรไฟล์ที่บันทึกไว้ และรายงานที่เคยส่ง แล้วออกจากระบบทุกเครื่อง

## หลักการออกแบบ

- **เกมเป็นโมดูล pure** ใน `packages/game-<id>`: reducer รับ `(state, action, {rng, now})` แล้วคืน state ใหม่หรือ reject โฮสต์ตัวเดียว (`TableDO`) รันได้ทุกเกม ดู [ADR 0015](../adr/0015-game-modules.md)
- **client เห็นเฉพาะ view ของตัวเอง**: `view(state, playerId)` ของเกมคือสิ่งเดียวที่ส่งออกจากโต๊ะ มี test ยืนยันว่าไพ่ของคนอื่น ลำดับสำรับ และ salt ไม่หลุด
- **DO ทำงานตาม event เท่านั้น**: ใช้ WebSocket Hibernation และ alarm ไม่ใช้ `setInterval` หรือ tick loop DO จึงพักเมื่อไม่มีงาน `SpaceDO` ใช้ alarm ตัวเดียวสำหรับทุกอย่างที่ต้องรอ: วาดทายคำ เตือนนัด ข้อความและการเตือนที่ตั้งเวลาไว้ push สายที่โทรหา โต๊ะทำงาน วันส่งและคำสั่งอัตโนมัติบนบอร์ดงาน ไฟล์แนบที่ต้องลบหรือคัดลอก สรุปจากการประชุม บทถอดเสียงและบันทึกที่หมดอายุ พื้นที่ทีม โหวต แพ็กเกจของบ้าน บันทึกตำแหน่งเพลง เขียนยอดการใช้งาน และตรวจ socket ที่ค้าง alarm ตั้งตามงานที่ถึงเวลาก่อน ไม่ได้ตั้งเป็นช่วงคงที่ งานทุกอย่างจึงต้องระบุเวลาของตัวเองใน `scheduleAlarm()` บอร์ดงานขอเวลาเองเมื่อวันที่หรือคำสั่งอัตโนมัติเปลี่ยน ส่วนการแก้อื่นบนบอร์ดทำให้ตรวจวันครบกำหนดอีกครั้งภายใน 30 วินาที
- **ตรวจข้อความขาเข้า** ฝั่งเซิร์ฟเวอร์จำกัดขนาดและความถี่ ใช้ Valibot ตรวจ JSON และข้อความของโต๊ะที่ถอดรหัสแล้ว ส่วน[ตัวอ่านไบนารี](../../apps/worker/src/wire.ts) ตรวจรูปแบบเฟรมของบ้าน
- **ตัวตนมาจาก Worker เท่านั้น**: DO ใช้ uid จาก header ที่ Worker ตั้ง ไม่ใช้ id ที่อยู่ในข้อความ
- **ชิปทุกการเคลื่อนไหวเป็น ledger แบบ double-entry** ที่มี idempotency key และไม่มีมูลค่าเป็นเงิน ดู [ADR 0004](../adr/0004-chip-escrow.md)
- **หน้าเว็บอ่านยอดชิปเมื่อยอดเปลี่ยน**: หลังลง ledger แล้ว `BankDO` แจ้งบ้านว่าชิปของใครเปลี่ยน และ `SpaceDO` ส่งข้อความ `chips` ที่ไม่มีจำนวนชิปให้หน้าที่คนนั้นเปิดอยู่ หน้าที่มองเห็นอยู่ยังอ่านซ้ำทุก 5 นาทีเผื่อข้อความหาย และอ่านทุก 30 วินาทีขณะที่ WebSocket ของบ้านหลุดหรือเซิร์ฟเวอร์เป็นรุ่นเก่า
- **สิ่งที่โมเดล AI เขียนเป็นเพียงข้อเสนอ**: รายงานสำหรับ Slack ต้องมีคนกดส่งเสมอ และการเปลี่ยนแปลงสำหรับบอร์ดงานถูกตรวจกับบทถอดเสียงก่อนลงบอร์ดทุกครั้ง โมเดลไม่เคยได้ id ของคน บ้าน หรือการ์ด
- **client แยก logic ออกจาก UI**: `lib/` และ `world/` ทดสอบได้ด้วย unit test (WebSocket ปลอม) ส่วน `ui/` ทดสอบด้วย Playwright `node scripts/architecture.mjs` ตรวจว่า `lib/` ไม่ import หน้าจอ และแพ็กเกจไม่ import แอป
- **deploy ได้อย่างปลอดภัย**: ข้อมูลเก่าใน DO ต้องอ่านได้ (migration ใน `SpaceDO` เป็นแบบเพิ่มต่อท้ายเท่านั้น) และ client เก่าที่เปิดค้างต้องไม่พังเมื่อ server ส่งข้อความใหม่
