# การร่วมพัฒนาตั้งวง (Contributing)

> ภาษาไทย · [English](CONTRIBUTING.en.md)

ขอบคุณที่สนใจร่วมพัฒนาตั้งวง (TangWong) เอกสารนี้อธิบายวิธีทำงานร่วมกัน ตั้งแต่การเลือกงานจนถึงการ deploy ขึ้น production

| ต้องการ                         | อ่าน                                                                                                                                       |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| สรุปขั้นตอนทั้งหมดในหน้าเดียว         | [`docs/workflow.th.md`](docs/workflow.th.md) · [English](docs/workflow.en.md)                                                             |
| คู่มือสำหรับผู้รีวิวและผู้ดูแลระบบ        | [`docs/MAINTAINING.md`](docs/MAINTAINING.md)                                                                                              |
| แต่ละฟีเจอร์ทำอะไรให้ผู้ใช้           | [`docs/guide`](docs/guide/README.md)                                                                                                      |
| บทบาทและวิธีตัดสินใจในโครงการ      | [`GOVERNANCE.md`](GOVERNANCE.md)                                                                                                          |
| ช่องทางถามคำถามและขอความช่วยเหลือ | [`SUPPORT.md`](SUPPORT.md)                                                                                                                |
| เหตุผลเบื้องหลังกระบวนการนี้         | [ADR 0017](docs/adr/0017-contribution-flow-and-continuous-deployment.md) และ [ADR 0018](docs/adr/0018-github-features-for-open-source.md) |

ผู้ร่วมพัฒนาทุกคนต้องปฏิบัติตาม[จรรยาบรรณของโครงการ (Code of Conduct)](CODE_OF_CONDUCT.md)

## หลักสำคัญสามข้อ

1. **การเปลี่ยนแปลงทุกอย่างเข้าสู่ `main` ผ่าน pull request (PR) เท่านั้น** รวมถึงงานของ maintainer ไม่มีผู้ใดสามารถ push เข้า `main` โดยตรงได้
2. **merge แล้ว deploy ขึ้น production โดยอัตโนมัติ** ที่ https://tangwong.biggo-analytics.dev ทุกสิ่งที่ merge จึงต้องพร้อมให้ผู้ใช้จริงใช้งาน
3. **ห้าม commit ไฟล์ภาพใด ๆ ใน repository นี้** ภาพ pixel art ส่วนใหญ่มีสัญญาอนุญาตที่ห้ามแจกจ่ายต่อ จึงเก็บไว้ใน repository ส่วนตัว (ดูหัวข้อ "ภาพ pixel art" ด้านล่าง)

## ภาพรวมขั้นตอน

```
 issue (หารือก่อน หากเป็นงานขนาดใหญ่)
   │
   ▼
 branch หรือ fork ──► commit ──► pull request
                                   │
                                   ├─ CI: check + kernels + 16 shard ─► e2e       ต้องผ่าน
                                   ├─ dependency-review                           ต้องผ่าน
                                   ├─ preview (เฉพาะ branch ใน repository นี้)      ไม่บังคับ
                                   └─ review: code owner อนุมัติ และ resolve ความเห็นครบ
                                   │
                                   ▼
          merge queue: check + kernels + 16 shard ─► e2e บน main ล่าสุด ─► squash merge เข้า main
                                   │
                                   ▼
          CI บน main: check + kernels + 16 shard ─► e2e ─► deploy production ─► smoke test
```

## 1. เลือกงาน

- งานที่เหมาะสำหรับผู้เริ่มต้นติด label `good first issue` งานที่ต้องการผู้ช่วยติด label `help wanted`
- งานขนาดใหญ่ต้องเปิด issue เพื่อหารือแนวทางก่อนเขียนโค้ด เพื่อป้องกันงานซ้ำซ้อนหรือต้องรื้อทำใหม่ งานขนาดใหญ่ได้แก่
  - ฟีเจอร์ใหม่ หรือเกมใหม่
  - การเปลี่ยน message ที่ส่งระหว่าง client กับ server
  - Durable Object ใหม่ (Durable Object คืออ็อบเจ็กต์บน Cloudflare ที่เก็บสถานะของบ้าน โต๊ะเกม และข้อมูลอื่น)
  - การเปลี่ยนรูปแบบข้อมูลที่จัดเก็บ
- เมื่อเริ่มทำงาน ให้แสดงความเห็นใน issue เพื่อแจ้งผู้อื่น แล้ว maintainer จะ assign issue ให้
- ก่อนเริ่ม ควรอ่าน [README](README.md) ([ฉบับภาษาไทย](README.th.md)), [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md), [`docs/design/tech-stack.md`](docs/design/tech-stack.md) และส่วนท้ายของ [`DEVLOG.md`](DEVLOG.md)
- หากต้องการรู้ว่าต้องแก้ไฟล์ใดและวาง test ไว้ที่ใด ดูตารางใน [`docs/workflow.th.md`](docs/workflow.th.md#4-เขียนโค้ดและ-test)
- ผู้ที่ต้องการเขียนเกมใหม่ให้อ่าน [`docs/games`](docs/games/README.md) ซึ่งอธิบายสัญญาของโมดูลเกม ตัวอย่าง และวิธีทดสอบ

## 2. เตรียมเครื่อง

### สิ่งที่ต้องมี

| เครื่องมือ                                          | รุ่น                                       | หมายเหตุ                                       |
| ------------------------------------------------ | ---------------------------------------- | --------------------------------------------- |
| Node.js                                          | 22.12 ขึ้นไป (`engines` ใน `package.json`) |                                               |
| pnpm                                             | ตาม `packageManager` ใน `package.json`   | เปิดใช้ด้วย `corepack enable`                    |
| [rustup](https://rustup.rs/)                     | ติดตั้งรุ่นที่ระบุใน `rust-toolchain.toml`       | ใช้สร้างโมดูล Wasm ของ Worker และของเว็บ          |
| Google Chrome                                    | รุ่นปัจจุบัน                                  | ใช้เฉพาะ e2e โปรเจกต์ `chrome`                  |
| สิทธิ์อ่าน repository `biggo-analytics/tangwong-art` | —                                        | จำเป็นสำหรับการรันหน้าเว็บ (ดูหัวข้อ "ภาพ pixel art") |

ไม่ต้องมีบัญชี Cloudflare เพราะ `pnpm dev` รัน Worker ในเครื่องด้วย `wrangler dev` ส่วนแอป Mac, iPhone, Android และ Windows ใช้เครื่องมือของตัวเอง ซึ่งคู่มือของแต่ละแอปบอกไว้ ([Apple](apps/apple/README.md), [Android](apps/android/README.md), [Windows](apps/windows/README.md))

### ติดตั้งและรัน

```bash
git clone https://github.com/biggo-analytics/tangwong.git   # ผู้ที่ไม่มีสิทธิ์ write ให้ fork ก่อน แล้ว clone fork ของตนเอง
cd tangwong
pnpm install
pnpm art                                                     # คัดลอกภาพจาก tangwong-art (ต้องมีสิทธิ์อ่าน)
                                                             # ไม่มีสิทธิ์: pnpm art --placeholders
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# นำค่าที่ได้ไปใส่เป็น SESSION_SECRET ใน apps/worker/.dev.vars
pnpm dev                                                     # http://localhost:5173 (hot reload)
```

- `pnpm dev` สร้าง Wasm ตอนเริ่มทำงานโดยใช้ [รุ่น Rust และ target ที่กำหนดไว้](apps/worker/rust/rust-toolchain.toml) หากแก้ไฟล์ Rust ระหว่างรัน ให้สั่ง `pnpm run wasm:build` อีกครั้ง ดู [ADR 0034](docs/adr/0034-rust-wasm.md)
- `pnpm dev` เปิด Vite ที่พอร์ต 5173 และ Worker ที่พอร์ต 8787 โดย Vite ส่งต่อคำขอ `/api` ไปยัง Worker
- `apps/worker/.dev.vars` เก็บ secret สำหรับเครื่องของคุณเท่านั้น ห้าม commit (`.gitignore` กันไว้แล้ว) ค่าที่ไม่บังคับ เช่น TURN, การเข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ (LINE, Google, Facebook, Discord, Microsoft, GitHub) และ Web Push อธิบายไว้ใน `.dev.vars.example` และ [`docs/configuration.md`](docs/configuration.md)
- หากต้องการทดลองเป็นผู้ใช้สองคนในเครื่องเดียว ให้รัน `pnpm start` แล้วเปิด `http://127.0.0.1:8787` และ `http://localhost:8787` คู่กัน เบราว์เซอร์เก็บคุกกี้ของสองที่อยู่นี้แยกกัน

### ภาพ pixel art (repository ส่วนตัว)

ภาพส่วนใหญ่ของเกม เช่น บ้าน ห้อง พื้น ผนัง ของแต่งบ้าน และชิ้นส่วนตัวละคร มาจากชุดภาพของ LimeZu ที่ซื้อมา สัญญาอนุญาตให้ใช้ในเกมได้ แต่ห้ามแจกจ่ายไฟล์ต่อ ภาพเหล่านี้จึงเก็บใน repository ส่วนตัว `biggo-analytics/tangwong-art` และไม่อยู่ใน repository นี้ ส่วนอื่นบางส่วน เช่น ไพ่ ชิป และเสียง สร้างด้วยโค้ดใน repository นี้

`pnpm art` (`scripts/art.mjs`) ทำงานดังนี้

1. อ่าน commit ของ tangwong-art ที่ปักไว้ในไฟล์ `art.lock`
2. ดึงเฉพาะโฟลเดอร์ `app/` ของ commit นั้นมาไว้ที่ `.art-cache/tangwong-art`
3. คัดลอกเฉพาะไฟล์ภาพ (`.png`, `.webp`, `.jpg`, `.jpeg`, `.gif`, `.ico`) ไปยังพาธเดียวกันใน repository นี้ ไฟล์ที่ไม่ใช่ภาพจะไม่ถูกคัดลอก และไฟล์ที่ git ติดตามอยู่จะไม่ถูกเขียนทับ

| คำสั่ง                      | ผล                                                                               |
| ------------------------- | -------------------------------------------------------------------------------- |
| `pnpm art`                | คัดลอกภาพตาม commit ใน `art.lock` ทำหลัง clone และทุกครั้งที่ `art.lock` เปลี่ยน          |
| `pnpm art --check`        | ตรวจโดยไม่คัดลอกว่ามีภาพครบและ `art.manifest` ระบุไว้ครบทุกภาพ หากไม่ครบจะจบด้วยรหัส 1     |
| `pnpm art --update`       | เลื่อน `art.lock` ไปที่ `main` ล่าสุดของ tangwong-art คัดลอก แล้วเขียน `art.manifest` ใหม่ |
| `pnpm art --placeholders` | ไม่ต้องมีสิทธิ์: วาดภาพตัวแทนขนาดตรงกันให้ทุกไฟล์ที่ขาด (ดูด้านล่าง)                             |

การยืนยันตัวตนใช้ข้อมูลที่ git มีอยู่แล้ว เช่น หลัง `gh auth login` (หาก git ยังถามรหัสผ่าน ให้รัน `gh auth setup-git`) หากมี clone ของ tangwong-art อยู่แล้ว ให้ชี้ด้วยตัวแปร `TANGWONG_ART_DIR`

**ผู้ที่ไม่มีสิทธิ์อ่าน tangwong-art** ซึ่งในขณะนี้รวมถึงผู้ร่วมพัฒนาภายนอกทุกคน จะรัน `pnpm art` ไม่สำเร็จ ให้รัน `pnpm art --placeholders` แทน คำสั่งนี้วาดภาพตารางหมากรุกสีเทาโปร่งแสงขนาดตรงกันให้ทุกภาพที่ระบุใน [`art.manifest`](art.manifest) จึงรัน `pnpm dev`, `pnpm test` และ `pnpm e2e` ได้ครบ แต่บ้าน ตัวละคร และเฟอร์นิเจอร์จะเป็นสี่เหลี่ยมสีเทา รายละเอียดอยู่ใน [`docs/art.md`](docs/art.md#ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ)

CI ของ PR ที่มาจาก fork ทำแบบเดียวกัน GitHub ไม่ส่ง secret ให้ workflow ของ fork job `check` และ `e2e` จึง build และ test ด้วยภาพตัวแทน และไม่มี preview ผู้รีวิวจะตรวจหน้าตาของการเปลี่ยนแปลงกับภาพจริงก่อน merge

**การเพิ่มหรือเปลี่ยนภาพ** (สำหรับผู้มีสิทธิ์เขียน tangwong-art)

1. วางไฟล์ใหม่ที่ `app/<พาธเดียวกับใน repository นี้>` ใน tangwong-art แล้ว commit และ push ที่ tangwong-art
2. รัน `pnpm art --update` ใน repository นี้
3. commit `art.lock` และ `art.manifest` พร้อมรายการที่เกี่ยวข้องใน PR เดียวกัน เช่น `apps/web/src/art/chars.json` ส่วนแผ่นภาพเฟอร์นิเจอร์ใน `apps/web/src/art/pack` มีรายการชื่อเดียวกันสองไฟล์ ไฟล์หนึ่งอยู่ข้างกัน อีกไฟล์อยู่ใน `packages/protocol/src/pack` ภาพกับรายการต้องเปลี่ยนไปพร้อมกัน ไม่อย่างนั้นเกมจะวาดผิดชิ้น ([วิธีทำ](docs/art.md#การเปลี่ยนหรือเพิ่มภาพ))

สคริปต์ใน `apps/web/scripts/` ที่สร้างภาพจะเขียนผลลงพาธที่ git ไม่ติดตาม ให้นำไฟล์ที่ได้ไปเพิ่มใน tangwong-art ตามขั้นตอนข้างต้น

`.gitignore` กันไฟล์ภาพทุกนามสกุลไว้ และขั้น "No images are committed" ใน CI จะไม่ผ่านหากพบไฟล์ภาพที่ไม่ได้อยู่ใน `.github/allowed-images.txt` รายละเอียดเพิ่มเติมอยู่ใน [`docs/art.md`](docs/art.md), [`NOTICE.md`](NOTICE.md) และ [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)

### GitHub Codespaces

ใช้ได้โดยไม่ต้องติดตั้งเครื่องมือในเครื่อง

1. ที่หน้า repository (หรือ fork ของคุณ) เลือก Code → Codespaces → Create codespace
2. [`.devcontainer`](.devcontainer/devcontainer.json) ติดตั้ง Node 22, pnpm และ rustup รัน `pnpm install` และ `pnpm run wasm:build` แล้วพยายามรัน `pnpm art` (หากไม่มีสิทธิ์อ่าน tangwong-art จะวาดภาพตัวแทนแทน) จากนั้นสร้าง `apps/worker/.dev.vars` พร้อม `SESSION_SECRET` ใหม่ และเพิ่มที่อยู่ของ Codespace ใน `ALLOWED_ORIGINS`
3. รัน `pnpm dev` และเปิดพอร์ต 5173 จากแท็บ Ports

- หากต้องการให้ผู้อื่นทดลองด้วย ให้คลิกขวาที่พอร์ต → Port Visibility → Public และเปลี่ยนกลับเมื่อเลิกใช้
- e2e ต้องติดตั้งเบราว์เซอร์ก่อน: `pnpm --filter @tangwong/web exec playwright install --with-deps chrome webkit`
- Codespaces ใช้โควตาฟรีรายเดือนของบัญชี GitHub ของผู้สร้าง เมื่อใช้งานเสร็จให้กด Stop codespace

### Fork หรือ branch

| ผู้ร่วมพัฒนา                       | ทำงานที่                 | CI และ preview                                                                                  |
| ------------------------------ | ---------------------- | ----------------------------------------------------------------------------------------------- |
| ผู้มีสิทธิ์ write ใน repository (ทีม) | branch ใน repository นี้ | CI ครบทุกขั้น และได้ preview อัตโนมัติ                                                                 |
| ผู้ร่วมพัฒนาภายนอก                 | fork ของตนเอง          | fork ไม่ได้รับ secret ของ CI `check` และ `e2e` จึงรันด้วยภาพตัวแทน และไม่มี preview ผู้รีวิวตรวจหน้าตาในเครื่อง |

## 3. Branch และ commit

- ตั้งชื่อ branch ตามรูปแบบ `<ประเภท>/<เรื่อง>` เช่น `feat/meeting-lock`, `fix/offer-race`, `docs/contributing`, `chore/bump-wrangler`
- workflow `label` ติด label ให้ PR ตามชื่อ branch ([`.github/labeler.yml`](.github/labeler.yml)) และ release notes ใช้ label นี้แบ่งหมวด ([`.github/release.yml`](.github/release.yml))

| ชื่อ branch ขึ้นต้นด้วย                                    | label           | หมวดใน release notes |
| ---------------------------------------------------- | --------------- | -------------------- |
| `feat/`                                              | `enhancement`   | ฟีเจอร์                |
| `fix/`                                               | `bug`           | แก้ปัญหา               |
| `docs/` หรือ PR ที่แก้เฉพาะไฟล์ Markdown และไฟล์ใน `docs/` | `documentation` | เอกสาร               |
| คำอื่น เช่น `chore/`                                    | ไม่มี             | อื่น ๆ                 |

- เขียน commit message เป็นภาษาอังกฤษในรูปประโยคคำสั่ง (imperative mood) บรรทัดแรกยาวไม่เกินประมาณ 72 ตัวอักษร เช่น `Add a lock to the meeting room` ไม่ใช้ `Added ...` หรือ `feat: ...` หากเหตุผลของการเปลี่ยนแปลงไม่ชัดเจน ให้อธิบายในย่อหน้าถัดไป (ดูตัวอย่างจาก `git log`)
- PR ถูก squash เมื่อ merge **ชื่อ PR จะกลายเป็นชื่อ commit บน `main`** จึงต้องตั้งชื่อ PR ตามกฎเดียวกับ commit message ข้อความของ commit ย่อยใน PR จะรวมอยู่ในเนื้อความของ commit นั้นด้วย
- หากแก้ `apps/worker/wrangler.jsonc` ให้รัน `pnpm --filter @tangwong/worker types` และ commit `apps/worker/worker-configuration.d.ts` ไปด้วย CI ตรวจว่าไฟล์นี้ตรงกับ config โดยสร้างจากชื่อ key ใน `.dev.vars.example` หาก `.dev.vars` ของคุณมี key เพิ่มเติม ให้สร้างไฟล์ขณะที่ `.dev.vars` มี key ชุดเดียวกับ `.dev.vars.example`

## 4. ตรวจในเครื่องก่อนเปิด pull request

```bash
pnpm format                                   # จัดรูปแบบโค้ดด้วย Biome
pnpm run wasm:test                            # เมื่อแก้ Rust ตรวจรูปแบบ รันเทสต์ native และตรวจด้วย Clippy
pnpm lint && pnpm architecture                # รันทุกครั้ง: รูปแบบโค้ด และโฟลเดอร์ใด import อะไรได้
pnpm typecheck && pnpm test                   # รันทุกครั้ง
node scripts/updates.mjs check                # เมื่อเพิ่มรายการในหน้ามีอะไรใหม่
pnpm e2e --project=chrome                     # เมื่อแก้ UI, WebRTC หรือ message ระหว่าง client กับ server
```

- `pnpm test` รัน unit test และ integration test ของทุกแพ็กเกจพร้อมวัด coverage หาก coverage ต่ำกว่าเกณฑ์ใน `vitest.config.ts` ของแพ็กเกจนั้น test จะไม่ผ่าน (ดู [`docs/testing.md`](docs/testing.md))
- test ของ `apps/web` build หน้าเว็บด้วย จึงต้องรัน `pnpm art` (หรือ `pnpm art --placeholders`) ก่อน
- `pnpm e2e` build หน้าเว็บ แล้วเปิด Worker ด้วย `wrangler dev` ที่พอร์ต 8788 (เปลี่ยนได้ด้วยตัวแปร `E2E_PORT`) จากนั้นทดสอบด้วยเบราว์เซอร์สองชุดแทนผู้ใช้สองคน
- ให้รัน e2e แยกจาก unit test เพราะหากรันพร้อมกัน WebKit จะช้าจนหมดเวลา
- ก่อนรันโปรเจกต์ WebKit ครั้งแรก ให้ติดตั้งด้วย `pnpm --filter @tangwong/web exec playwright install webkit`
- `pnpm check` รัน `architecture`, `lint`, `typecheck`, `test`, `recovery:drill` และ `e2e` ส่วน `wasm:test` รันแยก
- ชุดที่ใช้เวลานานให้ GitHub รันแทนได้ เปิด PR เป็น Draft แล้วดูผลที่นั่น

## 5. เปิด pull request

- เปิดเป็น Draft ได้ตั้งแต่ต้นหากต้องการความเห็นเร็ว และกด "Ready for review" เมื่อพร้อม
- เพิ่มรายการใน [มีอะไรใหม่](docs/updates.md) ทั้งภาษาไทยและอังกฤษทุกครั้งที่เพิ่มฟีเจอร์หรือแก้ปัญหา `check` จะไม่ผ่านเมื่อ branch `feat/` หรือ `fix/` ไม่มีรายการใหม่ หรือเมื่อรายการเดิมเสียรหัสหรือวันที่ไป ให้เว้น `day` เป็น `null` ขั้น deploy จะใส่วันที่ให้ ส่วน branch `docs/` และ `chore/` ไม่ต้องเพิ่มรายการ
- กรอกแบบฟอร์ม PR ให้ครบ และใส่ `Closes #<หมายเลข issue>` หากมี issue ที่เกี่ยวข้อง
- หากเปลี่ยนหน้าจอ ให้แนบภาพหน้าจอหรือคลิปทั้งบนเดสก์ท็อปและมือถือในคำอธิบายของ PR (ห้ามใส่ใน commit)
- PR ขนาดเล็กรีวิวได้เร็วกว่า หาก diff ที่ไม่นับ test เกินประมาณ 400 บรรทัด ควรแบ่งเป็นหลาย PR
- สำหรับ PR แรกของผู้ร่วมพัฒนาใหม่ GitHub จะรอให้ maintainer กด "Approve and run" ก่อน workflow จึงเริ่มทำงาน

### Check ใน CI

| Check                                                | สิ่งที่ตรวจ                                                                                                                                                                                                                                                   | บังคับก่อน merge |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------- |
| `check`                                              | ไม่มีข้อมูลลับหรือไฟล์ภาพใน git, ไฟล์ข่าวของแอป, ช่องโหว่ที่รู้จักในแพ็กเกจ, กฎการ import, Biome lint, worker types ตรงกับ `wrangler.jsonc`, typecheck, บริการถอดเสียง, unit และ integration test พร้อมเกณฑ์ coverage, งบขนาดไฟล์, ลอง deploy แบบไม่ส่งจริง และซ้อมกู้คืนด้วยข้อมูลที่สร้างขึ้น | ใช่            |
| `kernels` ซึ่งแสดงชื่อ "Rust, Wasm and real-time parity" | รูปแบบโค้ด เทสต์ และ Clippy ของ Rust, ผลของ Wasm ตรงกับ TypeScript, การจับเวลา และการทดสอบโหลด                                                                                                                                                                 | ผ่าน `e2e`     |
| `e2e`                                                | ตรวจผล `check`, `kernels`, `dependency-review` ถ้ามี และ Chrome กับ WebKit ทั้ง 16 ชุดที่รันพร้อมกัน Playwright ลองซ้ำ 1 ครั้งเมื่อไม่ผ่าน                                                                                                                                  | ใช่            |
| `dependency-review`                                  | dependency ที่เพิ่มหรืออัปเดตต้องไม่มีช่องโหว่ระดับ moderate ขึ้นไป และต้องไม่ใช้สัญญาอนุญาต GPL หรือ AGPL (เหตุผลอยู่ใน summary ของ job)                                                                                                                                        | ใช่            |
| `label`                                              | ติด label จากชื่อ branch และไฟล์ที่แก้                                                                                                                                                                                                                           | ไม่            |
| `preview`                                            | deploy PR ขึ้น Cloudflare โดยแยกข้อมูลจาก production แล้วแสดงลิงก์ใน PR                                                                                                                                                                                          | ไม่            |
| CodeQL                                               | สแกนหาช่องโหว่ในโค้ด (GitHub code scanning) แยกตามภาษา รวมถึง Swift                                                                                                                                                                                           | ไม่            |
| Apple, Android, Windows                              | สร้างและตรวจแอปหนึ่งตัว เฉพาะเมื่อไฟล์ของแอปนั้นเปลี่ยน                                                                                                                                                                                                              | ไม่            |

นิยามของแต่ละ job อยู่ใน [`.github/workflows/ci.yml`](.github/workflows/ci.yml), [`preview.yml`](.github/workflows/preview.yml) และ [`label.yml`](.github/workflows/label.yml) รายชื่อ workflow ทั้งหมดอยู่ใน [`docs/workflow.th.md`](docs/workflow.th.md#workflow-ทั้งหมด) check ที่ไม่บังคับจะไม่ขวางการ merge ถ้าเป็นสีแดงจึงต้องดูเอง

**เมื่อ e2e ไม่ผ่าน**

1. เปิด run ที่ไม่ผ่านในแท็บ Actions แล้วอ่าน log ของ shard ซึ่งบอกชื่อ test และบรรทัดที่ไม่ผ่าน
2. ดาวน์โหลด artifact `playwright-traces-<หมายเลขชุด>` แล้วเปิดด้วย `pnpm --filter @tangwong/web exec playwright show-trace <ไฟล์ zip>` trace เป็นของการลองครั้งที่สอง เพราะ CI ไม่บันทึกครั้งแรก
3. เทียบ test นั้นกับ[เทสที่ผ่านทุกครั้ง](docs/testing.md#เทสที่ผ่านทุกครั้ง)ก่อนสั่งรันใหม่ การรันซ้ำทำให้ไม่เห็นสาเหตุ

- CI ลบภาพที่หน้าเว็บโหลดออกจาก trace ก่อนอัปโหลด (`scripts/strip-traces.mjs`) หากลบไม่สำเร็จ CI จะไม่อัปโหลด artifact
- test ที่ผ่านเฉพาะในรอบลองซ้ำ Playwright จะรายงานว่า flaky ซึ่งถือเป็นปัญหาที่ต้องแก้ หากพบ ให้เปิด issue หรือแก้ไข

### Preview

- PR จาก branch ใน repository นี้จะได้ความเห็นที่มีลิงก์ preview และลิงก์นี้อัปเดตทุกครั้งที่ push
- preview มี Durable Objects ของตนเอง ข้อมูลทั้งหมด (บ้าน ชิป แชท) เริ่มต้นว่างและแยกจาก production
- preview ไม่ได้รับค่าใดจาก production ไม่มีบริการถอดเสียง ส่วนการเข้าสู่ระบบผ่านผู้ให้บริการ การแจ้งเตือน push, TURN และ SFU จะปิดอยู่จนกว่า maintainer จะตั้งค่าสำหรับ preview ให้ ระหว่างนี้เข้าได้ด้วยการพิมพ์ชื่อ
- เมื่อปิด PR ระบบจะลบ preview พร้อมข้อมูลของ preview นั้น
- PR จาก fork และ PR ของ Dependabot ไม่มี preview เพราะไม่ได้รับ secret

## 6. การรีวิว

- โดยปกติ PR ต้องได้รับการอนุมัติ (approve) อย่างน้อย 1 รายการจาก code owner ตาม [`.github/CODEOWNERS`](.github/CODEOWNERS) check ที่บังคับต้องผ่าน และต้อง resolve ความเห็นทุกรายการ
- ตอบทุกความเห็น จะแก้ไขตามหรืออธิบายเหตุผลก็ได้ เมื่อแก้แล้วให้กด resolve หรือให้ผู้รีวิวเป็นผู้ resolve
- แก้ไขโดย push commit ใหม่ หลังเริ่มรีวิวแล้วไม่ควร force-push เพื่อให้ผู้รีวิวเห็นสิ่งที่เปลี่ยน การ push ใหม่จะยกเลิกการอนุมัติเดิม จึงต้องขอรีวิวอีกครั้ง
- หาก `main` มี commit ใหม่ ให้กด "Update branch" ใน PR หรือรัน `git merge origin/main` ไม่ต้อง rebase ทั้งนี้ไม่จำเป็นต้องอัปเดตเพียงเพื่อ merge เพราะ merge queue ทดสอบ PR บน `main` ล่าสุดให้อยู่แล้ว
- ความเห็นที่ขึ้นต้นด้วย `nit:` เป็นข้อเสนอแนะเล็กน้อย ไม่แก้ก็ merge ได้
- maintainer พยายามตอบภายในไม่กี่วัน หากไม่มีความเคลื่อนไหวเกินหนึ่งสัปดาห์ สามารถ mention maintainer ใน PR ได้

## 7. หลัง merge

1. maintainer กด "Merge when ready" แล้ว PR จะเข้า merge queue ซึ่งนำ PR ไปวางบน `main` ล่าสุดและรัน `check` กับ `e2e` อีกครั้ง เมื่อผ่านจึง squash เข้า `main` ทีละ PR
2. CI บน `main` รัน `check` และ `e2e` อีกรอบ แล้ว deploy ขึ้น production
3. smoke test (`scripts/smoke.mjs`) รอจน `/api/health` รายงาน commit ที่เพิ่ง deploy จากนั้นตรวจหน้าเว็บ assets และ security header แล้ว CI ตรวจว่ารายการใหม่ของคุณขึ้นในหน้ามีอะไรใหม่แล้ว

- หาก PR หลุดจากคิว เช่น ขัดกับ PR ที่เพิ่ง merge GitHub จะแสดงเหตุผลใน PR เมื่อแก้แล้ว maintainer จะนำเข้าคิวอีกครั้ง
- branch ของ PR ถูกลบอัตโนมัติหลัง merge
- บัญชีของ maintainer หนึ่งบัญชี merge PR ของตัวเองได้โดยไม่ต้องรีวิวและไม่เข้าคิว ด้วย `scripts/merge-own-pr.mjs` หลัง check ที่บังคับผ่านบน commit นั้นแล้ว กฎและคำสั่งอยู่ใน [`docs/MAINTAINING.md`](docs/MAINTAINING.md#การ-merge-pr-โดยข้ามกฎ) PR อื่นทุก PR ใช้ขั้นตอนข้างต้น
- ติดตามสถานะได้ที่แท็บ Actions และหน้า Environments → production ผู้ที่เปิดตั้งวงค้างไว้จะเห็นแถบ **มีเวอร์ชันใหม่** ภายในราวหนึ่งนาที แล้วกดโหลดใหม่เมื่อสะดวก ([รายละเอียด](docs/workflow.th.md#9-deploy-อัตโนมัติ))
- หาก deploy มีปัญหา maintainer จะ rollback และ revert PR ตาม [`docs/MAINTAINING.md`](docs/MAINTAINING.md#rollback)

## มาตรฐานของโครงการ

### โค้ด

- ใช้ TypeScript แบบ `strict` และ Biome ห้ามใช้ `any` (กฎ `noExplicitAny`)
- ห้ามใช้ `innerHTML` กับข้อมูลจากผู้ใช้
- ฟีเจอร์ใหม่ของบ้านให้เก็บ logic ในไฟล์ของตัวเองที่ `apps/worker/src/space-do.ts` เรียกใช้ แบบเดียวกับ `leave.ts` และ `areas.ts`
- import ได้เฉพาะที่ `pnpm architecture` อนุญาต แพ็กเกจร่วมไม่ import แอป เว็บกับ Worker ไม่ import กัน และ `apps/web/src/lib` ไม่ import หน้าจอ
- หน้าจอที่ยังไม่ต้องใช้ทันทีให้โหลดเมื่อเปิด ทุกส่วนของเว็บมี[งบขนาดไฟล์](docs/testing.md#งบขนาดไฟล์)
- สไตล์ที่หลายหน้าต่างใช้ร่วมกันอยู่ใน `apps/web/src/styles/app.css` ถ้าอยู่ในไฟล์ที่หน้าจอเดียวโหลด หน้าต่างที่เปิดโดยไม่ผ่านหน้าจอนั้นจะไม่ได้สไตล์นี้
- กติกาบางส่วนมีทั้งใน TypeScript และใน [Rust](docs/rust-wasm.md) และมี test เทียบกัน ให้แก้ทั้งสองที่
- กติกาเกมเป็น pure function แยกแพ็กเกจละหนึ่งเกม (`packages/game-<id>`) และต้องผ่านชุดตรวจสัญญา `checkGameModule` จาก `@tangwong/game-sdk/testing`
- message ระดับบ้านมี Valibot schema ใน `packages/protocol` และทุก message มีฟิลด์ `v` (เวอร์ชันของ protocol) ส่วน message ของเกมอยู่ในโมดูลเกม ทุก message ต้องผ่าน schema จำกัดขนาด และจำกัดอัตรา (rate limit)
- Durable Object ห้ามใช้ `setInterval` หรือ tick loop ให้ใช้ alarm เท่านั้น
- ห้ามเชื่อ id ที่อยู่ใน message ให้ใช้ตัวตนที่ Worker ส่งมาเท่านั้น

### Deploy อย่างปลอดภัย (เพราะ merge คือ deploy)

- ข้อมูลที่เก็บใน Durable Object ต้องอ่านรูปแบบเดิมได้ เพราะบ้านเก่ายังมีข้อมูลรูปแบบเก่า รายการ `MIGRATIONS` ใน `apps/worker/src/space-schema.ts` เพิ่มได้ที่ท้ายรายการเท่านั้น
- client เก่าที่เปิดค้างอยู่ (PWA) ต้องไม่เสียหายเมื่อ server ส่ง message ใหม่ และ server ต้องรับ message จาก client เก่าได้ หรือปฏิเสธอย่างเหมาะสม ([กฎทั้งหมด](packages/protocol/README.md#adding-a-message-without-breaking-old-clients) ภาษาอังกฤษ)
  - เพิ่ม message ชนิดใหม่ หรือฟิลด์ที่ไม่บังคับและมีค่าเริ่มต้นที่สมเหตุสมผล
  - ห้ามเปลี่ยนชนิดหรือความหมายของฟิลด์เดิม และห้ามลบฟิลด์
  - เฟรมแบบ binary ให้เพิ่ม opcode ใหม่ ห้ามเปลี่ยนรูปแบบของ opcode เดิม
  - ห้ามเพิ่มเลข `PROTOCOL_VERSION` เพราะ server ปฏิเสธทุก message ที่มีเลขอื่น client ที่เปิดอยู่ทั้งหมดจะหยุดใช้งานได้พร้อมกัน
- แอปที่ติดตั้งไว้จะอยู่ที่รุ่นเดิมจนกว่าผู้ใช้จะติดตั้งรุ่นใหม่ สิ่งที่แอปพึ่งพาต้องใช้งานได้ต่อ เช่น การเข้าสู่ระบบ ลิงก์ที่แอปเปิด และการแจ้งว่ามีรุ่นใหม่
- Durable Object ใหม่หรือ `migrations` ใหม่ต้องมี ADR และต้องแจ้งใน PR เพราะ rollback ข้าม migration ไม่ได้
- secret หรือ binding ใหม่ต้องตั้งบน Cloudflare ก่อน merge ให้แจ้ง maintainer ใน PR

### ความปลอดภัยและข้อมูลส่วนบุคคล

- หากเก็บข้อมูลส่วนบุคคลเพิ่ม ต้องอัปเดตหน้า `/privacy` (`apps/web/src/ui/Privacy.tsx`) การลบข้อมูลของตนเอง (forget-me) และ [`SECURITY.md`](SECURITY.md)
- ห้ามมี secret อีเมล หรือข้อมูลส่วนบุคคลในโค้ด log test หรือภาพหน้าจอ เพราะ repository นี้เป็นสาธารณะ
- หากพบช่องโหว่ ให้แจ้งแบบส่วนตัวตาม [`SECURITY.md`](SECURITY.md) ห้ามเปิด issue สาธารณะ

### หลักของโครงการ

- ชิปไม่มีมูลค่าเป็นเงิน ไม่มีการเติมเงินหรือแลกชิปเป็นเงิน
- ไม่ทำเกมการพนัน และไม่ใช้คำศัพท์ของบ่อนการพนันในหน้าจอ
- ห้าม commit ไฟล์ภาพใน repository นี้ ภาพทั้งหมดอยู่ใน repository ส่วนตัว `biggo-analytics/tangwong-art`
- กราฟิกหรือเสียงจากแหล่งอื่นต้องเป็น CC0 หรือมีสิทธิ์ใช้งาน และต้องบันทึกใน [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)

### เอกสาร

- เอกสารภาษาไทยใช้ศัพท์เทคนิคภาษาอังกฤษ โค้ด ชื่อไฟล์ และ commit message ใช้ภาษาอังกฤษ
- เอกสารที่มีสองภาษาใช้ไฟล์ภาษาไทย `ชื่อ.md` คู่กับไฟล์ภาษาอังกฤษ `ชื่อ.en.md` ส่วน `README.md` และ `apps/asr/README.md` เป็นภาษาอังกฤษคู่กับ `README.th.md` และ `docs/workflow.th.md` คือฉบับภาษาไทยของ `docs/workflow.en.md` เมื่อแก้ฉบับหนึ่งต้องแก้อีกฉบับให้ตรงกัน
- เมื่อเปลี่ยนสิ่งที่ผู้ใช้เห็น ให้แก้คู่มือของส่วนนั้นใน [`docs/guide`](docs/guide/README.md) ด้วย
- Biome จัดรูปแบบ Markdown ด้วย หลังแก้ไฟล์ให้รัน `pnpm exec biome format --write <ไฟล์>`
- การตัดสินใจเชิงออกแบบให้บันทึกเป็น ADR ใหม่ใน [`docs/adr`](docs/adr/README.md) โดยใช้หมายเลขถัดไป
- `DEVLOG.md` เป็นบันทึกงานใหญ่ที่ maintainer เป็นผู้เขียน ผู้ร่วมพัฒนาให้เขียนรายละเอียดใน PR แทน เพื่อไม่ให้หลาย PR แก้ท้ายไฟล์เดียวกันจนชนกัน

## สัญญาอนุญาต (License)

- เมื่อส่งโค้ดหรือเอกสารเข้ามา ถือว่าคุณยินยอมให้เผยแพร่ภายใต้ [MIT License](LICENSE) เช่นเดียวกับโครงการ โครงการไม่ใช้ CLA (Contributor License Agreement)
- ภาพใน tangwong-art ไม่อยู่ภายใต้ MIT License (ดู [`NOTICE.md`](NOTICE.md)) ภาพที่เพิ่มใน tangwong-art ต้องบันทึกแหล่งที่มาและสิทธิ์ใน [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)

## ขอความช่วยเหลือ

- ถามคำถามได้ที่ [Discussions](https://github.com/biggo-analytics/tangwong/discussions) หมวด Q&A หรือในความเห็นของ PR
- ไอเดียที่ยังไม่ชัดเจนให้หารือในหมวด Ideas ก่อนเปิด issue และผลงานที่สร้างจากตั้งวงแบ่งปันได้ในหมวด Show and tell
- รายละเอียดช่องทางทั้งหมดอยู่ใน [`SUPPORT.md`](SUPPORT.md)
