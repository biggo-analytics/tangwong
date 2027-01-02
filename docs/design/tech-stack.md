> ภาษาไทย · [English](tech-stack.en.md)

# Tech stack ของตั้งวง

> อัปเดต 2026-12-31 · อ้างอิงรุ่นจากไฟล์ของแต่ละแพ็กเกจ `pnpm-lock.yaml` และ `rust-toolchain.toml`

ตั้งวงเลือกเครื่องมือตามหลัก 4 ข้อ

1. คุมต้นทุนบริการหลักบน Cloudflare และประเมินค่าใช้จ่ายส่วนสื่อและบริการถอดเสียงแยกกัน
2. ใช้ dependency ให้น้อยที่สุด
3. ใช้มาตรฐานของเว็บเมื่อมีให้ใช้ เช่น WebCrypto, WebRTC และ Web Push
4. ทดสอบอัตโนมัติได้ทุกชั้น

Worker หลักใช้ `hono` และ `valibot` เว็บใช้ `preact`, `@preact/signals` และ `valibot` รวมถึง `@paxalabs/poopeyasr` สำหรับถอดเสียงในเครื่อง และ `@sapphi-red/web-noise-suppressor` สำหรับตัดเสียงรบกวนแบบแรง เบราว์เซอร์ดาวน์โหลดสองตัวหลังเมื่อมีคนใช้เท่านั้น
[แพ็กเกจ Rust](../../apps/worker/rust/Cargo.toml) ไม่ใช้ไลบรารีภายนอก บริการถอดเสียงส่วนตัวบรรจุโมเดลไว้ใน [Container แยก](../../apps/speech/Dockerfile) ส่วนบริการสำหรับเครื่อง GPU เป็นโปรแกรม Python ที่มี[รายการแพ็กเกจของตัวเอง](../../apps/asr/requirements.txt)
ภาพรวมว่าส่วนต่าง ๆ ต่อกันอย่างไรอยู่ใน [`architecture.md`](architecture.md)

## ภาพรวม

| ชั้น                          | เทคโนโลยี                                                                                                                                                                                         | เวอร์ชัน                                                                                                                  | เหตุผล                                                                                                                                                                |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ภาษา                        | TypeScript (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` ตาม `tsconfig.base.json`)                                                                                               | 7.1.2                                                                                                                   | Worker กับเว็บใช้ชนิดข้อมูล การตรวจสอบ และกติกาเกมร่วมกัน                                                                                                                     |
| การคำนวณ                    | Rust → WebAssembly (`wasm32-unknown-unknown`): โมดูลหนึ่งตัวสำหรับ Worker และโมดูลเล็กสี่ตัวสำหรับเบราว์เซอร์                                                                                                 | [Rust 1.99.0](../../apps/worker/rust/rust-toolchain.toml)                                                               | ใน Worker: ระยะและพื้นที่ เฟรมไบนารี การค้นหาตาเดิน SFU ขีดจำกัดการถอดเสียง งานทีม การลา ปฏิทิน โควตาและสถิติ · ในเบราว์เซอร์: เรขาคณิตของแผนที่ ตัวกรองเสียงไมค์ คำใบ้ในดัมมี่ และคอลัมน์ของปฏิทิน |
| Monorepo                    | pnpm workspaces + Turborepo                                                                                                                                                                      | pnpm 10.17.1 (`packageManager`) · turbo 2.11.17                                                                         | แชร์กติกาเกมและ protocol ระหว่าง server กับ client                                                                                                                       |
| Lint และ format             | Biome สำหรับ TypeScript และ Markdown ใช้ rustfmt และ Clippy สำหรับ Rust                                                                                                                             | Biome 2.6.12                                                                                                            | ตรวจ Rust ด้วยเครื่องมือรุ่นที่กำหนด                                                                                                                                         |
| Runtime                     | Cloudflare Workers (`compatibility_date` 2026-08-01, flag `nodejs_compat`)                                                                                                                       | —                                                                                                                       | ทำงานที่ edge ใกล้ผู้ใช้ในไทย และมี free tier                                                                                                                               |
| เครื่องมือ deploy และรันในเครื่อง | Wrangler                                                                                                                                                                                         | 4.177.0                                                                                                                 | `wrangler dev`, `wrangler deploy`, `wrangler preview` และ `wrangler types`                                                                                           |
| HTTP API                    | Hono (ใช้ `bodyLimit`, `getCookie`, `HTTPException`)                                                                                                                                              | 5.0.5                                                                                                                   | เล็ก เร็ว และมี type ครบ                                                                                                                                                |
| สถานะและ realtime           | Durable Objects (SQLite) + WebSocket Hibernation + alarm                                                                                                                                         | —                                                                                                                       | สถานะแบบ authoritative หนึ่ง object ต่อบ้าน ต่อโต๊ะ และต่อ bank พักเมื่อไม่มีงานจึงประหยัด                                                                                         |
| จำกัดความถี่                   | Workers Rate Limiting binding (`LIMITER`)                                                                                                                                                        | —                                                                                                                       | 30 ครั้งต่อ 60 วินาที ต่อกลุ่มของ endpoint และต่อผู้ใช้ (หรือต่อ IP เมื่อยังไม่มี session) ไม่ต้องเขียนตัวนับเอง                                                                             |
| Validation                  | Valibot                                                                                                                                                                                          | 1.6.0                                                                                                                   | schema เล็ก tree-shake ได้ ใช้ชุดเดียวกันทั้ง server และ client                                                                                                              |
| Auth                        | คุกกี้ session ลงลายเซ็น HMAC-SHA256 (WebCrypto) + ลิงก์ชวนลงลายเซ็นที่มีวันหมดอายุ + login ด้วย LINE, Google, Facebook, Discord, Microsoft หรือ GitHub แบบ OIDC หรือ OAuth 2.0 (ไม่บังคับ)                        | —                                                                                                                       | ไม่มีรหัสผ่านและไม่มีฐานข้อมูลผู้ใช้ เปิดบัญชีเดียวกันบนหลายเครื่องได้เมื่อผูกบัญชีของผู้ให้บริการ                                                                                               |
| ไฟล์ที่แชร์                     | SQLite ของ Durable Object (แถวละ 1 MB, ไฟล์ละไม่เกิน 10 MB และวิดีโอในการ์ดงานไม่เกิน 25 MB)                                                                                                             | —                                                                                                                       | ไม่ต้องเปิด R2                                                                                                                                                          |
| แจ้งเตือนกลุ่ม LINE             | LINE Messaging API (webhook + reply + push)                                                                                                                                                      | —                                                                                                                       | เปิดเมื่อตั้ง token ของบอท                                                                                                                                                |
| แจ้งเตือนบนเครื่อง              | Web Push (RFC 8030, 8291, 8292) และ Firebase Cloud Messaging HTTP v1 สำหรับแอป Android ทั้งคู่เขียนเองด้วย WebCrypto                                                                                    | —                                                                                                                       | ไม่ใช้ไลบรารี Web Push เปิดเมื่อตั้ง `VAPID_PRIVATE_KEY` ส่วนแอป Android เปิดเมื่อตั้ง `FCM_SERVICE_ACCOUNT`                                                                       |
| แอป AI                      | MCP ผ่าน HTTP พร้อม OAuth 2.1 และ PKCE เขียนด้วย Hono และ WebCrypto                                                                                                                                  | —                                                                                                                       | อ่านอย่างเดียว ไม่ใช้ไลบรารี ดู [ADR 0036](../adr/0036-mcp-read-only.md)                                                                                                    |
| เสียง วิดีโอ แชร์จอ             | WebRTC mesh, signalling ผ่าน `SpaceDO`, STUN ของ Cloudflare เลือกเปิด Realtime TURN และ SFU ได้                                                                                                      | —                                                                                                                       | SFU ใช้กับคอลทั้งบ้านและการประชุมแบบได้ยินทั้งห้องที่เข้าเกณฑ์ตั้งแต่ 9 คน                                                                                                             |
| ตัดเสียงรบกวนแบบแรง           | RNNoise ใน AudioWorklet จาก `@sapphi-red/web-noise-suppressor`                                                                                                                                   | 0.4.2                                                                                                                   | ทำงานในเครื่องของผู้ใช้ ระดับปกติใช้ตัวกรองของเบราว์เซอร์                                                                                                                       |
| ถอดเสียงประชุม                | Pruksa v3 บนเครื่อง GPU ส่วนตัว ([`apps/asr`](../../apps/asr/README.th.md)) · Paxa PoopeyASR ใน Cloudflare Container ส่วนตัวเมื่อเครื่องนั้นไม่ตอบ หรือบนอุปกรณ์ของผู้ใช้                                           | Paxa 0.2.0                                                                                                              | มีหรือไม่มีก็ได้ ดู[วิธีประมวลผลและเก็บข้อมูล](office-brief.md)                                                                                                                  |
| ผู้ช่วยประชุม                   | Pathumma 4.1 บนเครื่อง GPU เดียวกัน                                                                                                                                                                  | —                                                                                                                       | มีหรือไม่มีก็ได้ สรุปแยกตามผู้พูดและเสนอการเปลี่ยนแปลงให้บอร์ดงาน ดู [ADR 0046](../adr/0046-speaker-recaps.md) และ [ADR 0051](../adr/0051-meeting-to-boards.md)                     |
| เพลงในบ้าน                   | YouTube IFrame Player API (client), YouTube oEmbed และ YouTube Data API v3 (Worker)                                                                                                              | —                                                                                                                       | วางลิงก์ได้โดยไม่ต้องมี key ค้นด้วยคำเมื่อตั้ง `YOUTUBE_API_KEY`                                                                                                                 |
| Frontend                    | Vite + Preact + `@preact/signals`                                                                                                                                                                | vite 8.4.5 · preact 11.3.0 · signals 2.12.0                                                                             | bundle เล็ก component แบบ React และ state แบบ signal                                                                                                                  |
| โลกพิกเซล                    | Canvas 2D: ไทล์ เฟอร์นิเจอร์ และตัวละครจากชุดภาพ LimeZu ที่ซื้อสิทธิ์ (เก็บใน repository ส่วนตัว) บางส่วนวาดด้วยโค้ด                                                                                                | —                                                                                                                       | ภาพสวยและสม่ำเสมอ ดู [`docs/art.md`](../art.md) และ [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md)                                                                   |
| ออฟฟิศ 3D                    | WebGL โดยเขียน shader, mesh และแสงเองใน repository นี้ (`apps/web/src/world/office-*.ts`)                                                                                                           | —                                                                                                                       | ไม่ใช้ไลบรารี 3D ทั้งมุมมองจึงไม่เกิน 52 KiB หลัง gzip                                                                                                                         |
| แอปบนเครื่อง                  | Mac และ iPhone: SwiftUI กับ WKWebView · Android: Kotlin, Jetpack Compose กับ WebView · Windows: C#, Windows Forms กับ WebView2                                                                      | ดู [Apple](../../apps/apple/README.md), [Android](../../apps/android/README.md), [Windows](../../apps/windows/README.md) | เปิดเว็บเดียวกัน และเพิ่มสิ่งที่หน้าเว็บทำเองไม่ได้ เช่น เข้าสู่ระบบผ่านเบราว์เซอร์ของเครื่อง                                                                                               |
| ฟอนต์                        | Google Fonts (Anuphan, Kanit, Pixelify Sans)                                                                                                                                                     | —                                                                                                                       | อ่านภาษาไทยได้ดีและเข้ากับภาพพิกเซล                                                                                                                                        |
| เสียงเอฟเฟกต์และเปลี่ยนเสียง     | Web Audio สังเคราะห์ในโค้ด                                                                                                                                                                          | —                                                                                                                       | ไม่มีไฟล์เสียง                                                                                                                                                           |
| PWA                         | Web App Manifest + Service Worker (precache app shell, ไม่ cache `/api/*`, รับ push)                                                                                                               | —                                                                                                                       | ติดตั้งเป็นแอปได้ เปิดเร็ว และมีหน้าออฟไลน์                                                                                                                                    |
| Unit และ integration test   | Vitest + fast-check (property test) + `@cloudflare/vitest-plugin` (รันใน workerd) + happy-dom                                                                                                     | vitest 5.1.2 · fast-check 5.0.1 · vitest-plugin 1.13.2 · happy-dom 21.0.4                                               | ทดสอบ DO, WebSocket และ ledger ใน runtime เดียวกับ production                                                                                                          |
| Coverage                    | `@vitest/coverage-v8` (แพ็กเกจและ web) · `@vitest/coverage-istanbul` (Worker)                                                                                                                     | 5.1.2                                                                                                                   | วัดและบังคับ coverage ขั้นต่ำ Worker ใช้ istanbul เพราะ V8 coverage ใช้ใน workerd ไม่ได้                                                                                       |
| E2E                         | Playwright บน Google Chrome (กล้องและไมค์จำลอง) และ WebKit                                                                                                                                         | 1.66.1                                                                                                                  | ทดสอบการใช้งานจริงของผู้ใช้หลายคนพร้อมกัน รวม WebRTC และ Safari (WebKit)                                                                                                    |
| CI/CD                       | GitHub Actions: lint, ตรวจ `wrangler types`, typecheck, tests, งบขนาด bundle, e2e 16 shard, deploy `main` (`wrangler deploy --tag <commit>`), smoke test ที่ย้อนรุ่นให้อัตโนมัติ, preview ต่อ pull request | —                                                                                                                       | merge แล้ว deploy อัตโนมัติ ดู [ADR 0017](../adr/0017-contribution-flow-and-continuous-deployment.md)                                                                     |
| Supply chain                | Dependabot, dependency-review, OpenSSF Scorecard, build provenance attestation                                                                                                                   | —                                                                                                                       | ตรวจ dependency ใหม่ และพิสูจน์ที่มาของ web app ที่ deploy                                                                                                                   |
| Observability               | Workers Logs และ Issues (`observability`), log เป็น JSON, upload source map, `version_metadata`, [รายงานข้อผิดพลาด](../client-errors.md)จากหน้าเว็บและแอป, หน้าติดตามระบบหลัง Cloudflare Access          | —                                                                                                                       | ดู error ได้ใน dashboard และรู้ว่าเวอร์ชันใดกำลังตอบ (`/api/health`) ดู[คู่มือดูแลระบบ](../operations.md)                                                                         |

Worker เรียกฟังก์ชัน Rust ที่คอมไพล์เป็น Wasm แบบ synchronous โดย TypeScript ยังคงตรวจสิทธิ์ จัดการ WebSocket และบันทึกข้อมูลใน Durable Objects ดู [ADR 0034](../adr/0034-rust-wasm.md), [ADR 0039](../adr/0039-browser-wasm.md) สำหรับเบราว์เซอร์ และ [วิธีทดสอบ](../testing.md)

`pnpm-workspace.yaml` บังคับใช้ `ws` เวอร์ชัน 8.23.4 ขึ้นไป (override) เพราะ miniflare ล็อกเวอร์ชันเก่าที่มีช่องโหว่ `ws` ใช้เฉพาะในเครื่องมือพัฒนา ไม่อยู่ใน Worker ที่ deploy

## การสร้างและตรวจ Worker

ติดตั้ง rustup พร้อมกับ Node และ pnpm [สคริปต์สร้างโมดูล](../../apps/worker/scripts/build-wasm.mjs) เรียก Cargo แบบ offline ในโหมด release ตาม lockfile ตรวจว่าไม่มีการนำเข้าฟังก์ชันของโฮสต์ แล้วสร้างไฟล์ Wasm และชนิดข้อมูล TypeScript พร้อมกัน ได้แก่โมดูลของ Worker หนึ่งตัว และ `world`, `audio`, `hint`, `agenda` สำหรับเบราว์เซอร์ ก่อนเรียก Vitest หรือ Wrangler โดยตรงให้รัน `pnpm run wasm:build` ส่วน `pnpm dev`, `build`, `test`, `typecheck` และสคริปต์ E2E ทดสอบโหลด และสร้างรุ่นเผยแพร่ที่รากโครงการสร้างโมดูลที่ต้องใช้ให้อัตโนมัติ

[สคริปต์ของบริการถอดเสียงส่วนตัว](../../apps/speech/build-pcm.mjs) ใช้ Rust รุ่นเดียวกันสร้างโมดูล Wasm แยกที่ใช้ SIMD128 บน Node 22 ให้รัน `node apps/speech/build-pcm.mjs` จากรากโครงการก่อนสร้างคอนเทนเนอร์ [ชุดตรวจบริการถอดเสียง](../testing.md#คอนเทนเนอร์ถอดเสียงส่วนตัว) เทียบการแปลง PCM และผลจากโมเดลแบบออฟไลน์กับตัวแปลง JavaScript เดิม

[GitHub Actions](../../.github/workflows/ci.yml) รัน `check` และ `kernels` พร้อมกับ E2E ทั้ง 16 ชุด โดย `check` ตรวจการรวมไฟล์ Worker ด้วย dry run ทดสอบ Container ของ Paxa แบบปิดเครือข่าย และทดสอบบริการสำหรับเครื่อง GPU โดยใช้ตัวแทนของโมเดล ส่วน `kernels` รันชุดทดสอบ Rust โดยตรง ตรวจ rustfmt และ Clippy เทียบผลใน workerd จับเวลาใน Node และ[ตรวจการส่งข้อมูล WebSocket](../load-test.md) ใช้เวลาที่วัดได้เพื่อวิเคราะห์ ส่วนเกณฑ์ coverage ด้านล่างใช้กับ TypeScript

## โครงสร้างโค้ด

```text
apps/web               web client: Vite + Preact (ดู apps/web/README.md)
  src/lib              api, store (signals), house (WebSocket บ้าน), table (WebSocket โต๊ะ), rtc, sfu, media, push, music, tasks, loans
  src/world            engine ของแผนที่: เดิน ชน กล้อง ระยะได้ยิน ที่นั่ง ท่าทาง ประตู ผังห้อง รถ โหมดต่อสู้ ออฟฟิศ 3D
  src/art              catalog ของภาพ LimeZu, ส่วนที่วาดด้วยโค้ด, เสียงเอฟเฟกต์
  src/ui               หน้าจอ: หน้าแรก บ้าน แชท คอล ห้องประชุม บอร์ด นัดวง ลีก ยืมชิป ไฟล์ เพลง แต่งบ้าน สร้างห้อง ติดตามระบบ
  src/ui/tasks         บอร์ดงาน
  src/ui/team          พื้นที่ทีม
  src/games            หน้าจอของแต่ละเกม และ kit กลาง
  src/modules          ฟีเจอร์ที่สร้างด้วย pnpm module
  test/                unit test (Vitest)
  e2e/                 Playwright
apps/worker            Cloudflare Worker หลัก (ดู apps/worker/README.md)
  rust/src/            ฟังก์ชัน Rust ที่คอมไพล์เป็น Wasm
  src/wasm.ts          โหลดโมดูลและจัดการหน่วยความจำชั่วคราว
  src/generated/       kernels.wasm และ kernels.d.ts สร้างพร้อมกัน ไม่เก็บใน Git
  src/index.ts         Hono routes และเครื่องมือผู้ดูแลระบบ
  src/http.ts          การตรวจก่อนถึงทุกเส้นทาง
  src/auth.ts          คุกกี้ session, ลิงก์ชวน, HMAC
  src/oauth.ts         เข้าสู่ระบบด้วยผู้ให้บริการหกราย (OIDC หรือ OAuth 2.0)
  src/space-do.ts      บ้าน พร้อม space-schema.ts และไฟล์ของแต่ละฟีเจอร์:
                       tasks.ts, task-*.ts, leave.ts, house-calendar.ts, meet-plan*.ts, meeting-speech.ts, team-*.ts,
                       areas.ts, sfu.ts
  src/table-do.ts      โฮสต์ของโต๊ะเกมทุกเกม
  src/dummy-do.ts      namespace เดิมของโต๊ะดัมมี่
  src/bank-do.ts       ชิป ledger ลีก และยืมชิป
  src/file-do.ts       ไฟล์ที่แชร์และไฟล์แนบ
  src/account-do.ts    บัญชีที่ผูก รหัสผูกกลุ่ม LINE และแอป AI ที่เชื่อม
  src/directory-do.ts  รายชื่อบ้าน โควตาค้นเพลง พื้นที่ที่ใช้เก็บไฟล์ และหน้าติดตามระบบ
  src/mcp.ts           การอ่านข้อมูลของบ้านจากแอป AI
  src/push.ts, fcm.ts  Web Push, Firebase Cloud Messaging
  src/line.ts          LINE Messaging API
  src/ice.ts           STUN และ TURN
  src/youtube.ts       ชื่อเพลง เพลย์ลิสต์ และค้นเพลง
  scripts/             build-wasm.mjs, admin.mjs (pnpm admin), load.mjs, recovery-drill.mjs, ชุดวัดเวลา
apps/speech            Worker ถอดเสียงส่วนตัวและคอนเทนเนอร์ Paxa
  gateway.mjs          ถามเครื่อง GPU ก่อน แล้วจึงใช้คอนเทนเนอร์
  pcm.rs               Rust แปลง PCM16LE เป็น Float32 ในคอนเทนเนอร์
  build-pcm.mjs        สร้าง dist/pcm.wasm ซึ่ง Git ไม่ติดตาม
apps/asr               บริการสำหรับเครื่อง GPU ส่วนตัว: ถอดเสียง สรุป และเสนอการเปลี่ยนแปลงให้บอร์ดงาน
apps/apple             แอปสำหรับ Mac และ iPhone
apps/android           แอปสำหรับ Android
apps/windows           แอปสำหรับ Windows
packages/protocol      schema ของข้อความ (Valibot), binary frame, กติกาที่ใช้ร่วมกัน
packages/game-sdk      สัญญาของโมดูลเกม, ข้อความกลางของโต๊ะ, ไพ่, RNG, SHA-256, commit–reveal, ชุดตรวจสัญญา
packages/game-*        เกมละแพ็กเกจ: pokdeng, dummy, xo, hos, chess, makruk, spy, stumps (ดู docs/games)
packages/games         registry ของเกม และวาดทายคำ
packages/meeting       ห้องประชุม (pure)
scripts/               คัดลอกภาพ ตรวจสถาปัตยกรรม สร้างโมดูล ประวัติการอัปเดต smoke test สำรองข้อมูล และเครื่องมือของ CI กับแอปบนเครื่อง
```

## ตัวเลขที่บังคับใน CI

ตัวเลขเหล่านี้อาจเปลี่ยน ให้ถือค่าในไฟล์ที่อ้างถึงเป็นหลัก

- **ขนาดเว็บ** [ชุดทดสอบ PWA](../../apps/web/scripts/pwa.test.mjs) จำกัด JS และ CSS หลัง gzip ของหน้าแรกที่ 182 KiB และของทุกส่วนที่ผู้เล่นโหลดได้ที่ 746 KiB ส่วนใหญ่ที่โหลดเมื่อต้องใช้ เช่น บอร์ดงานหรือออฟฟิศ 3D มีเพดานของตัวเอง [README ของ web client](../../apps/web/README.md#size-limits) มีรายการทั้งหมด ส่วนโมดูล Wasm ของ Worker อยู่ในชุดไฟล์ของ Worker และไม่นับรวม
- **Coverage ขั้นต่ำ**: กำหนดใน `vitest.config.ts` ของแต่ละแพ็กเกจ (`apps/web/vite.config.ts` สำหรับ web client)
  - แพ็กเกจเกม, `packages/games`, `packages/meeting` และ `packages/protocol`: lines 90, functions 90, statements 90, branches 85
  - `apps/worker`: lines 96, functions 95, statements 92, branches 85
  - `apps/web` กำหนด lines 45%, statements 45%, branches 34%, functions 38% และกำหนด lines ใน `src/lib` ที่ 96% และ `src/modules` ที่ 80%
