# Deploy ตั้งวง ขึ้น Cloudflare

ใช้ free tier ได้ทั้งหมด (Workers + Durable Objects SQLite + Static Assets)

## ครั้งแรก

```bash
pnpm install
pnpm art                                 # ภาพ pixel art มาจาก repo ส่วนตัว tangwong-art (CONTRIBUTING.md) ไม่มีภาพ = build ล้ม
npx wrangler login                       # เปิดเบราว์เซอร์ให้ login บัญชี Cloudflare ของคุณ
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
cd ../..
pnpm run deploy                          # build เว็บ แล้ว wrangler deploy (`pnpm deploy` เฉย ๆ เป็นคำสั่งอื่นของ pnpm)
```
ได้ URL แบบ `https://tangwong.<subdomain>.workers.dev` เปิดใน Chrome แล้วกด "ติดตั้งเป็นแอป" ได้เลย

## ตัวเลือก

- **โดเมนของตัวเอง**: ตั้ง `routes` ใน `apps/worker/wrangler.jsonc` เป็น `[{ "pattern": "<host>", "custom_domain": true }]` แล้ว deploy Cloudflare จะสร้าง DNS record และใบรับรองให้เอง
  - ตัวที่ใช้จริงของโปรเจกต์นี้คือ `tangwong.biggo-analytics.dev` ถ้าเอาไป deploy เองต้องแก้หรือลบ `routes` ก่อน
  - ที่อยู่ workers.dev ยังใช้ได้ (`workers_dev: true`) แต่คุกกี้แยกกันตามโดเมน ชื่อและบ้านที่สร้างบนที่อยู่หนึ่งจะไม่ตามไปอีกที่อยู่
  - **ถ้า zone มี Rate limiting rule (WAF)** ต้องยกเว้น hostname นี้ เพราะเปิดหน้าเว็บครั้งเดียวก็เกิน 10 คำขอ ไม่งั้นจะได้ 429 (error 1015) แอปมีการจำกัดความถี่ต่อผู้ใช้ของตัวเองอยู่แล้ว
  - `ALLOWED_ORIGINS` ใช้เฉพาะ front-end อื่น ที่อยู่ของ Worker เองผ่านเสมอ
- **TURN (เพื่อนบางคนอยู่หลัง NAT/บริษัทที่ต่อ P2P ไม่ได้)**: สร้าง TURN key ใน Cloudflare dashboard → Realtime → TURN แล้ว
  `npx wrangler secret put TURN_KEY_ID` และ `npx wrangler secret put TURN_KEY_API_TOKEN`
- **ค้นหาเพลงในบ้าน** (ไม่บังคับ ไม่ตั้งก็วางลิงก์ YouTube ได้): Google Cloud Console → เปิด YouTube Data API v3 → Credentials → API key
  - จำกัด key ให้ใช้ได้เฉพาะ YouTube Data API v3 · โควตาฟรี 10,000 หน่วย/วัน ค้นหาครั้งละ 100 หน่วย (ประมาณ 100 ครั้ง/วัน ทั้งระบบ)
  - เว็บนับเองต่อวัน (UTC) ใน DirectoryDO: ค้นหาครั้งละ 101 หน่วย หยุดที่ 9,000 หน่วยทั้งระบบ คนละ 20 ครั้ง และ IP ละ 40 ครั้ง เกินแล้วตอบ `music_quota` (ค่าอยู่ใน `apps/worker/src/directory-do.ts`) · วางลิงก์ไม่ใช้ key จึงไม่นับ
  - `npx wrangler secret put YOUTUBE_API_KEY`
- **Login ด้วย Google** (ไม่บังคับ): Google Cloud Console → APIs & Services → Credentials → OAuth client ID แบบ Web application
  - Authorized redirect URI: `https://<host>/api/auth/google/callback`
  - `npx wrangler secret put GOOGLE_CLIENT_ID` และ `GOOGLE_CLIENT_SECRET`
- **Login ด้วย LINE** (ไม่บังคับ): LINE Developers → สร้าง Provider → channel แบบ LINE Login (เปิด Web app)
  - Callback URL: `https://<host>/api/auth/line/callback` · เปิด OpenID Connect
  - `npx wrangler secret put LINE_LOGIN_CHANNEL_ID` และ `LINE_LOGIN_CHANNEL_SECRET`
- **เตือนนัดเข้ากลุ่ม LINE** (ไม่บังคับ): LINE Developers → channel แบบ Messaging API (ได้ LINE Official Account เป็นบอท)
  - Webhook URL: `https://<host>/api/line/webhook` · เปิด Use webhook · เปิด "Allow bot to join group chats" · ปิดข้อความตอบกลับอัตโนมัติ
  - ออก Channel access token (long-lived) แล้ว `npx wrangler secret put LINE_BOT_CHANNEL_SECRET` และ `LINE_BOT_ACCESS_TOKEN`
  - ใช้งาน: เพิ่มบอทเข้ากลุ่มเพื่อน → ในบ้านเปิด "นัดวง" → "ผูกกลุ่ม LINE" → พิมพ์ `ตั้งวง <รหัส>` ในกลุ่ม
  - แผนฟรีของ LINE OA มีโควตาข้อความต่อเดือน นับตามจำนวนคนในกลุ่ม
- **แจ้งเตือนในเครื่องตอนไม่ได้เปิดบ้าน (Web Push)** (ไม่บังคับ, ADR 0019): ไม่ตั้งก็ปิดอยู่ ปุ่มที่กระดิ่งไม่ขึ้น
  - ตั้งครั้งเดียว: `npx wrangler login` แล้ว `pnpm vapid` สคริปต์สร้างกุญแจ P-256 แล้วส่ง private key เข้า `wrangler secret put VAPID_PRIVATE_KEY` ทาง stdin ไม่แสดงค่าและไม่เขียนลงไฟล์ พิมพ์แค่ public key ออกมาให้ดู
  - ไม่ต้องตั้ง public key ที่ไหน Worker คำนวณจาก secret เอง (`GET /api/houses/<id>/push` ตอบ key เดียวกับที่สคริปต์พิมพ์) จึงไม่มีทางตั้งสองค่าไม่ตรงกัน
  - ถ้ามี secret อยู่แล้ว สคริปต์ไม่ทับ · `pnpm vapid --rotate` เปลี่ยนกุญแจ (ทุกคนต้องเปิดแจ้งเตือนใหม่ เครื่องที่เปิดบ้านไว้จะสมัครใหม่ให้เองตอนเปิดบ้านครั้งถัดไป)
  - Worker อื่น เช่น preview ของ PR: `pnpm vapid --name <ชื่อ worker>` (ไม่ตั้ง preview ก็ไม่มีแจ้งเตือน) · เครื่องตัวเอง: `pnpm vapid --local` เขียนลง `apps/worker/.dev.vars`
  - ส่งผ่านบริการแจ้งเตือนของเบราว์เซอร์ (Google, Mozilla, Apple, Microsoft) ฟรี ไม่ต้องสมัคร · iPhone/iPad ต้องเพิ่มเว็บลงหน้าจอโฮม (iOS 16.4 ขึ้นไป)
- **ช่องทางติดต่อเรื่องข้อมูลส่วนบุคคล** (ควรตั้งก่อนเปิดให้คนนอกก๊วนใช้): `npx wrangler secret put PRIVACY_CONTACT`
  - ใส่อีเมลหรือลิงก์ https:// ค่านี้จะแสดงบนหน้า `/privacy`
  - ตั้งเป็น secret เพื่อไม่ให้อีเมลอยู่ใน repo สาธารณะ
  - ถ้าไม่ตั้ง หน้า `/privacy` จะชี้ไปหน้าโครงการบน GitHub แทน
- **เครื่องมือผู้ดูแลระบบ** (`pnpm admin`): สร้าง token แล้วตั้งเป็น secret ทำครั้งเดียว ค่า token ไม่แสดงออกมา

  ```bash
  openssl rand -base64 48 | tr -d '\n' > ~/.tangwong-admin-token && chmod 600 ~/.tangwong-admin-token
  cd apps/worker && npx wrangler secret put ADMIN_TOKEN < ~/.tangwong-admin-token
  ```

  แล้วใช้ `pnpm admin houses` (รายชื่อบ้าน), `pnpm admin delete <id> --yes`, `pnpm admin forget <บ้าน> <uid> --yes` (คำขอลบข้อมูล)
- **ไม่ลบบ้านที่ไม่มีคนเข้า**: ปิดการลบอัตโนมัติแล้ว (ไม่มี `HOUSE_IDLE_DAYS`) บ้านถูกลบโดยเจ้าของหรือผู้ดูแลระบบเท่านั้น
- **Deploy อัตโนมัติจาก GitHub** (ADR 0017): merge เข้า `main` แล้ว CI deploy เองหลัง lint, typecheck, test, e2e ผ่าน และ smoke test ว่า commit นั้นขึ้นจริง · PR ได้ preview แยกข้อมูล
  - ตั้งครั้งเดียว: `scripts/github-setup.sh`, secret `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` และ `SESSION_SECRET` ของ preview ดูขั้นตอนใน [`docs/MAINTAINING.md`](MAINTAINING.md)

## หลัง deploy ตรวจอะไรบ้าง

1. `pnpm smoke https://<host>` ต้องผ่านทุกข้อ (อ่านอย่างเดียว ไม่สร้างข้อมูล) · `https://<host>/api/health` บอก version ที่เสิร์ฟอยู่ (`version.tag` = commit ถ้า deploy จาก CI) · `https://<host>/api/auth/providers` บอกว่าเปิด login แบบไหนบ้าง
2. เปิดหน้าเว็บ ตั้งชื่อ สร้างบ้าน ส่งลิงก์ชวนให้อีกเครื่อง แล้วลองคุยเสียง
3. Workers Logs ใน dashboard ไม่มี error

## Rollback

`npx wrangler rollback` (กลับไปเวอร์ชันก่อนหน้า) · ข้อมูลใน Durable Objects ไม่ถูกลบ · แล้ว revert PR ที่พังบน GitHub ให้ `main` ตรงกับ production (รายละเอียดใน [`docs/MAINTAINING.md`](MAINTAINING.md#rollback))
