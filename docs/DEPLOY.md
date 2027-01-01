# การ deploy ตั้งวงขึ้น Cloudflare

> ภาษาไทย · [English](DEPLOY.en.md)

เอกสารนี้อธิบายการ deploy ตั้งวงขึ้นบัญชี Cloudflare ของตนเองเป็นครั้งแรก การเปิดใช้ฟีเจอร์เสริม การ deploy อัตโนมัติจาก GitHub การตรวจหลัง deploy และการย้อนเวอร์ชัน (rollback) ค่าทุกตัวที่ตั้งได้ ทั้ง secret, binding และตัวแปร อธิบายไว้ใน [`configuration.md`](configuration.md)

## ภาพรวม

- [Worker สาธารณะ `tangwong`](../apps/worker/wrangler.jsonc) ตอบ `/api/*` และเส้นทางสำหรับเชื่อมผู้ช่วย AI (`/mcp`, `/oauth/*` และ `/.well-known/*`) พร้อมให้บริการไฟล์เว็บจาก `apps/web/dist` โดย Wrangler ส่งโค้ด TypeScript และ Rust ที่คอมไพล์เป็น WebAssembly ขึ้นระบบใน Worker รุ่นเดียวกัน
- ข้อมูลแอปอยู่ใน Durable Objects แบบ SQLite ส่วน [Worker ส่วนตัว `tangwong-speech`](../apps/speech/wrangler.jsonc) ใช้ Paxa ใน container และเลือกส่งเสียงแต่ละช่วงให้บริการ GPU ส่วนตัวถอดเสียงได้ การเปิดใช้ต้องมี binding `SPEECH` และ tag ของรุ่นแอปใน production ส่วน preview และ staging ไม่ผูกบริการนี้ ดู [ADR 0030](adr/0030-meeting-speech.md)

## ก่อนเริ่ม

- บัญชี Cloudflare ที่เปิดใช้ Containers สำหรับบริการถอดเสียงตามการตั้งค่า production
- เปิด Docker ให้พร้อมสำหรับสร้างและทดสอบอิมเมจของบริการถอดเสียงส่วนตัว
- [rustup](https://rustup.rs/) โดย [`apps/worker/rust/rust-toolchain.toml`](../apps/worker/rust/rust-toolchain.toml) กำหนดรุ่น Rust และ target `wasm32-unknown-unknown`
- Node.js 22.12 ขึ้นไป และ pnpm ตามเวอร์ชันที่ระบุใน `packageManager` ของ [`package.json`](../package.json) (เปิดด้วย `corepack enable`)
- ภาพ pixel art ของเกม

> **สำคัญ:** web client ต้องใช้ภาพจาก repository ส่วนตัว `biggo-analytics/tangwong-art` ตอน build หากไม่มีสิทธิ์อ่าน ให้ใช้ `pnpm art --placeholders` เพื่อพัฒนาในเครื่อง การเผยแพร่ต้องใช้ภาพจริงตาม [`art.md`](art.md)

## Deploy ครั้งแรก

1. ติดตั้ง dependency และดึงภาพ

   ```bash
   pnpm install
   pnpm art
   ```

2. แก้ไฟล์ `apps/worker/wrangler.jsonc`
   - `routes` ชี้ไปที่ `tangwong.biggo-analytics.dev` ซึ่งเป็นโดเมนของโครงการนี้ ให้ลบ `routes` ออก หรือเปลี่ยนเป็นโดเมนของตนเอง (ดูหัวข้อ "โดเมนของตนเอง")
   - ถ้าต้องการชื่อ Worker อื่น ให้แก้ `name`
   - `FEED_ORIGIN` ใน `vars` เป็นที่อยู่ `workers.dev` ของโครงการนี้ ให้เปลี่ยนเป็นของตนเอง `https://<name>.<subdomain>.workers.dev` หรือลบออก ลิงก์ปฏิทินสำหรับโปรแกรมอื่นและปุ่มยกเลิกรับของโปรแกรมอีเมลขึ้นต้นด้วยค่านี้
   - ถ้าไม่ได้เปิดใช้ Containers ให้ลบ `services` แอปจะทำงานโดยไม่มีการถอดเสียงเหมือน preview และข้ามการเตรียม Worker ถอดเสียงในขั้นถัดไปได้

3. login เข้าบัญชี Cloudflare คำสั่งนี้เปิดเบราว์เซอร์ให้ยืนยันตัวตน

   ```bash
   cd apps/worker
   npx wrangler login
   ```

   ก่อน deploy แอปที่ผูก `SPEECH` ให้เตรียม `tangwong-speech` ในบัญชีเดียวกัน หากส่งบริการขึ้นระบบครั้งแรกด้วยตนเอง ให้ใช้โค้ดจาก commit ที่จะเผยแพร่โดยไม่มีการแก้ไขค้างอยู่ รัน[ชุดตรวจบริการถอดเสียง](testing.md#คอนเทนเนอร์ถอดเสียงส่วนตัว) ก่อน แล้วใช้คำสั่งต่อไปนี้จาก `apps/worker`

   ```bash
   node ../speech/build-pcm.mjs
   pnpm exec wrangler deploy --config ../speech/wrangler.jsonc --tag "$(git rev-parse HEAD)"
   ```

   [สคริปต์สร้างโมดูล PCM](../apps/speech/build-pcm.mjs) สร้าง `apps/speech/dist/pcm.wasm` สำหรับ Docker ให้รันก่อนสร้างอิมเมจหรือ deploy บริการถอดเสียงทุกครั้ง ส่วน `pnpm run wasm:build` และ `pnpm run build:release` สร้าง Wasm ของ Worker หลักและเว็บแยกจากตัวแปลงของบริการส่วนตัว ให้คงบริการถอดเสียงไว้เป็นบริการส่วนตัว ปิดเส้นทางสาธารณะและ URL สำหรับ preview

4. build และ deploy (รันที่โฟลเดอร์รากของ repository)

   ```bash
   pnpm run build:release
   pnpm --filter @tangwong/worker exec wrangler deploy
   ```

   ใช้สองคำสั่งนี้เมื่อตั้งเว็บใหม่ที่ยังไม่มี `/build.json` สำหรับการเผยแพร่ครั้งถัดไป ให้ตั้ง [`scripts/updates.mjs`](../scripts/updates.mjs) ให้ชี้ไปที่ workers.dev ของตนเองแล้วใช้ `pnpm run deploy` คำสั่งนี้เตรียมข่าวอัปเดตก่อน deploy โดยไม่ใส่ tag ของ commit หรือส่งบริการถอดเสียงขึ้นระบบ ให้ใช้ CI ที่ระบุ tag ตามขั้นตอนด้านล่างเพื่อเปิดการถอดเสียง

   คำสั่งนี้ใช้ `pnpm run build:release` ร่วมกับ CI และ preview เพื่อรัน `pnpm run wasm:build` แล้วตรวจต้นฉบับภาพตาม `art.lock` และไฟล์ที่ติดตั้ง จากนั้น build และทดสอบ PWA กับไฟล์ชุดที่จะเผยแพร่จริง รันคำสั่ง build นี้แยกได้โดยไม่เผยแพร่ ระบบจะหยุดหากขาด repository ภาพ มีการแก้ไขใน `app/` ไฟล์ไม่ตรง หรือมีภาพจำลอง ใช้ `pnpm art` จากต้นฉบับที่ถูกต้องเพื่อติดตั้งภาพอีกครั้ง ตัวเว็บไม่เผยแพร่ source map ส่วน Worker เก็บ source map ไว้วิเคราะห์ปัญหาเป็นการภายใน

   เมื่อผ่านแล้ว `pnpm run deploy` จึงรัน `wrangler deploy` ต้องพิมพ์ `run` ด้วยเพราะ `pnpm deploy` เป็นคำสั่งอื่นของ pnpm ผลลัพธ์คือ URL ในรูป `https://tangwong.<subdomain>.workers.dev`

5. ตั้ง `SESSION_SECRET` ซึ่งเป็น secret เดียวที่บังคับ

   ```bash
   cd apps/worker
   node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
   ```

   - ค่าต้องยาวอย่างน้อย 32 ตัวอักษร ก่อนตั้งค่านี้ ทุกคำขอใต้ `/api/` จะได้ HTTP 500 พร้อม `server_misconfigured`
   - ห้ามเปลี่ยนค่านี้หลังเปิดให้ใช้งาน เพราะค่านี้ใช้ลงนาม session และลิงก์เชิญ และใช้คำนวณกุญแจที่จับคู่การเข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ เช่น LINE หรือ Google กับบัญชีเดิม ถ้าเปลี่ยน ผู้ใช้ทุกคนจะหลุดจากระบบ ลิงก์เชิญเดิมใช้ไม่ได้ และบัญชีที่ผูกไว้จะหาไม่พบ

6. ตรวจว่า deploy สำเร็จ (รันที่โฟลเดอร์รากของ repository)

   ```bash
   pnpm smoke https://tangwong.<subdomain>.workers.dev
   ```

   เมื่อทุกข้อผ่าน ให้เปิดเว็บใน Chrome แล้วเลือก "ติดตั้งเป็นแอป" ได้

## ฟีเจอร์เสริม

ฟีเจอร์ในหัวข้อนี้ไม่บังคับ ฟีเจอร์ที่ไม่ได้ตั้งค่าจะปิดอยู่ ผลของการไม่ตั้งค่าแต่ละตัวระบุไว้ในหัวข้อย่อยและใน [`configuration.md`](configuration.md) คำสั่ง `npx wrangler` ทุกคำสั่งในหัวข้อนี้ต้องรันในโฟลเดอร์ `apps/worker` คำสั่ง `wrangler secret put` จะถามค่าโดยไม่แสดงบนจอ

`wrangler secret put` สร้างรุ่นใหม่ที่ไม่มี tag ของ commit การถอดเสียงอัตโนมัติจึงปิดไปจนกว่า CI จะ deploy ครั้งถัดไป ถ้าเว็บใช้การถอดเสียงอยู่ ให้ตั้งค่าด้วยสองคำสั่งนี้แทน `<commit>` คือ `version.tag` จาก `/api/health` และ `<version-id>` คือ ID ที่คำสั่งแรกแสดง ค่าเริ่มใช้หลังคำสั่งที่สอง

```bash
npx wrangler versions secret put <NAME> --tag <commit>
npx wrangler versions deploy <version-id>@100%
```

### การถอดเสียงไทยบน GPU และร่างสรุปด้วย Pathumma

ให้อัปเดตเกตเวย์บน VM ก่อน ตามด้วย Worker ถอดเสียงส่วนตัว แล้วรันชุดตรวจ GPU ด้านล่างก่อน deploy Worker หลัก หากต้องย้อนกลับให้เริ่มจาก Worker หลัก

1. ทำตาม[คู่มือบริการ GPU](../apps/asr/README.th.md) เพื่อติดตั้ง Pruksa เชื่อม Pathumma 35B และตั้งค่าเส้นทางผ่าน Tunnel ที่ตรวจสิทธิ์ ปิดการบันทึกคำสั่งและคำตอบของโมเดล ตรวจความพร้อมบน VM และตรวจว่าคำขอที่ไม่ส่งโทเคนไปยังเกตเวย์ได้รับ HTTP 401
2. ตั้ง secret ทั้งสองตัวที่ **`tangwong-speech`** ใส่ที่อยู่ HTTPS ตามด้วย `/internal/tangwong/v1` โดยไม่มีเครื่องหมายทับท้าย แล้วใส่โทเคนเฉพาะของเกตเวย์ ป้อนค่าที่ช่องรับค่าแบบซ่อนหรือส่งผ่าน stdin ที่ป้องกันไว้เท่านั้น รันจาก `apps/worker`

   ```bash
   pnpm exec wrangler secret put ASR_GATEWAY_URL --config ../speech/wrangler.jsonc
   pnpm exec wrangler secret put ASR_GATEWAY_TOKEN --config ../speech/wrangler.jsonc
   ```

3. รันชุดทดสอบ API และวัดผลด้วยเสียงไทยสังเคราะห์ตามคู่มือ [ชุดตรวจปกติของ CI](../apps/worker/probe-speech.mjs) ตรวจ Paxa หากต้องการตรวจครบทั้งสามบริการหลัง deploy Worker ถอดเสียง ให้ใช้บัญชี Wrangler ที่มีสิทธิ์และรันจากโฟลเดอร์รากของ repository

   ```bash
   SPEECH_PROBE_GPU=1 pnpm --filter @tangwong/worker exec node probe-speech.mjs
   ```

   คำสั่งนี้ตรวจ Paxa ตรวจว่าผลถอดเสียงจาก GPU มาถึงโดยตรง และตรวจว่า Pathumma คืนผลแบบ `recap` จากข้อความภาษาไทยสมมติ หากระบบสลับไปใช้ตัวสำรองแทน GPU การตรวจจะไม่ผ่าน ชุดตรวจนี้ไม่ส่งข้อความไป Slack ให้ตั้งค่า[การส่งไป Slack](design/office-brief.md#ตั้งค่าสำหรับผู้ดูแลระบบ) แยกที่ Worker หลัก

ให้คง container ของ Paxa ไว้ เมื่อลบ secret ของเกตเวย์ ระบบจะกลับมาใช้ Paxa ร่างแรกจากคำสำคัญยังใช้ได้ตามเดิม หากขอให้ AI ช่วยร่างตอนที่เกตเวย์ไม่พร้อม ร่างจะเหลือเฉพาะข้อมูลที่บันทึกไว้ การนำผลประชุมขึ้นบอร์ดงาน ([ADR 0051](adr/0051-meeting-to-boards.md)) ต้องใช้เกตเวย์เช่นกัน ถ้าไม่มี บอร์ดจะไม่เปลี่ยนและหน้าเว็บจะแจ้งว่าผู้ช่วยยังไม่พร้อม ชุดตรวจข้างต้นไม่ได้ตรวจส่วนนี้ ดู [ADR 0044](adr/0044-gpu-speech.md) และ [ADR 0046](adr/0046-speaker-recaps.md)

### โดเมนของตนเอง

- ตั้ง `routes` ใน `apps/worker/wrangler.jsonc` เป็น `[{ "pattern": "<host>", "custom_domain": true }]` แล้ว deploy ใหม่ Cloudflare จะสร้าง DNS record และใบรับรองให้เอง ทั้งนี้ zone ของโดเมนต้องอยู่ในบัญชี Cloudflare เดียวกัน
- ที่อยู่ `workers.dev` ยังใช้ได้ เพราะ `workers_dev` เป็น `true` แต่คุกกี้แยกตามที่อยู่ ผู้ใช้ที่เข้าทางที่อยู่หนึ่งจะไม่ถูกจำได้เมื่อเข้าอีกที่อยู่หนึ่ง
- ถ้า zone มีกฎ rate limiting ของ WAF ให้ยกเว้น hostname นี้ เพราะการเปิดหน้าเว็บหนึ่งครั้งส่งคำขอจำนวนมาก และกฎอาจตอบ HTTP 429 ทั้งนี้ Worker จำกัดความถี่ของคำขอที่เขียนข้อมูลต่อผู้ใช้อยู่แล้วผ่าน binding `LIMITER`
- `ALLOWED_ORIGINS` ใช้เฉพาะเมื่อมี front end ที่อยู่คนละ origin กับ Worker เท่านั้น origin ของ Worker เองผ่านเสมอ

### ส่งต่อลิงก์ตั้งวงจาก .com ไป .dev

ตั้งค่าการส่งต่อไว้ใน Cloudflare ที่ zone `biggo-analytics.com` แยกจาก Wrangler เพื่อป้องกันรายการ DNS ซ้ำซ้อน อย่าเพิ่มชื่อโฮสต์ `.com` นี้ใน Custom Domains ของ Worker

- DNS มี A record ชื่อ `tangwong` ชี้ไปที่ `192.0.2.1` และเปิด **Proxied**
- กฎ Single Redirect ชื่อ **TangWong .com to .dev** ใช้เงื่อนไข `(http.host eq "tangwong.biggo-analytics.com")` กำหนดปลายทางแบบ Dynamic เป็น `concat("https://tangwong.biggo-analytics.dev", http.request.uri.path)` ใช้ HTTP 301 และเปิด **Preserve query string**

```bash
curl -sSI 'https://tangwong.biggo-analytics.com/h/abcdefghij?invite=check%2B1'
```

ควรได้ HTTP 301 พร้อม `Location: https://tangwong.biggo-analytics.dev/h/abcdefghij?invite=check%2B1` หากต้องการยกเลิก ให้ลบเฉพาะ A record นี้และปิดกฎข้างต้น โดยคงการตั้งค่า `.dev` ไว้ตามเดิม

### เสียงและวิดีโอผ่านเครือข่ายที่เข้มงวด (TURN)

ถ้าไม่ตั้ง การเชื่อมต่อใช้ STUN ของ Cloudflare อย่างเดียว ผู้ใช้บางคนที่อยู่หลัง NAT หรือเครือข่ายองค์กรอาจต่อเสียงไม่ได้

1. สร้าง TURN key ใน Cloudflare dashboard ที่เมนู Realtime → TURN
2. ตั้ง secret ทั้งสองตัว

   ```bash
   npx wrangler secret put TURN_KEY_ID
   npx wrangler secret put TURN_KEY_API_TOKEN
   ```

### คอลใหญ่ด้วย Realtime SFU

เริ่มจาก[การทดสอบในเครื่อง](testing.md) เมื่อต้องตรวจระบบที่ deploy แล้ว ให้สร้าง [Cloudflare Realtime SFU app](https://developers.cloudflare.com/realtime/sfu/api/) แยกสำหรับทดสอบ เก็บ app ID และ secret ไว้ที่ Worker เท่านั้น ตรวจบัญชี Worker ปลายทางและค่าใช้จ่ายข้อมูลขาออกก่อน รันคำสั่งใน `apps/worker` โดยใช้ config ของ Worker ทดสอบที่แยกไว้

```bash
npx wrangler secret put SFU_APP_ID
npx wrangler secret put SFU_APP_SECRET
```

แยก secret ของ preview และ production ถ้าขาดค่าใดค่าหนึ่งการเชื่อมต่อใหม่จะใช้ mesh คอลทั้งบ้านหรือห้องประชุมที่ได้ยินทั้งห้องตั้งแต่ 9 คนขึ้นไปจึงใช้ SFU ได้ สื่อเข้ารหัสแยกแต่ละขาผ่าน Cloudflare ดู [ADR 0024](adr/0024-realtime-sfu.md) และทดสอบบริการจริงก่อนเปิดใช้ เมื่อต้องการย้อนกลับให้ลบการตั้งค่าทั้งคู่ในสภาพแวดล้อมนั้นแล้วให้ผู้ร่วมคอลเชื่อมต่อใหม่ การตั้งค่า TURN แยกจาก SFU

### ค้นหาเพลงในบ้าน (YouTube)

ถ้าไม่ตั้ง ผู้ใช้ยังวางลิงก์วิดีโอทีละรายการได้ แต่ค้นหาด้วยคำหรือเพิ่มทั้งเพลย์ลิสต์ไม่ได้

1. ใน Google Cloud Console เปิดใช้ YouTube Data API v3 แล้วสร้าง API key ที่ Credentials และจำกัดให้ key ใช้ได้กับ YouTube Data API v3 เท่านั้น
2. ตั้ง secret

   ```bash
   npx wrangler secret put YOUTUBE_API_KEY
   ```

โควตาเริ่มต้นของ Google คือ 10,000 หน่วยต่อวัน การค้นหาหนึ่งครั้งใช้ 101 หน่วย เว็บนับการใช้เองต่อวัน (UTC) ใน `DirectoryDO` และหยุดที่ 9,000 หน่วยทั้งระบบ หรือประมาณ 89 ครั้งต่อวัน แต่ละคนค้นหาได้ 20 ครั้งต่อวัน และแต่ละเครือข่ายได้ 40 ครั้งต่อวัน การอ่านเพลย์ลิสต์หนึ่งครั้งนับ 5 หน่วย แต่ละคนอ่านได้ 60 ครั้งต่อวัน แต่ละเครือข่ายได้ 240 ครั้ง และรวมทั้งเว็บใช้ได้ไม่เกิน 2,000 หน่วย

เมื่อเปิด **เล่นเพลงคล้ายกันต่อเมื่อหมดคิว** บ้านจะค้นหาเองด้วย ไม่เกิน 20 ครั้งต่อวัน และนับรวมในโควตาของคนที่ทำให้คิวหมดด้วย ทุกบ้านรวมกันใช้เรื่องนี้ได้ไม่เกิน 6,000 หน่วย จึงเหลือไว้ให้คนที่ค้นหาเองเสมอ

เมื่อเกินขีดจำกัด การค้นหาและการอ่านเพลย์ลิสต์จะได้ HTTP 429 พร้อม `music_quota` การวางลิงก์วิดีโอรายการเดียวไม่ใช้ key จึงไม่นับโควตา เครือข่ายหมายถึง IPv4 หนึ่งที่อยู่ หรือ /64 ของ IPv6 ค่าทั้งหมดอยู่ใน [`directory-do.ts`](../apps/worker/src/directory-do.ts) และ [`shares.ts`](../apps/worker/src/shares.ts)

### เข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ

ถ้าไม่ตั้งผู้ให้บริการรายใดเลย ผู้ใช้ยังใช้งานแบบ guest ได้ครบ แต่ใช้บัญชีเดียวกันบนหลายเครื่องไม่ได้ การออกแบบอยู่ใน [ADR 0011](adr/0011-optional-sign-in-and-line-bot.md) และ [ADR 0021](adr/0021-more-sign-in-providers.md) หัวข้อย่อยถัดไปอธิบายการตั้งค่าของแต่ละราย

- เปิดกี่รายก็ได้ แต่ละรายเปิดเมื่อตั้ง secret ครบทั้งสองตัว ปุ่มเรียงตามลำดับ LINE, Google, Facebook, Discord, Microsoft, GitHub
- callback URL (บางรายเรียกว่า redirect URI) ของทุกรายอยู่ในรูป `https://<host>/api/auth/<provider>/callback` โดย `<provider>` คือ `line`, `google`, `facebook`, `discord`, `microsoft` หรือ `github` ค่าที่ลงทะเบียนต้องตรงกับที่อยู่ที่ผู้ใช้เปิดทุกตัวอักษร ถ้าเว็บเปิดได้หลายที่อยู่ เช่น โดเมนของตนเองและ `workers.dev` ให้ลงทะเบียนทุกที่อยู่ที่ต้องการให้เข้าสู่ระบบได้
- preview ของ pull request ใช้ secret จาก Preview base config และแต่ละ preview มีที่อยู่ของตัวเอง ถ้าไม่ได้ตั้งไว้ preview จะไม่แสดงปุ่มเข้าสู่ระบบ
- ชื่อเมนูในหน้าจัดการของผู้ให้บริการเปลี่ยนได้ ถ้าไม่พบชื่อที่ระบุ ให้มองหาเมนูที่ทำหน้าที่เดียวกัน

Worker ขอข้อมูลเท่าที่ต้องใช้ ([`apps/worker/src/oauth.ts`](../apps/worker/src/oauth.ts))

| ผู้ให้บริการ  | scope ที่ขอ                            | ข้อมูลที่ได้                                                               |
| --------- | ------------------------------------ | --------------------------------------------------------------------- |
| LINE      | `openid profile`                     | รหัสผู้ใช้และชื่อที่แสดง                                                      |
| Google    | `openid profile email`               | รหัสผู้ใช้ ชื่อที่แสดง และอีเมล ซึ่งแสดงให้เจ้าของบัญชีเห็นเท่านั้น และเสนอให้ใช้รับแจ้งเตือน |
| Facebook  | `public_profile`                     | รหัสผู้ใช้และชื่อที่แสดง                                                      |
| Discord   | `identify`                           | รหัสผู้ใช้และชื่อที่แสดง                                                      |
| Microsoft | `openid profile`                     | รหัสผู้ใช้และชื่อที่แสดง                                                      |
| GitHub    | ไม่ขอ scope (ข้อมูลสาธารณะ อ่านอย่างเดียว) | รหัสผู้ใช้และชื่อที่แสดง หรือชื่อผู้ใช้ถ้าไม่ได้ตั้งชื่อที่แสดง                              |

Facebook, Discord และ GitHub ให้ access token แทน ID token Worker ใช้ token นั้นอ่านรหัสผู้ใช้และชื่อครั้งเดียวแล้วทิ้ง ไม่เก็บไว้

### เข้าสู่ระบบด้วย Google

1. ใน Google Cloud Console ที่ APIs & Services → Credentials สร้าง OAuth client ID ชนิด Web application
2. ตั้ง Authorized redirect URI เป็น `https://<host>/api/auth/google/callback`
3. ตั้ง secret

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```

client เดียวกันนี้ใช้กับ Google Calendar ด้วย โดยใช้ redirect URI เดิม การเข้าสู่ระบบไม่ขอ scope ต่อไปนี้ ระบบขอแยกทีละอย่างเมื่อผู้ใช้เลือกใช้ฟีเจอร์นั้น

| scope                   | ใช้ทำอะไร                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------- |
| `calendar.events.owned` | **เพิ่มลง Google Calendar** เพิ่มการจองห้องหนึ่งรายการลงปฏิทินหลักของผู้ใช้                                |
| `calendar.freebusy`     | อ่านช่วงที่ผู้ใช้ไม่ว่างหนึ่งครั้ง เพื่อหาเวลาที่ตรงกันในพื้นที่ทีม ([ขั้นตอน](team-hub.md#นัดหมายจาก-google-calendar)) |

หากใช้สองอย่างนี้ ให้เปิด Google Calendar API ในโครงการเดียวกัน และเพิ่มทั้งสอง scope ในหน้าขอความยินยอม (consent screen) Worker ไม่เก็บโทเคนไว้

### เข้าสู่ระบบด้วย LINE

1. ใน LINE Developers Console สร้าง Provider แล้วสร้าง channel ชนิด LINE Login (เลือก Web app)
2. ตั้ง Callback URL เป็น `https://<host>/api/auth/line/callback` และเปิด OpenID Connect
3. ตั้ง secret

   ```bash
   npx wrangler secret put LINE_LOGIN_CHANNEL_ID
   npx wrangler secret put LINE_LOGIN_CHANNEL_SECRET
   ```

### เข้าสู่ระบบด้วย Facebook

1. ที่ Meta for Developers (`developers.facebook.com`) สร้างแอปใหม่ และเลือก use case ของ Facebook Login (ขณะเขียนชื่อว่า "Authenticate and request data from users with Facebook Login")
2. ในการตั้งค่าของ Facebook Login ใส่ `https://<host>/api/auth/facebook/callback` ในรายการ Valid OAuth Redirect URIs
3. ไม่ต้องเพิ่ม permission ใด Worker ขอเฉพาะ `public_profile` ซึ่งไม่ต้องผ่าน App Review
4. ในการตั้งค่าพื้นฐานของแอป (App settings → Basic) ใส่ Privacy Policy URL เป็น `https://<host>/privacy` และใส่ URL วิธีลบข้อมูลของผู้ใช้ (Data deletion instructions URL) เป็น `https://<host>/privacy` เช่นกัน เพราะหน้านี้อธิบายวิธีลบข้อมูลไว้แล้ว จากนั้นคัดลอก App ID และ App Secret
5. เปลี่ยนแอปเป็นโหมด Live ระหว่างที่อยู่ในโหมด Development เข้าสู่ระบบได้เฉพาะผู้ที่มีบทบาทในแอป
6. ตั้ง secret

   ```bash
   npx wrangler secret put FACEBOOK_APP_ID
   npx wrangler secret put FACEBOOK_APP_SECRET
   ```

Worker ส่ง `appsecret_proof` ทุกครั้งที่เรียก Graph API ถ้าการตั้งค่าขั้นสูงของแอปมีตัวเลือกให้บังคับใช้ app secret (Require App Secret) เปิดได้

### เข้าสู่ระบบด้วย Discord

1. ที่ Discord Developer Portal (`discord.com/developers/applications`) สร้าง application ใหม่
2. ในหน้า OAuth2 ของ application เพิ่ม redirect เป็น `https://<host>/api/auth/discord/callback` แล้วบันทึก
3. คัดลอก Client ID และสร้าง Client Secret ใหม่ในหน้าเดียวกัน (ค่า secret แสดงครั้งเดียว)
4. ตั้ง secret

   ```bash
   npx wrangler secret put DISCORD_CLIENT_ID
   npx wrangler secret put DISCORD_CLIENT_SECRET
   ```

Worker ขอเฉพาะ scope `identify` ไม่ต้องสร้างบอท และไม่ต้องเพิ่ม application เข้าเซิร์ฟเวอร์ใด

### เข้าสู่ระบบด้วย Microsoft

1. ที่ Microsoft Entra admin center (`entra.microsoft.com`) หรือ Azure portal เปิด App registrations แล้วสร้าง registration ใหม่
2. ที่ Supported account types เลือก "Accounts in any organizational directory and personal Microsoft accounts" เพราะ Worker ใช้ endpoint `common` ซึ่งรับทั้งบัญชีส่วนตัวและบัญชีของที่ทำงานหรือสถานศึกษา
3. ที่ Redirect URI เลือกแพลตฟอร์ม Web (ไม่ใช่ Single-page application) แล้วใส่ `https://<host>/api/auth/microsoft/callback`
4. คัดลอก Application (client) ID จากหน้า Overview
5. ที่ Certificates & secrets สร้าง client secret ใหม่ แล้วคัดลอกช่อง Value (ไม่ใช่ Secret ID) ทันที เพราะแสดงครั้งเดียว
6. ตั้ง secret

   ```bash
   npx wrangler secret put MICROSOFT_CLIENT_ID
   npx wrangler secret put MICROSOFT_CLIENT_SECRET
   ```

- client secret ของ Microsoft มีวันหมดอายุ ตั้งได้นานสุด 24 เดือน เมื่อหมดอายุ การเข้าสู่ระบบด้วย Microsoft จะล้มเหลว และ Workers Logs จะมี `sign-in failed` กับ `token_failed` ให้ตั้งเตือนไว้ แล้วสร้าง secret ใหม่และรัน `npx wrangler secret put MICROSOFT_CLIENT_SECRET` ก่อนวันหมดอายุ
- Worker ขอเฉพาะ `openid profile` ซึ่งปกติผู้ใช้ยินยอมเองได้ แต่บางองค์กรตั้งให้ผู้ดูแลต้องอนุมัติแอปภายนอกก่อน ผู้ใช้จากองค์กรนั้นต้องขอให้ผู้ดูแลขององค์กรอนุมัติ

### เข้าสู่ระบบด้วย GitHub

1. ที่ GitHub เปิด Settings → Developer settings → OAuth Apps แล้วสร้าง OAuth app ใหม่ (ถ้าต้องการให้ organization เป็นเจ้าของ ใช้ Settings ของ organization)
2. ตั้ง Homepage URL เป็น `https://<host>` และ Authorization callback URL เป็น `https://<host>/api/auth/github/callback`
3. คัดลอก Client ID แล้วสร้าง client secret ใหม่ (ค่า secret แสดงครั้งเดียว)
4. ตั้ง secret

   ```bash
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```

- Worker ไม่ขอ scope จึงได้เฉพาะข้อมูลสาธารณะของโปรไฟล์แบบอ่านอย่างเดียว
- OAuth app หนึ่งตัวมี callback URL ได้ค่าเดียว จึงเข้าด้วย GitHub ได้เฉพาะที่อยู่ที่ลงทะเบียนไว้ ถ้าต้องการให้ preview หรือที่อยู่อื่นเข้าด้วย GitHub ได้ด้วย ต้องสร้าง OAuth app แยกสำหรับที่อยู่นั้น และตั้ง secret ของ Worker หรือ preview นั้นเป็นค่าของแอปนั้น

### เตือนนัดในกลุ่ม LINE

1. ใน LINE Developers Console สร้าง channel ชนิด Messaging API ซึ่งจะได้ LINE Official Account เป็นบอท
2. ตั้ง Webhook URL เป็น `https://<host>/api/line/webhook` เปิด Use webhook เปิด "Allow bot to join group chats" และปิดข้อความตอบกลับอัตโนมัติ
3. ออก Channel access token (long-lived) แล้วตั้ง secret

   ```bash
   npx wrangler secret put LINE_BOT_CHANNEL_SECRET
   npx wrangler secret put LINE_BOT_ACCESS_TOKEN
   ```

วิธีใช้: เพิ่มบอทเข้ากลุ่ม LINE ของเพื่อน ในบ้านเปิด "นัดวง" แล้วเลือก "ผูกกลุ่ม LINE" จากนั้นพิมพ์ `ตั้งวง <รหัส>` ในกลุ่ม บอทจะแจ้งเมื่อมีนัดใหม่ และเตือนก่อนเริ่ม 30 นาที แผนของ LINE Official Account จำกัดจำนวนข้อความต่อเดือน ควรตรวจเงื่อนไขล่าสุดของ LINE

### การแจ้งเตือนบนอุปกรณ์ (Web Push)

ถ้าไม่ตั้ง Web Push จะปิดอยู่ และหน้าเว็บจะไม่แสดงปุ่มเปิดการแจ้งเตือน การออกแบบอยู่ใน [ADR 0019](adr/0019-web-push.md)

```bash
pnpm vapid     # รันที่โฟลเดอร์รากของ repository
```

- `pnpm vapid` ([`scripts/vapid.mjs`](../scripts/vapid.mjs)) สร้างกุญแจ P-256 แล้วส่ง private key เข้า `wrangler secret put VAPID_PRIVATE_KEY` ทาง stdin โดยไม่แสดงค่าและไม่เขียนลงไฟล์ จากนั้นพิมพ์เฉพาะ public key
- ต้อง login ด้วย `npx wrangler login` และ deploy Worker ก่อน เพราะสคริปต์อ่านรายชื่อ secret ของ Worker ก่อนตั้งค่า
- ไม่ต้องตั้ง public key ที่ใด Worker คำนวณจาก secret เอง (`GET /api/houses/<id>/push` ตอบ key เดียวกับที่สคริปต์พิมพ์)
- ถ้า Worker มี secret นี้อยู่แล้ว สคริปต์จะไม่เขียนทับ `pnpm vapid --rotate` เปลี่ยนกุญแจ ผลคือการสมัครรับแจ้งเตือนเดิมทั้งหมดใช้ไม่ได้ และผู้ใช้ต้องเปิดแจ้งเตือนใหม่
- ตัวเลือกอื่นส่งต่อให้ wrangler ตามเดิม เช่น `pnpm vapid --name <ชื่อ worker>` สำหรับ Worker ชื่ออื่น ส่วน `pnpm vapid --local` เขียนค่าลง `apps/worker/.dev.vars` สำหรับเครื่องของนักพัฒนา
- preview ของ pull request ใช้ secret จาก Preview base config ซึ่ง `pnpm vapid` ไม่ได้ตั้งให้ preview จึงไม่มี Web Push
- การส่งผ่านบริการแจ้งเตือนของเบราว์เซอร์ไม่ต้องสมัครบัญชีเพิ่ม บน iPhone และ iPad ผู้ใช้ต้องเพิ่มเว็บลงหน้าจอโฮมก่อน (iOS 16.4 ขึ้นไป)

### การแจ้งเตือนในแอป Android (FCM)

[แอป Android](../apps/android/README.md) ใช้ Web Push ไม่ได้ จึงรับแจ้งเตือนผ่าน Firebase Cloud Messaging ถ้าไม่ตั้ง secret นี้ แอปจะซ่อนสวิตช์แจ้งเตือน ส่วน Web Push ยังทำงานตามเดิม

1. ใน Firebase console สร้างโปรเจกต์และเพิ่มแอป Android สองตัว คือ `dev.biggoanalytics.tangwong` และ `dev.biggoanalytics.tangwong.testing` เปิด Firebase Cloud Messaging API (V1) แล้วดาวน์โหลด `google-services.json`
2. ในโปรเจกต์เดียวกัน สร้าง service account ที่มีบทบาท Firebase Cloud Messaging API Admin แล้วดาวน์โหลดกุญแจเป็นไฟล์ JSON เก็บทั้งสองไฟล์ไว้นอก repository
3. ตั้งไฟล์กุญแจทั้งไฟล์เป็น secret

   ```bash
   npx wrangler secret put FCM_SERVICE_ACCOUNT < /path/to/service-account.json
   ```

4. build แอปพร้อม `google-services.json` ตามคู่มือของแอป และตั้ง secret ก่อนปล่อยแอปรุ่นนั้น แอปที่ CI สร้างไม่มีค่าของ Firebase จึงรับแจ้งเตือนไม่ได้

Google เห็นหัวข้อ เช่น ชื่อบ้าน ประโยคทั่วไป แท็กที่เป็นแฮช และเส้นทางในเว็บ แต่ไม่ได้รับชื่อคนหรือเนื้อหาข้อความ ([ADR 0019](adr/0019-web-push.md))

### แจ้งเตือนทางอีเมล (Cloudflare Email Service)

ถ้าไม่ตั้ง ตั้งวงจะไม่ส่งอีเมลและหน้าเว็บจะไม่พูดถึงอีเมล การออกแบบอยู่ใน [ADR 0055](adr/0055-notices-by-email.md)

สิ่งที่ต้องมี: โดเมนของเว็บอยู่ในบัญชี Cloudflare เดียวกันและใช้ DNS ของ Cloudflare และแพ็กเกจ Workers Paid ซึ่งส่งถึงอีเมลใดก็ได้ แพ็กเกจฟรีส่งได้เฉพาะอีเมลที่ยืนยันไว้ในบัญชี Cloudflare เท่านั้น ตรวจ[ราคา](https://developers.cloudflare.com/email-service/platform/pricing/)และ[ขีดจำกัด](https://developers.cloudflare.com/email-service/platform/limits/)ล่าสุดก่อนเปิด

1. ใน `wrangler.jsonc` ตั้ง `allowed_sender_addresses` ของ binding `EMAIL` เป็น `noreply@<host>` แล้ว deploy ค่าใน repository เป็นของเว็บของโครงการนี้
2. เตรียมโดเมนให้ส่งได้ ที่ Cloudflare dashboard → Compute → Email Service → Email Sending → Onboard Domain แล้วเลือก `<host>` หรือใช้คำสั่ง

   ```bash
   npx wrangler email sending enable <host>
   ```

   ขั้นนี้เพิ่ม DNS record สำหรับการส่ง คือ MX กับ SPF ที่ `cf-bounce.<host>` และ DKIM ที่ `cf-bounce._domainkey.<host>` ถ้ายังไม่มี DMARC จะเพิ่ม `_dmarc.<host>` ให้ด้วย ชื่อเสียงของการส่งนับแยกตามโดเมน จึงควรใช้ `<host>` ที่เป็น subdomain ไม่ใช้โดเมนหลักที่ใช้รับส่งอีเมลขององค์กร

3. ตั้ง secret เป็นชื่อโดเมน (`<host>` ไม่มี `https://`) ค่านี้เปิดการส่งทันทีโดยไม่ต้อง deploy

   ```bash
   npx wrangler secret put MAIL_DOMAIN
   ```

4. ลองส่งหนึ่งฉบับด้วย `npx wrangler email sending send` คำสั่งนี้บอกว่าอีเมลถึงปลายทางหรือตีกลับ จากนั้นเข้าสู่ระบบ เปิด "บัญชีของฉัน" ใส่อีเมลของตัวเอง ยืนยันรหัส แล้วกด "ลองส่ง" ถ้าอีเมลอยู่ในกล่องสแปม ให้ดูผล SPF, DKIM และ DMARC ในส่วนหัวของอีเมลนั้น
5. กดปุ่มยกเลิกรับของโปรแกรมอีเมลหนึ่งครั้ง แล้วดูว่าเรื่องนั้นปิดไปจริง ปุ่มนี้ส่งคำขอจากเซิร์ฟเวอร์ของผู้ให้บริการอีเมลมาที่ `/api/mail/off` ของที่อยู่ใน `FEED_ORIGIN` ซึ่งเป็น `workers.dev` เพราะ Bot Fight Mode และกฎ WAF ของ zone ไม่มีผลกับที่อยู่นั้น ถ้าไม่ได้ตั้ง `FEED_ORIGIN` ปุ่มนี้ใช้โดเมนของเว็บ และต้องไม่มีกฎที่กั้นเส้นทางนี้

- บัญชีใหม่เริ่มด้วยจำนวนต่อวันที่ต่ำและเพิ่มเองตามการใช้ ตั้งวงส่งไม่เกินวันละ 300 ฉบับ เปลี่ยนได้ด้วย secret `MAIL_PER_DAY`
- [หน้าติดตามระบบ](operations.md) แสดงจำนวนที่ส่งวันนี้ ที่รอ ที่ไม่สำเร็จ และรหัสข้อผิดพลาดล่าสุดของบริการ ไม่แสดงอีเมลของใคร
- ปิดการส่งด้วย `npx wrangler secret delete MAIL_DOMAIN` ข่าวที่รออยู่จะไม่ถูกส่ง ส่วนอีเมลที่ยืนยันไว้ยังอยู่ และเจ้าของยังเอาออกเองได้
- preview และ staging ไม่มี binding นี้ จึงไม่ส่งอีเมล

### ฟีเจอร์อื่นที่มีคู่มือแยก

| ฟีเจอร์                                                             | ค่าที่ตั้ง                                                                                                                                           | คู่มือ                                                                  |
| ----------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| ส่งสรุปประชุมไปช่อง Slack หนึ่งช่องหลังมีคนอนุมัติ                            | `SLACK_STANDUP`                                                                                                                                 | [ตั้งค่าสำหรับผู้ดูแลระบบ](design/office-brief.md#ตั้งค่าสำหรับผู้ดูแลระบบ)        |
| GitHub และ Trello ในพื้นที่ทีม และการ์ดจาก GitHub ในห้องแชท              | `TEAM_GITHUB_APP_ID`, `TEAM_GITHUB_PRIVATE_KEY`, `TEAM_GITHUB_CLIENT_SECRET`, `TEAM_GITHUB_WEBHOOK_SECRET`, `TEAM_TRELLO_KEY`, `TEAM_TOKEN_KEY` | [ให้ผู้ดูแลห้องเชื่อมเอง](team-integrations.md#ให้ผู้ดูแลห้องเชื่อมเอง)            |
| การเชื่อมต่อของพื้นที่ทีมด้วยบัญชีที่ผู้ดูแลระบบเลือก                              | `TEAM_INTEGRATIONS`                                                                                                                             | [ตั้งค่า Worker](team-integrations.md#ตั้งค่า-worker)                      |
| หน้าติดตามระบบ `/admin` พร้อมรายงานจากผู้ใช้และ traffic ที่ Cloudflare นับ | `MONITOR_ACCESS_TEAM`, `MONITOR_ACCESS_AUD`, `MONITOR_OPERATOR_SUBS`, `CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN`                                     | [operations.md](operations.md)                                       |
| Google Analytics                                                  | `GA_MEASUREMENT_ID`                                                                                                                             | [operations.md](operations.md#google-analytics)                      |
| แพ็กเกจของบ้านพร้อมขีดจำกัด สำหรับบ้านที่สร้างใหม่                           | `PLAN_ENROLLMENT`                                                                                                                               | [แพ็กเกจของบ้าน](subscriptions.md#ผู้ดูแลระบบ)                            |
| พักการรับรายงานข้อผิดพลาดแบบไม่ระบุตัวตนจากเบราว์เซอร์และแอป ซึ่งเปิดอยู่ตั้งแต่ต้น | `CLIENT_ERRORS_DISABLED`                                                                                                                        | [client-errors.md](client-errors.md#controls-and-triage) (ภาษาอังกฤษ) |

### ช่องทางติดต่อเรื่องข้อมูลส่วนบุคคล

ควรตั้งก่อนเปิดให้บุคคลภายนอกใช้งาน

```bash
npx wrangler secret put PRIVACY_CONTACT
```

- ใส่อีเมลหรือลิงก์ที่ขึ้นต้นด้วย `https://` ค่านี้แสดงบนหน้า `/privacy`
- ตั้งเป็น secret เพื่อไม่ให้อีเมลอยู่ใน repository สาธารณะ
- ถ้าไม่ตั้ง หน้า `/privacy` จะแนะนำให้ติดต่อผ่านหน้าโครงการบน GitHub แทน

### เครื่องมือผู้ดูแลระบบ (`pnpm admin`)

สร้าง token แบบสุ่มแล้วตั้งเป็น secret `ADMIN_TOKEN` ทำครั้งเดียว ค่า token ไม่แสดงบนจอ

```bash
openssl rand -base64 48 | tr -d '\n' > ~/.tangwong-admin-token && chmod 600 ~/.tangwong-admin-token
cd apps/worker
npx wrangler secret put ADMIN_TOKEN < ~/.tangwong-admin-token
```

- token ต้องยาวอย่างน้อย 32 ตัวอักษร ถ้าไม่ตั้งหรือสั้นกว่านั้น ทุกเส้นทางใต้ `/api/admin` จะตอบ 404
- [`apps/worker/scripts/admin.mjs`](../apps/worker/scripts/admin.mjs) อ่าน token จาก `TANGWONG_ADMIN_TOKEN` หรือไฟล์ `~/.tangwong-admin-token`
- ค่าเริ่มต้นของสคริปต์คือ production ของโครงการนี้ ผู้ที่ deploy เองต้องตั้ง `TANGWONG_URL` เป็นที่อยู่ของตนเองทุกครั้ง

คำสั่งต่อไปนี้รันที่โฟลเดอร์รากของ repository

```bash
TANGWONG_URL=https://<host> pnpm admin houses                      # รายชื่อบ้าน เรียงจากบ้านที่ไม่มีคนเข้านานที่สุด
TANGWONG_URL=https://<host> pnpm admin house <id>                  # ข้อมูลสรุปของบ้านหนึ่งหลัง
TANGWONG_URL=https://<host> pnpm admin delete <id> --yes           # ลบบ้าน พร้อมโต๊ะ ชิป และไฟล์
TANGWONG_URL=https://<host> pnpm admin forget <บ้าน> <uid> --yes   # คำขอลบข้อมูลของบุคคลหนึ่งในบ้านหนึ่ง
TANGWONG_URL=https://<host> pnpm admin forget-account <uid> --yes  # ลบการผูกบัญชีและโปรไฟล์ที่บันทึกไว้
TANGWONG_URL=https://<host> pnpm admin dashboard                   # สวิตช์ฟีเจอร์ รายงานที่รออยู่ และรายการบ้านหนึ่งหน้า
```

`pnpm admin` ยังปิดการสร้างบ้านใหม่ การค้นหาเพลง หรือการรับรายงานชั่วคราว (`feature`) ปิดรายงาน (`close-report`) และนำสมาชิกเดิมเข้ารายการบ้านที่ใช้ร่วมกันทุกอุปกรณ์ (`index-houses`) ได้ วิธีใช้อยู่ใน [operations.md](operations.md)

เมื่ออัปเกรดจากรุ่นที่เก็บรายการบ้านไว้เฉพาะในแต่ละเครื่อง ให้ทำตาม[ขั้นตอนย้ายรายการบ้านเดิมและตรวจคำขอลบบัญชี](operations.md#ย้ายรายการบ้านเดิมให้ใช้ได้ข้ามอุปกรณ์) บน staging ก่อน production

ระบบไม่ลบบ้านอัตโนมัติเมื่อไม่มีคนเข้า บ้านถูกลบโดยเจ้าของบ้านหรือผู้ดูแลระบบเท่านั้น ([ADR 0013](adr/0013-operator-tools-and-idle-houses.md))

## Deploy อัตโนมัติจาก GitHub

การออกแบบอยู่ใน [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md) ขั้นตอนของ maintainer อยู่ใน [`MAINTAINING.md`](MAINTAINING.md)

### สิ่งที่ workflow ทำ

| เหตุการณ์                                 | ลำดับงาน                                                                               | ไฟล์                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| เปิดหรือ push เข้า pull request            | `check` + `kernels` + 16 shard + `dependency-review` → `e2e`                          | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| pull request เข้า merge queue            | `check` + `kernels` + 16 shard → `e2e` บน `main` ล่าสุด                                 | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| push หรือสั่ง CI เองบน `main`              | `check` + `kernels` + 16 shard → `e2e` → staging ถ้ามี → deploy + smoke                 | [`ci.yml`](../.github/workflows/ci.yml)                                                                                                             |
| pull request จาก branch ใน repository นี้ | build → `wrangler preview --name pr-<เลข>` → smoke test → comment ลิงก์                 | [`preview.yml`](../.github/workflows/preview.yml)                                                                                                   |
| ปิด pull request                         | ลบ preview และข้อมูลของ preview                                                         | [`preview.yml`](../.github/workflows/preview.yml)                                                                                                   |
| ทุกชั่วโมง นาทีที่ 17                         | smoke test ของ production และตรวจพื้นที่เก็บไฟล์ พร้อมตรวจ dependency ของ production วันละครั้ง | [`monitor.yml`](../.github/workflows/monitor.yml)                                                                                                   |
| งานของ CI, monitoring หรือ Apple จบ      | ส่งข้อความเข้า Slack เรื่องการ deploy ความล้มเหลว และการกลับมาปกติ                            | [`ci-slack.yml`](../.github/workflows/ci-slack.yml)                                                                                                 |
| pull request หรือการ merge แก้แอปบนเครื่อง  | build และทดสอบแอปนั้น                                                                   | [`apple.yml`](../.github/workflows/apple.yml), [`android.yml`](../.github/workflows/android.yml), [`windows.yml`](../.github/workflows/windows.yml) |
| maintainer สั่งบน `main`                  | build ลงนาม และเผยแพร่แอป Mac                                                          | [`mac-release.yml`](../.github/workflows/mac-release.yml)                                                                                           |

งาน `kernels` รัน `pnpm run wasm:test` เทียบผลใน workerd วัดเวลาใน Node และทดสอบการส่งตำแหน่งเมื่อมีโหลด ทั้ง 16 shard รันพร้อมกับ `check` และ `kernels` งานบังคับ `e2e` ตรวจว่าทั้งหมดผ่าน รวมถึง `dependency-review` เมื่อมีการตรวจนี้ ดู[คู่มือทดสอบ](testing.md)

งาน production ทำงานบน `main` หลังผลตรวจผ่าน รวมถึง [staging](delivery.md) หากเปิดไว้

1. ค้นหาตัวติดตั้งสำหรับ Mac, Android และ Windows ตามรุ่นที่ระบุใน [`apps/downloads.json`](../apps/downloads.json) เพื่อแสดงปุ่มดาวน์โหลดบนหน้าแรก ถ้า checksum ไม่ตรง งานจะหยุด
2. รัน `pnpm run build:release` เตรียมข่าวอัปเดตและรับรองที่มาของไฟล์ใน `apps/web/dist` หากไม่มี `CLOUDFLARE_API_TOKEN` ระบบจะแจ้งเตือนและข้ามการเผยแพร่ข่าว การ deploy และ smoke
3. สร้างโมดูล PCM ส่วนตัวใหม่แล้ว deploy บริการถอดเสียงจาก `apps/worker` จากนั้นทดสอบผ่าน binding ชั่วคราวที่ส่ง PCM สังเคราะห์ไปยังบริการจริง ต้องได้รับผลสำเร็จและฟิลด์ `text` ชนิดสตริง หากไม่ผ่านจะหยุดก่อน deploy แอป

   ```bash
   node ../speech/build-pcm.mjs
   pnpm exec wrangler deploy --config ../speech/wrangler.jsonc --tag "$GITHUB_SHA"
   node probe-speech.mjs
   ```

4. ตรวจรุ่นเดิมเพื่อใช้ย้อนกลับเมื่อเข้าเงื่อนไข แล้วรัน `wrangler deploy --tag <commit> --message <ชื่อ commit>`
5. เทียบ ID รุ่นและ tag ของ commit กับ `/api/health` และตรวจไฟล์เว็บกับ `apps/web/dist` smoke ตรวจผ่าน workers.dev และใช้ `--edge` ตรวจว่าโดเมนสาธารณะตอบได้แยกต่างหาก เพราะโซนอาจส่ง challenge ให้ runner
6. เทียบข่าวอัปเดตที่เผยแพร่บน production กับรุ่นนี้

งานบน `main` ต่อคิวกันทีละงาน และเก็บเฉพาะงานที่รออยู่ล่าสุด การ deploy ครั้งหนึ่งจึงอาจมีหลาย pull request รายละเอียดของแต่ละขั้นและวิธีรับมือเมื่อล้มเหลวอยู่ใน[หัวข้อ Deploy](MAINTAINING.md#deploy) และ[หัวข้อเมื่อ e2e หรือ smoke test ไม่ผ่าน](MAINTAINING.md#เมื่อ-e2e-หรือ-smoke-test-ไม่ผ่าน)

preview ของแต่ละ pull request มี Durable Objects ของตนเองซึ่งเริ่มว่าง จึงไม่แตะข้อมูล production pull request จาก fork และของ Dependabot ไม่ได้รับ secret จึงไม่มี preview

deploy `main` ซ้ำได้ที่ Actions → CI → Run workflow อย่ารันงานเก่าซ้ำเมื่อมีงานที่ใหม่กว่า เพราะงานนั้น build และ deploy commit เก่าของตัวเอง

### การตั้งค่าสำหรับ repository นี้

| สิ่งที่ต้องตั้ง                     | ที่ตั้ง                                                                                              | ใช้ทำอะไร                                                                                    |
| ---------------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`       | secret ของ environment `production` และ `preview` บน GitHub คนละ token                           | ให้ wrangler deploy และสร้าง preview                                                          |
| `CLOUDFLARE_ACCOUNT_ID`      | secret ของ environment `production` และ `preview` บน GitHub                                      | บัญชี Cloudflare ที่ deploy (ดูได้จาก `npx wrangler whoami`)                                      |
| `ART_DEPLOY_KEY`             | GitHub Actions secret และ Dependabot secret                                                      | อ่านภาพจาก `tangwong-art` จำเป็นสำหรับงานที่ใช้ภาพจริง                                             |
| `TANGWONG_CI_SLACK_WEBHOOK`  | GitHub Actions secret ไม่บังคับ                                                                     | ส่งข้อความของ `ci-slack.yml` ไปช่อง Slack ([วิธีตั้ง](MAINTAINING.md#slack-ci-alerts))             |
| `SESSION_SECRET` ของ preview | Preview base config บน Cloudflare (`npx wrangler preview base-config secret put SESSION_SECRET`) | preview ไม่สืบทอด secret จาก production ต้องตั้งก่อนมี pull request แรก และใช้ค่าคนละค่ากับ production |

staging และการออกรุ่นของแอป Mac มีค่าของตัวเอง ดูรายการใน [`configuration.md`](configuration.md#github-actions)

[`scripts/github-setup.sh`](../scripts/github-setup.sh) ตั้งค่า repository, ruleset ของ `main` และ environment (`production`, `staging` และ `mac-distribution` ใช้ได้จาก `main` เท่านั้น และ `preview`) แล้วพิมพ์รายชื่อ secret ที่จำเป็นแต่ยังขาด สคริปต์ไม่แตะ secret วิธีสร้าง Cloudflare API token และขั้นตอนทั้งหมดอยู่ใน [`MAINTAINING.md`](MAINTAINING.md)

### การใช้กับ fork หรือ repository ของตนเอง

workflow ของโครงการนี้ผูกกับ production และ repository ภาพของโครงการ ผู้ที่ต้องการ deploy อัตโนมัติจาก repository ของตนเองต้องแก้สิ่งต่อไปนี้

- `routes` ใน `apps/worker/wrangler.jsonc` (ดูหัวข้อ "Deploy ครั้งแรก")
- `environment.url`, `PRODUCTION_URL` และ `WORKER_URL` ของ job `deploy` ใน `.github/workflows/ci.yml` ตรวจปลายทางใน[งานติดตามระบบ](../.github/workflows/monitor.yml), `scripts/updates.mjs` และ `scripts/delivery.mjs` ก่อนเปิดใช้งานอัตโนมัติ
- `.github/actions/art/action.yml` ซึ่ง checkout `biggo-analytics/tangwong-art` ต้องชี้ไปที่ repository ภาพส่วนตัวของตนเอง ใส่ commit ของ repository นั้นใน `art.lock` และตั้ง `ART_DEPLOY_KEY` เป็น deploy key ของ repository นั้น (ดู [`art.md`](art.md))
- `scripts/app-downloads.mjs` ซึ่งอ่าน release ของ `biggo-analytics/tangwong` เสมอ แอปที่เผยแพร่แล้วเปิดเว็บของโครงการนี้ ให้ทำ `apps/downloads.json` ให้ว่าง (`{}`) ไม่เช่นนั้นหน้าแรกของตนเองจะเสนอแอปที่เปิดเว็บอื่น
- `monitor.yml`, `ci-slack.yml` และ `mac-release.yml` ทำงานเฉพาะใน `biggo-analytics/tangwong` ถ้าต้องการใช้ ให้แก้ชื่อ repository ใน `if:` ของไฟล์เหล่านั้น
- `scripts/github-setup.sh` รับชื่อ repository เป็นอาร์กิวเมนต์ (`scripts/github-setup.sh <owner>/<repo>`) แต่ตั้งคำอธิบาย เว็บไซต์ และ topics ของตั้งวงด้วย ควรอ่านสคริปต์ก่อนรัน

PR จาก fork ทดสอบด้วยภาพตัวแทนได้ ส่วน release และ preview ต้องใช้ภาพจริง

## การตรวจหลัง deploy

1. รัน `pnpm smoke https://<host>` ทุกข้อต้องผ่าน สคริปต์ส่งเฉพาะคำขอ GET และไม่สร้างข้อมูล รายการที่ตรวจอยู่ใน [`testing.md`](testing.md)
2. เปิด `https://<host>/api/health` ค่า `version.tag` คือ commit ที่ deploy เมื่อ deploy จาก CI และเปิด `https://<host>/api/auth/providers` เพื่อดูว่าเปิดการเข้าสู่ระบบแบบใดบ้าง
3. เปิดหน้าเว็บ ตั้งชื่อ สร้างบ้าน ส่งลิงก์เชิญไปอีกเครื่องหนึ่ง แล้วใช้บัญชีทดสอบลองกลับเข้าบ้าน ตรวจว่าได้ยินเสียงประชุมทั้งสองฝั่ง และเล่นกับบอตหนึ่งตา
4. ตรวจ Workers Logs และ Issues ใน Cloudflare dashboard ว่าไม่มี error (`observability` เปิดอยู่ใน `wrangler.jsonc`)

## การย้อนเวอร์ชัน (rollback)

ตรวจ `/api/health` และประวัติ deployment ก่อน หากแก้ Worker หรือ Wasm ให้[ย้อนรุ่นด้วยตนเอง](MAINTAINING.md#rollback) ใช้ **ID ของ Worker รุ่นก่อนหน้าที่ทำงานปกติ** ในบัญชีของตน แล้วตรวจด้วย `pnpm smoke https://<host> --expect-id <version-id>` หากรุ่นนั้นมี tag ให้เพิ่ม `--expect-tag <commit>` การย้อนรุ่นแอปจะคืน Wasm ที่มากับรุ่นนั้นด้วย ส่วนบริการถอดเสียงส่วนตัวมีประวัติรุ่นแยกกัน

- ข้อมูลใน Durable Objects ไม่ถูกลบหรือย้อนกลับ
- ถ้าย้อนไปเวอร์ชันที่ยังไม่รู้จักผู้ให้บริการเข้าสู่ระบบบางราย ผู้ที่เข้าด้วยรายนั้นจะเหมือนออกจากระบบและต้องเข้าสู่ระบบใหม่ เพราะ Worker เวอร์ชันเก่าไม่รับคุกกี้ session ที่ระบุผู้ให้บริการรายนั้น การผูกบัญชีและข้อมูลยังอยู่ครบ ([ADR 0021](adr/0021-more-sign-in-providers.md))
- rollback ข้าม migration ของ Durable Objects ไม่ได้ ถ้าเวอร์ชันที่มีปัญหามี migration ให้แก้ไขไปข้างหน้าแทน
- หลัง rollback ให้ revert pull request ที่มีปัญหาบน GitHub เพื่อให้ `main` ตรงกับ production รายละเอียดอยู่ใน [`MAINTAINING.md`](MAINTAINING.md#rollback)
