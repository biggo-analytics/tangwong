# ADR 0011: login ด้วย Google/LINE และบอท LINE กลุ่ม เป็นตัวเลือก

- สถานะ: ยอมรับ · 2026-11-21 · ปรับ 2026-12-10 · ขยายโดย ADR 0021
- บริบท: guest session (ADR 0006) ใช้ได้ทันทีแต่ผูกกับเครื่องเดียว ก๊วนอยากใช้ทั้งมือถือและคอม และอยากให้นัดวงเด้งในกลุ่ม LINE
- ตัดสินใจ:
  - **Sign-in**: OpenID Connect แบบ authorization code + PKCE + state + nonce · เปิดเฉพาะ provider ที่ใส่ client id/secret
    - ขอ scope `openid profile` เท่านั้น ไม่ขออีเมล
    - เก็บตัวตนเป็น HMAC ของ `provider|sub` ใน `AccountDO` (instance เดียวทั้งระบบ) ไม่เก็บ id ดิบ
    - ครั้งแรก: ผูกกับ guest ในเครื่องนี้ (บ้านและชิปเดิมตามไป) · เครื่องใหม่: ได้ uid และโปรไฟล์เดิม
    - ID token มาจาก token endpoint ตรงผ่าน TLS จึงตรวจ iss/aud/exp/nonce ตาม OIDC Core 3.1.3.7 (ไม่ดึง JWKS)
    - redirect กลับเฉพาะ path ในเว็บเดียวกัน
  - **LINE กลุ่ม**: ใช้ LINE Messaging API (LINE Official Account เป็นบอท) เพราะ LINE Notify ปิดบริการแล้ว
    - ผู้ดูแลบ้านขอรหัส 6 ตัว ใช้ครั้งเดียว อายุ 30 นาที → พิมพ์ `ตั้งวง รหัส` ในกลุ่ม → บอทผูกกลุ่มกับบ้าน
    - webhook ตรวจ `x-line-signature` และอ่านเฉพาะข้อความที่ตรงรูปแบบรหัส ไม่เก็บข้อความอื่น
    - โพสต์เมื่อมีนัดใหม่ และเตือนก่อนเริ่ม 30 นาที (alarm ของ SpaceDO ตัวเดียวกับวาดทายคำ) เตือนครั้งเดียวต่อนัด
- ผลที่ตามมา: ไม่มี key ก็ใช้งานได้ครบแบบ guest · LINE OA แผนฟรีมีโควตาข้อความต่อเดือน (นับตามจำนวนคนในกลุ่ม) จึงโพสต์เฉพาะนัดใหม่และเตือนครั้งเดียว

## ปรับ 2026-12-10

- ตั้งแต่ 2026-12-02 การ sign-in ด้วย Google ขอ scope `openid profile email` (LINE ยังขอ `openid profile`) ตามโค้ดใน `apps/worker/src/oauth.ts` ข้อที่ว่าไม่ขออีเมลจึงใช้กับ LINE เท่านั้น
- `AccountDO` เก็บชื่อที่ provider ให้มา (`label`) และอีเมลที่ Google ให้มา (`email`) คู่กับตัวตนที่ผูกไว้ เพื่อให้เจ้าของบัญชีแยกได้ว่าผูกบัญชีใดไว้บ้าง ข้อมูลนี้แสดงเฉพาะเจ้าของบัญชีผ่าน `GET /api/me/links` และเจ้าของยกเลิกการผูกได้ด้วย `POST /api/me/links/:id/delete` (`apps/worker/src/account-do.ts` และ `apps/worker/src/index.ts`) ส่วนตัวระบุ `provider|sub` ยังเก็บเป็น HMAC ตามเดิม
- รหัสผูกกลุ่ม LINE ยังเป็น 6 ตัว อายุ 30 นาที (`LINK_TEXT` ใน `apps/worker/src/line.ts`) และการเตือนก่อนเริ่มนัดยังเป็น 30 นาที (`REMIND_BEFORE_MS` ใน `apps/worker/src/space-do.ts`) นอกจาก LINE แล้ว ปัจจุบันเตือนผ่าน Web Push ได้ด้วย (ADR 0019)
