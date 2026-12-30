# ADR 0017: ร่วมพัฒนาแบบ open source และ deploy อัตโนมัติ

- สถานะ: ยอมรับ · 2026-11-23 · ปรับ 2026-12-10 และ 2026-12-12 · ขยายโดย [ADR 0025](0025-pr-merge-permission.md) · ปรับ 2026-12-31
- บริบท:
  - มีหลายคนเริ่มมาช่วยพัฒนา ผู้ใช้ขอกระบวนการแบบ open source: flow การ contribute, การ review และ CI/CD ที่ deploy อัตโนมัติ
  - ก่อนหน้านี้มีคนทำงานคนเดียว push เข้า `main` ตรง แล้ว deploy จากเครื่องด้วย `pnpm run deploy` · CI มีขั้น deploy และ preview แต่ไม่เคยทำงาน เพราะไม่มี secret
  - `main` ไม่มีกฎป้องกัน ใคร push ได้ก็ข้าม CI ได้ · ขั้น preview เดิมใช้ `wrangler versions upload --preview-alias` ซึ่ง Cloudflare ไม่สร้าง URL ให้ Worker ที่มี Durable Object จึงใช้ไม่ได้อยู่แล้ว
- ตัดสินใจ:
  - **ทุกการเปลี่ยนแปลงผ่าน PR** รวม maintainer: ruleset `main` บังคับ PR, approve 1 คนจาก code owner, resolve comment, check `check` + `e2e` เขียว, squash, ห้าม force push/ลบ
    - admin ข้ามกฎได้เฉพาะใน PR (`bypass_mode: pull_request`) สำหรับ PR ของตัวเองตอนที่ไม่มีคนอื่นรีวิว ต้องรอ CI เขียวเสมอ (เป็นข้อตกลงใน `docs/MAINTAINING.md`)
    - ไม่ใช้ "branch ต้อง up to date" (strict) เพราะ e2e ใช้เวลานาน และ CI บน `main` ตรวจซ้ำก่อน deploy อยู่แล้ว
  - **merge = deploy**: push เข้า `main` → check → e2e → `wrangler deploy --tag <commit>` (environment `production` รับเฉพาะ `main`) → `scripts/smoke.mjs`
    - `/api/health` รายงาน `version.id` และ `version.tag` จาก binding `CF_VERSION_METADATA` smoke test รอจน tag เป็น commit ที่เพิ่ง deploy จึงรู้ว่าของใหม่ขึ้นจริง
    - smoke test อ่านอย่างเดียว ไม่สร้างบ้านหรือข้อมูลใน production รันซ้ำได้ทุกเมื่อ (`pnpm smoke <url>`)
    - ไม่ rollback อัตโนมัติ: smoke ที่พังเพราะเน็ตชั่วคราวจะพาเวอร์ชันดีลง และ rollback ข้าม DO migration ไม่ได้ ให้คนตัดสินใจตาม `docs/MAINTAINING.md`
    - run บน `main` ไม่ยกเลิกกันกลางทาง (deploy ไม่ถูกตัดครึ่ง) ส่วน PR push ใหม่ยกเลิก run เก่า
  - **Preview ต่อ PR** ด้วย Cloudflare Worker Previews (`wrangler preview --name pr-<n>`) แทน version upload
    - แต่ละ preview มี Durable Objects ของตัวเอง ไม่แตะข้อมูล production · `wrangler.jsonc` มีบล็อก `previews` ที่ระบุ binding ซ้ำ (preview ไม่สืบทอดจาก production)
    - `SESSION_SECRET` ของ preview ตั้งครั้งเดียวใน Preview base config · ปิด PR แล้วลบ preview
    - เฉพาะ PR จาก branch ใน repo: PR จาก fork ไม่ได้รับ secret (ไม่ใช้ `pull_request_target` เพราะจะรันโค้ดจากคนนอกพร้อม token)
  - **Secret**: `CLOUDFLARE_API_TOKEN` และ `CLOUDFLARE_ACCOUNT_ID` เป็น secret ระดับ repo
    - คนที่มีสิทธิ์ write ใช้ token ผ่าน workflow ใน branch ได้อยู่แล้ว (preview ต้องใช้) จึงให้ write เฉพาะคนที่ไว้ใจระดับ deploy · คนอื่นใช้ fork
  - **ความปลอดภัยของ pipeline**: token ของ workflow อ่านอย่างเดียวเป็นค่าเริ่ม (`permissions: contents: read`) · action ของคนอื่นปักที่ commit SHA ให้ Dependabot อัปเดต
    - เปิด private vulnerability reporting, Dependabot alerts/security updates, secret scanning + push protection, CodeQL (ฟรีสำหรับ repo สาธารณะ)
  - **เอกสารและแม่แบบ**: `CONTRIBUTING.md` (คนมาช่วย), `docs/MAINTAINING.md` (คนรีวิว/ดูแล), `CODE_OF_CONDUCT.md`, PR template ที่มีข้อเช็กเรื่อง deploy ได้ปลอดภัย, issue forms (bug, ฟีเจอร์, เกมใหม่), `CODEOWNERS`
  - ค่าของ GitHub ทั้งหมดอยู่ใน `scripts/github-setup.sh` (รันซ้ำได้) แทนการกดในหน้าเว็บ จะได้ review และมีประวัติ
  - e2e บน CI ลองซ้ำ 1 ครั้ง เพราะเป็น check บังคับและ WebKit บน runner ช้า · test ที่ผ่านในรอบลองซ้ำ Playwright รายงานว่า flaky ต้องตามแก้
- ผลที่ตามมา:
  - push ตรงเข้า `main` ไม่ได้อีกต่อไป (รวม admin) · งานทุกชิ้นต้องเป็น branch + PR
  - `DEVLOG.md` ไม่ต้องมีรายการ "Deploy รอบ N" แล้ว ประวัติ deploy อยู่ใน GitHub Environments และ Workers versions (tag = commit)
    DEVLOG ยังเป็นบันทึกงานใหญ่ที่ maintainer เขียน ผู้ร่วมพัฒนาเขียนรายละเอียดใน PR แทน (กันชนกันท้ายไฟล์)
  - secret หรือ binding ใหม่ต้องตั้งบน Cloudflare ก่อน merge PR ที่ใช้ ไม่งั้น production พังทันทีหลัง merge
  - PR ที่เพิ่ม DO migration deploy ทันทีที่ merge และ rollback ข้ามไม่ได้ ต้องตั้งใจ merge
  - Worker Previews ยังเป็น open beta ถ้าพัง PR ยัง merge ได้ (ไม่ใช่ check บังคับ) และรีวิวในเครื่องแทน
  - ยังไม่ทำ: merge queue, release notes อัตโนมัติ, e2e กับ preview URL จริง, staging แยกจาก preview (merge queue และ release notes ทำใน [ADR 0018](0018-github-features-for-open-source.md))

## ปรับ 2026-12-10

- check ที่บังคับก่อน merge มี `dependency-review` เพิ่มจาก `check` และ `e2e` และ PR เข้า `main` ผ่าน merge queue ตาม [ADR 0018](0018-github-features-for-open-source.md) ค่าทั้งหมดยังอยู่ใน `scripts/github-setup.sh`
- e2e แบ่งเป็น 4 shard ที่รันพร้อมกัน และมี job รวมชื่อ `e2e` ที่ผ่านเมื่อทุก shard ผ่าน ชื่อ check ที่บังคับจึงยังเป็น `e2e` (`.github/workflows/ci.yml`) การลองซ้ำ 1 ครั้งบน CI ยังอยู่ใน `apps/web/playwright.config.ts`
- ตั้งแต่ 2026-12-04 ภาพ pixel art ไม่ได้อยู่ใน repository นี้ ทุก job ที่ build ต้องดึงภาพจาก repository ภาพส่วนตัวผ่าน `.github/actions/art` ด้วย secret `ART_DEPLOY_KEY` ซึ่งต้องตั้งเป็น Dependabot secret ด้วย (ดู [`docs/MAINTAINING.md`](../MAINTAINING.md)) ผลคือ PR จาก fork ไม่ผ่าน `check` เสมอ maintainer จึงต้องรีวิวและทดสอบ PR จาก fork ในเครื่องหรือย้ายไปเป็น branch ใน repository
- preview ไม่สร้างให้ PR ของ Dependabot และใช้ GitHub environment ชื่อ `preview` (`.github/workflows/preview.yml`)

## การปรับขั้นตอนส่งขึ้นระบบ 2026-12-12

มี staging แบบแยกข้อมูลที่เปิดได้ตาม [คู่มือส่งขึ้นระบบ](../delivery.md) และข้อยกเว้นการย้อนรุ่นอัตโนมัติเฉพาะเมื่อการเปลี่ยนแปลงจำกัดอยู่ในเว็บหรือเอกสาร ยืนยันรุ่นเดิมและรุ่นใหม่ได้ และพบข้อผิดพลาดเดิมซ้ำสองครั้ง การเปลี่ยน Worker, protocol, migration หรือโครงสร้างพื้นฐานยังต้องให้ผู้ดูแลตรวจสอบเอง

## ปรับ 2026-12-31

- e2e แบ่งเป็น 16 ชุดที่รันพร้อมกันตั้งแต่ 2026-12-25 job `e2e` ผ่านเมื่อทั้ง 16 ชุด `check` และ `kernels` (ตรวจส่วนที่เขียนด้วย Rust) ผ่าน และ `dependency-review` ผ่านเมื่อเป็น PR (`.github/workflows/ci.yml`)
- PR จาก fork ผ่าน `check` และ `e2e` ได้ด้วยภาพตัวแทน ([ADR 0022](0022-placeholder-art.md)) ข้อความในหัวข้อปรับ 2026-12-10 ที่ว่าไม่ผ่านเสมอจึงไม่ใช้แล้ว
- job `deploy` ส่งบริการถอดเสียงส่วนตัวขึ้นระบบและทดสอบให้ผ่านก่อน แล้วจึง deploy แอป
- staging ปิดอยู่จนกว่าจะตั้งตัวแปร `ENABLE_STAGING` ของ repository เป็น `true` และปิดการย้อนรุ่นอัตโนมัติได้ด้วยตัวแปร `DISABLE_AUTO_ROLLBACK`
- `CLOUDFLARE_API_TOKEN` และ `CLOUDFLARE_ACCOUNT_ID` เป็น secret ของ environment แยกกันคนละ token แทน secret ระดับ repository `production` อ่านได้จาก `main` เท่านั้น ส่วน `preview` อ่านได้จาก workflow ของทุก branch จึงควรเป็น token ของอีกบัญชี Cloudflare ถ้าใช้บัญชีเดียวกัน ผู้ที่มีสิทธิ์ write ยังใช้ token ของ preview แก้ production ได้ ([วิธีตั้ง](../MAINTAINING.md#2-secret-ของ-ci))
- job ที่ลบ preview ใช้โค้ดของ `main` และหน้าแรกลิงก์ไปยังตัวติดตั้งแอปตามรุ่นและ checksum ใน `apps/downloads.json` ซึ่งเปลี่ยนได้ผ่าน PR เท่านั้น
