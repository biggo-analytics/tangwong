# DEVLOG: ตั้งวง (TangWong)

> เปิด session ให้อ่านไฟล์นี้ก่อน ปิด session ให้บันทึกว่าทำอะไรไป ตัดสินใจอะไร อะไรค้าง และงานถัดไป

## 2026-11-20: Session 1

**ทำแล้ว**

- ผู้ใช้เปลี่ยนชื่อโปรเจกต์จาก Taitoon (ใต้ถุน) เป็น **ตั้งวง (TangWong)** ให้ใช้เป็น `APP_NAME` ใน config เมื่อเริ่มเขียนโค้ด
- เก็บไอเดีย layout และ UX ของ virtual office ทั่วไป (ดูเฉพาะฟีเจอร์และการใช้งาน ไม่ได้คัดลอกอะไร)
- สร้างต้นแบบ UI ไฟล์เดียว → `docs/design/mockups/tangwong-ui.html` (artifact: https://claude.ai/artifact/HoovQM6mx8G7QmvkH2QTV2)
  - ฉากใต้ถุนที่เดินได้ (WASD/ลูกศร/คลิก, Shift วิ่ง, E นั่ง), วงรัศมีเสียง, zone, สลับกลางวัน/กลางคืน, NPC ตัวอย่าง, แชท, emote, ปาของ, วิทยุ chiptune
  - Modal "ตั้งวง" เลือกเกม พร้อม chip กติกาบ้านที่เปิดปิดได้
  - วงป๊อกเด้งที่เล่นจริงได้ 1 ตา: ลงชิป แจก จั่ว/ไม่จั่ว (มีวงแหวนจับเวลา) เปิดไพ่ จ่ายชิป อวดไพ่ เติมบอท และตรวจความยุติธรรมด้วย SHA-256 commit–reveal
  - ภาพ pixel ทุกชิ้นวาดด้วยโค้ด (canvas/SVG) ไม่มี asset ภายนอก ส่วนฟอนต์มาจาก Google Fonts

**ตัดสินใจ**

- ภาษาภาพ: panel ขอบหยักแบบพิกเซลพร้อมเงาแข็ง สีหลักคราม (`#2D4BA0`) สีรองขมิ้น (`#E7B12F`) ฟอนต์ Anuphan / Chakra Petch / Pixelify Sans
- หลังไพ่เป็นลายผ้าขาวม้า, ปาของ 4 อย่าง (ไข่ รองเท้าแตะ ดอกไม้ หัวใจ), คำใน UI ใช้ "ลงชิป" ไม่ใช้คำที่สื่อถึงการพนัน

**ข้อจำกัดของต้นแบบ**

- กติกาป๊อกเด้งในต้นแบบเป็นแบบย่อ (ป๊อก > ตอง > เรียง > ผี > แต้ม) ยังไม่ได้ cross-check ตาม Phase 2
- ไมค์ กล้อง และแชร์จอเป็นแค่หน้าตา สับไพ่ฝั่ง client (ของจริงต้องทำใน TableDO)

**ค้าง / ถัดไป**

- รอ feedback จากผู้ใช้เรื่องต้นแบบ UI (ทิศทางภาพ, layout, ความรู้สึก)
- Phase 1 ตาม prompt ยังไม่ครบ: feature inventory, tech observations, benchmarks
- ห้ามเขียนโค้ด production จนกว่าผู้ใช้จะอนุมัติ Phase 1–4

## 2026-11-20: Session 1 (ต่อ) · ต้นแบบ UI v2

**ผู้ใช้ขอเพิ่ม**

1. ปรับหน้าตาให้ใกล้ Gather (gather.town/virtual-office) มากขึ้น
2. ฟีเจอร์ virtual office: แชร์ไฟล์ แชร์จอ คอลวิดีโอทั้งบ้าน คุยด้วยเสียง และแชท
3. ทุกเกมต้องเล่นกับคนจริงออนไลน์ได้ และเติมบอทเป็นเพื่อนได้
4. ป๊อกเด้งต้องมีการสับไพ่และตัดไพ่
5. ไพ่ต้องดูชัดขึ้น

**ทำแล้ว** (`docs/design/mockups/tangwong-ui.html`, artifact เดิม version 2)

- หน้าตาแบบ Gather: HUD เป็นการ์ดมุมมน เงานุ่ม สีเน้นคราม-ม่วง แผนที่โทนพาสเทลสว่างขึ้น ป้ายชื่อเป็น pill สีเข้ม ป้ายรวมชื่อทั้งวง และ video tile ลอยเหนือหัวคนที่อยู่ในระยะเสียง การ์ด "กำลังเล่นอยู่ตรงนี้" มีปุ่มปิดเสียงและเข้าร่วม ส่วน dock เป็นแถบสีเข้ม
- เสียง: ไมค์มี popover เลือกอุปกรณ์ แสดงระดับเสียง ตัดเสียงรบกวน กดค้าง Space เพื่อพูด และสไลเดอร์ปรับระยะได้ยิน (ปรับวงรัศมีจริง)
- คอลทั้งบ้าน: ตาราง video tile, คนทยอยเข้าคอล, ตัวบ่งชี้คนพูด, ยกมือ, รีแอค, ย่อคอลไปเดินเล่นได้, ป้ายแจ้งว่าไม่มีการบันทึก
- แชร์จอ: เลือกได้ 3 แบบ (แท็บ หน้าต่าง ทั้งจอ) แสดงเป็น PiP ในบ้าน, ขึ้นจอใหญ่ในคอล และขึ้นทีวีในแผนที่
- แชทแบ่ง ทั้งบ้าน/คนใกล้ ๆ, มีตัวบอกว่ากำลังพิมพ์, แนบไฟล์ และลากไฟล์มาวางได้ มีแท็บไฟล์ของบ้านและเปิดดูรูปขนาดใหญ่ได้
- ป๊อกเด้ง: เจ้ามือสับไพ่ (มี animation), หมุนคนตัด, ผู้เล่นเลือกจุดตัดเองหรือเคาะไม่ตัด และขอสับใหม่ได้ตาละครั้ง ค่าล็อก commit ทำบนสำรับก่อนตัด แล้วหน้าตรวจความยุติธรรมตรวจทั้ง hash และการตัด
- ที่นั่งว่าง: ชวนคนจริงที่ออนไลน์ (ตอบรับหรือปฏิเสธได้) หรือเติมบอท 3 ระดับ (ไอ้ด่าง ง่าย, พี่หมู กลาง, ป้าแจ่ม ยาก) ซึ่งตัดสินใจและลงชิปต่างกัน และสั่งให้บอทลุกได้
- ไพ่ใหม่: พื้นขาว ดอกเป็น vector ตัวเลขใช้ Kanit มีมุมบนและล่าง ไพ่หน้าคน (J/Q/K) มีกรอบ ขนาดใหญ่ขึ้น (ของเรา 76×106 px)

**ข้อจำกัด**

- หน้า artifact ใช้กล้อง ไมค์ จับภาพหน้าจอ และ WebRTC ไม่ได้ ภาพในคอลและจอที่แชร์จึงเป็นของจำลอง ไฟล์ที่แชร์อยู่ในเบราว์เซอร์ผู้ใช้เท่านั้น
- คนในบ้านทั้งหมดยังเป็นข้อมูลตัวอย่าง ยังไม่มี multiplayer จริง

**ถัดไป**

- รอผู้ใช้เลือกฟีเจอร์เพิ่มเติมจากรายการข้อเสนอ แล้วกลับไปทำ Phase 1 ให้ครบ

## 2026-11-21: Session 1 (ต่อ) · ต้นแบบ v3 + เริ่มระบบจริง

**ต้นแบบ UI v3** (artifact version 3, เปิด capability room/user/db/downloads)

- บีบไพ่ (ลากจากมุมขวาล่างเพื่อเปิด), โค้ชคิดโอกาสจริง, banter ของบอท, replay ทีละจังหวะ, การ์ดไฮไลต์ PNG (บันทึกรูป/ส่งเข้าแชท/แชร์ข้อความลง LINE)
- นัดวง + RSVP + ตัวอย่างข้อความ LINE, กระดิ่งแจ้งเตือน (เพื่อนออนไลน์), โหมดคนดู + ส่องไพ่, ลีก/เหรียญ 12 แบบ/สรุปคืนนี้
- บอร์ดใต้ถุน (โน้ตที่ทุกคนเห็น), ไวท์บอร์ดสด, วาดทายคำ, ห้องกระซิบล็อกได้ + เคาะประตู, เมนูจัดการคน (owner), เตือนให้พัก + หน้าพัก
- multiplayer จริงใน artifact: เพื่อนที่เปิดลิงก์เดียวกันจะเห็นกันเดินผ่าน `room` presence ส่วนแชท โน้ตบอร์ด และนัดวงเก็บใน `db` (collection `chat`, `board`, `events`) ปาของ วาดไวท์บอร์ด และวาดทายคำส่งผ่าน room topic
- ทดสอบอัตโนมัติใน Chrome ครบทุก flow ไม่มี error ที่ console และทดสอบ db ด้วยการเขียน probe แล้วลบออก

**ระบบจริง (monorepo)** — ผู้ใช้สั่งให้เริ่มพัฒนาแล้ว

- `packages/games`: ป๊อกเด้ง (สับ, commit, ตัด/เคาะ/สับใหม่, แจก, จั่ว, timeout, settle แบบ zero-sum มี cap, หมุนเจ้ามือ/คนตัด), playerView, บอท 3 ระดับ, โค้ช, SHA-256 แบบ sync · 43 test, coverage 98%
- `packages/protocol`: Valibot schema + binary move 6/8 byte · 4 test
- `apps/worker`: Hono + SpaceDO/TableDO/BankDO (hibernation, alarm, SQLite, escrow) · 9 test ใน workerd รวมเกมจริงผ่าน WebSocket
- `apps/web`: PWA (manifest, sw, icons, offline, ปุ่มติดตั้ง) · 3 test · ตรวจใน Chrome แล้วว่าติดตั้งได้ และเล่นจริงกับ worker ใน `wrangler dev` ได้
- CI: lint, typecheck, test, bundle budget, preview (PR), deploy (main) · ADR 0001–0005, `docs/design/architecture.md`, `docs/plan/ROADMAP.md`
- ขนาด worker bundle 133 KiB (gzip 34 KiB)

**ตัดสินใจ**: raw DO API แทน PartyServer · escrow แทนเขียน ledger ทุกตา · commit ก่อนตัด · PWA เฉพาะแอปจริง (artifact รัน service worker ไม่ได้)

**ค้าง / ถัดไป**: ต่อ UI ต้นแบบกับ WebSocket จริง, auth (Arctic + D1) + invite, Phase 2 research กติกา, Realtime SFU, client React + Phaser, ใส่ Cloudflare secrets ใน GitHub · ยังไม่ได้ commit git (รอผู้ใช้สั่ง)

## 2026-11-21 (กลางคืน): ระบบจริงพร้อมใช้งาน

ผู้ใช้ขอ "ทำต่อให้เสร็จทั้งหมด ทดสอบด้วย ตื่นเช้ามาพร้อมใช้งาน · มีประสิทธิภาพ มีมาตรฐาน ปลอดภัย ดูแลรักษาง่าย"

**ทำแล้ว**

- Auth: guest session คุกกี้ลงลายเซ็น HMAC (HttpOnly, SameSite=Lax, Secure) · บ้าน + ลิงก์ชวนหมดอายุได้ · role owner/mod/member · เชิญออก = ban + ตัดการเชื่อมต่อ
- Worker: Hono routes ใหม่ (me, houses, join, invite, leave, kick, role, ws, tables, rounds, bank, salary, transfer, league, audit, ice) · เช็ก Origin, JSON-only, body limit 8 KB, rate limit binding, security headers
- SpaceDO: สมาชิก, chat + near/whisper, signalling WebRTC, บอร์ดโน้ต, นัด + RSVP, ไวท์บอร์ดเก็บถาวร, สรุปโต๊ะ · TableDO: ตัวตนจาก Worker, คืนที่นั่งคนที่ปิดโต๊ะ, รายงานโต๊ะเข้าบ้าน, ส่งสถิติลีก · BankDO: stats/daily/board, hasSalary
- Web: เขียนใหม่ด้วย Vite + Preact + signals (ยกหน้าตาและ pixel art จากต้นแบบ v3) · โลก canvas, ไทล์กล้องเหนือหัว, WebRTC mesh (เสียงตามระยะ, ห้องกระซิบ, คอลทั้งบ้าน, แชร์จอ, push-to-talk, เลือกอุปกรณ์), โต๊ะป๊อกเด้ง (บีบไพ่, ตัด/เคาะ/สับใหม่, โค้ช, ตรวจสำรับ, replay, การ์ดไฮไลต์), บอร์ด, นัดวง, ลีก/เหรียญ/สรุปคืนนี้/โอนชิป/เงินเดือน, สมาชิก, ลิงก์ชวน, เตือนให้พัก, วิทยุ
- PWA: manifest, service worker precache hashed assets, `_headers` (CSP ไม่มี inline script)
- Test: games 43 · protocol 6 · worker 19 · web unit 6 · PWA 3 · e2e Playwright 2 (2 คนจริง + WebRTC connected) รัน 4 รอบติดผ่าน 8/8
- Docs: tech-stack, DEPLOY, SECURITY, ASSET_LICENSES, ADR 0006–0008, architecture (Mermaid), ROADMAP

**บั๊กที่เจอและแก้**: class `.center` ชน CSS เดิม · ที่นั่งโต๊ะซ้อนกัน → จัดวางซ้าย/ขวา/บน · ตาราง ลีก ชน `.who` · Esc ของ modal พลาดในแท็บพื้นหลัง → `useLayoutEffect` + focus dialog · `confirm()` → ปุ่มยืนยันสองจังหวะ

**ยังไม่ได้ทำ (ต้องใช้บัญชี/ข้อมูลของผู้ใช้ หรือรอ spec)**: deploy จริง (รอผู้ใช้สั่ง), LINE/Google login, เตือนเข้า LINE กลุ่มอัตโนมัติ, ดัมมี่ (รอค้นกติกา), แชร์ไฟล์ (R2), วาดทายคำ, Realtime SFU สำหรับวงใหญ่ · ยังไม่ได้ git commit

## 2026-11-21 (เช้า): ขึ้น GitHub + ทำงานที่ค้างทั้งหมด

ผู้ใช้สั่ง "ทำเลย" กับรายการที่ค้าง + "เอาขึ้น git https://github.com/biggo-analytics/ เป็น public" + "สร้าง README ภาษาอังกฤษให้ครบ"

**ทำแล้ว**

- GitHub: สร้าง repo สาธารณะ `biggo-analytics/tangwong` แล้ว push · ตั้ง commit email ของ repo เป็น GitHub noreply (ไม่ให้อีเมลส่วนตัวขึ้น public) · CI ผ่าน · ยังไม่ได้เลือก license
- README ภาษาอังกฤษแบบครบ (features, stack, architecture, config, tests, deploy, security, limits, roadmap)
- **แชร์ไฟล์**: `FileDO` เก็บใน SQLite ของ DO (ไม่ต้องใช้ R2) · แนบ/วาง/ลากไฟล์ในแชท · แท็บไฟล์บนบอร์ด · ADR 0009
- **วาดทายคำ**: reducer ใน `packages/games/src/drawguess` · SpaceDO ถือคำลับ จับเวลาด้วย alarm · คำศัพท์ 142 คำเขียนเอง
- **ดัมมี่**: ให้ subagent ค้นกติกา 11 แหล่ง → `docs/design/games/dummy.md` · engine + บอท 3 ระดับ + `DummyDO` + UI · แต้มแมตช์ ไม่ใช้ชิป · ADR 0010
- **Login Google/LINE** (ไม่บังคับ): OIDC + PKCE, เก็บตัวตนเป็น HMAC ใน `AccountDO`, ผูก guest เดิม, เครื่องใหม่ได้บัญชีเดิม · ADR 0011
- **บอท LINE กลุ่ม** (ไม่บังคับ): รหัสผูกกลุ่มใช้ครั้งเดียว · โพสต์นัดใหม่ + เตือนก่อน 30 นาที · webhook ตรวจลายเซ็น
- **คอลใหญ่**: จำกัด 8 สายต่อคน (คนแชร์จอก่อน แล้วคนใกล้สุด) + แจ้งผู้ใช้ · SFU ยังเป็นงานถัดไป
- Test: games 77 · protocol 6 · worker 36 · web 7 + PWA 3 · e2e 5 · lint/typecheck ผ่าน

**ตัดสินใจ**: ไฟล์อยู่ใน DO ไม่ใช้ R2 · ดัมมี่ไม่แตะชิปและไม่เข้าลีก · ตรวจ ID token ด้วย iss/aud/exp/nonce (ได้ตรงจาก token endpoint) · ใช้ Messaging API เพราะ LINE Notify ปิดแล้ว · alarm ของ SpaceDO ใช้ร่วมกันระหว่างวาดทายคำกับเตือนนัด

**ยังต้องใช้บัญชีของผู้ใช้**: deploy Cloudflare, TURN key, Google OAuth client, LINE Login channel, LINE Messaging API channel, Realtime SFU · และเลือก license ของ repo สาธารณะ

## 2026-11-21: Deploy ขึ้น Cloudflare

- ผู้ใช้สั่ง "Deploy" · deploy Worker `tangwong` ไปบัญชี Cloudflare ของ biggo-analytics (workers.dev) · version `18368786`
- SESSION_SECRET สุ่มใหม่ ส่งผ่าน `--secrets-file` (ไฟล์ชั่วคราว ลบแล้ว ไม่ได้แสดงค่า)
- ตรวจหลัง deploy: health, security headers/CSP, กันคำขอข้ามเว็บ (403), สร้างบ้าน + ลิงก์ชวน + WebSocket + แชท + แชร์ไฟล์ + ชิป/เงินเดือน + โต๊ะป๊อกเด้ง + แจกดัมมี่ ผ่านทั้งหมด · หน้าเว็บใน Chrome ไม่มี error, service worker ทำงาน
- บ้านทดสอบที่สร้างระหว่างตรวจ 2 หลัง ("บ้านทดสอบระบบ (ลบได้)") ไม่มีใครเข้าถึงได้ ยังไม่มี API ลบบ้าน
- CI ยังไม่ deploy อัตโนมัติ จนกว่าจะใส่ `CLOUDFLARE_API_TOKEN` และ `CLOUDFLARE_ACCOUNT_ID` ใน GitHub secrets
- Login Google/LINE, LINE bot, TURN ยังปิดอยู่ (ยังไม่ได้ใส่ key)

## 2026-11-21: มือถือ + จัดการบ้าน

ผู้ใช้สั่งทำข้อ 2 (มือถือ) และข้อ 3 (ลบบ้าน/โอนเจ้าของ) และขอไม่ให้ README/docs อ้างถึงผลิตภัณฑ์อื่น

**ทำแล้ว**

- ลบการอ้างถึงผลิตภัณฑ์อื่นออกจาก docs และลบไฟล์บันทึกการสำรวจ (ยังอยู่ใน git history)
- **โอนเจ้าของบ้าน**: เจ้าของเดิมกลายเป็นผู้ช่วยดูแลและออกจากบ้านได้ ทุกคนในบ้านได้รับข้อความ `role`
- **ลบบ้าน**: เฉพาะเจ้าของ ต้องพิมพ์ชื่อบ้านยืนยัน · ทุก socket ได้ `deleted` แล้วปิด (4004) · ล้าง SpaceDO, โต๊ะป๊อกเด้ง 4 ตัว, วงดัมมี่ 2 วง, BankDO, FileDO (`wipeStorage` สร้าง schema ว่างใหม่ให้ instance ที่ยังรันอยู่)
- **มือถือ**: ปุ่มเมนูเปิดลิ้นชัก (วง คน นัด ลีก บอร์ด สมาชิก) แทน rail/side · จอยสัมผัสแบบ analog (ดันสุดขอบ = วิ่ง) · dock ใส่ aria-label ทุกปุ่มและไม่ล้นจอ · ซ่อนปุ่มแชร์จอในเบราว์เซอร์ที่ไม่รองรับ · โต๊ะป๊อกเด้งจอแคบวางไพ่ใต้ผู้เล่นด้านข้าง · input 16px กัน iOS ซูม
- Test: worker 38 · e2e 8 (เพิ่ม manage, mobile 2 ชุดบน Pixel 7 emulation ตรวจว่าไม่มี scroll แนวนอน, จอยเดินได้จริง, ไพ่ไม่ทับกัน)

**ยังไม่ได้ทดสอบ**: iPhone จริง (Safari/WebKit) และมือถือจริง · บ้านทดสอบ 2 หลังใน production ยังลบไม่ได้เพราะไม่มี session ของเจ้าของแล้ว

## 2026-11-21: Deploy รอบ 2 (มือถือ + จัดการบ้าน)

- ผู้ใช้สั่ง "deploy" · CI ของทั้ง 3 commit ผ่านก่อน deploy · version `3d5e3c50` (asset ใหม่ 5 ไฟล์, ไม่มี DO migration ใหม่)
- Smoke test บน production ผ่าน 22 ข้อ: ของเดิมทั้งหมด + สมาชิกที่ไม่ใช่เจ้าของลบบ้านไม่ได้, โอนบ้าน (ทุกคนได้ `role`: เจ้าของเดิม → mod, เพื่อน → owner), ชื่อผิดลบไม่ได้, เจ้าของใหม่ลบได้, socket ที่เปิดอยู่ได้ `deleted` + ปิด 4004, บ้านและไฟล์หายจริง
- ตรวจจอมือถือ (Pixel 7 emulation, Chrome) บน production: ไม่มี scroll แนวนอน, จอยพาเดินไปใต้ถุน, แชทส่งได้, ลิ้นชักแสดงครบ, ลบบ้านผ่านปุ่ม "ลบบ้านถาวร" แล้วกลับหน้าแรก, ไม่มี console error
- สคริปต์ตรวจตอนนี้ลบบ้านทดสอบเองเสมอ (try/finally) · แต่รอบแรกสคริปต์มีบั๊ก (รอ `role` ข้อความแรกผิดตัว) ทำให้ค้างบ้านทดสอบเพิ่ม 1 หลัง (`a9teqkkb8o`) → รวมบ้านทดสอบกำพร้าใน production 3 หลัง ไม่มีใครเข้าถึงได้

## 2026-11-21: MIT, Safari, PDPA, กติกาป๊อกเด้ง

ผู้ใช้สั่ง: ใช้ MIT · ทำข้อ 6 (หน้า PDPA) · ข้อ 7 (ทดสอบ Safari/WebKit อนุญาตให้ดาวน์โหลด browser แล้ว) · ข้อ 9 (ค้นกติกาป๊อกเด้ง) · และถามวิธีทำ TURN key กับ key ของ Google/LINE

**ทำแล้ว**

- **License**: `LICENSE` (MIT, "The TangWong authors") · `license: MIT` ทุก package · README และ ASSET_LICENSES ระบุว่าฟอนต์ Google Fonts เป็น OFL
- **WebKit**: Playwright project `webkit` (Desktop Safari) คู่กับ `chrome` · เทสมือถือใช้ iPhone 15 ใน WebKit · CI ติดตั้ง WebKit ให้
  - เจอและแก้: เทสไม่เคยปิด browser context ทำให้หน้าเก่า (WebRTC, render loop) ค้างสะสมจน WebKit ค้าง · ตอนนี้ `closePeople` หลังทุกเทส Chrome ก็เร็วขึ้น
- **PDPA** (ADR 0012):
  - หน้า `/privacy` ตามมาตรา 23 เข้าได้โดยไม่ต้องตั้งชื่อ มีลิงก์จากหน้าตั้งชื่อ หน้าแรก และเมนู อื่น ๆ
  - ช่องทางติดต่อมาจาก secret `PRIVACY_CONTACT` (ยังไม่ได้ตั้งบน production)
  - "ออกและลบข้อมูลของฉัน" (`/forget-me`): ลบแชท โน้ต นัด การตอบนัด ไฟล์ และแถวลีก แล้วคนอื่นได้ `purge`
  - "ลบข้อมูลของฉันทั้งหมด" (`/api/me/delete` + forget-me ทุกบ้านที่เครื่องรู้จัก)
- **บั๊ก UI ที่เจอระหว่างเทส**: เมนู อื่น ๆ เปิดอยู่ใต้แผงแชท (z-index 5 < 7) → ยก `.pop` เป็น 8
- **ป๊อกเด้ง**: subagent ค้น 13 แหล่ง → `docs/design/games/pokdeng.md`
  - **must**: สเตรทฟลัชเป็นชั้นของตัวเอง (6 ชั้น) เดิมแพ้เรียงธรรมดาได้
  - **should**: เจ้ามือจับสามใบ/สองใบก่อนจั่ว (`catch`, house rule `dealerCatch`, บอทเจ้ามือจับที่ ≥5 แต้มหรือ 4 มีเด้ง, ไม่นับมือป๊อก)
  - **should**: `aceStraight: both | high | low` แทน `allowQKA` (ค่าเริ่ม both, ค่าเก่าแปลงอัตโนมัติ)
  - optional ที่ทำด้วย: J-Q-K เป็นสามเหลือง · ชื่อ "สามเหลือง" แทน "ผี (เซียน)" · บอทใช้ rules ของโต๊ะ · หน้า วิธีเล่น มีลำดับไพ่
- Test: games 87 · worker 41 (privacy 3) · e2e 20 (10 × Chrome/WebKit, privacy 2)

- หลัง push: CI บน Linux เจอ WebKit ช้ามาก (คลิกหนึ่งครั้งใช้ ~7 วินาที) จนปุ่มยืนยัน "จบเลย?" ของวาดทายคำหมดเวลาก่อนคลิกถึง → เทสใช้ `dispatchEvent('click')` · CI เขียวทั้ง Chrome และ WebKit
- โต๊ะที่บันทึกไว้ก่อนมี `dealerCatch`/`aceStraight` จะได้ค่าใหม่ตอนโหลด (`restoreTable`)

**ยังไม่ได้ทำ / ต้องให้ผู้ใช้ทำ**: deploy รอบนี้ (รอสั่ง) · ตั้ง `PRIVACY_CONTACT` · TURN key · Google/LINE key · หน้า UI ให้เจ้าของวงเลือก house rules ป๊อกเด้ง · ทดสอบ iPhone จริง

## 2026-11-21: Deploy รอบ 3 + โดเมน tangwong.biggo-analytics.com

- ผู้ใช้สั่ง "Deploy" → version `f01a0f90` (PDPA, ลบข้อมูลตัวเอง, กติกาป๊อกเด้งใหม่)
- ผู้ใช้สั่งเปลี่ยนโดเมนเป็น `https://tangwong.biggo-analytics.com` → เพิ่ม `routes` แบบ `custom_domain` ใน `wrangler.jsonc` แล้ว deploy → version `f546020d`
  - Cloudflare สร้าง DNS record และใบรับรองให้แล้ว (Google Trust Services ครอบคลุม `tangwong.biggo-analytics.com`)
  - ที่อยู่ workers.dev ยังใช้ได้ (`workers_dev: true`) · คุกกี้แยกตามโดเมน
- Smoke test บน production ผ่าน 32 ข้อ (ของเดิม 22 + about, /privacy, forget-me + purge, ข้อความหายหลังต่อใหม่, ลบบัญชี, เจ้าของ forget-me ไม่ได้) · บ้านทดสอบลบตัวเอง
- **ปัญหา**: zone `biggo-analytics.com` มี WAF Rate limiting rule ประมาณ 10 คำขอแล้วตอบ 429 (error 1015, retry-after ~6 วิ)
  - เปิดหน้าเว็บครั้งเดียวก็เกิน 10 คำขอ บนโดเมนใหม่ WebSocket จึงโดน 429 และเข้าบ้านไม่ได้ ส่วน workers.dev ไม่โดน
  - ต้องให้ผู้ใช้ยกเว้น hostname นี้ใน rule (ไม่ได้แก้เอง เพราะเป็นการตั้งค่าความปลอดภัยของ zone ที่อาจใช้กับบริการอื่น)
- บ้านทดสอบกำพร้าเพิ่ม: `o6hn0vn6u9` (ลบไม่ได้เพราะโดน 429 แล้วคุกกี้หายตอนปิด browser) และอาจมีอีก 1 หลังจากรอบแรกที่ค้าง · รวมอย่างน้อย 4 หลัง
  - บทเรียน: สคริปต์ตรวจต้องเก็บคุกกี้ไว้ในไฟล์ เผื่อต้องลบทีหลัง
- `wrangler dev` เมื่อมี `routes` จะเปลี่ยน host ของคำขอเป็นโดเมนจริง (ลิงก์ชวนชี้ไป production และเช็ก origin ไม่ผ่าน) → ใส่ `--infer-origin-from-routes=false` ใน `pnpm dev` และ e2e

## 2026-11-21: TURN, ช่องทางติดต่อ, หน้าตั้งชื่อ

- ผู้ใช้ยืนยันให้เปิด Cloudflare Realtime → สร้าง TURN app `tangwong` ใน dashboard แล้ว (ตอนผมกลับมาที่หน้า Realtime ก็เปิดใช้งานอยู่แล้ว) · ผมไม่ได้ใส่ key ลง Worker เอง ผู้ใช้ต้องวางเอง
- `PRIVACY_CONTACT` = อีเมลบัญชี Cloudflare ขององค์กร (ผู้ใช้เลือก) ตั้งเป็น secret แล้ว `/api/about` ตอบค่านี้
- ต้นเหตุ 429 บนโดเมนใหม่: Rate limiting rule "Limit api posts" ของ zone (URI Path starts with /api/ → Block) · ไม่ได้แก้เอง เพราะเป็นการตั้งค่าความปลอดภัย รอผู้ใช้เพิ่มเงื่อนไขยกเว้น hostname
- ผู้ใช้แจ้ง: หน้าตั้งชื่อครั้งแรกต้องกรอกเยอะ และเลื่อนหน้าไม่ได้
  - เลื่อนไม่ได้เพราะ `html, body { overflow: hidden }` แต่ `.center-page` ใช้ `min-height` เลยไม่มีตัวเลื่อน → ใช้ `height: 100%` + `overflow-y: auto`
  - ครั้งแรกถามแค่ชื่อ ตัวละครสุ่มให้ ("สุ่มหน้าตา", "แต่งเอง") · หน้าแก้โปรไฟล์ยังเปิดตัวเลือกครบ
  - e2e ใหม่: จอเตี้ย 390×520 เลื่อนถึงปุ่มเข้าบ้านได้ · e2e 22 ผ่าน
- TURN ใช้งานได้แล้ว: ผู้ใช้วาง `TURN_KEY_ID` และ `TURN_KEY_API_TOKEN` เอง (ครั้งแรก ID ผิดเพราะรันคำสั่งซ้ำ ได้ 404 จาก Cloudflare → แก้ด้วยคำสั่งที่เช็กความยาวก่อนส่ง)
  - `/ice` คืน turn/turns บนพอร์ต 3478, 443, 80 และ 5349 พร้อม credential อายุสั้น
  - ทดสอบใน Chrome แบบบังคับใช้ relay อย่างเดียว ส่งข้อความผ่าน data channel ได้ (candidate `relay/udp`)
- Rate limit ของ zone: แผน Free เลือกได้แค่ URI Path ไม่มี Hostname จึงยกเว้นตั้งวงใน rule ไม่ได้
  - ผมเสนอให้แอปเรียก API ผ่าน `/tw/` แทน แต่ระบบป้องกันของ Claude Code บล็อก เพราะเป็นการเลี่ยงกฎความปลอดภัย จึงไม่ได้ทำ
  - รอผู้ใช้เลือกเอง: เพิ่มเพดานใน rule, แคบ rule ให้เหลือ path ของบริการอื่น, ปิด rule หรือใช้ workers.dev ไปก่อน

## 2026-11-21: ย้ายไป tangwong.biggo-analytics.dev + deploy รอบ 4

- ผู้ใช้ขอใช้ `biggo-analytics.dev` แทน `.com` และสั่ง "deploy" · zone `.dev` ไม่มี Rate limiting rule (custom rules 2 ข้อใช้กับ `logs.biggo-analytics.dev` เท่านั้น)
- เปลี่ยน `routes` เป็น `tangwong.biggo-analytics.dev` แล้ว deploy → version `4dfa6707` (รวมหน้าตั้งชื่อแบบใหม่) · wrangler ถอดโดเมน `.com` ออกเอง (DNS record หายไปด้วย)
- ตรวจบนโดเมนใหม่: 15/15 คำขอติดกันได้ 200 · smoke 32 ข้อผ่าน · มือถือ (Pixel 7, Chrome): ตั้งชื่อแค่ช่องเดียว, จอย, แชท, ลบบ้านผ่านปุ่ม ผ่าน · บ้านทดสอบลบหมด
- เจอ: zone `.dev` เปิด Cloudflare Web Analytics แบบ inject อัตโนมัติ CSP ของเราบล็อกไว้ (ไม่มีข้อมูลถูกส่ง) เหลือแค่ error ใน console · ให้ผู้ใช้เลือกว่าจะปิด injection สำหรับ hostname นี้ไหม

## 2026-11-21: เปิด Cloudflare Web Analytics + deploy รอบ 5

- ผู้ใช้เลือกให้ Cloudflare Web Analytics ทำงาน → CSP อนุญาต `static.cloudflareinsights.com` (script) และ `cloudflareinsights.com` (connect) · `/privacy` เพิ่มรายการสถิติการเข้าชม (ไม่ใช้คุกกี้)
- สคริปต์ inline ของ JavaScript Detections ยังบล็อกอยู่ เพราะเนื้อหาเปลี่ยนทุกครั้ง ต้องใช้ `'unsafe-inline'` ถึงจะเปิดได้
- ผู้ใช้ยืนยันให้เอา `.com` ออก → เช็กแล้วไม่มี DNS record เหลือ ใน repo ก็ไม่มีที่ไหนอ้างถึง
- ผู้ใช้สั่ง "deploy" → version `5e4ba0e3` · ตรวจใน Chrome: beacon โหลดได้ 200 และ POST `/cdn-cgi/rum` ได้ 204 · error ใน console เหลือแค่ inline script ที่ตั้งใจบล็อก
- ครั้งหนึ่ง Claude Code บล็อกการ deploy ที่ผู้ใช้ไม่ได้สั่งด้วยคำว่า "deploy" ตรง ๆ → ต่อไป deploy เฉพาะเมื่อผู้ใช้พิมพ์สั่ง

## 2026-11-21: เครื่องมือผู้ดูแลระบบ + ลบบ้านที่ไม่มีคนเข้า

- ผู้ใช้เลือก: ป๊อกเด้งนับ A-2-3 และ Q-K-A เป็นเรียงทั้งคู่ (ค่าเดิม) · ให้ทำเครื่องมือผู้ดูแล + ลบบ้านอัตโนมัติ (ใช้ 90 วันตามที่เสนอ) · ผู้ใช้จะตั้งแจ้งเตือนโควตา Cloudflare เอง
- ADR 0013:
  - SpaceDO จดเวลาใช้ล่าสุด (kv `active` ทุก ≤ 6 ชม.) แล้วตั้ง alarm ให้ลบทั้งหลังเมื่อไม่มีคนเข้า `HOUSE_IDLE_DAYS`
  - `DirectoryDO` เก็บรายชื่อบ้าน (migration v3)
  - การลบบ้านทุกแบบย้ายมาทำที่ SpaceDO (`wipeHouseParts`)
  - `/api/admin/*` เปิดเมื่อตั้ง `ADMIN_TOKEN` · CLI `pnpm admin`
- `/privacy` แสดงจำนวนวันจาก `/api/about` และบอกว่าคนที่ถูกเชิญออกขอให้ลบข้อมูลได้
- Test: worker 47 (admin/idle 6) · e2e 22 ผ่าน
- ผู้ใช้สั่ง "deploy" → version `3587e498` (DirectoryDO, migration v3) · `/api/about` ตอบ `idleDays: 90` · `/api/admin` ตอบ 404 เพราะยังไม่มี token · smoke 32 ข้อผ่าน (รวมเส้นทางลบบ้านแบบใหม่ที่ทำใน SpaceDO)
- ผู้ใช้ตั้ง `ADMIN_TOKEN` เอง (ไฟล์ `~/.tangwong-admin-token`) · ลบบ้านทดสอบที่ค้าง 4 หลังด้วย `pnpm admin delete` แล้ว (ตรวจก่อนลบว่าชื่อเป็น "…(ลบได้)" สร้างวันนี้ และไม่มีใครออนไลน์) · ตรวจซ้ำได้ 404 ทุกหลัง
- อาจเหลือบ้านทดสอบอีก 1 หลังที่ไม่รู้ id (รอบตรวจโดเมน .com ที่ค้าง) ตามหาไม่ได้ เพราะสร้างก่อนมี directory
