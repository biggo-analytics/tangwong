# ร่วมพัฒนาตั้งวง (Contributing)

ขอบคุณที่มาช่วยกันทำตั้งวง 🙏 เอกสารนี้คือวิธีทำงานร่วมกันตั้งแต่เลือกงานจนโค้ดขึ้น production

> **สรุปหน้าเดียว** ตั้งแต่ต้นจนถึง deploy: [ภาษาไทย](docs/workflow.th.md) · [English](docs/workflow.en.md)

- ทุกการเปลี่ยนแปลงเข้า `main` ผ่าน **pull request** เท่านั้น รวมทั้งของ maintainer (push ตรงเข้า `main` ไม่ได้)
- **merge แล้ว deploy อัตโนมัติ** ขึ้น https://tangwong.biggo-analytics.dev ภายในราว 20 นาที
- คู่มือฝั่งคนรีวิวและดูแลระบบอยู่ที่ [`docs/MAINTAINING.md`](docs/MAINTAINING.md) · เหตุผลของกระบวนการนี้อยู่ใน [ADR 0017](docs/adr/0017-contribution-flow-and-continuous-deployment.md) และ [ADR 0018](docs/adr/0018-github-features-for-open-source.md)
- ทุกคนที่มาร่วมต้องทำตาม [Code of Conduct](CODE_OF_CONDUCT.md)

## ภาพรวม

```
 issue (คุยก่อนถ้างานใหญ่)
   │
   ▼
 branch หรือ fork ──► commit ──► pull request
                                   │
                                   ├─ CI: check (lint, types, test, bundle) ─► e2e (Chrome + WebKit)   ต้องเขียว
                                   ├─ dependency-review: dependency ใหม่ไม่มีช่องโหว่ ไม่ใช่ GPL     ต้องเขียว
                                   ├─ Preview: ลิงก์ทดลองของ PR นี้ (เฉพาะ branch ใน repo)
                                   └─ Review: code owner approve อย่างน้อย 1 คน, comment resolve ครบ
                                   │
                                   ▼
          merge queue: check + e2e อีกรอบบน main ล่าสุด ─► squash merge เข้า main
                                   │
                                   ▼
            CI บน main ─► deploy production ─► smoke test (เช็กว่า commit นี้ขึ้นจริง)
```

## 1. เลือกงาน

- ดู issue ที่ติด `good first issue` (งานเล็ก อธิบายครบ) หรือ `help wanted` · ภาพรวมว่าใครทำอะไรอยู่และงานถัดไป: บอร์ด [TangWong Roadmap](https://github.com/orgs/biggo-analytics/projects/5)
- **งานใหญ่ให้เปิด issue คุยก่อนเขียน**: ฟีเจอร์ใหม่, เกมใหม่, เปลี่ยนข้อความระหว่าง client กับ server, Durable Object ใหม่, เปลี่ยนรูปแบบข้อมูลที่เก็บ จะได้ไม่ทำซ้ำหรือทำแล้วต้องรื้อ
- comment ใน issue ว่ากำลังทำ maintainer จะ assign ให้
- อ่านบริบทก่อน: [README](README.md), [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md), [`docs/design/tech-stack.md`](docs/design/tech-stack.md) และส่วนท้ายของ [`DEVLOG.md`](DEVLOG.md)
- อยากเขียนเกมใหม่: [`docs/games`](docs/games/README.md) มีทั้งสัญญาโมดูล เกมตัวอย่าง และวิธีทดสอบ

## 2. ตั้งเครื่อง

ต้องมี Node.js 22+, pnpm 10 (`corepack enable`), และ Google Chrome ถ้าจะรัน e2e · **ไม่ต้องมีบัญชี Cloudflare**

```bash
git clone https://github.com/<you>/tangwong.git    # คนนอกทีม: fork ก่อน · คนในทีมที่มีสิทธิ์ write: clone repo หลักได้เลย
cd tangwong
pnpm install
pnpm art       # ดึงภาพ pixel art จาก repo ส่วนตัว tangwong-art (ทำครั้งเดียวหลัง clone และเมื่อ art.lock เปลี่ยน)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # ใส่เป็น SESSION_SECRET ใน .dev.vars
pnpm dev       # http://localhost:5173 (hot reload)
```

**ภาพ pixel art** ส่วนใหญ่มาจากชุดของ LimeZu ซึ่งแจกต่อไม่ได้ จึงเก็บใน repo ส่วนตัว `biggo-analytics/tangwong-art` `pnpm art` คัดลอกภาพมาวางในโฟลเดอร์เดิม (commit ที่ใช้ระบุใน `art.lock`, `pnpm art --update` เพื่อขยับ, `pnpm art --check` เพื่อเช็กว่าครบ) คนในทีมต้องมีสิทธิ์อ่าน tangwong-art และล็อกอิน git ไว้ (`gh auth login`) · repo นี้ไม่มีไฟล์ภาพเลย (`.gitignore` กันไว้ อย่า commit กลับเข้ามา) build, test และ e2e ต้องรัน `pnpm art` ก่อน · คนนอกทีมเข้าถึงภาพของ LimeZu ไม่ได้ ดูโค้ดและส่ง PR ได้ แต่รันเกมเต็มรูปแบบในเครื่องไม่ได้ และ CI ของ PR จาก fork จะล้มที่ขั้น `Fetch the art` (ไม่ได้รับ `ART_DEPLOY_KEY`) maintainer รีวิวโดยดึงโค้ดมารันในเครื่องแทน

เปลี่ยนหรือเพิ่มภาพ (สคริปต์ `apps/web/scripts/*.mjs` เขียนภาพลงพาธเดิมที่ถูก ignore): เอาไฟล์ใหม่ไปวางที่ `app/<พาธเดียวกัน>` ใน tangwong-art แล้ว commit/push ที่นั่น จากนั้นรัน `pnpm art --update` ใน repo นี้ commit `art.lock` พร้อมไฟล์ที่ไม่ใช่ภาพ (เช่น `chars.json`, `rooms.json`) ใน PR เดียวกัน

ลองเป็นสองคนในเครื่องเดียว: `pnpm start` แล้วเปิด `http://127.0.0.1:8787` กับ `http://localhost:8787` คู่กัน (คุกกี้แยกกัน)

**GitHub Codespaces** (ไม่ต้องติดตั้งอะไรในเครื่อง): หน้า repo (หรือ fork ของตัวเอง) → Code → Codespaces → Create codespace

- [`.devcontainer`](.devcontainer/devcontainer.json) ติดตั้ง Node 22 + pnpm, รัน `pnpm install` และสร้าง `.dev.vars` พร้อม `SESSION_SECRET` ให้ แล้วพิมพ์ `pnpm dev` เปิดลิงก์ของ port 5173 ในแท็บ Ports
- ชวนเพื่อนลองด้วย: คลิกขวา port → Port Visibility → Public (ปิดกลับเมื่อเลิก) · e2e ต้องติดตั้ง browser ก่อน (คำสั่งอยู่ท้าย log ตอนสร้าง)
- ใช้โควต้าฟรีรายเดือนของบัญชี GitHub ตัวเอง ใช้เสร็จกด Stop codespace จะได้ไม่เปลืองโควต้า

**Fork หรือ branch?**

| ใคร                 | ทำงานที่             | Preview ของ PR                                                    |
| ------------------- | ------------------ | ----------------------------------------------------------------- |
| คนในทีม (มีสิทธิ์ write) | branch ใน repo หลัก | ได้อัตโนมัติ                                                          |
| คนนอกทีม             | fork ของตัวเอง      | ไม่ได้ (fork ไม่ได้รับ secret CI จึงดึงภาพไม่ได้และจะล้ม) คนรีวิวรันในเครื่องแทน |

## 3. Branch และ commit

- ตั้งชื่อ branch `<ประเภท>/<เรื่อง>` เช่น `feat/meeting-lock`, `fix/offer-race`, `docs/contributing`, `chore/bump-wrangler`
  - PR ได้ label จากประเภทอัตโนมัติ (`feat/` → enhancement, `fix/` → bug, `docs/` → documentation) ซึ่งใช้แบ่งหมวดใน release notes
- commit message เป็น**ภาษาอังกฤษแบบสั่งงาน** บรรทัดแรกไม่เกิน ~72 ตัวอักษร เช่น `Add a lock to the meeting room` ไม่ใช่ `Added ...` หรือ `feat: ...`
  - ถ้าไม่ชัดว่าทำไม ให้เขียนเหตุผลในย่อหน้าถัดไป (ดู `git log` เป็นตัวอย่าง)
- PR ถูก squash ตอน merge commit ระหว่างทางจึงไม่ต้องเป๊ะ แต่**ชื่อ PR จะกลายเป็น commit บน `main`** ให้ตั้งตามกฎข้างบน
- เปลี่ยน `apps/worker/wrangler.jsonc` แล้วต้องรัน `pnpm --filter @tangwong/worker types` และ commit `worker-configuration.d.ts` ด้วย (CI ตรวจ)

## 4. ก่อนเปิด PR

```bash
pnpm format                                   # จัดรูปแบบ (Biome)
pnpm lint && pnpm typecheck && pnpm test      # เร็ว รันทุกครั้ง
pnpm e2e --project=chrome                     # ถ้าแตะ UI, WebRTC หรือข้อความ client/server
```

- e2e ใช้เวลานาน CI รันให้ทั้ง Chrome และ WebKit อยู่แล้ว แต่ถ้าแตะหน้าจอควรลองเองก่อน
- รัน e2e **แยก** จาก unit test (รันพร้อมกันแล้ว WebKit ช้าจน timeout)
- ครั้งแรกที่จะรัน WebKit: `pnpm --filter @tangwong/web exec playwright install webkit`

## 5. เปิด pull request

- เปิดแบบ **Draft** ได้ตั้งแต่เริ่ม ถ้าอยากได้ความเห็นเร็ว กด "Ready for review" เมื่อพร้อม
- กรอก template ให้ครบ ใส่ `Closes #<เลข issue>` ถ้ามี
- เปลี่ยนหน้าจอ: แนบภาพหรือคลิปทั้งเดสก์ท็อปและมือถือ
- **PR เล็กรีวิวเร็ว**: ถ้า diff (ไม่นับ test) เกิน ~400 บรรทัด ลองแบ่งเป็นหลาย PR

### CI ตรวจอะไร

| Check               | ทำอะไร                                                                                                    | ต้องผ่านก่อน merge |
| ------------------- | --------------------------------------------------------------------------------------------------------- | --------------- |
| `check`             | Biome lint, worker types ตรงกับ `wrangler.jsonc`, typecheck, unit + integration test, งบขนาด bundle        | ✅              |
| `e2e`               | Playwright สองคนจริง + WebRTC ทั้ง Chrome และ WebKit (ลองซ้ำ 1 ครั้งถ้าพลาด)                                     | ✅              |
| `dependency-review` | dependency ที่เพิ่มหรืออัปเดตต้องไม่มีช่องโหว่ระดับ moderate ขึ้นไป และไม่ใช่ license GPL/AGPL (ดูเหตุผลใน summary ของ job) | ✅              |
| `label`             | ติด label จากชื่อ branch                                                                                     | ไม่บังคับ          |
| `preview`           | deploy PR ขึ้น Cloudflare แยกข้อมูลจาก production แล้ว comment ลิงก์ใน PR                                        | ไม่บังคับ          |
| CodeQL              | สแกนช่องโหว่ใน JS/TS และ workflow                                                                           | ไม่บังคับ          |

- PR แรกจาก fork: maintainer ต้องกด "Approve and run" ก่อน CI จะเริ่ม (กฎของ GitHub)
- e2e พัง: เปิด run ใน Actions → ดาวน์โหลด artifact `playwright-traces-<ชุด>` (e2e แบ่ง 4 ชุด) → `pnpm --filter @tangwong/web exec playwright show-trace <ไฟล์ zip>`
- test ที่ผ่านในรอบลองซ้ำ (Playwright รายงานว่า flaky) ยังเป็นปัญหา ช่วยเปิด issue หรือแก้

### Preview

- PR จาก branch ใน repo ได้ comment ลิงก์แบบ `https://pr-<เลข>-tangwong.<subdomain>.workers.dev` อัปเดตทุกครั้งที่ push
- ข้อมูลใน preview แยกจาก production ทั้งหมด (บ้าน ชิป แชท เริ่มว่าง) ลองสร้างบ้านแล้วชวนเพื่อนได้เลย
- ปิด PR แล้ว preview และข้อมูลของมันถูกลบ

## 6. Review

- ต้องมี **approve จาก code owner อย่างน้อย 1 คน** ([`.github/CODEOWNERS`](.github/CODEOWNERS)), CI เขียว และ **resolve ทุก comment**
- ตอบทุก comment จะแก้ตามหรืออธิบายเหตุผลก็ได้ แก้แล้วกด resolve หรือให้คนรีวิว resolve
- แก้โดย push commit ใหม่ (หลังเริ่มรีวิวแล้วไม่ควร force-push จะได้เห็นว่าแก้อะไร) push ใหม่แล้ว approve เดิมถูกยกเลิก ต้องขอรีวิวอีกรอบ
- `main` เดินหน้าไปแล้ว: กด "Update branch" ใน PR หรือ `git merge origin/main` ไม่ต้อง rebase
- comment ที่ขึ้นต้นด้วย `nit:` คือเรื่องเล็ก ไม่แก้ก็ merge ได้
- maintainer พยายามตอบภายในไม่กี่วัน ถ้าเงียบเกินสัปดาห์ mention ใน PR ได้เลย

## 7. หลัง merge

- maintainer กด **Merge when ready**: PR เข้า **merge queue** ที่รัน `check` + `e2e` อีกรอบกับ PR ของคุณที่วางบน `main` ล่าสุด ผ่านแล้วจึง squash เข้า `main` (ทีละ PR)
- ตกคิว (เช่น ชนกับ PR ที่เพิ่ง merge): มี comment บอกสาเหตุ แก้แล้ว maintainer กดเข้าคิวใหม่
- CI บน `main` รันซ้ำ แล้ว deploy ขึ้น production และ smoke test ว่า `/api/health` รายงาน commit นี้
- ดูสถานะได้ที่ Actions และหน้า Environments → production · คนที่เปิดแอปค้างไว้ได้เวอร์ชันใหม่เมื่อโหลดหน้าใหม่
- ถ้า deploy มีปัญหา maintainer จะ rollback และ revert PR ([`docs/MAINTAINING.md`](docs/MAINTAINING.md#rollback))

## มาตรฐานของโปรเจกต์ (ย่อ)

**โค้ด**

- TypeScript strict + Biome · ห้าม `any` · ไม่ใช้ `innerHTML` กับข้อมูลผู้ใช้
- กติกาเกมเป็น pure function แยกแพ็กเกจละเกม (`packages/game-<id>`) ผ่านชุดตรวจสัญญาของ `@tangwong/game-sdk/testing`
- ข้อความระดับบ้านมี Valibot schema ใน `packages/protocol` (มี `v` ทุกข้อความ) ข้อความของเกมอยู่ในโมดูลเกม · ทุกข้อความผ่าน schema, จำกัดขนาด และ rate limit
- Durable Object: ห้าม `setInterval` หรือ tick loop ใช้ alarm อย่างเดียว · ไม่เชื่อ id ใน message ใช้ตัวตนที่ Worker ส่งมาเท่านั้น

**Deploy ได้ปลอดภัย** (เพราะ merge = deploy)

- ข้อมูลที่เก็บใน Durable Object ต้องอ่านแบบเดิมได้ (บ้านเก่ามีข้อมูลรูปแบบเก่า)
- client เก่าที่เปิดค้างอยู่ (PWA) ต้องไม่พังเมื่อ server ส่งข้อความใหม่ และ server ต้องรับข้อความจาก client เก่าได้หรือปฏิเสธอย่างสุภาพ
- Durable Object ใหม่หรือ `migrations` ใหม่ ต้องมี ADR และบอกใน PR (rollback ข้าม migration ไม่ได้)
- secret หรือ binding ใหม่ต้องตั้งบน Cloudflare ก่อน merge บอก maintainer ใน PR

**ความปลอดภัยและข้อมูลส่วนตัว**

- เก็บข้อมูลส่วนตัวเพิ่ม → อัปเดตหน้า `/privacy`, การลบข้อมูลตัวเอง (forget-me) และ `SECURITY.md`
- ห้ามมี secret, อีเมล หรือข้อมูลส่วนตัวใน code, log, test หรือ screenshot · repo นี้เป็นสาธารณะ
- เจอช่องโหว่: แจ้งแบบส่วนตัวตาม [`SECURITY.md`](SECURITY.md) อย่าเปิด issue

**หลักของโปรเจกต์** (ดู README → Project principles)

- ชิปไม่มีมูลค่าเป็นเงิน ไม่มีเติมหรือแลกเงิน · ไม่ทำเกมการพนันและไม่ใช้คำศัพท์บ่อน
- ห้าม commit ไฟล์ภาพใน repo นี้ (repo เป็นสาธารณะ และภาพ LimeZu แจกต่อไม่ได้) ภาพทั้งหมดอยู่ใน repo ส่วนตัว `biggo-analytics/tangwong-art` · กราฟิกหรือเสียงจากที่อื่นต้องเป็น CC0 หรือมีสิทธิ์ใช้ และบันทึกใน [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)

**เอกสาร**

- เอกสารภาษาไทย ใช้ศัพท์เทคนิคภาษาอังกฤษ · โค้ด ชื่อไฟล์ และ commit เป็นภาษาอังกฤษ · README เป็นภาษาอังกฤษ
- การตัดสินใจเชิงออกแบบ → ADR ใหม่ใน [`docs/adr`](docs/adr) (ลอกรูปแบบจากฉบับล่าสุด เลขถัดไป)
- `DEVLOG.md` maintainer เป็นคนเขียนสรุปงานใหญ่ ผู้ร่วมพัฒนาเขียนรายละเอียดใน PR แทน (หลาย PR แก้ท้ายไฟล์เดียวกันจะชนกัน)

## License

ส่งโค้ดหรือเอกสารเข้ามา ถือว่ายินยอมให้เผยแพร่ภายใต้ [MIT License](LICENSE) แบบเดียวกับทั้งโปรเจกต์ ไม่มี CLA · ภาพที่ส่งเข้า tangwong-art ต้องระบุที่มาและสิทธิ์ใน `docs/ASSET_LICENSES.md` (ภาพของ LimeZu ไม่อยู่ใต้ MIT ดู [`NOTICE.md`](NOTICE.md))

## ติดตรงไหน

ถามใน [Discussions](https://github.com/biggo-analytics/tangwong/discussions) (หมวด Q&A) หรือใน PR ได้เลย ไม่มีคำถามไหนเล็กเกินไป · ไอเดียที่ยังไม่ชัดคุยในหมวด Ideas ก่อนเปิด issue · ทำอะไรสนุก ๆ กับตั้งวงมาอวดในหมวด Show and tell
