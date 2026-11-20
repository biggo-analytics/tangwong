# Security · ตั้งวง

## โมเดลความปลอดภัย

- **ตัวตน**: คุกกี้ `tw_session` ลงลายเซ็น HMAC-SHA256, `HttpOnly`, `SameSite=Lax`, `Secure` บน https · ไม่มีรหัสผ่านให้รั่ว · `SESSION_SECRET` เป็น Worker secret (ยาว ≥ 32 ตัวอักษร ถ้าไม่ตั้ง API จะปฏิเสธทุกคำขอ)
- **สิทธิ์**: ทุกคำขอเรื่องบ้านเช็กสมาชิกที่ SpaceDO · ตัวตนส่งเข้า DO ผ่าน header ที่ Worker ตั้งเอง (ลบ `x-tw-*` ของ client ทิ้ง) · โต๊ะรับตัวตนจาก Worker เท่านั้น ไม่เชื่อ id ใน message
- **CSRF / Cross-site WebSocket**: เช็ก `Origin` ทุกคำขอที่เปลี่ยนข้อมูลและทุก WebSocket upgrade · POST ต้องเป็น `application/json` · body ≤ 8 KB
- **Input**: ทุกข้อความผ่าน Valibot (มี `v` version) จำกัดขนาด (โต๊ะ 4 KB, บ้าน 16 KB) และห้ามอักขระควบคุม · UI render ด้วย Preact (escape อัตโนมัติ) ไม่ใช้ `innerHTML` กับข้อมูลผู้ใช้
- **Rate limit**: WebSocket บ้าน 20 ข้อความ/วิ (signalling 80/วิ), โต๊ะ 20/วิ, การเดิน ≤ 10 Hz, API เขียน 30 ครั้ง/นาที/คน (Workers Rate Limiting binding)
- **Headers** (`apps/web/public/_headers`): CSP `script-src 'self'` (ไม่มี inline script), `frame-ancestors 'none'`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` เปิดกล้อง/ไมค์/แชร์จอเฉพาะเว็บเราเอง · API ส่ง `Cache-Control: no-store`
- **ความยุติธรรมของเกม**: server สับด้วย `crypto.getRandomValues` (rejection sampling) ประกาศ SHA-256 ก่อนผู้เล่นตัด และเปิดให้ตรวจหลังจบตา · client เห็นเฉพาะไพ่ของตัวเอง (มี test ยืนยัน)
- **ชิป**: ledger double-entry, idempotency key, ห้ามติดลบ, audit endpoint (เจ้าของบ้าน) · ชิปไม่มีมูลค่าเป็นเงิน ไม่มีช่องทางเติมหรือถอน
- **ความเป็นส่วนตัวของเสียง**: WebRTC เข้ารหัส (DTLS-SRTP) · ไม่รับ offer จากคนนอกระยะ/นอกห้องกระซิบ · ปิดไมค์ = หยุด track จริง · ไม่มีการบันทึกเสียงหรือภาพ
- **ข้อมูลที่เก็บ**: ชื่อเล่น หน้าตาตัวละคร แชทล่าสุด 300 ข้อความ/บ้าน โน้ต นัด เส้นไวท์บอร์ด สถิติชิป · ไม่เก็บอีเมล เบอร์โทร หรือ IP ในฐานข้อมูล

## รายงานช่องโหว่

แจ้งเจ้าของ repo โดยตรง อย่าเปิด issue สาธารณะ
