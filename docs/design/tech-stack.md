> ภาษาไทย · [English](tech-stack.en.md)

# Tech stack ของตั้งวง

> อัปเดต 2026-12-10 · เวอร์ชันตรวจกับ `package.json` ทุกแพ็กเกจและ `pnpm-lock.yaml`

ตั้งวงเลือกเครื่องมือตามหลัก 4 ข้อ

1. รันบน Cloudflare free tier ได้
2. ใช้ dependency ให้น้อยที่สุด
3. ใช้มาตรฐานของเว็บเมื่อมีให้ใช้ เช่น WebCrypto, WebRTC และ Web Push
4. ทดสอบอัตโนมัติได้ทุกชั้น

runtime dependency (แพ็กเกจที่ส่งไปทำงานจริง) มีเพียง 4 ตัว ได้แก่ `hono` และ `valibot` ใน Worker และ `preact`, `@preact/signals` และ `valibot` ใน web client
แพ็กเกจที่เหลือทั้งหมดเป็นเครื่องมือสำหรับพัฒนาและทดสอบ (devDependencies)
ภาพรวมว่าส่วนต่าง ๆ ต่อกันอย่างไรอยู่ใน [`architecture.md`](architecture.md)

## ภาพรวม

| ชั้น                          | เทคโนโลยี                                                                                                                                                                          | เวอร์ชัน                                                                     | เหตุผล                                                                                              |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| ภาษา                        | TypeScript (`strict`, `noUncheckedIndexedAccess`, `verbatimModuleSyntax` ตาม `tsconfig.base.json`)                                                                                | 7.0.2                                                                      | Worker กับเว็บใช้ชนิดข้อมูล การตรวจสอบ และกติกาเกมร่วมกัน                                                   |
| การคำนวณใน Worker           | Rust → WebAssembly (`wasm32-unknown-unknown`)                                                                                                                                     | [รุ่นที่กำหนด](../../apps/worker/rust/rust-toolchain.toml)                     | คำนวณระยะในบ้าน ประมวลผลเฟรมไบนารี และเลือกตาเดินของบอต                                                |
| Monorepo                    | pnpm workspaces + Turborepo                                                                                                                                                       | pnpm 10.17.1 (`packageManager`) · turbo 2.11.14                            | แชร์กติกาเกมและ protocol ระหว่าง server กับ client                                                     |
| Lint และ format             | Biome                                                                                                                                                                             | 2.6.10                                                                     | เครื่องมือเดียวทำทั้ง lint และ format ใช้กฎชุด recommended และห้ามใช้ `any`                                  |
| Runtime                     | Cloudflare Workers (`compatibility_date` 2026-08-01, flag `nodejs_compat`)                                                                                                        | —                                                                          | ทำงานที่ edge ใกล้ผู้ใช้ในไทย และมี free tier                                                             |
| เครื่องมือ deploy และรันในเครื่อง | Wrangler                                                                                                                                                                          | 4.171.0                                                                    | `wrangler dev`, `wrangler deploy`, `wrangler preview` และ `wrangler types`                         |
| HTTP API                    | Hono (ใช้ `bodyLimit`, `getCookie`, `HTTPException`)                                                                                                                               | 4.13.23                                                                    | เล็ก เร็ว และมี type ครบ                                                                              |
| สถานะและ realtime           | Durable Objects (SQLite) + WebSocket Hibernation + alarm                                                                                                                          | —                                                                          | สถานะแบบ authoritative หนึ่ง object ต่อบ้าน ต่อโต๊ะ และต่อ bank พักเมื่อไม่มีงานจึงประหยัด                       |
| จำกัดความถี่                   | Workers Rate Limiting binding (`LIMITER`)                                                                                                                                         | —                                                                          | 30 ครั้งต่อ 60 วินาที ต่อกลุ่มของ endpoint และต่อผู้ใช้ (หรือต่อ IP เมื่อยังไม่มี session) ไม่ต้องเขียนตัวนับเอง           |
| Validation                  | Valibot                                                                                                                                                                           | 1.6.0                                                                      | schema เล็ก tree-shake ได้ ใช้ชุดเดียวกันทั้ง server และ client                                            |
| Auth                        | คุกกี้ session ลงลายเซ็น HMAC-SHA256 (WebCrypto) + ลิงก์ชวนลงลายเซ็นที่มีวันหมดอายุ + login ด้วย LINE, Google, Facebook, Discord, Microsoft หรือ GitHub แบบ OIDC หรือ OAuth 2.0 (ไม่บังคับ)         | —                                                                          | ไม่มีรหัสผ่านและไม่มีฐานข้อมูลผู้ใช้ เปิดบัญชีเดียวกันบนหลายเครื่องได้เมื่อผูกบัญชีของผู้ให้บริการ                             |
| ไฟล์ที่แชร์                     | SQLite ของ Durable Object (แถวละ 1 MB, ไฟล์ละไม่เกิน 10 MB)                                                                                                                          | —                                                                          | ไม่ต้องเปิด R2                                                                                        |
| แจ้งเตือนกลุ่ม LINE             | LINE Messaging API (webhook + reply + push)                                                                                                                                       | —                                                                          | เปิดเมื่อตั้ง token ของบอท                                                                              |
| แจ้งเตือนบนเครื่อง              | Web Push (RFC 8030, 8291, 8292) เขียนเองด้วย WebCrypto                                                                                                                              | —                                                                          | ไม่ต้องใช้ไลบรารีหรือบริการแจ้งเตือนภายนอก เปิดเมื่อตั้ง `VAPID_PRIVATE_KEY`                                    |
| เสียง วิดีโอ แชร์จอ             | WebRTC แบบ P2P mesh, signalling ผ่าน `SpaceDO`, STUN ของ Cloudflare, TURN ของ Cloudflare Realtime (เมื่อตั้ง key)                                                                      | —                                                                          | ไม่ต้องมี media server สำหรับก๊วนเล็ก                                                                    |
| เพลงในบ้าน                   | YouTube IFrame Player API (client), YouTube oEmbed และ YouTube Data API v3 (Worker)                                                                                               | —                                                                          | วางลิงก์ได้โดยไม่ต้องมี key ค้นด้วยคำเมื่อตั้ง `YOUTUBE_API_KEY`                                               |
| Frontend                    | Vite + Preact + `@preact/signals`                                                                                                                                                 | vite 8.4.1 · preact 11.3.0 · signals 2.11.4                                | bundle เล็ก component แบบ React และ state แบบ signal                                                |
| โลกพิกเซล                    | Canvas 2D: ไทล์ เฟอร์นิเจอร์ และตัวละครจากชุดภาพ LimeZu ที่ซื้อสิทธิ์ (เก็บใน repository ส่วนตัว) บางส่วนวาดด้วยโค้ด                                                                                 | —                                                                          | ภาพสวยและสม่ำเสมอ ดู [`docs/art.md`](../art.md) และ [`docs/ASSET_LICENSES.md`](../ASSET_LICENSES.md) |
| ฟอนต์                        | Google Fonts (Anuphan, Kanit, Pixelify Sans)                                                                                                                                      | —                                                                          | อ่านภาษาไทยได้ดีและเข้ากับภาพพิกเซล                                                                      |
| เสียงเอฟเฟกต์และเปลี่ยนเสียง     | Web Audio สังเคราะห์ในโค้ด                                                                                                                                                           | —                                                                          | ไม่มีไฟล์เสียง                                                                                         |
| PWA                         | Web App Manifest + Service Worker (precache app shell, ไม่ cache `/api/*`, รับ push)                                                                                                | —                                                                          | ติดตั้งเป็นแอปได้ เปิดเร็ว และมีหน้าออฟไลน์                                                                  |
| Unit และ integration test   | Vitest + fast-check (property test) + `@cloudflare/vitest-plugin` (รันใน workerd) + happy-dom                                                                                      | vitest 5.1.2 · fast-check 4.11.0 · vitest-plugin 1.10.3 · happy-dom 21.0.4 | ทดสอบ DO, WebSocket และ ledger ใน runtime เดียวกับ production                                        |
| Coverage                    | `@vitest/coverage-v8` (แพ็กเกจและ web) · `@vitest/coverage-istanbul` (Worker)                                                                                                      | 5.1.2                                                                      | วัดและบังคับ coverage ขั้นต่ำ Worker ใช้ istanbul เพราะ V8 coverage ใช้ใน workerd ไม่ได้                     |
| E2E                         | Playwright บน Google Chrome (กล้องและไมค์จำลอง) และ WebKit                                                                                                                          | 1.65.2                                                                     | ทดสอบการใช้งานจริงของผู้ใช้หลายคนพร้อมกัน รวม WebRTC และ Safari (WebKit)                                  |
| CI/CD                       | GitHub Actions: lint, ตรวจ `wrangler types`, typecheck, test, งบขนาด bundle, e2e (8 shard), deploy `main` (`wrangler deploy --tag <commit>`), smoke test, preview ต่อ pull request | —                                                                          | merge แล้ว deploy อัตโนมัติ ดู [ADR 0017](../adr/0017-contribution-flow-and-continuous-deployment.md)   |
| Supply chain                | Dependabot, dependency-review, OpenSSF Scorecard, build provenance attestation                                                                                                    | —                                                                          | ตรวจ dependency ใหม่ และพิสูจน์ที่มาของ web app ที่ deploy                                                 |
| Observability               | Workers Logs (`observability.enabled`), log เป็น JSON, upload source map, `version_metadata`                                                                                       | —                                                                          | ดู error ได้ใน dashboard และรู้ว่าเวอร์ชันใดกำลังตอบ (`/api/health`)                                       |

Worker เรียกฟังก์ชัน Rust ที่คอมไพล์เป็น Wasm แบบ synchronous โดย TypeScript ยังคงตรวจสิทธิ์ จัดการ WebSocket และบันทึกข้อมูลใน Durable Objects ดู [ADR 0034](../adr/0034-rust-wasm.md) และ [วิธีทดสอบ](../testing.md)

`pnpm-workspace.yaml` บังคับใช้ `ws` เวอร์ชัน 8.23.0 ขึ้นไป (override) เพราะ miniflare ล็อกเวอร์ชันเก่าที่มีช่องโหว่ `ws` ใช้เฉพาะในเครื่องมือพัฒนา ไม่อยู่ใน Worker ที่ deploy

## โครงสร้างโค้ด

```text
apps/web               web client: Vite + Preact (ดู apps/web/README.md)
  src/lib              api, store (signals), house (WebSocket บ้าน), table (WebSocket โต๊ะ), rtc, media, push, music, loans
  src/world            engine ของแผนที่: เดิน ชน กล้อง ระยะได้ยิน ที่นั่ง ท่าทาง ประตูอัตโนมัติ ผังห้อง
  src/art              catalog ของภาพ LimeZu, ส่วนที่วาดด้วยโค้ด, เสียงเอฟเฟกต์
  src/ui               หน้าจอ: โปรไฟล์ หน้าแรก บ้าน แชท คอล ห้องประชุม โต๊ะ บอร์ด นัดวง ลีก ยืมชิป ไฟล์ เพลง แต่งบ้าน สร้างห้อง
  src/games            หน้าจอของแต่ละเกม และ kit กลาง
  test/                unit test (Vitest)
  e2e/                 Playwright
apps/worker            Cloudflare Worker (ดู apps/worker/README.md)
  rust/src/            ฟังก์ชัน Rust ที่คอมไพล์เป็น Wasm
  src/wasm.ts          โหลดโมดูลและจัดการหน่วยความจำชั่วคราว
  src/index.ts         Hono routes, middleware ความปลอดภัย, เครื่องมือผู้ดูแลระบบ
  src/auth.ts          คุกกี้ session, ลิงก์ชวน, HMAC
  src/oauth.ts         เข้าสู่ระบบด้วยผู้ให้บริการหกราย (OIDC หรือ OAuth 2.0)
  src/space-do.ts      บ้าน
  src/table-do.ts      โฮสต์ของโต๊ะเกมทุกเกม
  src/dummy-do.ts      namespace เดิมของโต๊ะดัมมี่
  src/bank-do.ts       ชิป ledger ลีก และยืมชิป
  src/file-do.ts       ไฟล์ที่แชร์
  src/account-do.ts    บัญชีที่ผูก และรหัสผูกกลุ่ม LINE
  src/directory-do.ts  รายชื่อบ้าน และโควตาค้นเพลง
  src/push.ts          Web Push
  src/line.ts          LINE Messaging API
  src/ice.ts           STUN และ TURN
  src/youtube.ts       ชื่อเพลงและค้นเพลง
  scripts/admin.mjs    CLI ของผู้ดูแลระบบ (pnpm admin)
packages/protocol      schema ของข้อความ (Valibot), binary movement, กติกาที่ใช้ร่วมกัน
packages/game-sdk      สัญญาของโมดูลเกม, ข้อความกลางของโต๊ะ, ไพ่, RNG, SHA-256, commit–reveal, ชุดตรวจสัญญา
packages/game-*        เกมละแพ็กเกจ: pokdeng, dummy, xo, hos, chess, makruk, spy (ดู docs/games)
packages/games         registry ของเกม และวาดทายคำ
packages/meeting       ห้องประชุม (pure)
scripts/               art.mjs, smoke.mjs, vapid.mjs, strip-traces.mjs, github-setup.sh
```

## ตัวเลขที่บังคับใน CI

ตัวเลขเหล่านี้อาจเปลี่ยน ให้ถือค่าในไฟล์ที่อ้างถึงเป็นหลัก

- **ขนาดเว็บ** [เทสต์ PWA](../../apps/web/scripts/pwa.test.mjs) ตรวจ JS และ CSS หลัง gzip หน้าแรกไม่เกิน 180 KiB และส่วนผู้เล่นทั้งหมดรวมกันไม่เกิน 550 KiB แยกงบพื้นที่ทีม 48 KiB และหน้าผู้ดูแลระบบ 32 KiB โหลดเมื่อเปิดเท่านั้น ไม่เก็บสองส่วนนี้ล่วงหน้า โดยนับพื้นที่ทีมส่วนหลักรวมในงบผู้เล่นด้วย เฉพาะส่วนจัดการ 4 ชุดที่โหลดเมื่อเปิดเมนูมีงบเพิ่มรวมไม่เกิน 18 KiB
- **Coverage ขั้นต่ำ**: กำหนดใน `vitest.config.ts` ของแต่ละแพ็กเกจ (`apps/web/vite.config.ts` สำหรับ web client)
  - แพ็กเกจเกม, `packages/games`, `packages/meeting` และ `packages/protocol`: lines 90, functions 90, statements 90, branches 85
  - `apps/worker`: lines 96, functions 95, statements 92, branches 85
  - `apps/web`: lines 23, statements 24, branches 16, functions 18 (หน้าจอและ canvas engine ทดสอบด้วย e2e แทน)
