<!--
ขอบคุณที่ช่วยกันทำตั้งวง 🙏 อ่าน CONTRIBUTING.md ก่อนถ้ายังไม่เคย (สรุป: docs/workflow.th.md · docs/workflow.en.md)
ชื่อ PR เป็นภาษาอังกฤษแบบสั่งงาน เช่น "Add a lock to the meeting room" (ชื่อนี้กลายเป็น commit บน main)
merge แล้ว deploy ขึ้น production อัตโนมัติ
-->

## ทำอะไร และทำไม

<!-- ปัญหาหรือความต้องการคืออะไร แก้ยังไง ถ้ามี issue ให้ใส่ "Closes #123" -->

## ทดสอบยังไง

<!-- test ที่เพิ่มหรือแก้ · ลองมือใน browser อะไรบ้าง (Chrome / Safari / มือถือ) · ถ้าเป็น UI แนบภาพหรือคลิปสั้น ๆ -->

## Checklist

- [ ] `pnpm lint && pnpm typecheck && pnpm test` ผ่านในเครื่อง (e2e รันใน CI ให้ หรือรัน `pnpm e2e` เองถ้าแตะ UI/WebRTC)
- [ ] มี test ใหม่หรือแก้ test สำหรับสิ่งที่เปลี่ยน
- [ ] ข้อความใหม่ระหว่าง client กับ server มี schema ใน `packages/protocol` (หรือในโมดูลเกม) และ client เก่าที่ยังเปิดอยู่ไม่พัง
- [ ] ไม่มี secret, อีเมล หรือข้อมูลส่วนตัวใน code, log หรือ test
- [ ] อัปเดตเอกสารที่เกี่ยวข้อง (README, `docs/`, ADR ใหม่ถ้าเป็นการตัดสินใจเชิงออกแบบ)

### ถ้าแตะส่วนเหล่านี้ ติ๊กและอธิบายด้านบน

- [ ] Durable Object ใหม่ หรือ `migrations` ใน `wrangler.jsonc` (rollback ข้าม migration ไม่ได้)
- [ ] รูปแบบข้อมูลที่เก็บใน Durable Object (บ้านเก่าที่มีข้อมูลแบบเดิมต้องเปิดได้)
- [ ] Secret หรือ binding ใหม่ (ต้องตั้งบน Cloudflare ก่อน merge)
- [ ] ความปลอดภัย / ความเป็นส่วนตัว (`SECURITY.md`, หน้า `/privacy`)
- [ ] กราฟิกหรือเสียงจากที่อื่น (ต้องเป็น CC0 หรือมีสิทธิ์ และบันทึกใน `docs/ASSET_LICENSES.md`) · ไม่มีไฟล์ภาพใน PR นี้ (ภาพอยู่ใน tangwong-art)
