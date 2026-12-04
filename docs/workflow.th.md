# จากไอเดียถึง production: วิธีแก้หรือเพิ่มอะไรในตั้งวง

สรุปหน้าเดียวว่างานแก้บั๊กหรือฟีเจอร์ใหม่เดินทางจากเครื่องคุณไปถึง https://tangwong.biggo-analytics.dev ยังไง
English: [`workflow.en.md`](workflow.en.md) · คู่มือเต็ม: [`CONTRIBUTING.md`](../CONTRIBUTING.md) · สำหรับคนรีวิว: [`MAINTAINING.md`](MAINTAINING.md)

```
 1 ตั้งเครื่อง ─► 2 Issue ─► 3 Branch ─► 4 เขียนโค้ด + test ─► 5 ตรวจในเครื่อง ─► 6 Pull request
                                                                                  │
     9 Production ◄─ smoke test ◄─ deploy ◄─ 8 Squash merge ◄─ 7 CI + preview + review
```

**กฎสองข้อที่กำหนดทุกอย่าง**

1. `main` เปลี่ยนได้ทางเดียว คือ PR ที่ code owner approve และผ่าน `check`, `e2e` กับ `dependency-review` แล้วผ่าน merge queue ไม่มีใคร push ตรงเข้า `main` ได้ รวมทั้ง maintainer
2. **merge แล้ว deploy ขึ้น production เองภายในราว 20 นาที** ของที่ merge ต้องพร้อมให้คนเล่นจริง

---

## 1. ตั้งเครื่อง (ครั้งเดียว)

Node.js 22+, pnpm 10 (`corepack enable`), Google Chrome สำหรับ e2e · ไม่ต้องมีบัญชี Cloudflare

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # คนนอกทีม: fork ก่อน แล้ว clone fork ของตัวเอง
cd tangwong && pnpm install && pnpm art                        # pnpm art ดึงภาพจาก repo ส่วนตัว tangwong-art (ต้องมีสิทธิ์อ่าน repo นี้ไม่มีไฟล์ภาพ, ดู CONTRIBUTING.md)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars          # ใส่ SESSION_SECRET แบบสุ่มยาว 32 ตัวขึ้นไป
pnpm dev                                                        # http://localhost:5173 (hot reload)
```

ลองเป็นสองคนในเครื่องเดียว: `pnpm start` แล้วเปิด `http://127.0.0.1:8787` กับ `http://localhost:8787` คู่กัน

**ไม่อยากติดตั้งอะไรในเครื่อง**: หน้า repo → Code → Codespaces → Create codespace (หรือ fork ก่อนถ้าเป็นคนนอกทีม) ได้เครื่องพร้อม `pnpm install` และ `.dev.vars` แล้ว พิมพ์ `pnpm dev` ได้เลย · ใช้โควต้าฟรีของบัญชี GitHub ตัวเอง ใช้เสร็จกด Stop

## 2. เลือกหรือเสนองาน

- แก้เล็ก ๆ ทำได้เลย · งานใหญ่ (ฟีเจอร์, เกม, ข้อความ client/server ใหม่, Durable Object ใหม่, เปลี่ยนรูปแบบข้อมูลที่เก็บ) **เปิด issue คุยแนวทางก่อน**
- งานที่เหมาะเริ่มต้นติด label `good first issue` หรือ `help wanted` · comment ใน issue ว่ากำลังทำ จะได้ไม่ชนกัน
- บริบท: README, [`ROADMAP`](plan/ROADMAP.md), [`tech-stack.md`](design/tech-stack.md), ท้าย `DEVLOG.md`

## 3. สร้าง branch

```bash
git switch -c feat/meeting-lock        # feat/ fix/ docs/ chore/ + ชื่อสั้น ๆ
```

คนในทีมสร้าง branch ใน repo หลัก (ได้ preview อัตโนมัติ) · คนอื่นทำใน fork

## 4. เขียนโค้ดและ test

| ถ้าแก้…                   | โค้ดอยู่ที่                                                                                         | test อยู่ที่                                          |
| ----------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| เกมใหม่                  | `packages/game-<id>` + หน้าจอของเกม (ดู `docs/games`)                                            | ในแพ็กเกจ (`checkGameModule`) + worker + e2e       |
| ฟีเจอร์ในบ้าน หรือข้อความใหม่ | schema ใน `packages/protocol`, logic ใน `apps/worker/src/space-do.ts`, UI ใน `apps/web/src/ui` | `packages/protocol/test`, `apps/worker/test`, e2e |
| ห้องประชุม                | `packages/meeting` (pure), SpaceDO, `Meeting.tsx`                                              | `packages/meeting/test`, worker, e2e              |
| HTTP endpoint           | `apps/worker/src/index.ts`                                                                     | `apps/worker/test`                                |
| หน้าจออย่างเดียว           | `apps/web/src/ui`, `apps/web/src/styles`                                                       | `apps/web/test`, e2e                              |

กติกาพื้นฐาน: TypeScript strict ห้าม `any` · ทุกข้อความมี Valibot schema จำกัดขนาดและ rate limit · Durable Object ใช้ alarm ห้าม `setInterval` · ไม่เชื่อ id ใน message · ไม่มีเงินจริง ไม่มีเกมการพนัน

## 5. ตรวจในเครื่อง

```bash
pnpm format                                 # Biome
pnpm lint && pnpm typecheck && pnpm test    # ทุกครั้ง
pnpm e2e --project=chrome                   # ถ้าแตะ UI, WebRTC หรือข้อความ (รันแยกจาก unit test)
```

แก้ `apps/worker/wrangler.jsonc`: รัน `pnpm --filter @tangwong/worker types` แล้ว commit `worker-configuration.d.ts` ด้วย

## 6. Commit, push, เปิด pull request

```bash
git commit -m "Add a lock to the meeting room"     # ภาษาอังกฤษแบบสั่งงาน
git push -u origin feat/meeting-lock
gh pr create                                       # หรือเปิดจากหน้าเว็บ GitHub
```

- กรอก template: ทำอะไรและทำไม, ทดสอบยังไง, checklist · ใส่ `Closes #123`
- แก้หน้าจอ: แนบภาพเดสก์ท็อปและมือถือ · อยากได้ความเห็นเร็วเปิดเป็น **Draft** ก่อน
- **ชื่อ PR กลายเป็น commit บน `main`** ตั้งให้เหมือน commit message

## 7. CI, preview และ review

| Check               | ทำอะไร                                                                | บังคับ |
| ------------------- | --------------------------------------------------------------------- | ---- |
| `check`             | lint, worker types, typecheck, unit + integration test, งบขนาด bundle | ✅   |
| `e2e`               | สองคนจริง + WebRTC ทั้ง Chrome และ WebKit                                | ✅   |
| `dependency-review` | dependency ที่เพิ่มต้องไม่มีช่องโหว่ (moderate ขึ้นไป) และไม่ใช่ GPL/AGPL          | ✅   |
| `preview`           | deploy branch นี้แยกข้อมูล (เริ่มว่าง) แล้ว comment ลิงก์ใน PR                  | —    |
| CodeQL              | สแกนความปลอดภัย                                                        | —    |

- e2e พัง: ดาวน์โหลด artifact `playwright-traces-<ชุด>` (e2e แบ่ง 4 ชุด) แล้ว `pnpm --filter @tangwong/web exec playwright show-trace <zip>`
- code owner รีวิว · ตอบทุก comment, push แก้เป็น commit ใหม่ แล้วกดขอรีวิวอีกรอบ (push ใหม่ล้าง approve เดิม) · comment `nit:` ไม่บังคับแก้
- `main` เดินหน้าไปแล้ว: กด **Update branch** ใน PR

## 8. Merge

maintainer กด **Merge when ready** PR เข้า merge queue ซึ่งรัน `check` + `e2e` อีกรอบบน `main` ล่าสุด ผ่านแล้วจึง squash เข้า `main` (ทีละ PR) · ตกคิวเพราะชนกับ PR อื่น: แก้แล้วเข้าคิวใหม่ · branch ถูกลบให้อัตโนมัติ

release notes แบ่งหมวดจาก label ที่ได้จากชื่อ branch (`feat/`, `fix/`, `docs/`) จึงควรตั้งชื่อ branch ตามแบบ

## 9. Deploy (อัตโนมัติ)

```
merge queue ─► merge ─► CI บน main (check ─► e2e) ─► wrangler deploy --tag <commit> ─► smoke test ─► ขึ้นจริง
```

- smoke test รอจน `https://tangwong.biggo-analytics.dev/api/health` รายงาน commit ของคุณใน `version.tag` แล้วตรวจหน้าเว็บ assets และ header ความปลอดภัย
- ดูได้ที่ **Actions → CI** หรือ **Environments → production** บน GitHub · คนที่เปิดแอปค้างไว้ได้เวอร์ชันใหม่เมื่อโหลดหน้าใหม่
- **ถ้าพัง** maintainer rollback (`npx wrangler rollback`) และ revert PR บน GitHub ให้ `main` ตรงกับ production แล้วแก้ผ่าน PR ใหม่

---

## งานที่ต้องระวังเป็นพิเศษ

บอกใน PR เมื่อ:

- **เพิ่ม secret หรือ binding**: maintainer ต้องตั้งบน Cloudflare _ก่อน_ merge ไม่งั้น production พังทันทีที่ merge
- **เพิ่ม Durable Object หรือ migration**: ต้องมี ADR · rollback ข้าม migration ไม่ได้
- **เปลี่ยนวิธีเก็บข้อมูล**: บ้านที่สร้างก่อนหน้าต้องยังเปิดได้
- **เปลี่ยนข้อความระหว่าง client กับ server**: คนที่ยังเปิดแอปเวอร์ชันเก่าต้องไม่พัง
- **เก็บข้อมูลส่วนตัวเพิ่ม**: อัปเดตหน้า `/privacy`, การลบข้อมูลตัวเอง และ `SECURITY.md`

เจอปัญหาความปลอดภัย: อย่าเปิด issue แจ้งแบบส่วนตัวตาม [`SECURITY.md`](../SECURITY.md)
