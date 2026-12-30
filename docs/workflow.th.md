# จากไอเดียถึง production: ขั้นตอนการแก้ไขหรือเพิ่มฟีเจอร์ในตั้งวง

> ภาษาไทย · [English](workflow.en.md)

เอกสารนี้สรุปในหน้าเดียวว่าการแก้บั๊กหรือฟีเจอร์ใหม่เดินทางจากเครื่องของคุณไปถึง https://tangwong.biggo-analytics.dev อย่างไร คู่มือฉบับเต็มอยู่ใน [`CONTRIBUTING.md`](../CONTRIBUTING.md) และคู่มือสำหรับผู้รีวิวอยู่ใน [`MAINTAINING.md`](MAINTAINING.md)

```
 1 เตรียมเครื่อง ─► 2 Issue ─► 3 Branch ─► 4 เขียนโค้ดและ test ─► 5 ตรวจในเครื่อง ─► 6 Pull request
                                                                                   │
     9 Production ◄─ smoke test ◄─ deploy ◄─ 8 Squash merge ◄─ 7 CI, preview และ review
```

**กฎสองข้อที่กำหนดทุกขั้นตอน**

1. ทุกการเปลี่ยนแปลงบน `main` ต้องผ่าน pull request (PR) ห้ามทุกคน push ตรง โดยปกติ code owner ต้องอนุมัติ PR ต้องผ่าน `check`, `e2e` และ `dependency-review` แล้วเข้า merge queue ดูข้อยกเว้นในขั้นตอนที่ 8
2. **merge แล้วจะ deploy ขึ้น production โดยอัตโนมัติ** สิ่งที่ merge จึงต้องพร้อมให้ผู้ใช้จริงใช้งาน

---

## 1. เตรียมเครื่อง (ครั้งเดียว)

ต้องมี Node.js 22.12 ขึ้นไป, pnpm (`corepack enable`), [rustup](https://rustup.rs/) และ Google Chrome สำหรับ e2e ไม่ต้องมีบัญชี Cloudflare

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # ผู้ที่ไม่มีสิทธิ์ write ให้ fork ก่อน แล้ว clone fork ของตนเอง
cd tangwong && pnpm install
pnpm art                                                     # คัดลอกภาพจาก repository ส่วนตัว tangwong-art (ต้องมีสิทธิ์อ่าน)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars          # ใส่ SESSION_SECRET แบบสุ่ม ยาวอย่างน้อย 32 ตัวอักษร
pnpm dev                                                     # http://localhost:5173 (hot reload)
```

- หากไม่มีสิทธิ์อ่าน repository ภาพ ให้ใช้ `pnpm art --placeholders` เพื่อพัฒนาและทดสอบ ส่วน[การ build เพื่อเผยแพร่](DEPLOY.md) ต้องใช้ภาพจริง
- `pnpm dev` สร้างโมดูล Wasm ของ Worker และของเว็บด้วย[ชุดเครื่องมือ Rust ที่กำหนดไว้](../apps/worker/rust/rust-toolchain.toml) หากแก้ Rust ระหว่างรันเซิร์ฟเวอร์ ให้สั่ง `pnpm run wasm:build` อีกครั้ง
- ทดลองเป็นผู้ใช้สองคนในเครื่องเดียว: รัน `pnpm start` แล้วเปิด `http://127.0.0.1:8787` และ `http://localhost:8787` คู่กัน
- **ไม่ต้องการติดตั้งเครื่องมือในเครื่อง**: ที่หน้า repository เลือก Code → Codespaces → Create codespace (ผู้ที่ไม่มีสิทธิ์ write ให้ fork ก่อน) Codespace จะติดตั้ง dependency สร้าง Wasm และสร้าง `.dev.vars` ให้ แล้วรัน `pnpm dev` ได้ทันที Codespaces ใช้โควตาฟรีของบัญชี GitHub ของผู้สร้าง เมื่อใช้เสร็จให้กด Stop

## 2. เลือกหรือเสนองาน

- การแก้ไขเล็กน้อยเริ่มทำได้ทันที งานขนาดใหญ่ (ฟีเจอร์ เกม message ใหม่ระหว่าง client กับ server, Durable Object ใหม่ หรือการเปลี่ยนรูปแบบข้อมูลที่เก็บ) **ต้องเปิด issue เพื่อหารือแนวทางก่อน**
- งานที่เหมาะสำหรับผู้เริ่มต้นติด label `good first issue` หรือ `help wanted` เมื่อเริ่มทำ ให้แสดงความเห็นใน issue เพื่อไม่ให้ทำซ้ำกัน
- อ่านบริบทได้ที่ [README](../README.md), [`ROADMAP.md`](plan/ROADMAP.md), [`tech-stack.md`](design/tech-stack.md) และส่วนท้ายของ [`DEVLOG.md`](../DEVLOG.md)

## 3. สร้าง branch

```bash
git switch -c feat/meeting-lock        # feat/ fix/ docs/ chore/ ตามด้วยชื่อสั้น ๆ
```

สมาชิกทีมสร้าง branch ใน repository นี้ (ได้ preview อัตโนมัติ) ผู้ร่วมพัฒนาอื่นทำงานใน fork

## 4. เขียนโค้ดและ test

| หากแก้ไข                   | โค้ดอยู่ที่                                                                                                                                                                                                        | test อยู่ที่                                                                    |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| เกมใหม่                    | `packages/game-<id>`, ลงทะเบียนใน `packages/games` และหน้าจอใน `apps/web/src/games/<id>` (ดู [`docs/games`](games/README.md))                                                                                    | ในแพ็กเกจ (`checkGameModule`), Worker และ e2e                                |
| ฟีเจอร์ในบ้านหรือ message ใหม่ | schema ใน `packages/protocol`, logic ใน `apps/worker/src/space-do.ts` หรือในไฟล์ที่ไฟล์นี้เรียก (เช่น `leave.ts`), UI ใน `apps/web/src/ui`                                                                             | `packages/protocol/test`, `apps/worker/test`, e2e                           |
| บอร์ดงาน                   | `tasks.ts` และ `task-logic.ts` ใน `packages/protocol/src`, `tasks.ts` และ `task-*.ts` ใน `apps/worker/src`, หน้าจอใน `apps/web/src/ui/tasks`                                                                   | `packages/protocol/test`, `apps/worker/test` และ e2e ในไฟล์ที่ชื่อขึ้นต้นด้วย `task` |
| พื้นที่ทีม                     | `team*.ts` ใน `packages/protocol/src`, `team-*.ts` ใน `apps/worker/src`, หน้าจอใน `apps/web/src/ui/team`                                                                                                       | `packages/protocol/test`, `apps/worker/test` และ e2e ในไฟล์ที่ชื่อขึ้นต้นด้วย `team` |
| ห้องประชุม                  | `packages/meeting` (pure), SpaceDO และ `apps/web/src/ui/Meeting.tsx`                                                                                                                                          | `packages/meeting/test`, Worker และ e2e                                     |
| การถอดเสียงและผู้ช่วยประชุม    | `apps/speech` ([Worker ส่วนตัว](../apps/speech/README.th.md)), `apps/asr` ([บริการบนเครื่อง GPU](../apps/asr/README.th.md) ซึ่งไม่บังคับ), `meeting-speech.ts`, `standup-*.ts` และ `meet-plan*.ts` ใน `apps/worker/src` | ข้างโค้ดใน `apps/speech` และ `apps/asr` กับ `apps/worker/test`                 |
| HTTP endpoint             | `apps/worker/src/index.ts` หรือไฟล์ `*-routes.ts` ของเรื่องนั้น                                                                                                                                                     | `apps/worker/test`                                                          |
| การคำนวณใน Worker         | `apps/worker/rust/src` และโค้ดเชื่อมต่อใน `apps/worker/src` ([ADR 0034](adr/0034-rust-wasm.md))                                                                                                                   | ทดสอบใน Rust และเทียบผลใน `apps/worker/test`                                 |
| แผงใหม่บนเว็บ               | `pnpm run module <ชื่อ>` สร้างให้ใน `apps/web/src/modules` ([คู่มือ](modules.md))                                                                                                                                    | `apps/web/test/<ชื่อ>-panel.test.tsx` ซึ่งสร้างมาพร้อมกัน                          |
| หน้าจออย่างเดียว             | `apps/web/src/ui` และ `apps/web/src/styles`                                                                                                                                                                   | `apps/web/test` และ e2e                                                     |
| ภาพหรือเฟอร์นิเจอร์           | tangwong-art แล้วตามด้วย `art.lock`, `art.manifest` และรายการใน `apps/web/src/art` ([`art.md`](art.md#การเปลี่ยนหรือเพิ่มภาพ))                                                                                       | `apps/web/test` (`pack-items.test.ts` เทียบรายการกับภาพ)                      |
| แอปบนเครื่อง                | [`apps/apple`](../apps/apple/README.md), [`apps/android`](../apps/android/README.md) หรือ [`apps/windows`](../apps/windows/README.md)                                                                          | อยู่กับแอปนั้น ตามคู่มือของแอป                                                      |

กติกาพื้นฐาน: TypeScript แบบ strict ห้ามใช้ `any` · ทุก message มี Valibot schema จำกัดขนาด และจำกัดอัตรา · Durable Object ใช้ alarm ห้ามใช้ `setInterval` · ห้ามเชื่อ id ที่อยู่ใน message · ไม่มีเงินจริงและไม่มีเกมการพนัน · ห้าม commit ไฟล์ภาพ

ทุก branch `feat/` และ `fix/` ต้องเพิ่มรายการใน[หน้ามีอะไรใหม่](updates.md) ทั้งภาษาไทยและอังกฤษ บอกด้วยคำง่าย ๆ ว่าอะไรเปลี่ยนไป CI เทียบไฟล์กับ `main` และไม่ให้ผ่านถ้าไม่มีรายการใหม่ ให้เว้น `day` เป็น `null` ขั้น deploy จะใส่วันที่ให้ ส่วน branch `docs/` และ `chore/` ไม่ต้องเพิ่มรายการ

## 5. ตรวจในเครื่อง

```bash
pnpm format                                 # จัดรูปแบบด้วย Biome
pnpm run wasm:test                          # เมื่อแก้ Rust ให้ตรวจรูปแบบ ทดสอบแบบ native และรัน Clippy
pnpm lint && pnpm architecture              # รันทุกครั้ง: รูปแบบโค้ด และโฟลเดอร์ใด import อะไรได้
pnpm typecheck && pnpm test                 # รันทุกครั้ง (test วัด coverage และต้องผ่านเกณฑ์)
node scripts/updates.mjs check              # เมื่อเพิ่มรายการในหน้ามีอะไรใหม่
pnpm e2e --project=chrome                   # เมื่อแก้ UI, WebRTC หรือ message (รันแยกจาก unit test)
```

หากแก้ `apps/worker/wrangler.jsonc` ให้รัน `pnpm --filter @tangwong/worker types` แล้ว commit `worker-configuration.d.ts` ไปด้วย

ชุดที่ใช้เวลานานให้ GitHub รันแทนได้ เปิด PR เป็น Draft แล้วดูผลที่นั่น ทุกชุดอธิบายไว้ใน [`testing.md`](testing.md)

## 6. Commit, push และเปิด pull request

```bash
git commit -m "Add a lock to the meeting room"     # ภาษาอังกฤษ รูปประโยคคำสั่ง
git push -u origin feat/meeting-lock
gh pr create                                       # หรือเปิดจากหน้าเว็บ GitHub
```

- กรอกแบบฟอร์ม PR: ทำอะไรและเพราะเหตุใด ทดสอบอย่างไร และ checklist ใส่ `Closes #<หมายเลข issue>` หากมี
- หากแก้หน้าจอ ให้แนบภาพหน้าจอเดสก์ท็อปและมือถือในคำอธิบาย PR หากต้องการความเห็นเร็ว ให้เปิดเป็น **Draft** ก่อน
- **ชื่อ PR จะกลายเป็น commit บน `main`** จึงต้องตั้งชื่อแบบเดียวกับ commit message

## 7. CI, preview และ review

| Check                   | สิ่งที่ตรวจ                                                                                                                                                                                             | บังคับ      |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------- |
| `check`                 | ข้อมูลลับและภาพใน git, ไฟล์ข่าวของแอป, ช่องโหว่ที่รู้จัก, การ import, lint, type ของ Worker, typecheck, Wasm, การถอดเสียง, unit และ integration test พร้อม coverage, งบขนาดไฟล์, ลอง deploy แบบไม่ส่งจริง และซ้อมกู้ข้อมูล | ใช่        |
| `kernels`               | ตรวจ Rust เทียบผล Wasm ใน workerd วัดเวลาใน Node และทดสอบโหลดการเคลื่อนที่                                                                                                                                | ผ่าน `e2e` |
| `e2e`                   | ตรวจผล `check`, `kernels`, `dependency-review` ถ้ามี และเบราว์เซอร์ทั้ง 16 ชุดรวมเสียงและการประชุม                                                                                                           | ใช่        |
| `dependency-review`     | dependency ที่เพิ่มต้องไม่มีช่องโหว่ระดับ moderate ขึ้นไป และไม่ใช้สัญญาอนุญาต GPL หรือ AGPL                                                                                                                         | ใช่        |
| `preview`               | deploy branch นี้โดยแยกข้อมูล (เริ่มว่าง) แล้วแสดงลิงก์ใน PR                                                                                                                                                  | ไม่        |
| CodeQL                  | สแกนความปลอดภัยของโค้ด แยกตามภาษา การวิเคราะห์ Swift อาจยังรันอยู่แม้ทุกอย่างที่บังคับผ่านแล้ว                                                                                                                       | ไม่        |
| Apple, Android, Windows | สร้างและตรวจแอปหนึ่งตัว เฉพาะเมื่อไฟล์ของแอปนั้นเปลี่ยน                                                                                                                                                        | ไม่        |

- check ที่ไม่บังคับจะไม่ขวางการ merge ถ้าเป็นสีแดงจึงต้องดูเอง โดยเฉพาะเมื่อแก้แอป
- PR จาก fork ไม่ได้รับ secret ของ CI จึง build และ test ด้วยภาพตัวแทน (`check` และ `e2e`) และไม่มี preview ผู้รีวิวจะตรวจหน้าตากับภาพจริงในเครื่อง
- เมื่อการทดสอบเบราว์เซอร์ไม่ผ่าน ให้ดาวน์โหลด artifact `playwright-traces-<หมายเลข shard>` แล้วเปิดด้วย `pnpm --filter @tangwong/web exec playwright show-trace <ไฟล์ zip>`
- code owner เป็นผู้รีวิว ให้ตอบทุกความเห็น push การแก้ไขเป็น commit ใหม่ แล้วขอรีวิวอีกครั้ง (push ใหม่ยกเลิกการอนุมัติเดิม) ความเห็นที่ขึ้นต้นด้วย `nit:` ไม่บังคับแก้
- หาก `main` มี commit ใหม่ ให้กด **Update branch** ใน PR

### workflow ทั้งหมด

| Workflow                                                                | ทำงานเมื่อ                                                                     | ทำอะไร                                                                                               |
| ----------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| [CI](../.github/workflows/ci.yml)                                       | PR, merge queue, merge เข้า `main` และสั่งด้วยมือ                                 | check ด้านบน และ deploy ด้วยเมื่อเป็น `main`                                                              |
| [Preview](../.github/workflows/preview.yml)                             | PR จาก branch ใน repository นี้ ยกเว้นของ Dependabot                            | deploy PR โดยมีข้อมูลของตัวเอง ทดสอบ แล้วลงลิงก์ และลบเมื่อปิด PR                                              |
| [Label](../.github/workflows/label.yml)                                 | PR จาก branch ใน repository นี้ ยกเว้นของ Dependabot                            | ติด label ตามชื่อ branch และไฟล์ที่แก้                                                                      |
| [Apple](../.github/workflows/apple.yml)                                 | PR และการ merge ที่แก้แอป Apple และสั่งด้วยมือ                                      | ทดสอบแอป Mac ตัวติดตั้ง และระบบอัปเดต กับแอป iPhone ใน Simulator                                           |
| [Android](../.github/workflows/android.yml)                             | PR และการ merge ที่แก้แอป Android และสั่งด้วยมือ                                    | ทดสอบแอป สร้าง APK แล้วเปิดใน emulator                                                                  |
| [Windows](../.github/workflows/windows.yml)                             | PR และการ merge ที่แก้แอป Windows และสั่งด้วยมือ                                    | สร้างตัวติดตั้ง ติดตั้งแอป ตรวจ แล้วถอนการติดตั้ง                                                                |
| [Rust portability](../.github/workflows/rust-platforms.yml)             | PR และการ merge ที่แก้ Rust หรือสคริปต์สร้าง, ทุกวันอาทิตย์ 04:17 น. เวลาไทย และสั่งด้วยมือ | รันเทสต์ Rust แบบ native และสร้าง Wasm ทั้งสามโมดูลบน Windows, Linux ARM64 และ macOS ส่วน Linux x64 อยู่ใน CI |
| [Android audio measurement kit](../.github/workflows/android-audio.yml) | PR และการ merge ที่แก้การประมวลผลเสียงไมค์หรือสคริปต์วัดผล และสั่งด้วยมือ                 | ตรวจสคริปต์ที่เทียบตัวกรองเสียงไมค์สองแบบบนโทรศัพท์ และรวมเป็นชุดให้เมื่อรันบน `main` ([วิธีวัด](rust-wasm.md))         |
| [Release Mac app](../.github/workflows/mac-release.yml)                 | สั่งด้วยมือบน `main`                                                             | ลงนาม ส่งให้ Apple รับรอง แล้วเผยแพร่แอป Mac                                                              |
| [Production monitoring](../.github/workflows/monitor.yml)               | ทุกชั่วโมงที่นาทีที่ 17 และสั่งด้วยมือ                                                   | อ่าน production ด้วย smoke test ดูพื้นที่เก็บไฟล์ และตรวจช่องโหว่ที่รู้จักวันละครั้ง                                    |
| [Slack CI alerts](../.github/workflows/ci-slack.yml)                    | หลัง CI, Production monitoring และ Apple และสั่งด้วยมือ                           | ส่งผลไปที่ Slack ([ผลใดบ้าง](MAINTAINING.md#slack-ci-alerts))                                            |
| [Scorecard](../.github/workflows/scorecard.yml)                         | merge เข้า `main`, ทุกวันจันทร์ 09:00 น. เวลาไทย และสั่งด้วยมือ                       | ให้คะแนนการป้องกัน supply chain ของ repository                                                          |

PR ที่แก้ส่วนของเว็บหรือการเข้าสู่ระบบที่แอปพึ่งพาจะเริ่ม workflow ของแอปนั้นด้วย ส่วน CodeQL ไม่มีไฟล์ในนี้ เพราะเป็นการตั้งค่าของ GitHub เองที่ [`scripts/github-setup.sh`](../scripts/github-setup.sh) เปิดไว้

## 8. Merge

maintainer กด **Merge when ready** แล้ว PR จะเข้า merge queue ซึ่งรัน `check`, `kernels` และ `e2e` อีกครั้งบน `main` ล่าสุด เมื่อผ่านจึง squash เข้า `main` ทีละ PR หาก PR หลุดจากคิวเพราะขัดกับ PR อื่น ให้แก้ไขแล้วนำเข้าคิวใหม่ branch ของ PR จะถูกลบอัตโนมัติ

เมื่อ `chaiyaphum` สั่ง merge อย่างชัดเจน ให้ข้ามการรีวิวและคิวได้เฉพาะ PR ที่บัญชีนี้เปิดเองใน `github.com/biggo-analytics/tangwong` ใช้[คำสั่ง squash ที่ตรวจเงื่อนไข](MAINTAINING.md#การ-merge-pr-โดยข้ามกฎ) หลังผลตรวจบังคับทั้งหมดผ่านบน head SHA ที่ระบุ สำหรับ PR ของผู้อื่น ให้รีวิว อนุมัติเมื่อพร้อม แล้วใช้คิวตามปกติ ห้ามอนุมัติ PR ของตัวเอง คำสั่งนี้อ่านอย่างเดียวจนกว่าจะใส่ `--merge`

```bash
node scripts/merge-own-pr.mjs <หมายเลข PR> <SHA เต็มของ commit ที่ทดสอบแล้ว>            # ตรวจทุกข้อ ไม่เปลี่ยนอะไร
node scripts/merge-own-pr.mjs <หมายเลข PR> <SHA เต็มของ commit ที่ทดสอบแล้ว> --merge    # ตรวจอีกครั้ง แล้ว squash merge
```

release notes แบ่งหมวดตาม label ที่ได้จากชื่อ branch (`feat/`, `fix/`, `docs/`) จึงควรตั้งชื่อ branch ตามรูปแบบ ส่วน pull request จาก fork นั้น maintainer จะติด label ให้

## 9. Deploy (อัตโนมัติ)

```
main ─► check + kernels + 16 shard ─► e2e ─► staging (ถ้าเปิดไว้) ─► deploy ─► smoke และตรวจข่าวอัปเดต
```

- CI สร้าง Wasm ของ Worker และไฟล์เว็บใหม่ ส่งบริการถอดเสียงส่วนตัวขึ้นระบบและทดสอบก่อน deploy แอป จากนั้นตรวจ ID รุ่นและ tag ของ commit ที่ `/api/health` บน workers.dev ตรวจไฟล์เว็บและ security header ตรวจการตอบสนองของโดเมนสาธารณะแยกต่างหาก และเทียบ[ข่าวอัปเดต](updates.md) ที่เผยแพร่จริง
- เวลาตั้งแต่ merge จนขึ้น production ขึ้นกับความยาวของคิวและเวลาที่ e2e ใช้ ติดตามได้ที่ **Actions → CI** หรือ **Environments → production** บน GitHub
- ผู้ที่เปิดตั้งวงค้างไว้จะรู้เองว่ามีรุ่นใหม่ หน้าเว็บอ่าน `/build.json` เมื่อเปิด เมื่อกลับมาที่หน้าเดิม และทุกนาทีในเบราว์เซอร์หรือ PWA ที่ติดตั้งไว้ ส่วนแอป Mac, iPhone, Android และ Windows อ่านทุก 10 วินาทีขณะที่มองเห็นแอป จากนั้นแถบ **มีเวอร์ชันใหม่** จะขึ้นพร้อมปุ่ม **โหลดใหม่**
  - ระหว่างคุยสาย เบราว์เซอร์แนะนำให้รอวางสายก่อน และมีปุ่ม **โหลดเลย** ส่วนแอปไม่แสดงปุ่มจนกว่าจะวางสายและปิดไมค์ กล้อง และการแชร์จอ
  - มีเฉพาะแอปที่โหลดใหม่เอง รุ่นละหนึ่งครั้ง และเฉพาะหน้าแรกที่ยังไม่มีใครแตะ ในบ้านให้บันทึกงานที่พิมพ์ค้างไว้แล้วกดโหลดใหม่เอง
  - ถ้าแก้โค้ดของตัวแอป ต้อง[ออกรุ่นของแอปนั้น](MAINTAINING.md#การออกรุ่นของแอป)
- **หากเกิดปัญหา** ตรวจรุ่นที่ให้บริการและสรุปผล CI ก่อน ระบบย้อนรุ่นอัตโนมัติเฉพาะปัญหาหน้าเว็บที่ยืนยันแล้วเท่านั้น หากแก้ Worker ให้ทำตาม[ขั้นตอนย้อนรุ่นด้วยตนเอง](MAINTAINING.md#rollback)

---

## งานที่ต้องระมัดระวังเป็นพิเศษ

ให้ระบุใน PR เมื่อ

- **เพิ่ม secret หรือ binding**: maintainer ต้องตั้งค่าบน Cloudflare _ก่อน_ merge มิฉะนั้น production จะเสียทันทีที่ merge
- **เพิ่ม Durable Object หรือ migration**: ต้องมี ADR และ rollback ข้าม migration ไม่ได้
- **เปลี่ยนวิธีเก็บข้อมูล**: บ้านที่สร้างก่อนหน้าต้องยังเปิดได้ และรายการ `MIGRATIONS` ใน `apps/worker/src/space-schema.ts` เพิ่มได้ที่ท้ายรายการเท่านั้น
- **เปลี่ยน message ระหว่าง client กับ server**: ผู้ที่ยังเปิดแอปเวอร์ชันเก่าต้องใช้งานได้ต่อ ให้เพิ่ม message ชนิดใหม่หรือฟิลด์ที่ไม่บังคับ ห้ามเปลี่ยนหรือลบฟิลด์เดิม ([กฎทั้งหมด](../packages/protocol/README.md#adding-a-message-without-breaking-old-clients) ภาษาอังกฤษ)
- **เปลี่ยนสิ่งที่แอปบนเครื่องพึ่งพา** เช่น การเข้าสู่ระบบหรือแถบแจ้งรุ่นใหม่: ผู้ใช้อยู่กับแอปรุ่นเก่าจนกว่าจะติดตั้งรุ่นใหม่
- **เก็บข้อมูลส่วนบุคคลเพิ่ม**: อัปเดตหน้า `/privacy`, การลบข้อมูลของตนเอง และ `SECURITY.md`
- **เปลี่ยนภาพ**: ภาพอยู่ใน tangwong-art ให้ commit เฉพาะ `art.lock`, `art.manifest` และไฟล์อื่นที่ไม่ใช่ภาพ

หากพบปัญหาความปลอดภัย ห้ามเปิด issue สาธารณะ ให้แจ้งแบบส่วนตัวตาม [`SECURITY.md`](../SECURITY.md)
