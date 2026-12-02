# Tech stack · ตั้งวง

> อัปเดต 2026-11-21 · เลือกตามหลัก: รันบน Cloudflare free tier ได้, ใช้ dependency น้อย, มีมาตรฐานรองรับ, ทดสอบอัตโนมัติได้ทุกชั้น

## ภาพรวม

| ชั้น                    | เทคโนโลยี                                                                                                                                            | เวอร์ชัน                                 | ทำไมเลือก                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------- | --------------------------------------------------------------------- |
| ภาษา                  | TypeScript (strict, `noUncheckedIndexedAccess`)                                                                                                     | 5.9.3                                  | ใช้ภาษาเดียวทั้ง server, client และกติกาเกม                                |
| Monorepo              | pnpm workspaces + Turborepo                                                                                                                         | pnpm 10.17 · turbo 2.11                | แชร์โค้ดกติกาเกมกับ protocol ระหว่าง server และ client                     |
| Lint + format         | Biome                                                                                                                                               | 2.6.8                                  | ตัวเดียวทำทั้ง lint และ format เร็ว ตั้งค่าน้อย มีกฎ a11y                       |
| Runtime               | Cloudflare Workers                                                                                                                                  | compat 2026-08-01                      | edge ใกล้ผู้ใช้ไทย, free tier 100k req/วัน                                 |
| HTTP API              | Hono                                                                                                                                                | 4.13                                   | เล็ก เร็ว typed, middleware มาตรฐาน (body limit, cookie)                |
| State + realtime      | Durable Objects (SQLite) + WebSocket Hibernation + alarms                                                                                           | —                                      | สถานะเกมแบบ authoritative ต่อห้อง, hibernate ตอนว่างจึงประหยัด             |
| Validation            | Valibot                                                                                                                                             | 1.5                                    | schema เล็ก tree-shake ได้ ใช้ทั้ง server และ client                       |
| Auth                  | คุกกี้ session ลงลายเซ็น HMAC-SHA256 (Web Crypto) + ลิงก์ชวนแบบลงลายเซ็นมีวันหมดอายุ + login Google/LINE แบบ OIDC + PKCE (ไม่บังคับ)                             | —                                      | ไม่ต้องมีรหัสผ่าน · ใช้ข้ามเครื่องได้เมื่อผูก Google/LINE                          |
| ไฟล์ที่แชร์               | Durable Object SQLite (ชิ้นละ 1 MB)                                                                                                                   | —                                      | ไม่ต้องเปิด R2 ใช้ free tier ได้                                           |
| แจ้งเตือน LINE          | LINE Messaging API (webhook + push)                                                                                                                 | —                                      | LINE Notify ปิดแล้ว · เปิดเมื่อใส่ token                                    |
| เสียง วิดีโอ แชร์จอ       | WebRTC แบบ P2P mesh, signalling ผ่าน SpaceDO, STUN Cloudflare, TURN Cloudflare (ใส่ key แล้วใช้ได้)                                                      | —                                      | ไม่ต้องมี media server สำหรับก๊วนเล็ก ค่าใช้จ่าย 0                             |
| Frontend              | Vite + Preact + @preact/signals                                                                                                                     | vite 8.3 · preact 10.29 · signals 2.11 | bundle เล็ก (JS ~60 KB gzip), React-style components, state แบบ signal |
| โลกพิกเซล              | Canvas 2D วาดด้วยโค้ด (ไม่มีไฟล์รูป)                                                                                                                      | —                                      | ไม่มีปัญหาลิขสิทธิ์ asset, ขนาดเล็ก, ปรับสีตัวละครได้                             |
| เสียงเอฟเฟกต์           | Web Audio สังเคราะห์ในโค้ด                                                                                                                             | —                                      | ไม่มีไฟล์เสียง                                                            |
| PWA                   | Web App Manifest + Service Worker (precache app shell, ไม่ cache API)                                                                                | —                                      | ติดตั้งเป็นแอปใน Chrome ได้, เปิดเร็ว, มีหน้าออฟไลน์                            |
| Unit/integration test | Vitest + fast-check (property) + `@cloudflare/vitest-plugin` (รันใน workerd จริง) + happy-dom                                                         | vitest 4.1                             | ทดสอบ DO, WebSocket, ledger ใน runtime เดียวกับ production              |
| E2E                   | Playwright + Google Chrome (กล้อง/ไมค์จำลอง)                                                                                                          | 1.65                                   | ทดสอบ 2 คนจริง ๆ รวม WebRTC เชื่อมต่อจริง                                  |
| CI/CD                 | GitHub Actions: lint → typecheck → test → bundle budget → e2e → deploy (`wrangler deploy --tag <commit>`) → smoke · preview ต่อ PR (Worker Previews) | —                                      | merge แล้ว deploy อัตโนมัติเมื่อใส่ Cloudflare secrets (ADR 0017)            |
| Observability         | Workers Logs (`observability.enabled`), log เป็น JSON                                                                                                | —                                      | ดู error ได้ใน dashboard โดยไม่ต้องติดตั้งเพิ่ม                                |

## โครงสร้างโค้ด

```
apps/web            Vite + Preact client
  src/art           pixel art, map, icons, sound (วาดด้วยโค้ด)
  src/world         engine: เดิน ชน กล้อง วาดคน ไทล์วิดีโอเหนือหัว ระยะได้ยินเสียง
  src/lib           api, store (signals), house (WebSocket บ้าน), table (WebSocket โต๊ะ), media, rtc (WebRTC mesh)
  src/ui            หน้าจอ: โปรไฟล์, หน้าแรก, บ้าน, แชท, คอล, ห้องประชุม, โต๊ะ, บอร์ด, นัดวง, ลีก, สมาชิก
  e2e/              Playwright
apps/worker         Cloudflare Worker
  src/index.ts      Hono routes + security middleware
  src/auth.ts       session cookie, invite token, HMAC
  src/space-do.ts   บ้าน: สมาชิก, presence, แชท, signalling, บอร์ด, นัด, ไวท์บอร์ด, ห้องประชุม
  src/table-do.ts   โต๊ะ: เกม authoritative, บอท, timer, replay log
  src/bank-do.ts    ชิป: ledger double-entry, เงินเดือน, โอน, สถิติลีก
  src/dummy-do.ts   วงดัมมี่: engine, บอท, timer
  src/file-do.ts    ไฟล์ที่แชร์ในบ้าน
  src/account-do.ts ตัวตน Google/LINE (HMAC), โปรไฟล์ที่ผูกแล้ว, รหัสผูกกลุ่ม LINE
  src/oauth.ts      OIDC + PKCE สำหรับ Google/LINE
  src/line.ts       LINE Messaging API (ตรวจลายเซ็น webhook, push, reply)
  src/ice.ts        STUN/TURN
packages/game-sdk   สัญญาโมดูลเกม, ข้อความกลางของโต๊ะ, ไพ่, RNG, SHA-256, commit–reveal, ชุดตรวจสัญญา
packages/game-*     เกมละแพ็กเกจ (pure): pokdeng, dummy, xo · บอท, โค้ช (ดู docs/games)
packages/games      ทะเบียนเกม + re-export ทุกเกม + วาดทายคำ
packages/meeting    ห้องประชุม: Daily standup, อัปเดต, วาระ, งาน, ยกมือ (pure)
packages/protocol   ข้อความทุกชนิด (Valibot) + binary movement
```

## ตัวเลขปัจจุบัน

- Worker bundle ~262 KiB (gzip ~65 KiB)
- Web app JS ~1,165 KiB (gzip ~328 KiB) + CSS ~191 KiB (gzip ~38 KiB) รวม gzip ~355 KiB (30 พ.ย. 2026 หลังเพิ่มตัวสร้างห้อง ของแต่งบ้าน เกม และแชท) · งบใน CI 400 KiB gzip
- Test: sdk 19 · pokdeng 57 · dummy 32 · xo 12 · games 15 · meeting 19 · protocol 7 · worker 58 · web unit 13 + PWA 3 · e2e (Chrome + WebKit) รวมห้องประชุม
