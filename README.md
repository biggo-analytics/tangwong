# ตั้งวง (TangWong)

บ้านพิกเซลให้ก๊วนเพื่อนมาล้อมวงเล่นไพ่ คุยเสียง วิดีโอ แชท และแชร์จอด้วยกัน บน Cloudflare Workers + Durable Objects
ใช้ชิปในเกมเท่านั้น ไม่มีมูลค่าเป็นเงิน เติมด้วยเงินจริงหรือแลกเป็นเงินไม่ได้

## เริ่มใช้งานในเครื่อง

```bash
pnpm install
cp apps/worker/.dev.vars.example apps/worker/.dev.vars   # แล้วใส่ SESSION_SECRET แบบสุ่ม
pnpm dev        # เปิด http://localhost:5173
pnpm start      # หรือแบบ production ที่ http://localhost:8787 (ติดตั้งเป็นแอปใน Chrome ได้)
```

## ตรวจคุณภาพ

```bash
pnpm lint && pnpm typecheck && pnpm test   # unit + integration (รันใน workerd จริง)
pnpm e2e                                   # Playwright: 2 คน, ลิงก์ชวน, แชท, บอร์ด, นัด, WebRTC, ป๊อกเด้ง, ลีก, เชิญออก
```

## Deploy

ดู `docs/DEPLOY.md` (ใช้ free tier ได้ทั้งหมด)

## เอกสาร

- Tech stack: `docs/design/tech-stack.md` · สถาปัตยกรรม: `docs/design/architecture.md`
- แผนงาน: `docs/plan/ROADMAP.md` · การตัดสินใจ: `docs/adr/` · ความปลอดภัย: `SECURITY.md`
- ต้นแบบ UI: `docs/design/mockups/tangwong-ui.html` · บันทึกการทำงาน: `DEVLOG.md`
