# แผนการพัฒนา ตั้งวง (TangWong)

> อัปเดต 2026-12-03 (สร้างบ้านเอง เกมใหม่ แชทแบบ Slack เพลงในบ้าน หน้าต่างลอย ปิดบอทรายวง) · ต้นแบบ UI v3: `docs/design/mockups/tangwong-ui.html` (https://claude.ai/artifact/HoovQM6mx8G7QmvkH2QTV2)
> ต้นแบบ v3 ใช้เป็นสเปกหน้าตาและพฤติกรรม ส่วนระบบจริงอยู่ใน monorepo นี้และรันบน Cloudflare free tier

## สถาปัตยกรรม (ดูรายละเอียดใน `docs/design/architecture.md`)

```
apps/web           Vite + Preact PWA: หน้าแรก, บ้าน, โต๊ะ, แชท, คอล, บอร์ด, นัดวง, ลีก (ติดตั้งใน Chrome ได้)
apps/worker        Cloudflare Worker: Hono API + Durable Objects
                     SpaceDO  บ้าน: presence, เดิน (binary 6 byte), แชท + ประวัติ, zone, ห้องกระซิบ, ปาของ, เคาะประตู, ห้องประชุม,
                              ที่ดินและห้องที่สร้างเอง, เจ้าของห้อง, โต๊ะทำงาน, ของแต่งบ้าน, คิวเพลง
                     TableDO  table host ทุกเกม: เลือกโมดูลจาก id วง, ตรวจข้อความ, view รายคน, alarm เวลาและบอท, escrow ชิป, log ตาย้อนหลัง
                     BankDO   ก๊วน: ledger แบบ double-entry, idempotent, buy-in/escrow/cash-out, โอน, ยืม/คืน, เงินเดือน
                     DummyDO  host เดียวกัน (วงดัมมี่อยู่ namespace เดิม)
                     FileDO   ไฟล์ที่แชร์ในบ้าน (SQLite ชิ้นละ 1 MB, โควตา, เก็บ 30 วัน)
                     AccountDO login Google/LINE (เก็บเป็น HMAC), รหัสผูกกลุ่ม LINE
                     DirectoryDO รายชื่อบ้านทั้งหมด (เครื่องมือผู้ดูแล) และโควตาค้นเพลง YouTube
packages/game-sdk  สัญญาโมดูลเกม (GameModule), ข้อความกลางของโต๊ะ, ไพ่, RNG, commit–reveal, ชุดตรวจสัญญา
packages/game-*    เกมละแพ็กเกจ: pokdeng, dummy, xo (เกมตัวอย่าง), hos, chess, spy · กติกา pure function + บอท
packages/games     ทะเบียนเกม + re-export ทุกเกม + วาดทายคำ
packages/meeting   ห้องประชุม: Daily standup, อัปเดตแบบเขียน, วาระ, งานที่ต้องทำ, ยกมือ (pure reducer)
packages/protocol  Valibot schema ของทุกข้อความ (มี v ทุกข้อความ) + การเข้ารหัสการเดินแบบ binary
```

## Milestones

| M                      | ขอบเขต                                                                                                                                                                                                                                                                             | สถานะ                                                      |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| **M0 Foundation**      | monorepo, TS strict, Biome, Vitest, wrangler, CI (lint, typecheck, test, bundle budget, e2e), PWA · กระบวนการ open source: PR + review บังคับ, deploy อัตโนมัติ + smoke test, preview ต่อ PR (ADR 0017) · merge queue, dependency review, attestations, Scorecard, Codespaces (ADR 0018) | ✅ เสร็จ                                                    |
| **M1 Pixel world**     | บ้านจริง: guest login + login Google/LINE (ไม่บังคับ), สร้างบ้าน, ลิงก์ชวนหมดอายุได้, role owner/mod/member, เดิน/เห็นกัน, แชท, ห้องกระซิบ + เคาะประตู, ปาของ, อีโมต, แจ้งเตือน                                                                                                                        | ✅ เสร็จ                                                    |
| **M2 Voice/Video**     | WebRTC P2P mesh: เสียงตามระยะ, กล้องเหนือหัว, แชร์จอ, คอลทั้งบ้าน, push-to-talk, เลือกอุปกรณ์, ตัดเสียงรบกวน, TURN (ใส่ key), จำกัด 8 สายต่อคน                                                                                                                                                     | ✅ เสร็จสำหรับก๊วน ≤ 8 คนต่อคอล · เหลือ Realtime SFU สำหรับวงใหญ่ |
| **M3 Table + ป๊อกเด้ง**  | TableDO, คนจริง + บอท 3 ระดับ, สับ + commit–reveal + ตัด/เคาะ/สับใหม่, บีบไพ่, timer, คนดู + ส่องไพ่, โค้ช, ตรวจความยุติธรรม, replay, การ์ดไฮไลต์                                                                                                                                                  | ✅ เสร็จ                                                    |
| **M4 Chip economy**    | ledger, escrow, เงินเดือนรายวัน, โอนชิป, ประวัติ, ยืม/คืนชิประหว่างเพื่อน (ADR 0020)                                                                                                                                                                                                           | ✅ เสร็จ                                                    |
| **M5 ดัมมี่**             | ค้นกติกา 11 แหล่ง → `docs/design/games/dummy.md` → engine + house rules + บอท 3 ระดับ + UI + E2E                                                                                                                                                                                       | ✅ เสร็จ (แต้มแมตช์ ไม่ใช้ชิป)                                   |
| **M6 Social fun**      | บอร์ดโน้ต, ไวท์บอร์ด, วาดทายคำ, แชร์ไฟล์ (เก็บใน DO ไม่ต้องใช้ R2), ลีก/เหรียญ/ฉายา, สรุปคืนนี้, วิทยุ 8 บิต, เตือนให้พัก                                                                                                                                                                                | ✅ เสร็จ                                                    |
| **M7 Community**       | นัดวง + RSVP + แชร์ลง LINE + บอทโพสต์นัดและเตือนก่อน 30 นาทีในกลุ่ม LINE (ใส่ key) · ตั้งค่าวงโดยเจ้าของบ้าน (จำนวนวง เดิมพัน กติกา) · Web Push แจ้งเตือนนัดวง ข้อความ และเรื่องยืมชิป (ADR 0019)                                                                                                            | ✅ เสร็จ · เหลือ ธีมบ้าน                                       |
| **M9 ห้องประชุม**        | โต๊ะประชุม 8 ที่ (zone ส่วนตัว), 2 โหมด (ประชุมออนไลน์ / นั่งในห้องบนแผนที่), คุยพร้อมกัน + กล้อง + แชร์จอ, แชทกลางของห้อง, ไวท์บอร์ดห้องประชุม, Daily standup จับเวลา + อัปเดตแบบเขียน + สรุป, วาระ + งานที่ต้องทำ, ยกมือ, เวลา Daily ประจำ, นัดประเภทประชุม, ล็อกห้องประชุม + เคาะประตู (ADR 0016)                    | ✅ เสร็จ · เหลือ หลายห้อง, ส่งสรุปเข้า LINE                      |
| **M10 สร้างบ้านเอง**     | สร้างห้อง (ที่ดิน ห้อง ทางเดิน ประตูอัตโนมัติ ห้องสำเร็จรูป ผังออฟฟิศ, `docs/ROOM_BUILDER_PLAN.md`), เจ้าของห้อง + ล็อก + เคาะประตู, โต๊ะทำงาน, ของแต่งบ้าน 1,478 ชิ้น, ชุดโต๊ะเกมวางในบ้าน, ท่าทางตัวละคร · เกมใหม่: หมากฮอส หมากรุกสากล หาสายลับ หมากรุกไทย · แชทแบบ Slack · เพลงในบ้านจาก YouTube · หน้าต่างลอยตอนคุย | ✅ เสร็จ                                                    |
| **M8 Polish & launch** | perf budget (มีใน CI), a11y (Biome a11y rules), security headers + CSP, rate limit, หน้า PDPA + ลบข้อมูลตัวเอง, E2E บน Chrome และ WebKit (Safari), MIT license                                                                                                                          | 🟡 เหลือ load test, usage meter, ทดสอบบน iPhone จริง         |

## งานถัดไป (เรียงตามลำดับ)

ใครทำอะไรอยู่และงานที่รอคนช่วย ดูบนบอร์ด [TangWong Roadmap](https://github.com/orgs/biggo-analytics/projects/5)

1. ✅ Deploy แล้ว ที่ https://tangwong.biggo-analytics.dev (2026-11-21) · เหลือเล่นจริงกับก๊วนแล้วเก็บ feedback
   - ✅ กระบวนการร่วมพัฒนา (ADR 0017, `CONTRIBUTING.md`, `docs/MAINTAINING.md`) ใช้จริงแล้ว: merge PR #1 แล้ว deploy อัตโนมัติ + preview ต่อ PR ทำงาน
   - ✅ ฟีเจอร์ฟรีของ GitHub สำหรับ repo สาธารณะ (ADR 0018): merge queue, dependency review, artifact attestations, Scorecard, release notes, Discussions, Codespaces
2. ✅ TURN ใช้งานได้แล้ว (ทดสอบแบบบังคับ relay ผ่าน) · ✅ `PRIVACY_CONTACT` ตั้งแล้ว · ✅ Cloudflare Web Analytics · ✅ ค้นหาเพลงด้วยคำ (`YOUTUBE_API_KEY`) · ✅ Web Push (`pnpm vapid`) · เหลือ Google/LINE login และ LINE bot ไม่บังคับ ดู `docs/DEPLOY.md`
3. ทดสอบเสียงจริงข้ามเน็ตต่างบ้าน (E2E ใช้ไมค์/กล้องจำลองในเครื่องเดียว)
4. **Realtime SFU** เมื่อมีคอลใหญ่กว่า 8 คน (ต้องสร้าง Realtime app ในบัญชี)
5. ✅ ค้นกติกาป๊อกเด้ง 13 แหล่ง (`docs/design/games/pokdeng.md`) แก้ชั้นสเตรทฟลัช เพิ่มเจ้ามือจับ และ house rule เรื่องเรียง A · ✅ หน้าตั้งค่าวงให้เจ้าของบ้านเลือก house rules (ADR 0014)
6. ✅ หน้า PDPA + ลบข้อมูลตัวเอง (ADR 0012)
7. ✅ เครื่องมือผู้ดูแลระบบ (`pnpm admin`) (ลบบ้านที่ไม่มีคนเข้า 90 วันอัตโนมัติ ถูกปิดแล้ว 2026-11-28 ดู ADR 0013)
8. ✅ ระบบเกมแบบโมดูล (ADR 0015, `docs/games`): แต่ละเกมเป็นแพ็กเกจ + หน้าจอ, table host ตัวเดียว, ชุดตรวจสัญญา, เกมตัวอย่างโอเอ็กซ์ · ✅ หมากฮอส หมากรุกสากล หาสายลับ (#15) · ✅ หมากรุกไทยพร้อมนับศักดิ์ (`docs/design/games/makruk.md`) · ถัดไป: เกมที่ทั้งบ้านเล่น (ย้ายวาดทายคำมาใช้สัญญาเดียวกัน)
9. ✅ ตั้งค่าวง: จำนวนวง (ป๊อกเด้ง 4 ดัมมี่ 2) ระดับเดิมพัน และกติการายวง (ADR 0014) · ✅ วางโต๊ะเกมเพิ่มบนแผนที่ (ชุดโต๊ะเกมใน "แต่งบ้าน", #15) · ✅ ปิดการเติมบอทรายวง (#10, ADR 0014) · ✅ ยืม/คืนชิป (#30, ADR 0020) · ✅ Web Push (#31, ADR 0019) · เหลือ ธีมบ้าน
10. ✅ ห้องประชุม (ADR 0016): โต๊ะประชุม คุยพร้อมกัน แชร์จอ ไวท์บอร์ด Daily standup วาระ งาน · ✅ ล็อกห้องประชุม (ADR 0016) · ถัดไป: ห้องประชุมหลายห้อง (ใช้ระบบสร้างห้อง), ส่งสรุป Daily เข้ากลุ่ม LINE, SFU สำหรับประชุมเกิน 8 คน
11. ✅ สร้างบ้านเอง (`docs/ROOM_BUILDER_PLAN.md`, #15): ที่ดิน ห้อง ทางเดิน ประตูอัตโนมัติ ห้องสำเร็จรูป ผังออฟฟิศ เจ้าของห้อง โต๊ะทำงาน ของแต่งบ้าน · ✅ แชทแบบ Slack (#15) · ✅ เพลงในบ้านจาก YouTube (#20) · ✅ หน้าต่างลอยตอนคุย การ์ดเพลง (#25) · ✅ เมนู "จัดการ" และวิธีเล่น 4 แท็บ (#26)

## คำสั่งที่ใช้บ่อย

```
pnpm install
pnpm dev          # Vite (http://localhost:5173) + wrangler dev (8787) พร้อม hot reload
pnpm start        # build แล้วเสิร์ฟแบบ production ที่ http://localhost:8787 (ติดตั้งเป็นแอปได้)
pnpm e2e          # Playwright: 2 คนจริง + WebRTC
pnpm test         # test ทุก package (games coverage ≥ 90%)
pnpm typecheck && pnpm lint
pnpm smoke <url>  # ตรวจเว็บที่ deploy แล้ว (อ่านอย่างเดียว)
pnpm run deploy   # deploy จากเครื่อง (ฉุกเฉิน) ปกติ merge เข้า main แล้ว CI deploy ให้
```

## ข้อจำกัดที่ต้องจำ

- ชิปไม่มีมูลค่าเป็นเงิน ห้ามเติมหรือแลกเป็นเงินจริง
- ใน DO ห้ามมี `setInterval` หรือ tick loop ให้ใช้ alarm อย่างเดียว เพื่อให้ hibernate ได้
- ทุกข้อความจาก client ต้องผ่าน schema และ rate limit (มีแล้วใน TableDO/SpaceDO)
- กติกาในต้นแบบเป็นแบบย่อ ค่าเริ่มต้นใน engine อาจเปลี่ยนหลังทำ Phase 2
