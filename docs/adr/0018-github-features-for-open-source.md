# ADR 0018: ใช้ฟีเจอร์ฟรีของ GitHub สำหรับ repo สาธารณะ

- สถานะ: ยอมรับ · 2026-11-23 · ปรับ 2026-12-10 · ขยายโดย [ADR 0025](0025-pr-merge-permission.md) · ปรับ 2026-12-31
- บริบท:
  - repo เป็นสาธารณะและเปิดรับคนนอกแล้ว (ADR 0017) GitHub ให้ repo สาธารณะใช้หลายอย่างฟรีที่ repo ส่วนตัวต้องจ่าย ผู้ใช้ขอให้เปิดใช้ส่วนที่เหมาะกับโปรเจกต์
  - ADR 0017 ยังไม่ทำ merge queue และ release notes อัตโนมัติ · ไม่ใช้ strict status checks เพราะ e2e นาน จึงยังมีโอกาสที่ PR สองอันผ่าน CI ตอนแยกกัน แต่พังเมื่อรวมกันบน `main` แล้ว deploy ทันที
- ตัดสินใจ:
  - **Merge queue** บน ruleset `main`: squash, ALLGREEN, สร้างพร้อมกันได้ 5 รายการ, **merge ทีละ 1 PR** (หนึ่ง merge = หนึ่ง deploy ไล่หาได้ว่า PR ไหนทำพัง), รอ check ไม่เกิน 60 นาที
    - `ci.yml` รับ event `merge_group` และรัน `check` + `e2e` กับ PR ที่วางบน `main` ล่าสุด (รวม PR ที่อยู่หน้าคิว) ก่อน merge จริง
    - CI บน `main` ยังรันซ้ำก่อน deploy เพราะ admin ข้ามคิวได้ (PR ของตัวเองตอนไม่มีคนรีวิว) และ deploy ต้องมาจาก commit ที่ตรวจแล้วเสมอ · Actions ฟรีบน repo สาธารณะ ต้นทุนคือเวลา
    - ruleset ที่มี merge queue ต้องตั้ง**หลัง** `ci.yml` ที่ฟัง `merge_group` อยู่บน `main` แล้ว ไม่งั้น PR ในคิวรอ check ที่ไม่มีวันเริ่ม
  - **Dependency review** เป็น check บังคับ (`dependency-review`): PR ที่เพิ่ม dependency ที่มีช่องโหว่ระดับ moderate ขึ้นไป หรือ license แบบ GPL/AGPL ไม่ผ่าน
    - เทียบ `pnpm-lock.yaml` และ `package.json` ทุกไฟล์ระหว่างสอง commit (ลองกับ PR ของ Dependabot แล้วเห็นทั้ง lockfile และ `apps/web/package.json`) · ใช้ token อ่านอย่างเดียว PR จาก fork จึงใช้ได้
    - ใน merge queue และบน `main` job ถูกข้าม ซึ่ง GitHub นับเป็นผ่านสำหรับ check บังคับ
    - ห้าม GPL/AGPL เพราะ bundle ฝั่ง client ส่งไปทุก browser ภายใต้ MIT
  - **Artifact attestations**: job `deploy` ลงลายเซ็น build provenance (SLSA ผ่าน Sigstore สาธารณะ) ให้ทุกไฟล์ใน `apps/web/dist` ก่อน deploy
    - ใครก็ดาวน์โหลดไฟล์ใน `/assets/` จาก production แล้วตรวจได้ว่ามาจาก workflow นี้ที่ commit ไหน (`gh attestation verify <ไฟล์> --repo biggo-analytics/tangwong`)
    - โค้ด Worker ไม่ได้ลงลายเซ็น เพราะคนนอกดาวน์โหลดจาก Cloudflare มาตรวจไม่ได้
  - **OpenSSF Scorecard** (`scorecard.yml`): รันเมื่อ push เข้า `main` และทุกวันจันทร์ เผยแพร่คะแนนให้ badge ใน README และส่งผลเข้า Code scanning
  - **Release notes อัตโนมัติ**: `.github/release.yml` แบ่งหมวดตาม label · `label.yml` ติด label จากชื่อ branch (`feat/` → enhancement, `fix/` → bug, `docs/` หรือแก้แต่เอกสาร → documentation)
    - `label.yml` ใช้ `pull_request_target` เพื่อให้ติด label บน PR จาก fork ได้ เป็นข้อยกเว้นของ "ไม่ใช้ `pull_request_target`" ใน ADR 0017 ที่ปลอดภัยเพราะไม่ checkout หรือรันโค้ดของ PR (เขียนเตือนไว้ในไฟล์)
    - release เป็นรอบ ๆ ตามที่ maintainer เห็นควร ไม่ใช่ทุก deploy (ประวัติ deploy อยู่ใน Environments แล้ว) · tag ตามวันที่ `vYYYY.MM.DD` เพราะเป็นเว็บที่ deploy ต่อเนื่อง ไม่มีเลขเวอร์ชันให้ผู้ใช้ติดตั้ง
    - เปิด **immutable releases**: release ที่เผยแพร่แล้วแก้ tag หรือไฟล์แนบไม่ได้ (แก้ข้อความได้)
  - **Discussions** เปิด (Q&A, Ideas, Show and tell) ให้คำถามและไอเดียที่ยังไม่ชัดไม่ไปรก issue · issue form ชี้ไปที่นั่น
  - **Wiki ปิด** (ไม่เคยมีเนื้อหา) เอกสารอยู่ใน `docs/` ที่ต้องผ่าน PR
  - **หน้า repo**: ใส่ website และ topics ให้คนค้นเจอ · social preview อัปโหลดในหน้าเว็บเท่านั้น (ไม่มี API) ต้นฉบับอยู่ที่ `.github/social-preview.png`
  - **Dev container / Codespaces**: `.devcontainer` ติดตั้ง dependency และสร้าง `.dev.vars` พร้อม `SESSION_SECRET` ใหม่ ใน Codespace เพิ่ม origin ของ URL ที่ forward ลงใน `ALLOWED_ORIGINS`
    - ค่าใช้ Codespaces คิดกับบัญชีคนที่สร้าง (บัญชีส่วนตัวมีโควต้าฟรีทุกเดือน) ไม่ใช่ org
  - ค่าทั้งหมดอยู่ใน `scripts/github-setup.sh` เหมือนเดิม
- ไม่ทำ:
  - secret scanning แบบ non-provider patterns และ validity checks: ต้องมี GitHub Secret Protection ซึ่งแผน Free ของ org ไม่มี (API รับคำสั่งแต่ค่ายังปิด)
  - GitHub Sponsors: ต้องให้ maintainer สมัครด้วยข้อมูลการเงินของตัวเอง · ใส่ `.github/FUNDING.yml` ได้เมื่อมีบัญชี
  - Required reviewers ของ environment `production`: merge ผ่าน review อยู่แล้ว ใช้เป็นสวิตช์หยุด deploy ชั่วคราวตาม `docs/MAINTAINING.md`
- ผลที่ตามมา:
  - ปุ่ม merge เปลี่ยนเป็น **Merge when ready** PR เข้าคิว รอ CI ในคิว (~8 นาที) แล้ว merge จากนั้น CI บน `main` (~8 นาที) แล้ว deploy · จาก merge ถึง production ราว 20 นาที
  - PR ที่เปิดก่อนหน้านี้ไม่มี check `dependency-review` ต้องกด Update branch (Dependabot: comment `@dependabot rebase`)
  - dependency graph ของ `main` ตอนสำรวจยังเห็นแค่ `package.json` ที่ root (ไม่มี `pnpm-lock.yaml`) Dependabot alerts จึงอาจยังไม่ครอบคลุม dependency ของแอป ต้องตรวจอีกครั้งหลัง merge PR ที่แก้ lockfile (`gh api repos/biggo-analytics/tangwong/dependency-graph/sbom`)
  - Scorecard ส่ง alert เข้า Security → Code scanning บางข้อไม่เกี่ยวกับโปรเจกต์นี้ (เช่น Fuzzing, CII badge) ปิดเป็น "won't fix" ได้

## ปรับ 2026-12-10

- repository ไม่เก็บไฟล์ภาพแล้ว (`.gitignore` และขั้น "No images are committed" ใน `.github/workflows/ci.yml` โดยมีรายการยกเว้นใน `.github/allowed-images.txt` ซึ่งปัจจุบันว่าง) ต้นฉบับ social preview จึงไม่ได้อยู่ที่ `.github/social-preview.png` แล้ว วิธีตั้งภาพนี้ดูได้ที่ [`docs/MAINTAINING.md`](../MAINTAINING.md)
- job `dependency-review` รันเฉพาะใน PR และเฉพาะเมื่อ repository เป็นสาธารณะ (`!github.event.repository.private`) เพราะ GitHub ตอบ API นี้ให้เฉพาะ repository สาธารณะ
- Codespaces และ dev container รัน `pnpm art` หลังติดตั้ง dependency (`.devcontainer/post-create.sh`) ซึ่งต้องมีสิทธิ์อ่าน repository ภาพส่วนตัว ถ้าไม่มีสิทธิ์ ขั้นนี้จะแจ้งเตือนแต่ไม่ทำให้การสร้างล้มเหลว
- ค่า merge queue (squash, ALLGREEN, สร้างพร้อมกัน 5 รายการ, merge ทีละ 1 PR, รอไม่เกิน 60 นาที) ยังเป็นไปตาม `scripts/github-setup.sh`
- `label.yml` เปลี่ยนจาก `pull_request_target` เป็น `pull_request` เพราะตั้งแต่ 2026-12-02 GitHub บล็อก `pull_request_target` ใน repository สาธารณะเป็นค่าเริ่มต้น ทุก run จึงจบที่ `startup_failure` โดยไม่มี job ใดเริ่ม
  - ไม่ขอให้เปิด `pull_request_target` กลับ (ตั้ง event policy ใน Settings) เพราะ trigger นี้ได้ token ที่เขียนได้ขณะทำงานกับ PR ของคนนอก ข้อยกเว้นข้างบนจึงไม่มีแล้ว และ ADR 0017 ("ไม่ใช้ `pull_request_target`") ใช้ได้โดยไม่มีข้อยกเว้น
  - PR จาก fork ได้ token อ่านอย่างเดียว job จึงข้าม PR เหล่านั้น maintainer ติด label เองก่อน merge ([`docs/MAINTAINING.md`](../MAINTAINING.md))

## ปรับ 2026-12-31

- ลายเซ็นของไฟล์เว็บแบ่งทำเป็นสองขั้นตั้งแต่ 2026-12-19 เพราะหนึ่งขั้นรับได้ไม่เกิน 1,024 ไฟล์ (`.github/workflows/ci.yml`) วิธีตรวจด้วย `gh attestation verify` ยังเหมือนเดิม
- `dependency-review` มีข้อยกเว้นเรื่อง license หนึ่งแพ็กเกจ คือ `text-unidecode` 1.3 ที่ `apps/asr/requirements.txt` ใช้บนเครื่อง GPU และไม่ได้ส่งไปที่เบราว์เซอร์ เหตุผลอยู่ใน [`NOTICE.md`](../../NOTICE.md)
- แอปที่ติดตั้งบนเครื่องมี release ของตัวเองที่ใช้ tag ตามเลขรุ่น เช่น `mac-v<เลขรุ่น>` (`.github/workflows/mac-release.yml`)
