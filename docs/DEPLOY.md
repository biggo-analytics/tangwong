# Deploy ตั้งวง ขึ้น Cloudflare

ใช้ free tier ได้ทั้งหมด (Workers + Durable Objects SQLite + Static Assets)

## ครั้งแรก

```bash
pnpm install
npx wrangler login                       # เปิดเบราว์เซอร์ให้ login บัญชี Cloudflare ของคุณ
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | npx wrangler secret put SESSION_SECRET
cd ../..
pnpm deploy                              # build เว็บ แล้ว wrangler deploy
```
ได้ URL แบบ `https://tangwong.<subdomain>.workers.dev` เปิดใน Chrome แล้วกด "ติดตั้งเป็นแอป" ได้เลย

## ตัวเลือก

- **โดเมนของตัวเอง**: เพิ่ม `routes` ใน `apps/worker/wrangler.jsonc` หรือผูก Custom Domain ใน dashboard ถ้ามีหลายโดเมน ใส่ใน `ALLOWED_ORIGINS` (คั่นด้วย comma)
- **TURN (เพื่อนบางคนอยู่หลัง NAT/บริษัทที่ต่อ P2P ไม่ได้)**: สร้าง TURN key ใน Cloudflare dashboard → Realtime → TURN แล้ว
  `npx wrangler secret put TURN_KEY_ID` และ `npx wrangler secret put TURN_KEY_API_TOKEN`
- **Deploy อัตโนมัติจาก GitHub**: ใส่ `CLOUDFLARE_API_TOKEN` (สิทธิ์ Workers Scripts:Edit) และ `CLOUDFLARE_ACCOUNT_ID` ใน repo secrets แล้ว push เข้า `main` (CI ต้องผ่าน lint, typecheck, test, e2e ก่อน)

## หลัง deploy ตรวจอะไรบ้าง

1. `https://<host>/api/health` ต้องได้ `{"ok":true,...}`
2. เปิดหน้าเว็บ ตั้งชื่อ สร้างบ้าน ส่งลิงก์ชวนให้อีกเครื่อง แล้วลองคุยเสียง
3. Workers Logs ใน dashboard ไม่มี error

## Rollback

`npx wrangler rollback` (กลับไปเวอร์ชันก่อนหน้า) · ข้อมูลใน Durable Objects ไม่ถูกลบ
