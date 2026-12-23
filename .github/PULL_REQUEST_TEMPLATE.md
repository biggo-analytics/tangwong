<!--
ขอบคุณที่ร่วมพัฒนาตั้งวง โปรดอ่าน CONTRIBUTING.md ก่อน หากยังไม่เคยอ่าน (สรุป: docs/workflow.th.md)
Thank you for contributing to TangWong. Please read CONTRIBUTING.en.md first (summary: docs/workflow.en.md).

- ชื่อ PR เป็นภาษาอังกฤษแบบประโยคคำสั่ง เช่น "Add a lock to the meeting room" ชื่อนี้จะเป็นชื่อ commit บน main
  (Write the PR title in English, in the imperative. It becomes the commit title on main.)
- เมื่อ merge แล้ว ระบบจะ deploy ขึ้น production โดยอัตโนมัติ (Every merge is deployed to production automatically.)
-->

## ทำอะไร และทำไม (What and why)

<!--
ปัญหาหรือความต้องการคืออะไร และแก้อย่างไร หากมี issue ที่เกี่ยวข้อง ให้ใส่ "Closes #<เลข issue>"
(What is the problem or need, and how does this PR solve it? Add "Closes #<issue number>" if there is an issue.)
-->

## ทดสอบอย่างไร (How it was tested)

<!--
test ที่เพิ่มหรือแก้ไข และการทดสอบด้วยตนเองใน browser ใดบ้าง (Chrome, Safari, มือถือ) หากเปลี่ยน UI ให้แนบภาพหน้าจอหรือคลิปสั้น
(Tests added or changed, and manual testing in which browsers. For UI changes, attach a screenshot or a short clip.)
-->

## Checklist

- [ ] ทุกฟีเจอร์และการแก้ปัญหามีรายการใหม่ภาษาไทยและอังกฤษใน “มีอะไรใหม่” โดยเก็บประวัติเดิมครบ (Each feature and fix has a new Thai and English note in `apps/web/public/updates.json` with the existing history preserved.)
- [ ] `pnpm lint && pnpm typecheck && pnpm test` ผ่านในเครื่อง หากเปลี่ยน UI หรือ WebRTC ให้รัน `pnpm e2e` ด้วย หรือรอผลจาก CI (`pnpm lint && pnpm typecheck && pnpm test` pass locally. Run `pnpm e2e` too for UI or WebRTC changes, or let CI run it.)
- [ ] หากแก้ Rust หรือโค้ดที่เรียก Wasm ให้ตรวจผล native และเปรียบเทียบผลใน `workerd` ตาม `docs/rust-wasm.md` (For Rust or Wasm adapter changes, check native and workerd parity results in GitHub Actions.)
- [ ] มี test ใหม่หรือแก้ test สำหรับสิ่งที่เปลี่ยน (Tests cover the change.)
- [ ] ข้อความใหม่ระหว่าง client กับ server มี schema ใน `packages/protocol` (หรือในโมดูลเกม) และ client รุ่นเก่าที่ยังเปิดอยู่ไม่เสียหาย (New client-server messages have a schema in `packages/protocol` or the game module, and older clients that are still open keep working.)
- [ ] ไม่มี secret อีเมล หรือข้อมูลส่วนบุคคลในโค้ด log หรือ test (No secrets, email addresses or personal data in code, logs or tests.)
- [ ] ปรับปรุงเอกสารที่เกี่ยวข้องแล้ว (README, `docs/`, ADR ใหม่หากเป็นการตัดสินใจด้านการออกแบบ) และเอกสารที่มีสองภาษาได้ปรับทั้งสองไฟล์ (Related documentation is updated, with a new ADR for a design decision, and both language versions of bilingual documents.)

### หากเปลี่ยนส่วนต่อไปนี้ ให้ทำเครื่องหมายและอธิบายไว้ด้านบน (If this PR touches any of these, tick it and explain above)

- [ ] Durable Object ใหม่ หรือ `migrations` ใน `wrangler.jsonc` ซึ่ง rollback ข้าม migration ไม่ได้ (A new Durable Object or `migrations` in `wrangler.jsonc`. A rollback cannot cross a migration.)
- [ ] รูปแบบข้อมูลที่เก็บใน Durable Object โดยบ้านเดิมที่มีข้อมูลรูปแบบเก่าต้องเปิดได้ (The format of data stored in a Durable Object. Existing houses with the old format must still open.)
- [ ] secret หรือ binding ใหม่ ซึ่งต้องตั้งค่าบน Cloudflare ก่อน merge (A new secret or binding. It must be set on Cloudflare before the merge.)
- [ ] ความปลอดภัยหรือความเป็นส่วนตัว (`SECURITY.md`, หน้า `/privacy`) (Security or privacy: `SECURITY.md`, the `/privacy` page.)
- [ ] กราฟิกหรือเสียงจากแหล่งอื่น ต้องเป็น CC0 หรือมีสิทธิ์ใช้ และบันทึกใน `docs/ASSET_LICENSES.md` โดย PR นี้ต้องไม่มีไฟล์ภาพ เพราะภาพเก็บใน `tangwong-art` (Graphics or sounds from elsewhere must be CC0 or licensed and recorded in `docs/ASSET_LICENSES.md`. This PR must contain no image files: images live in `tangwong-art`.)
