# ADR 0008: Client = Vite + Preact + signals, โลกวาดด้วย Canvas 2D

- สถานะ: ยอมรับ · 2026-11-21 (แทนแผนเดิม React + Phaser)
- เหตุผล: Phaser ใหญ่เกินไปสำหรับแผนที่เดียวที่วาดด้วยโค้ดอยู่แล้ว (ต้นแบบ v3) · Preact เขียนแบบ React แต่ bundle เล็กกว่ามาก · signals ทำให้ state ที่เปลี่ยนถี่ (roster, แชท, มุมมองโต๊ะ) re-render เฉพาะจุด ส่วนตำแหน่งคนที่เปลี่ยนทุกเฟรมเก็บใน object ธรรมดา ไม่ผ่าน state
- รูปแบบ: `lib/` เป็น class ที่ไม่ผูก UI (HouseSession, TableConnection, LocalMedia, Mesh) ทดสอบด้วย fake WebSocket ได้ · `ui/` เป็น component · `art/` เป็นข้อมูลภาพที่เขียนเป็นคำสั่งวาด (JS ธรรมดา + `.d.ts`)
- CSS: design token จากต้นแบบ v3 ใน `styles/app.css` + ส่วนของแอปจริงใน `styles/extra.css` รองรับกลางวัน/กลางคืน
