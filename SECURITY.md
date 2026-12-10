# Security · ตั้งวง

## English

### Reporting a vulnerability

**Do not open a public issue.** Report it privately in this repository under [Security → Advisories → Report a vulnerability](https://github.com/biggo-analytics/tangwong/security/advisories/new). You can also use the contact on the app's [/privacy](https://tangwong.biggo-analytics.dev/privacy) page.

- Tell us what you found, how to reproduce it, and what it affects.
- If you can, do not test against other people's houses or data on production. Use your own machine (`pnpm start`) or the preview of a pull request.
- A maintainer will acknowledge your report within a few days. We fix the issue in the advisory's private fork, then publish the advisory after the fix is deployed, with credit to you if you want it.

### Supported versions

There are no versioned releases to support side by side: only the latest `main`, which is what runs in production, gets security fixes. Self-hosted copies should update from `main`.

### Scope

This policy covers the TangWong app at https://tangwong.biggo-analytics.dev and this repository. For the app, the Thai sections below describe what we protect: sessions and permissions, origin checks against CSRF and cross-site WebSockets, input validation and rate limits, security headers, fair card shuffling that players can verify, the chip ledger (chips have no money value), voice and video privacy, shared files, the optional Google and LINE sign-in and LINE group bot, the optional Web Push notifications, the data we store, the admin tools, and PDPA rights. For the repository, they cover the CI/CD pipeline: the protected `main` branch, deploys only from `main`, no secrets for pull requests from forks, dependency and secret scanning, and build provenance for the deployed files. If you find a way around any of these, please report it.

The rest of this page is in Thai.

---

## โมเดลความปลอดภัย

- **ตัวตน**: คุกกี้ `tw_session` ลงลายเซ็น HMAC-SHA256, `HttpOnly`, `SameSite=Lax`, `Secure` บน https · ไม่มีรหัสผ่านให้รั่ว · `SESSION_SECRET` เป็น Worker secret (ยาว ≥ 32 ตัวอักษร ถ้าไม่ตั้ง API จะปฏิเสธทุกคำขอ)
- **สิทธิ์**: ทุกคำขอเรื่องบ้านเช็กสมาชิกที่ SpaceDO · ตัวตนส่งเข้า DO ผ่าน header ที่ Worker ตั้งเอง (ลบ `x-tw-*` ของ client ทิ้ง) · โต๊ะรับตัวตนจาก Worker เท่านั้น ไม่เชื่อ id ใน message
- **CSRF / Cross-site WebSocket**: เช็ก `Origin` ทุกคำขอที่เปลี่ยนข้อมูลและทุก WebSocket upgrade · POST ต้องเป็น `application/json` · body ≤ 8 KB
- **Input**: ทุกข้อความผ่าน Valibot (มี `v` version) จำกัดขนาด (โต๊ะ 4 KB, บ้าน 16 KB) และห้ามอักขระควบคุม · UI render ด้วย Preact (escape อัตโนมัติ) ไม่ใช้ `innerHTML` กับข้อมูลผู้ใช้
- **Rate limit**: WebSocket บ้าน 20 ข้อความ/วิ (signalling 80/วิ), โต๊ะ 20/วิ, การเดิน ≤ 10 Hz, API เขียน 30 ครั้ง/นาที/คน (Workers Rate Limiting binding)
- **Headers** (`apps/web/public/_headers`): CSP `script-src 'self' https://static.cloudflareinsights.com` (ไม่มี inline script)
  - อนุญาต Cloudflare Web Analytics ที่ zone แทรกให้ (ไม่ใช้คุกกี้ มี SRI) ตามที่ผู้ใช้เลือก
  - สคริปต์ inline ของ JavaScript Detections ยังถูกบล็อก เพราะต้องเปิด `'unsafe-inline'`
  - เพลงในบ้าน: อนุญาตสคริปต์ YouTube IFrame Player API เฉพาะ path `www.youtube.com/iframe_api` และ `www.youtube.com/s/player/`, กรอบวิดีโอจาก `www.youtube-nocookie.com` เท่านั้น (`frame-src`) และรูปปก (`i.ytimg.com`) · ตัวเล่นของ YouTube โหลดเฉพาะเมื่อกด "ฟังด้วย" แต่รูปปกของเพลงในคิวโหลดจาก `i.ytimg.com` ให้ทุกคนที่เห็นคิว (ส่งโดยไม่มี referrer)
  - อื่น ๆ: `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` เปิดกล้อง/ไมค์/แชร์จอเฉพาะเว็บเราเอง และ autoplay ให้เว็บเรากับกรอบวิดีโอ YouTube · API ส่ง `Cache-Control: no-store`
- **ความยุติธรรมของเกม**: server สับด้วย `crypto.getRandomValues` (rejection sampling) ประกาศ SHA-256 ก่อนผู้เล่นตัด และเปิดให้ตรวจหลังจบตา · client เห็นเฉพาะไพ่ของตัวเอง (มี test ยืนยัน)
- **ชิป**: ledger double-entry, idempotency key, ห้ามติดลบ, audit endpoint (เจ้าของบ้าน) · ชิปไม่มีมูลค่าเป็นเงิน ไม่มีช่องทางเติมหรือถอน
  - ยืมชิป (ADR 0020): เฉพาะสมาชิกบ้านเดียวกัน คนยืมต้องกดรับเองก่อนชิปย้าย (ยัดหนี้ใส่ใครไม่ได้) · ครั้งละไม่เกิน 5,000 ชิป ข้อเสนอรอตอบได้ทีละ 1 ต่อคู่ ค้างไม่เกิน 3 ต่อคู่และ 10 ต่อคน · ทวงได้วันละครั้งด้วยข้อความตายตัว · ทุกการย้ายชิปมี idempotency key และตรวจทั้งหมดที่ server
- **ความเป็นส่วนตัวของเสียง**: WebRTC เข้ารหัส (DTLS-SRTP) · ไม่รับ offer จากคนนอกระยะ/นอกห้องกระซิบ/นอกห้องประชุม · ปิดไมค์ = หยุด track จริง · ไม่มีการบันทึกเสียงหรือภาพ
- **ไฟล์ที่แชร์**: อัปโหลดต้องเป็น `application/octet-stream` + Origin ของเรา · ≤ 10 MB/ไฟล์, 100 MB/บ้าน, เก็บ 30 วัน · เปิดดูในหน้าได้เฉพาะรูป raster ไฟล์อื่น (รวม SVG/HTML) ดาวน์โหลดเท่านั้น พร้อม CSP `sandbox`, `nosniff`, CORP same-origin · สมาชิกบ้านเท่านั้นที่เปิดได้
- **Login ด้วย Google/LINE (ไม่บังคับ)**: OIDC + PKCE + state + nonce, cookie ของขั้นตอน login อายุ 10 นาที (HttpOnly, path `/api/auth`) · ขอแค่ `openid profile` · เก็บตัวตนเป็น HMAC ไม่เก็บ id ดิบหรืออีเมล · redirect กลับเฉพาะ path ในเว็บเดียวกัน
- **บอท LINE กลุ่ม (ไม่บังคับ)**: webhook ตรวจ `x-line-signature` (HMAC-SHA256 ด้วย channel secret) · รหัสผูกกลุ่มใช้ครั้งเดียว อายุ 30 นาที ออกได้เฉพาะเจ้าของบ้าน/ผู้ช่วย · ไม่เก็บข้อความในกลุ่ม
- **แจ้งเตือน Web Push (ไม่บังคับ, ADR 0019)**: ปิดอยู่จนผู้ดูแลตั้ง secret `VAPID_PRIVATE_KEY` (สร้างด้วย `pnpm vapid` ไม่แสดงค่า) · สมัครได้เฉพาะสมาชิกบ้าน ผ่านการเช็ก `Origin` และ rate limit เหมือน API อื่น · subscription ผ่าน Valibot และ endpoint ต้องเป็น https ของบริการแจ้งเตือนที่รู้จัก (Google FCM, Mozilla, Apple, Microsoft) ไม่มี port ไม่มี user:pass บ้านจึงยิงไปที่อยู่อื่นแทนไม่ได้ (กัน SSRF) · ไม่ตาม redirect · คนละไม่เกิน 4 เครื่องต่อบ้าน บ้านละไม่เกิน 200
  - เนื้อหาเข้ารหัส RFC 8291 (aes128gcm) ให้เปิดได้เฉพาะเบราว์เซอร์นั้น และลงชื่อ VAPID (RFC 8292, ES256) ด้วย WebCrypto ไม่มี library เพิ่ม ทดสอบกับ test vector ของ RFC · บริการแจ้งเตือนเห็นแค่ endpoint เวลา และขนาด
  - ส่งเฉพาะคนที่ไม่ได้เชื่อมต่อบ้านอยู่ · บริการแจ้งเตือนตอบ 404/410 ลบ subscription ทันที · เปลี่ยนกุญแจแล้ว subscription ที่สมัครด้วยกุญแจเก่าถูกลบเมื่อจะส่ง
- **ข้อมูลที่เก็บ**: ชื่อเล่น หน้าตาตัวละคร แชทล่าสุด 300 ข้อความ/บ้าน โน้ต นัด เส้นไวท์บอร์ด บันทึกห้องประชุม (อัปเดตสแตนด์อัป วาระ งาน สรุป แชทห้องประชุม 200 ข้อความ) สถิติชิป ไฟล์ที่แชร์ (30 วัน) id กลุ่ม LINE ถ้าผูกไว้ และ push subscription (endpoint กับกุญแจที่เบราว์เซอร์สร้าง) ของคนที่เปิดแจ้งเตือน พร้อมข้อความตัวอย่างไม่เกิน 80 ตัวอักษรที่รอรวมส่ง (ไม่เกิน 3 นาที) · ไม่เก็บอีเมล เบอร์โทร หรือ IP ในฐานข้อมูล (IP อยู่ใน Workers Logs ไม่เกิน 7 วัน)
- **เครื่องมือผู้ดูแลระบบ** `/api/admin/*`: ปิดอยู่ถ้าไม่มี secret `ADMIN_TOKEN` (≥ 32 ตัว) · ตรวจ Bearer token แบบ constant-time · มี rate limit · ไม่ส่งแชทหรือชื่อสมาชิกออกมา · ADR 0013
- **บ้านที่ไม่มีคนเข้าไม่ถูกลบเอง** (ปิดไปแล้ว 2026-11-28 ดู ADR 0013) บ้านถูกลบเมื่อเจ้าของลบ หรือผู้ดูแลระบบลบตามคำขอเท่านั้น
- **PDPA**: หน้า `/privacy` แจ้งตามมาตรา 23 · ช่องทางติดต่อตั้งด้วย secret `PRIVACY_CONTACT`
  - สมาชิก "ออกและลบข้อมูลของฉัน" ได้เอง (`POST /api/houses/:id/forget-me`): ลบแชท โน้ต นัด การตอบนัด ไฟล์ แถวในลีก push subscription และแจ้งเตือนที่รอส่งซึ่งมีข้อความของคนนั้น
  - ลบบัญชีที่ผูก Google/LINE ได้เอง (`POST /api/me/delete`)
  - รายละเอียดอยู่ใน ADR 0012

## Pipeline (CI/CD)

- merge เข้า `main` แล้ว deploy อัตโนมัติ (ADR 0017) · `main` มี ruleset: ต้องผ่าน PR ที่ code owner approve, check `check` + `e2e` + `dependency-review` ผ่าน และผ่าน merge queue ห้าม force push
- token ของ workflow อ่านอย่างเดียวเป็นค่าเริ่ม · action ของคนอื่นปักที่ commit SHA · deploy production ได้จาก `main` เท่านั้น (environment `production`)
- PR จาก fork ไม่ได้รับ secret ของ Cloudflare · `pull_request_target` ใช้ที่เดียวคือ `label.yml` ซึ่งติด label อย่างเดียว ไม่ checkout หรือรันโค้ดของ PR (ADR 0018)
- preview ของ PR ใช้ Durable Objects แยก และ `SESSION_SECRET` คนละค่ากับ production
- เปิด secret scanning + push protection, Dependabot security updates และ CodeQL · `dependency-review` ไม่ให้ PR เพิ่ม dependency ที่มีช่องโหว่ระดับ moderate ขึ้นไป
- ทุกไฟล์ของหน้าเว็บที่ deploy มีลายเซ็น build provenance (GitHub artifact attestations) ตรวจได้ว่ามาจาก CI ของ repo นี้: `gh attestation verify <ไฟล์จาก /assets/> --repo biggo-analytics/tangwong`
- OpenSSF Scorecard ให้คะแนนแนวปฏิบัติด้าน supply chain ทุกสัปดาห์ (badge ใน README)

## รายงานช่องโหว่

**อย่าเปิด issue สาธารณะ** แจ้งแบบส่วนตัวที่ [Security → Report a vulnerability](https://github.com/biggo-analytics/tangwong/security/advisories/new) ของ repo นี้
(หรือช่องทางติดต่อในหน้า [/privacy](https://tangwong.biggo-analytics.dev/privacy))

- บอกว่าเจออะไร ทำซ้ำยังไง และกระทบอะไร · ถ้าเป็นไปได้ อย่าทดสอบกับบ้านหรือข้อมูลของคนอื่นบน production ใช้เครื่องตัวเอง (`pnpm start`) หรือ preview ของ PR
- maintainer จะตอบรับภายในไม่กี่วัน แก้ใน fork ส่วนตัวของ advisory แล้วเปิดเผยพร้อมให้เครดิต (ถ้าต้องการ) หลัง deploy ตัวแก้แล้ว
