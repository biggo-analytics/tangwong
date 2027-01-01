# คู่มือ maintainer

> ภาษาไทย · [English](MAINTAINING.en.md)

คู่มือนี้สำหรับผู้ที่รีวิวและ merge pull request (PR) และผู้ที่ดูแล production

- ผู้ร่วมพัฒนาอ่าน [`CONTRIBUTING.md`](../CONTRIBUTING.md) (สรุปหน้าเดียว: [ภาษาไทย](workflow.th.md) · [English](workflow.en.md))
- บทบาท การตัดสินใจ และการเพิ่ม maintainer อธิบายใน [`GOVERNANCE.md`](../GOVERNANCE.md)
- เหตุผลของการออกแบบอยู่ใน [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md) และ [ADR 0018](adr/0018-github-features-for-open-source.md)
- การ deploy ด้วยมือและการตั้งค่า Cloudflare อยู่ใน [`DEPLOY.md`](DEPLOY.md) ค่าทั้งหมดของ Worker อยู่ใน [`configuration.md`](configuration.md)

เอกสารนี้ไม่มีค่า secret และไม่มีรายละเอียดบัญชี Cloudflare ห้ามเพิ่มข้อมูลดังกล่าวลงในเอกสาร

## บทบาท

| บทบาท       | สิทธิ์บน GitHub                  | หน้าที่                                                                                                            |
| ----------- | ----------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Contributor | ไม่มี (ใช้ fork)                 | เปิด issue และ PR                                                                                                |
| ทีม          | write                         | ทำงานบน branch ใน repository นี้ ได้ preview อัตโนมัติ (workflow ของ branch ใช้ token ของ Cloudflare สำหรับ preview ได้) |
| Maintainer  | write และมีชื่อใน `CODEOWNERS`   | รีวิว อนุมัติ และ merge PR, triage issue                                                                             |
| Admin       | admin และมีสิทธิ์ในบัญชี Cloudflare | ตั้งค่า repository และ secret, rollback, merge ข้ามกฎเมื่อจำเป็น                                                       |

ให้สิทธิ์ write เฉพาะผู้ที่ไว้วางใจได้ในระดับเดียวกับการ deploy production เพราะผู้ที่ push branch ได้สามารถเขียน workflow ที่ใช้ secret ของ repository และของ environment `preview` ได้

## ตั้งค่าครั้งแรก

ทำครั้งเดียวเมื่อสร้าง repository หรือย้ายไปบัญชีใหม่

### 1. ค่าของ GitHub

```bash
scripts/github-setup.sh        # ต้อง login gh เป็น admin ของ repository · รันซ้ำได้ ผลลัพธ์เหมือนเดิม
```

หากตั้ง repository ใหม่ตั้งแต่ต้น ต้อง merge `ci.yml` ที่ฟัง event `merge_group` เข้า `main` ก่อนรันสคริปต์ มิฉะนั้น PR ใน merge queue จะรอ check ที่ไม่มีวันเริ่ม

สคริปต์ตั้งค่าตามตารางนี้ หากต้องการเปลี่ยน ให้แก้สคริปต์แล้วรันใหม่ ไม่แก้ในหน้าเว็บ เพื่อให้มีประวัติใน git

| เรื่อง                                                       | ค่า                                                                                                                                                                                                                                                                                                             |
| ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ruleset `main`                                             | ต้องผ่าน PR · อนุมัติ 1 รายการและต้องมาจาก code owner · push ใหม่ยกเลิกการอนุมัติเดิม · ต้อง resolve ความเห็นครบ · check `check`, `e2e` และ `dependency-review` ต้องผ่าน · merge ผ่าน merge queue (สร้างพร้อมกันได้ 5 รายการ merge ทีละ 1 PR รอ check ไม่เกิน 60 นาที) · squash เท่านั้น · ประวัติเป็นเส้นตรง · ห้าม force push และห้ามลบ branch |
| การข้ามกฎ (bypass)                                          | เฉพาะใน PR (`pull_request`) สำหรับ admin (`RepositoryRole` 5) และเพิ่ม `chaiyaphum` (`User` 2750978) เฉพาะที่ `github.com/biggo-analytics/tangwong` ทุกคนยังต้องผ่าน PR ห้าม push ตรงเข้า `main`                                                                                                                          |
| Merge                                                      | squash อย่างเดียว ชื่อ PR เป็นชื่อ commit และข้อความของ commit ย่อยเป็นเนื้อความ · ลบ branch หลัง merge · เปิด auto-merge และปุ่ม Update branch                                                                                                                                                                                |
| Actions                                                    | token ของ workflow อ่านอย่างเดียวหากไม่ขอเพิ่ม · workflow อนุมัติ PR ไม่ได้                                                                                                                                                                                                                                               |
| Environment `production`, `staging` และ `mac-distribution` | secret อ่านได้เฉพาะงานของ `main` · ผู้อนุมัติและกฎที่เพิ่มเองด้วยมือยังอยู่                                                                                                                                                                                                                                                    |
| Environment `preview`                                      | สำหรับ preview ของ PR                                                                                                                                                                                                                                                                                           |
| Labels                                                     | สร้าง `needs triage` และ `new game` (label อื่นเป็นค่าเริ่มต้นของ GitHub) · PR ได้ label อัตโนมัติจาก [`.github/labeler.yml`](../.github/labeler.yml)                                                                                                                                                                      |
| Security                                                   | รับรายงานช่องโหว่แบบส่วนตัว · Dependabot alerts และ security updates · secret scanning และ push protection · CodeQL (default setup)                                                                                                                                                                                 |
| หน้า repository                                             | description, website และ topics · เปิด Discussions · ปิด Wiki (เอกสารอยู่ใน `docs/`)                                                                                                                                                                                                                               |
| Releases                                                   | immutable: เมื่อเผยแพร่แล้วแก้ tag และไฟล์แนบไม่ได้                                                                                                                                                                                                                                                                    |

`staging` มีไว้สำหรับ [Worker ทดสอบที่เลือกเปิดได้](delivery.md) และ `mac-distribution` สำหรับ[การออกรุ่นแอป Mac](../apps/apple/README.md) สคริปต์สร้างทั้งสองไว้แบบว่างและจำกัดให้ใช้ได้จาก `main` เมื่อต้องใช้ให้เพิ่ม secret เอง และเพิ่มผู้อนุมัติให้ `mac-distribution` หาก environment ใดยังรับ branch หรือ tag อื่น สคริปต์จะแสดงชื่อให้เห็น

เมื่อรันสคริปต์ซ้ำ สิทธิ์เฉพาะบัญชีนี้จะคงอยู่เฉพาะใน repository ต้นทาง หากชื่อตรงแต่ ID ของ repository ไม่ตรง สคริปต์จะหยุดก่อนเปลี่ยนค่า ทดสอบแบบออฟไลน์ด้วย `bash scripts/github-setup.test.sh` (ต้องมี `jq`)

ตรวจ ruleset จริงโดยไม่เปลี่ยนค่าด้วยบัญชี `chaiyaphum` ผลควรแสดง `pull_requests_only` และทั้งสองรายการในตารางควรมี `bypass_mode` เป็น `pull_request`

```bash
repo=biggo-analytics/tangwong
id=$(gh api --hostname github.com "repos/$repo/rulesets?includes_parents=false" --jq '.[] | select(.name == "main") | .id')
gh api --hostname github.com "repos/$repo/rulesets/${id:?}" --jq '{current_user_can_bypass,bypass_actors}'
```

สิ่งที่สคริปต์ทำไม่ได้ (GitHub ไม่มี API): ภาพ **social preview** ตั้งที่ Settings → General → Social preview → Edit → Upload an image... ไฟล์ภาพนี้ไม่ได้เก็บใน repository เพราะ repository ไม่เก็บไฟล์ภาพ

### 2. Secret ของ CI

| Secret                      | ที่เก็บ                                                         | ใช้ทำอะไร                                                               | หากไม่มี                                                      |
| --------------------------- | ------------------------------------------------------------ | ---------------------------------------------------------------------- | ----------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`      | secret ของ environment `production` และ `preview` คนละ token | deploy production และสร้าง/ลบ preview                                   | CI ยังรันทุก check แต่ข้ามขั้น deploy และ preview พร้อมคำเตือนใน run |
| `CLOUDFLARE_ACCOUNT_ID`     | secret ของ environment `production` และ `preview`            | ระบุบัญชี Cloudflare ให้ wrangler                                          | เช่นเดียวกับข้างบน                                              |
| `ART_DEPLOY_KEY`            | Actions secret **และ** Dependabot secret                     | deploy key แบบอ่านอย่างเดียวของ `biggo-analytics/tangwong-art` สำหรับดึงภาพ | งานที่ต้องใช้ภาพจริงจะไม่ผ่าน (ดู "Pipeline ของภาพ")                |
| `TANGWONG_CI_SLACK_WEBHOOK` | Actions secret ของ repository                                | ส่งผล deploy และความล้มเหลวไป Slack (ดู "Slack CI alerts")                | ไม่มีข้อความ และงานแจ้งเตือนแสดงคำเตือน                           |

ตอนท้าย `scripts/github-setup.sh` แสดงว่าสามตัวแรกตั้งไว้แล้วหรือยัง (แสดงเฉพาะชื่อ ไม่แสดงค่า) และเตือนเมื่อ token ของ Cloudflare ยังอยู่ระดับ repository ซึ่ง workflow ของทุก branch อ่านได้ secret ของ staging และของการออกรุ่น Mac อยู่ใน environment ของตัวเอง ชื่อทั้งหมดอยู่ใน[เอกสารการตั้งค่า](configuration.md#github-actions)

**Cloudflare token**

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → ใช้ template **Edit Cloudflare Workers**
2. Account Resources: เลือกบัญชีที่มี Worker `tangwong` · Zone Resources: Specific zone → `biggo-analytics.dev` (ใช้กับ custom domain)
3. ตั้งเป็น secret ของ environment `production` ซึ่งอ่านได้เฉพาะงานของ `main` คำสั่งจะถามค่าโดยไม่แสดงบนจอ

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN --env production --repo biggo-analytics/tangwong     # วาง token
   gh secret set CLOUDFLARE_ACCOUNT_ID --env production --repo biggo-analytics/tangwong    # Account ID จาก `npx wrangler whoami`
   ```

4. สร้าง token อีกตัวสำหรับ preview แล้วตั้งแบบเดียวกันด้วย `--env preview` ห้ามใช้ token ของ production
5. หาก repository ยังมี secret ชื่อเหล่านี้ ให้ลบออก แล้วยกเลิก token เดิมใน Cloudflare

   ```bash
   gh secret delete CLOUDFLARE_API_TOKEN --repo biggo-analytics/tangwong
   gh secret delete CLOUDFLARE_ACCOUNT_ID --repo biggo-analytics/tangwong
   ```

- token แก้ไข Worker ทุกตัวในบัญชีของมันได้ เพราะ Cloudflare จำกัดสิทธิ์ราย Worker ไม่ได้ token ของ preview ที่มาจากบัญชีเดียวกับ production จึงแก้ production ได้ การแยกให้ขาดมีทางเดียวคือใช้บัญชี Cloudflare อีกบัญชีสำหรับ preview และตั้ง preview base config ในบัญชีนั้นด้วย (ดู [Secret ของ preview](#3-secret-ของ-preview))
- หาก deploy ไม่ผ่านที่ขั้น custom domain ด้วยข้อผิดพลาดเรื่องสิทธิ์ ให้เพิ่มสิทธิ์ Zone → DNS → Edit ของ zone เดียวกัน

**`ART_DEPLOY_KEY`** (สร้างใหม่หรือเปลี่ยนคีย์)

```bash
ssh-keygen -t ed25519 -N "" -C "tangwong CI read-only" -f art_deploy_key
gh repo deploy-key add art_deploy_key.pub --repo biggo-analytics/tangwong-art --title "tangwong CI (read-only)"
gh secret set ART_DEPLOY_KEY --repo biggo-analytics/tangwong < art_deploy_key
gh secret set ART_DEPLOY_KEY --app dependabot --repo biggo-analytics/tangwong < art_deploy_key
rm art_deploy_key art_deploy_key.pub
```

- `gh repo deploy-key add` สร้าง deploy key แบบอ่านอย่างเดียว (ห้ามใช้ `--allow-write`)
- ต้องตั้งเป็น Dependabot secret ด้วย เพราะ PR ของ Dependabot อ่านเฉพาะ Dependabot secret ไม่อ่าน Actions secret
- เมื่อเปลี่ยนคีย์ ให้ลบ deploy key เก่าใน tangwong-art → Settings → Deploy keys

#### Slack CI alerts

[Slack CI alerts](../.github/workflows/ci-slack.yml) ทำงานแยกเมื่อ `CI`, `Production monitoring` หรือ `Apple` จบการทำงาน (`workflow_run`) ไม่เพิ่ม required check และไม่ขวางการ deploy

1. สร้าง Slack Incoming Webhook ใหม่สำหรับช่อง **#tangwong-ci-cd** โดยเฉพาะ ใน repository บน GitHub เปิด **Settings → Secrets and variables → Actions → New repository secret** เก็บ URL ในชื่อ `TANGWONG_CI_SLACK_WEBHOOK` ห้ามใช้ token หรือ webhook ของสแตนด์อัปร่วมกัน ห้ามใส่ URL ในโค้ด คำสั่ง log หรือแชท หากรั่วไหลให้เพิกถอนแล้วเปลี่ยนค่า secret
2. เมื่อ workflow อยู่บน `main` แล้ว เปิด **Actions → Slack CI alerts → Run workflow** เลือก `main` แล้วสั่งรัน ตรวจใน **#tangwong-ci-cd** ว่าได้รับข้อความที่ระบุว่าเป็นการทดสอบ คำสั่งนี้ส่งข้อความอย่างเดียว ส่วน **CI → Run workflow** บน `main` อาจ deploy ขึ้น production

ระบบแจ้งทุกครั้งที่ CI บน `main` จบ ไม่ว่าจะ deploy สำเร็จ ข้าม ล้มเหลว ย้อนรุ่น หรือถูกยกเลิก แจ้งเมื่อ CI ของ PR จาก repository เดียวกันหรือคิว merge ล้มเหลว เมื่อ Apple บน `main` ล้มเหลว และแจ้งผล[การตรวจ production](#การตรวจ-production-ทุกชั่วโมง) เมื่อล้มเหลว กลับมาผ่าน เมื่อพื้นที่เก็บไฟล์ใกล้เต็ม หรือเมื่อการตรวจ dependency ไม่ผ่าน ระบบงดแจ้งซ้ำเมื่องานตามเวลาล้มเหลวต่อเนื่อง รวมถึงงดแจ้ง PR ที่ผ่านและรอบตรวจ PR ที่ถูกยกเลิก ข้อความมีส่วนต้นของ SHA ของ commit ชื่อ job ที่ไม่ผ่าน และลิงก์ไปยังงาน ไม่มี log ชื่อ branch หรือเนื้อหาของ PR

ข้อความเกี่ยวกับ `main` มีดังนี้

| ข้อความ                                                    | ความหมาย                                                                                        | สิ่งที่ต้องทำ                                                                     |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| Deploy ขึ้น Production สำเร็จและผ่าน smoke test               | รุ่นใหม่ให้บริการแล้วและผ่าน smoke test                                                                | ไม่ต้องทำอะไร                                                                  |
| CI ผ่าน แต่ข้ามการ deploy หรือยังยืนยันผล Production ไม่ได้        | CI ผ่าน แต่ไม่มีหลักฐานว่า deploy แล้ว เช่น ไม่มี token ของ Cloudflare                                    | เปิด job `deploy` ของงานนั้น                                                    |
| ยกเลิกงาน Production บน main โปรดตรวจรุ่นที่ใช้งานอยู่            | งานบน `main` ถูกยกเลิก อาจเป็นเพราะ merge ครั้งใหม่กว่าเข้ามาแทนงานที่รออยู่ (ดู [Deploy](#deploy))          | หางานที่ใหม่กว่าบน `main` งานนั้นมี commit นี้รวมอยู่แล้ว หากไม่มี ให้รัน CI บน `main` อีกครั้ง |
| CI บน main ไม่ผ่าน ยังไม่ได้ยืนยันการ deploy ขึ้น Production       | การตรวจหรือการทดสอบไม่ผ่าน job `deploy` จึงไม่ทำงาน                                                  | ดู[เมื่อ e2e หรือ smoke test ไม่ผ่าน](#เมื่อ-e2e-หรือ-smoke-test-ไม่ผ่าน)               |
| ขั้นตอน Production ไม่ผ่าน โปรดตรวจรุ่นที่ใช้งานอยู่                 | job `deploy` ล้มเหลวและไม่ได้ย้อนรุ่น                                                                 | ดูว่าขั้นใดไม่ผ่านและเปิด `/api/health`                                             |
| Deploy ขึ้น Production ไม่ผ่าน ระบบย้อนรุ่น Worker และตรวจสอบแล้ว | รุ่นก่อนหน้ากลับมาให้บริการและผ่าน smoke test หากข้อความลงท้ายว่า "แต่ยืนยันผลไม่ได้" แปลว่าการตรวจครั้งสุดท้ายไม่ผ่าน | ตรวจรุ่นที่ให้บริการอยู่ แล้ว revert หรือแก้ commit ก่อน merge ครั้งถัดไป                   |

หากไม่ได้รับข้อความ ให้ตรวจว่างานต้นทางเข้าเกณฑ์ข้างต้น แล้วเปิด **Actions → Slack CI alerts** หากไม่มี webhook จะมีคำเตือน ตรวจชื่อ repository secret และดูว่า webhook ยังใช้งานได้และผูกกับช่องที่ถูกต้อง จากนั้นส่งข้อความทดสอบอีกครั้ง

### 3. Secret ของ preview

preview ไม่ได้รับ secret จาก production ต้องตั้ง `SESSION_SECRET` ของ preview แยก (ใช้ค่าใหม่ ห้ามใช้ค่าเดียวกับ production) **ก่อน** มี PR แรก เพราะค่าใน base config มีผลกับ preview ที่สร้างหลังจากตั้งค่าเท่านั้น

```bash
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler preview base-config secret put SESSION_SECRET            # วางค่าที่ได้
```

preview ไม่ต้องตั้ง TURN การเข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ บอท LINE, Web Push หรือ YouTube API key ฟีเจอร์ที่ไม่ได้ตั้งค่าจะซ่อนหรือปิดไว้ เช่น ปุ่มเข้าสู่ระบบไม่แสดง และเสียงใช้ STUN อย่างเดียว

### 4. ทดสอบทั้งเส้นทาง

1. เปิด PR เล็ก ๆ จาก branch ใน repository นี้
2. ต้องเห็น check `check`, `Rust, Wasm and real-time parity`, `e2e`, `dependency-review`, `preview` และความเห็นที่มีลิงก์ preview
3. merge แล้วตรวจว่า job `deploy` ใน Actions ผ่าน และ `https://tangwong.biggo-analytics.dev/api/health` รายงาน `version.tag` เป็น commit ที่ merge และ `version.id` ตรงกับ Worker รุ่นที่ deploy

### การตรวจ Rust และ Wasm

การทดสอบเบราว์เซอร์ทั้ง 16 ชุดรันพร้อมกับ `check` และ `kernels` งานบังคับ `e2e` ตรวจว่าทั้งหมดผ่าน รวมถึง `dependency-review` เมื่อมีการตรวจนี้ งาน `kernels` ไม่ต้องใช้ภาพ โดยเทียบผลของโมดูลรุ่น release กับ TypeScript ใน workerd และตรวจการส่งตำแหน่งทั้งแบบรวมชุดและแบบเดิม ส่วนเวลาที่วัดใน Node ใช้ประกอบการวิเคราะห์

หากรีวิวในเครื่อง ให้ติดตั้ง [rustup](https://rustup.rs/) โดย [`apps/worker/rust/rust-toolchain.toml`](../apps/worker/rust/rust-toolchain.toml) กำหนดรุ่นและ target รัน `pnpm run wasm:build` เพื่อสร้างโมดูลและไฟล์ประกาศชนิด แล้วใช้ `pnpm run wasm:test` เพื่อตรวจรูปแบบ ทดสอบแบบ native และรัน Clippy หากพฤติกรรมเปลี่ยน ให้ตรวจ[ผลเทียบใน workerd](testing.md) และ[วิธีเรียกใช้จาก Worker](adr/0034-rust-wasm.md) ไม่ต้องใส่ไฟล์ที่สร้างขึ้นใน PR

## Pipeline ของภาพ (art)

ภาพ pixel art ส่วนใหญ่มาจากชุดภาพของ LimeZu ซึ่งห้ามแจกจ่ายต่อ repository นี้เป็นสาธารณะ จึงไม่เก็บไฟล์ภาพ รายละเอียดทั้งหมดอยู่ใน [`art.md`](art.md) และ [`ASSET_LICENSES.md`](ASSET_LICENSES.md)

| ส่วนประกอบ                              | หน้าที่                                                                                                                                                                              |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `biggo-analytics/tangwong-art` (ส่วนตัว) | เก็บภาพในโฟลเดอร์ `app/` ตามพาธเดียวกับใน repository นี้                                                                                                                                |
| `art.lock`                             | commit ของ tangwong-art ที่ commit นี้ใช้ build เปลี่ยนด้วย `pnpm art --update` ใน PR                                                                                                     |
| `scripts/art.mjs` (`pnpm art`)         | คัดลอกเฉพาะไฟล์ภาพจาก `app/` ไปยังพาธเดียวกัน ไม่คัดลอกไฟล์อื่น ผู้ที่เขียน tangwong-art ได้จึงเปลี่ยนโค้ดที่ CI build ไม่ได้                                                                             |
| `.github/actions/art`                  | ใน CI: อ่าน `art.lock` แล้ว checkout tangwong-art ที่ commit นั้นด้วย `ART_DEPLOY_KEY` (เฉพาะ `app/` ไม่เก็บ credential) จากนั้นรัน `node scripts/art.mjs` และ `node scripts/art.mjs --check` |
| job ที่ใช้                                | `check`, `e2e shard 1/16` ถึง `16/16`, `staging` ถ้าเปิดไว้ และ `deploy` ใน `ci.yml` และ `preview` ใน `preview.yml`                                                                   |

มาตรการที่ป้องกันไม่ให้ภาพหลุดออกสู่สาธารณะ

- `.gitignore` กันไฟล์ภาพทุกนามสกุล และขั้น "No images are committed" ของ `check` และของ shard เบราว์เซอร์ทุกชุดไม่ผ่านหากพบภาพที่ git ติดตามซึ่งไม่อยู่ใน `.github/allowed-images.txt`
- ขั้น "Remove the art from the traces" ใน e2e ลบภาพออกจาก Playwright trace ก่อนอัปโหลด artifact (`scripts/strip-traces.mjs`) หากไม่สำเร็จจะไม่อัปโหลด
- ภาพของหน้า pilot (`public/_pilot`) และชีตชาวไร่ที่เครื่องเก่ายังอาจมี (`public/chars/farm`) ถูกลบออกจาก build (`apps/web/vite.config.ts`) และอยู่ใน `apps/web/public/.assetsignore` ส่วน `scripts/pwa.test.mjs` และ smoke test ตรวจซ้ำ

ผลที่ตามมา

- PR จาก fork ไม่ได้รับ `ART_DEPLOY_KEY` job `check` และ `e2e` จึงใช้ภาพตัวแทน (ดู "PR จาก fork")
- PR ของ Dependabot ต้องมี Dependabot secret `ART_DEPLOY_KEY` มิฉะนั้นจะไม่ผ่าน
- การตรวจภาพจริงต้องมีสิทธิ์อ่าน tangwong-art หากไม่มี ให้ใช้ `pnpm art --placeholders` เพื่อทดสอบการทำงาน

## รีวิว PR

**ทดลองของจริง**: เปิดลิงก์ preview ใน PR หรือรันในเครื่องด้วย `gh pr checkout <หมายเลข> && pnpm install && pnpm art && pnpm start`

**PR แรกจาก fork**: อ่าน diff ก่อนกด "Approve and run" โดยเฉพาะ `.github/`, `scripts/`, `package.json` (scripts), lockfile และ config ของ build และ test

**สิ่งที่ต้องตรวจทุก PR**

- [ ] ทำตามที่ PR ระบุ และมี test ที่จะไม่ผ่านหากโค้ดผิด (ไม่ใช่เพียง test ที่ผ่าน)
- [ ] **deploy ได้อย่างปลอดภัย** เพราะ merge คือ deploy
  - Durable Object ใหม่หรือ `migrations` ใหม่ → มี ADR, rollback ข้าม migration ไม่ได้ ให้ merge เมื่อพร้อมติดตามผล
  - รูปแบบข้อมูลที่เก็บใน Durable Object เปลี่ยน → บ้านเก่าที่มีข้อมูลรูปแบบเดิมยังเปิดได้ (มี test ที่โหลดข้อมูลรูปแบบเก่าหรือไม่)
  - message ระหว่าง client กับ server เปลี่ยน → client เก่าใน PWA ที่เปิดค้างไม่เสียหาย และ server ไม่ล้มเมื่อได้รับ message รูปแบบเก่า
  - secret หรือ binding ใหม่ → ตั้งบน Cloudflare แล้ว (`npx wrangler secret put ...`) **ก่อน** merge
- [ ] **ความปลอดภัย**: ตัวตนมาจาก Worker ไม่ใช่จาก message · message ใหม่ผ่าน schema จำกัดขนาด และจำกัดอัตรา · ไม่มีไพ่หรือข้อมูลลับของผู้อื่นใน view · ไม่มี inline script และไม่ใช้ `innerHTML` กับข้อมูลผู้ใช้
- [ ] **ข้อมูลส่วนบุคคล**: ข้อมูลที่เก็บเพิ่มต้องระบุในหน้า `/privacy` ถูกลบด้วย forget-me และระบุใน `SECURITY.md`
- [ ] **หลักของโครงการ**: ไม่มีเงินจริง ไม่มีเกมการพนันหรือคำศัพท์ของบ่อน · asset จากแหล่งอื่นบันทึกใน `docs/ASSET_LICENSES.md`
- [ ] **ภาพ**: ไม่มีไฟล์ภาพใน PR · หาก `art.lock` เปลี่ยน ไฟล์ที่ไม่ใช่ภาพที่เกี่ยวข้องอยู่ใน PR เดียวกัน
- [ ] หน้าจอใช้งานได้บนมือถือ ข้อความภาษาไทยอ่านเป็นธรรมชาติ ปุ่มที่มีแต่ไอคอนมี `aria-label`
- [ ] เอกสารและ ADR ครบตามที่ควรมี และเอกสารสองภาษาแก้ทั้งสองฉบับ

**วิธีให้ความเห็น**: เขียนให้ชัดเจนและสุภาพ พร้อมเหตุผล · ขึ้นต้นด้วย `nit:` หากไม่บังคับแก้ · หากการเปลี่ยนแปลงใหญ่เกินไป ให้เสนอแบ่ง PR · เมื่อรีวิวเสร็จ ให้เลือก "Approve" หรือ "Request changes" ให้ชัดเจน

### งบขนาดไฟล์

[เทสต์ PWA](../apps/web/scripts/pwa.test.mjs) วัด JS และ CSS ของแต่ละส่วนของเว็บหลัง gzip และไม่ผ่านเมื่อส่วนใดเกินขีดจำกัด เทสต์นี้รันใน `check` และรันอีกครั้งทุกครั้งที่ build รุ่นจริง ส่วนที่ใหญ่เกินไปจึงหยุดทั้ง preview และ deploy ขีดจำกัดทั้งหมดอยู่ใน [`testing.md`](testing.md#งบขนาดไฟล์)

- **วัดด้วย Node 22** ซึ่งเป็นรุ่นที่ CI ใช้ ([`.github/actions/setup`](../.github/actions/setup/action.yml)) เทสต์บีบอัดด้วย zlib ที่มากับ Node รุ่นอื่นจึงอาจได้ขนาดต่างไปจากไฟล์ชุดเดียวกัน
- เริ่มจากดูว่า PR เพิ่มอะไรในส่วนที่โตขึ้น โค้ดที่ใช้หลังผู้ใช้เปิดบางอย่างเท่านั้นควรอยู่ในไฟล์ที่โหลดตอนนั้น
- หากต้องเพิ่มขีดจำกัด ให้แก้ใน PR เดียวกัน พร้อมเขียนเหตุผลและวันที่ไว้ข้างตัวเลข ตามแบบที่เทสต์บันทึกการแก้ครั้งก่อน ๆ

### PR จาก fork

CI ของ PR จาก fork ไม่ได้รับ secret job `check` และ `e2e` จึง build และ test ด้วยภาพตัวแทน ([`docs/art.md`](art.md#ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ)) และไม่มี preview ผลจึงบอกว่าโค้ดทำงานถูก แต่ไม่ได้บอกว่าหน้าตาถูก

1. อ่าน diff โดยเฉพาะ `.github/`, `scripts/`, `package.json` และ config ของ build เพราะเมื่ออนุมัติแล้ว merge queue จะรันโค้ดของ PR พร้อม secret ของ repository นี้
2. ดูการเปลี่ยนแปลงกับภาพจริง: `gh pr checkout <หมายเลข>` แล้ว `pnpm art` และ `pnpm dev`
3. อนุมัติแล้วกด **Merge when ready** merge queue จะรัน `kernels` อีกครั้ง รวมถึง `check` และ `e2e` ด้วยภาพจริง

หากต้องการ preview ให้ย้าย commit ไปยัง branch ใน repository นี้แทน

```bash
gh pr checkout <หมายเลข>                        # ดึง commit ของผู้ร่วมพัฒนามาเป็น branch ในเครื่อง
git push origin HEAD:<ประเภท>/<เรื่อง>            # เช่น feat/meeting-lock
gh pr create --fill --head <ประเภท>/<เรื่อง>       # ระบุ "Closes #<หมายเลข PR เดิม>" และให้เครดิตผู้เขียนในคำอธิบาย
```

- commit ยังคงระบุผู้ร่วมพัฒนาเป็นผู้เขียน เพิ่มบรรทัด `Co-authored-by: <ชื่อ> <อีเมลที่ GitHub แสดง>` ในเนื้อความของ squash commit หากต้องการให้ GitHub แสดงเครดิตใน commit บน `main`
- ปิด PR เดิมพร้อมลิงก์ไปยัง PR ใหม่

## Merge

```
อนุมัติ + CI ผ่าน ─► Merge when ready ─► merge queue: check + kernels + 16 shard → e2e บน main ล่าสุด ─► squash เข้า main ─► deploy
```

- กด **Merge when ready** (หรือ `gh pr merge <หมายเลข> --squash`) PR จะเข้าคิว GitHub วาง PR บน `main` ล่าสุด (รวม PR ที่อยู่ก่อนหน้าในคิว) แล้วรัน `check`, `kernels` และ `e2e` อีกครั้ง เมื่อผ่านจึง merge กดได้ตั้งแต่ CI ของ PR ยังไม่จบ PR จะเข้าคิวเองเมื่อพร้อม
- ชื่อ PR จะกลายเป็นชื่อ commit (squash) ให้แก้ชื่อเป็นภาษาอังกฤษรูปประโยคคำสั่ง **ก่อน** เข้าคิว
- คิว merge ทีละ PR และทุก merge เริ่มงานใหม่บน `main` PR ที่เข้ามาระหว่างที่งานก่อนหน้ายังไม่จบอาจขึ้น production พร้อมกัน (ดู [Deploy](#deploy))
- หาก check ในคิวไม่ผ่าน PR จะถูกนำออกจากคิวพร้อมเหตุผลใน timeline ของ PR เมื่อแก้แล้วให้นำเข้าคิวใหม่ · ดูคิวได้ที่ https://github.com/biggo-analytics/tangwong/queue/main
- merge แล้วจะ deploy ต่อทันที เวลาตั้งแต่ merge จนขึ้น production ขึ้นกับความยาวของคิวและเวลาที่ e2e ใช้ จึงควร merge ในช่วงที่อยู่ติดตามผลได้จนกว่า job `deploy` จะผ่าน

### การ merge PR โดยข้ามกฎ

ที่ `github.com/biggo-analytics/tangwong` เมื่อ `chaiyaphum` สั่ง merge อย่างชัดเจน ให้ squash **เฉพาะ PR ที่บัญชีนี้เปิดเอง** โดยข้ามการอนุมัติจาก Code Owner และคิวได้ สำหรับ PR ของผู้อื่น ให้รีวิว อนุมัติเมื่อพร้อม แล้วใช้ merge queue ตามปกติ ห้ามอนุมัติ PR ของตัวเองหรือสั่งข้ามกฎอัตโนมัติ

ใช้โค้ดจากแหล่งที่เชื่อถือได้และ GitHub CLI ที่เข้าสู่ระบบด้วยบัญชี `chaiyaphum` กำหนด `PR` เป็นหมายเลข PR และ `TESTED_SHA` เป็น SHA เต็ม 40 ตัวของ head จากรอบ CI ของ PR ที่ผ่านแล้ว

```bash
# ตรวจอย่างเดียว
node scripts/merge-own-pr.mjs "${PR:?}" "${TESTED_SHA:?}"
```

เมื่อได้รับคำสั่ง merge แล้วเท่านั้น ใช้คำสั่งต่อไปนี้เพื่อตรวจซ้ำก่อน squash และเริ่ม deploy ขึ้น production

```bash
node scripts/merge-own-pr.mjs "${PR:?}" "${TESTED_SHA:?}" --merge
```

คำสั่งจะตรวจว่า PR เปิดอยู่ พร้อมรีวิว มาจาก repository นี้ และ merge เข้า `main` ได้ ต้องไม่มีรายการรอ merge คำขอแก้ไขค้างอยู่ หรือประเด็นรีวิวที่ยังไม่ปิด ทั้งรอบ `ci.yml` ของ PR และผลตรวจบังคับทุกงานสำหรับ SHA นี้ รวมถึง `check`, `e2e` และ `dependency-review` ต้องสำเร็จ ผลตรวจบังคับที่ถูกข้าม ผลจากคิว ผลที่หายไป หรือข้อมูลไม่ครบจะใช้ยืนยันไม่ได้ GitHub จะปฏิเสธการ merge หาก head เปลี่ยนไป หากตรวจไม่ผ่าน ให้แก้สาเหตุแล้วตรวจใหม่ หรือใช้การรีวิวและคิวตามปกติ จากนั้นติดตาม deploy และตรวจรุ่นที่ใช้งานจริงตามหัวข้อถัดไป

คำสั่งใช้สิทธิ์ข้ามกฎผ่าน PR ที่มีอยู่เดิม โดย ruleset ของ GitHub ไม่ได้จำกัดสิทธิ์นี้ตามผู้เปิด PR หรือผล CI ไม่มีการเปลี่ยนสิทธิ์ ส่วน admin คนอื่นยังใช้ข้อยกเว้นเดิมสำหรับ PR ที่ตนเปิดในฐานะ maintainer เมื่อไม่มีผู้อื่นรีวิว ต้องรอ CI ผ่าน ยกเว้นกรณีซ่อม pipeline เองและบันทึกเหตุผลไว้ใน PR

## Deploy

```
push เข้า main ─► check + kernels + 16 shard ─► e2e ─► staging ถ้าเปิดไว้ ─► production ─► smoke และตรวจข่าวอัปเดต
```

job `deploy` ทำงานตามลำดับนี้

1. ค้นหาตัวติดตั้งที่หน้าแรกจะแสดง [`apps/downloads.json`](../apps/downloads.json) ระบุรุ่นและ SHA-256 ของแต่ละแอปไว้อย่างละหนึ่งค่า แล้ว [`scripts/app-downloads.mjs`](../scripts/app-downloads.mjs) ถาม checksum ของไฟล์ที่เผยแพร่จาก GitHub หากไม่ตรงกัน job จะหยุด แอปที่ยังไม่ได้เผยแพร่ release นั้นจะไม่มีปุ่ม (ดู[การออกรุ่นของแอป](#การออกรุ่นของแอป))
2. `pnpm run build:release` สร้าง Wasm และหน้าเว็บใหม่ แล้วตรวจ[งบขนาดไฟล์](#งบขนาดไฟล์)
3. CI ใส่วันที่ตามเวลาไทยให้รายการใหม่ใน[ข่าวอัปเดต](updates.md) และคงวันที่ที่ production แสดงอยู่แล้ว จากนั้นรับรองที่มาของไฟล์ใน `apps/web/dist`
4. deploy [Worker ถอดเสียงส่วนตัว](configuration.md#worker-ถอดเสียงส่วนตัว)ด้วย tag ของ commit เดียวกัน แล้วส่งเสียงสังเคราะห์ไปทดสอบ โดยลองได้ถึง 10 ครั้งระหว่างที่รุ่นใหม่กระจาย ขั้นนี้ทดสอบเฉพาะ Paxa ไม่ได้ทดสอบ GPU ที่เลือกเปิดได้ หากไม่ผ่านจะไม่ deploy แอป
5. รัน `wrangler deploy --tag <commit> --message <ชื่อ commit>` สำหรับแอป แล้วตามด้วย smoke test
6. เมื่อ smoke ผ่าน CI เทียบ `/updates.json` และ `/updates/latest.json` บน production กับรุ่นนี้ โดยตรวจได้ถึงหกครั้งในเวลาประมาณหนึ่งนาที เพราะรุ่นใหม่ต้องใช้เวลากระจาย หากยังไม่ตรง job จะเป็นสีแดงแต่รุ่นใหม่ยังให้บริการอยู่

สิ่งที่ควรทราบ

- `scripts/smoke.mjs` รอจน `/api/health` รายงาน tag ของ commit และ ID รุ่นตรงกับที่ Wrangler ส่งกลับ แล้วตรวจหน้าเว็บ assets ชุดเดียวกับที่ build, security header และ API ที่อ่านอย่างเดียว smoke test ไม่สร้างข้อมูลใน production โดยตรวจ Worker ที่ `https://tangwong.biggo-analytics-tech.workers.dev` เพราะ Bot Fight Mode ของโซนตอบเครื่องของ GitHub ด้วย challenge (HTTP 403) ส่วน `tangwong.biggo-analytics.dev` ต้องตอบได้ (`--edge`) จึงห้ามปิด `workers_dev` ใน `wrangler.jsonc` ลิงก์ปฏิทินสำหรับโปรแกรมอื่นและปุ่มยกเลิกรับของโปรแกรมอีเมลก็ใช้ที่อยู่นี้ (`FEED_ORIGIN`)
- **งานบน `main` ทำทีละงาน** งานที่กำลังทำอยู่ไม่ถูกยกเลิก การ deploy จึงไม่หยุดกลางทาง GitHub เก็บงานที่รอไว้เพียงงานเดียว เมื่อมี PR อื่น merge เข้ามา งานใหม่จะแทนงานที่รออยู่ และงานเดิมแสดงว่าถูกยกเลิก ไม่มีสิ่งใดหายไป เพราะงานล่าสุดมี commit ก่อนหน้าครบและ deploy พร้อมกัน นอกจากนี้ job `deploy` มีตัวล็อกของตัวเองด้วย (`deploy-production`)
- ดูประวัติ: Actions → CI หรือหน้า Environments → production · ดูเวอร์ชันที่ทำงานอยู่: `https://tangwong.biggo-analytics.dev/api/health`
- **deploy `main` ซ้ำ**: Actions → CI → Run workflow (เลือก `main`) อย่ารันงานเก่าของ `main` ซ้ำเมื่อมีงานที่ใหม่กว่า เพราะงานนั้น build จาก commit ของตัวเอง และไม่มีสิ่งใดกันไม่ให้แทนที่รุ่นที่ใหม่กว่า
- ใช้คำสั่ง smoke ด้านล่างเพื่อตรวจรุ่นที่ให้บริการอยู่
- **หยุด deploy อัตโนมัติชั่วคราว**: Settings → Environments → production → เพิ่ม Required reviewers ทุก deploy จะรอให้มีผู้อนุมัติ (นำออกเมื่อเลิกใช้)
- กรณีฉุกเฉิน `pnpm run deploy` ต้องมี rustup และภาพจริง คำสั่งนี้ไม่มี tag ของ commit และไม่ได้ส่งหรือตรวจบริการถอดเสียง จึงไม่เปิดการถอดเสียงอัตโนมัติ ควรใช้ CI บน `main` ซ้ำเมื่อทำได้ ดู[คู่มือ deploy](DEPLOY.md)

## เมื่อ e2e หรือ smoke test ไม่ผ่าน

ตรวจผลการคืนรุ่นใน CI ก่อนเสมอ การย้อนรุ่นอัตโนมัติจำกัดเฉพาะกรณีเว็บที่ผ่าน[เงื่อนไขตรวจสอบ](delivery.md) กรณีอื่น maintainer ตัดสินใจตามตารางนี้

| เกิดที่                                     | สถานะของ production                            | สิ่งที่ต้องทำ                                                                                                                                                   |
| ---------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e` ของ PR หรือในคิว                     | ไม่เปลี่ยน                                        | อ่าน log ของ shard ที่ไม่ผ่านและ trace (ด้านล่าง) แก้ใน PR หรือ run ซ้ำหากเป็นปัญหาของ runner                                                                          |
| `e2e` บน `main`                          | ไม่เปลี่ยน (job `deploy` ไม่ทำงาน)                 | ตรวจว่า `main` เสียจริงหรือไม่ หากเสีย ให้ revert PR หรือแก้ไปข้างหน้าด้วย PR ใหม่ หากเป็นเทสต์ที่ผลไม่คงที่ (flaky) หรือปัญหาของ runner ดู "เมื่อเทสต์ที่ผลไม่คงที่หยุดการ deploy" ด้านล่าง |
| `deploy` ก่อนขั้น "Deploy to Cloudflare"    | แอปไม่เปลี่ยน · Worker ถอดเสียงส่วนตัวอาจเป็นรุ่นใหม่แล้ว | อ่านขั้นที่ไม่ผ่าน และดู "เมื่อ job deploy หยุดก่อนถึงแอป" ด้านล่าง                                                                                                       |
| smoke test หลัง deploy                    | **ตรวจรุ่นที่ให้บริการอยู่ก่อน**                        | ดูว่า check ใดไม่ผ่านใน log และเปิด `/api/health` หากยืนยันปัญหาได้ ให้ตรวจเงื่อนไขย้อนรุ่นด้านล่าง หากเป็นเพียงการรอเวอร์ชันใหม่กระจายไม่ทัน ให้รัน smoke test ซ้ำ                   |
| ขั้น "Verify the published update history" | รุ่นใหม่ให้บริการแล้ว                                | เปิด `/updates.json` บน production หากเห็นรายการใหม่แล้ว แปลว่ารุ่นเพียงกระจายช้า ไม่ต้องแก้อะไร หากยังไม่เห็น ให้รัน CI บน `main` อีกครั้ง                                    |
| smoke test ของ preview                   | ไม่กระทบ production                             | หาก `/api/health` รายงาน `server_misconfigured` ให้ตั้ง `SESSION_SECRET` ของ preview (หัวข้อ "ตั้งค่าครั้งแรก") แล้วปิดและเปิด PR ใหม่ check นี้ไม่บังคับ                     |

**ตรวจ e2e ที่ไม่ผ่าน**

1. เปิด run ใน Actions เพื่อหางานที่ไม่ผ่าน หากเป็นการทดสอบเบราว์เซอร์ ให้ดู log ของ `e2e shard <n>/16`
2. ดาวน์โหลด artifact `playwright-traces-<n>` แล้วเปิดด้วย `pnpm --filter @tangwong/web exec playwright show-trace <ไฟล์ zip>` (ภาพถูกลบออกจาก trace แล้ว หากลบไม่สำเร็จจะไม่มี artifact)
3. ทดสอบไฟล์ที่มีปัญหาซ้ำในเครื่อง เช่น `pnpm e2e e2e/xo.spec.ts --project=webkit` หากต้องการรันชุดปกติของ shard นั้น ให้รัน `pnpm run wasm:build` แล้วตามด้วย `node scripts/e2e-shards.mjs <n>` ที่รากโครงการ

- หาก shard ค้างจนหมดเวลา (45 นาที) โดยไม่มี test ใดไม่ผ่าน เช่น ค้างระหว่างติดตั้ง WebKit ให้ run ซ้ำเฉพาะ job ที่ไม่ผ่าน: ปุ่ม "Re-run failed jobs" หรือ `gh run rerun <run-id> --failed`
- test ที่ผ่านเฉพาะในรอบลองซ้ำ (flaky) ให้เปิด issue เพื่อแก้ ไม่ควรพึ่งการลองซ้ำ

**เมื่อเทสต์ที่ผลไม่คงที่หยุดการ deploy**

CI ลองเทสต์เบราว์เซอร์ที่ไม่ผ่านซ้ำหนึ่งครั้ง หากไม่ผ่านทั้งสองครั้งบน `main` ทั้งที่โค้ดไม่ผิด production จะอยู่ที่รุ่นก่อนหน้า

1. เปิด Actions → CI แล้วกรองเฉพาะ branch `main` หากมีงานที่ใหม่กว่ากำลังทำหรือรออยู่ ให้ปล่อยงานที่ไม่ผ่านไว้ งานที่ใหม่กว่ามี commit ชุดเดียวกันและจะ deploy ให้
2. หากงานที่ไม่ผ่านเป็นงานล่าสุด ให้รันซ้ำเฉพาะ job ที่ไม่ผ่านด้วยปุ่มเดิมหรือ `gh run rerun <run-id> --failed` job ที่ผ่านแล้วจะไม่รันซ้ำ และ `deploy` เริ่มเมื่อ `e2e` ผ่าน
3. แก้เทสต์ใน PR แยก หรือเปิด issue ที่บอกชื่อเทสต์ เบราว์เซอร์ และลิงก์ไปยังงานนั้น เพราะการ deploy ครั้งถัดไปอาจหยุดที่จุดเดิม

**เมื่อ job `deploy` หยุดก่อนถึงแอป**

- **ขั้นค้นหาตัวติดตั้ง**: ไฟล์ checksum ที่เผยแพร่ไม่ตรงกับตัวติดตั้ง preview จะหยุดที่ขั้นเดียวกัน ไฟล์ของ release ที่เผยแพร่แล้วแก้ไม่ได้ ให้เผยแพร่แอปรุ่นใหม่
- **ขั้นใส่วันที่ของข่าวอัปเดต**: อ่าน `/build.json` และ `/updates.json` บน production ไม่ได้ หรือสองไฟล์มาจากคนละ build ให้เปิดดูทั้งสองไฟล์ แล้วรัน job ที่ไม่ผ่านซ้ำ
- **ขั้นบริการถอดเสียง**: บรรทัดท้ายของ log บอกส่วนที่ไม่ตอบ (`binding` หรือ `Paxa`) หากเป็นเพียง container เริ่มช้า ให้รัน job ที่ไม่ผ่านซ้ำ มิฉะนั้นให้แก้ `apps/speech` ใน PR

**ตรวจ smoke test ของ production เอง**

กำหนด `VERSION_ID` เป็น ID รุ่น Worker ที่ Wrangler รายงาน และ `GITHUB_SHA` เป็น SHA เต็มของ commit จากงาน CI รอบนั้น

```bash
pnpm smoke https://tangwong.biggo-analytics-tech.workers.dev \
  --edge https://tangwong.biggo-analytics.dev --expect-id "${VERSION_ID:?}" --expect-tag "${GITHUB_SHA:?}"
```

## Rollback

1. ตรวจสรุปผล CI, `/api/health` และประวัติ deployment บน Cloudflare หยุดหากมีการ deploy แทรกหรือแบ่ง traffic หากมี migration ของ Durable Object หรือ secret ไม่เข้ากัน ให้แก้ไปข้างหน้า
2. หากแก้ Worker หรือ Wasm ให้ใช้[คำสั่งย้อนรุ่นใน ADR 0034](adr/0034-rust-wasm.md#ย้อนรุ่น-worker-ด้วยตนเอง) ระบุ **ID ของ Worker รุ่นก่อนหน้าที่ทำงานปกติ** แล้วตรวจทั้ง ID และ tag ด้วย smoke รุ่นนั้นมี Wasm ของตนเอง ข้อมูลปัจจุบันใน Durable Objects และบริการถอดเสียงแยกยังคงเดิม
3. ใช้บัญชีทดสอบตรวจการกลับเข้าบ้าน เสียงประชุม และการเดินของบอต แล้ว revert หรือแก้ผ่าน PR ก่อนเผยแพร่อีกครั้ง

## การตรวจ production ทุกชั่วโมง

[Production monitoring](../.github/workflows/monitor.yml) ทำงานทุกชั่วโมงที่นาที 17 หากต้องการตรวจทันที ให้ใช้ Actions → Production monitoring → Run workflow บน `main` งานนี้อ่านอย่างเดียว ไม่ใช้ secret และไม่ deploy

| สิ่งที่ตรวจ                                 | เมื่อใด                            | ความหมายเมื่อไม่ผ่าน                                                                                                                   |
| --------------------------------------- | -------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| smoke test โดยตรวจซ้ำหลัง 30 วินาทีหากไม่ผ่าน | ทุกชั่วโมง                          | เว็บไม่ตอบตามที่ควรสองครั้ง ให้ดู `/api/health` และหน้า Cloudflare แล้วทำตาม "เมื่อ e2e หรือ smoke test ไม่ผ่าน"                                  |
| พื้นที่เก็บไฟล์ จาก `/api/health/files`       | ทุกชั่วโมง                          | ไฟล์ของบ้านทุกหลังรวมกันเกิน 2.8 GB (ระดับ 1) หรือ 3.6 GB (ระดับ 2) เมื่อถึง 4 GB จะอัปโหลดไม่ได้ทั้งเว็บ ([ADR 0041](adr/0041-task-attachments.md)) |
| `pnpm audit --prod --audit-level=high`  | ทุกวันเวลา 03:17 UTC และเมื่อสั่งรันเอง | package ที่ขึ้น production มีช่องโหว่ที่รู้จักระดับ high ขึ้นไป หรือ registry ไม่ตอบ                                                                |

- เมื่อไม่ผ่านจะมีข้อความไป [Slack](#slack-ci-alerts) หนึ่งครั้ง และอีกครั้งเมื่อกลับมาผ่าน ความล้มเหลวของชั่วโมงระหว่างนั้นไม่แจ้งซ้ำ
- การตรวจพื้นที่เป็น job แยกชื่อ `file-space` และ Slack เทียบแต่ละ job กับผลครั้งก่อนของ job นั้นเอง เหตุขัดข้องจริงจึงยังมีข้อความ แม้คำเตือนเรื่องพื้นที่ค้างอยู่หลายวัน ข้อความเรื่องพื้นที่คือ “พื้นที่เก็บไฟล์ของทั้งเว็บใกล้เต็ม” ถ้า `/api/health/files` ไม่ตอบ job นี้ไม่ตัดสินอะไร ส่วน smoke test จะไม่ผ่าน
- **GitHub ไม่ได้รันทุกชั่วโมงจริง** ระหว่าง 15 ถึง 30 ธันวาคม 2026 งานตามเวลานี้รันวันละ 3 ถึง 6 ครั้ง เว็บที่ล่มจึงอาจไม่มีใครรู้หลายชั่วโมง ถ้าต้องรู้เร็วกว่านี้ ให้ใช้บริการตรวจเว็บจากภายนอกควบคู่ไปด้วย
- GitHub ส่งการแจ้งเตือนของตัวเองเมื่องานตามเวลาไม่ผ่าน ให้ผู้ที่แก้ตารางเวลาล่าสุด หากบัญชีนั้นเปิดการแจ้งเตือนของ Actions ไว้

## Release

ประวัติ deploy อยู่ใน Environments แล้ว release มีไว้สรุปการเปลี่ยนแปลงให้ผู้อ่านภายนอกเป็นรอบ ๆ เช่น หลังเพิ่มเกมใหม่หรือฟีเจอร์ใหญ่ ไม่จำเป็นต้องทำทุก deploy

```bash
gh release create v2026.12.10 --target main --generate-notes --latest=false      # tag ตามวันที่ · หากมีหลาย release ในวันเดียวกันใช้ v2026.12.10.2
```

**ต้องมี `--latest=false`** release ที่เป็น Latest ต้องเป็นแอป Mac รุ่นล่าสุดเสมอ เพราะแอป Mac ที่ติดตั้งแล้วค้นหาอัปเดตจากที่นั่น และการออกรุ่น Mac ครั้งถัดไปจะหยุดหาก Latest เป็นอย่างอื่น

- release notes แบ่งหมวดตาม label ของ PR ([`.github/release.yml`](../.github/release.yml)): เกมใหม่ (`new game`), ฟีเจอร์ (`enhancement`), แก้ปัญหา (`bug`), เอกสาร (`documentation`), Dependencies (`dependencies`) และอื่น ๆ PR หนึ่งรายการอยู่ในหมวดแรกที่ตรงกับ label ของมัน PR ที่ไม่มี label อยู่ในหมวด "อื่น ๆ"
- หากชื่อ branch ไม่ตรงรูปแบบ หรือ PR มาจาก fork (workflow `label` ติด label ให้ PR จาก fork ไม่ได้ เพราะได้ token อ่านอย่างเดียว) ให้ติด label เองก่อน merge และติด `new game` เองสำหรับเกมใหม่
- release เป็น immutable: เมื่อเผยแพร่แล้วแก้ tag หรือไฟล์แนบไม่ได้ (แก้ข้อความได้) หากยังไม่แน่ใจให้ใช้ `--draft` ก่อน

### การออกรุ่นของแอป

แอปแต่ละตัวมีเลขรุ่นและ release ของตัวเอง ขั้นตอนอยู่ในคู่มือของแอปนั้น

| แอป                                  | วิธีออกรุ่น                                                                                                                                                                                                                        | tag และไฟล์                                                                             |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------- |
| [Mac](../apps/apple/README.md)       | Actions → **Release Mac app** บน `main` รันครั้งแรกโดยปิด `publish` เพื่อทดสอบไฟล์ แล้วรันอีกครั้งโดยเปิด งานนี้ลงนามด้วย secret ของ environment `mac-distribution` หลังเผยแพร่จะเขียนเลขรุ่นและ checksum สำหรับ `apps/downloads.json` ไว้ในสรุปของงาน | `mac-v<รุ่น>` เป็น Latest: `TangWong.dmg`, `TangWong.dmg.sha256`, `mac-appcast.xml`       |
| [Android](../apps/android/README.md) | ทำเองบนเครื่องของผู้ที่ถือกุญแจลงนาม                                                                                                                                                                                                   | `android-v<รุ่น>` ใช้ `--latest=false`: `TangWong.apk`, `TangWong.apk.sha256`             |
| [Windows](../apps/windows/README.md) | ทำเอง โดยใช้สองไฟล์ที่ workflow ของ Windows สร้างบน `main`                                                                                                                                                                          | `windows-v<รุ่น>` ใช้ `--latest=false`: `TangWong-Setup.exe`, `TangWong-Setup.exe.sha256` |

หน้าแรกลิงก์ไปยังรุ่นที่ระบุใน [`apps/downloads.json`](../apps/downloads.json) เมื่อเผยแพร่รุ่นใหม่แล้ว ให้เปิด PR ใส่เลขรุ่นและ SHA-256 ของไฟล์ใหม่ในไฟล์นั้น หน้าแรกจะแสดงรุ่นใหม่เมื่อ PR นี้ merge และ deploy แล้ว หากไฟล์ที่เผยแพร่ไม่ตรงกับ checksum job `deploy` จะหยุดก่อนเปลี่ยนอะไร ให้เผยแพร่เฉพาะไฟล์ที่สร้างจาก `main` ชื่อ artifact ของ branch อื่นและของ PR ลงท้ายด้วย `-not-for-release` แอป Mac ที่ติดตั้งแล้วอัปเดตผ่าน Sparkle ได้โดยไม่ต้องรอ PR ส่วน iPhone ยังไม่มีไฟล์ให้ดาวน์โหลด

## ตรวจว่าไฟล์บน production มาจาก CI

job `deploy` ลงลายเซ็น build provenance (GitHub artifact attestations) ให้ทุกไฟล์ใน `apps/web/dist` ทุกคนตรวจไฟล์ที่ production ส่งมาได้

```bash
curl -sO https://tangwong.biggo-analytics.dev/assets/<ไฟล์>.js      # ดูชื่อไฟล์จาก view-source ของหน้าแรก
gh attestation verify <ไฟล์>.js --repo biggo-analytics/tangwong \
  --signer-workflow biggo-analytics/tangwong/.github/workflows/ci.yml --source-ref refs/heads/main
```

สองตัวเลือกท้ายจำเป็น เพราะระบุว่าต้องเป็น workflow CI ของ `main` ไฟล์ที่ลงลายเซ็นโดยงานของ branch อื่นหรือ workflow อื่นจึงไม่ผ่าน ไฟล์ที่ตรวจไม่ผ่านไม่ได้มาจาก CI ของ `main` เช่น มีผู้ deploy จากเครื่องของตนเอง ดูรายการทั้งหมดได้ที่ Actions → Attestations

## Preview

- workflow `Preview` สร้าง Cloudflare Worker Preview ชื่อ `pr-<หมายเลข>` ทุกครั้งที่ push เข้า PR จาก branch ใน repository นี้ แล้วรัน smoke test และแสดงลิงก์ในความเห็นของ PR
- preview แต่ละรายการมี Durable Objects ของตนเอง เริ่มต้นว่าง และไม่แตะข้อมูล production เมื่อปิด PR จะลบทั้ง preview และข้อมูล โดย job ที่ลบใช้โค้ดของ `main` ไม่ใช้โค้ดของ PR
- preview ไม่มี Worker ถอดเสียงส่วนตัว จึงไม่ถอดเสียงประชุมอัตโนมัติ
- ไม่มี preview สำหรับ PR จาก fork และ PR ของ Dependabot เพราะไม่ได้รับ secret
- Cloudflare จำกัดจำนวน preview ต่อ Worker (ดูเอกสารของ Cloudflare Worker Previews) หากต้องการลบ preview เอง: `cd apps/worker && npx wrangler preview delete --name pr-<หมายเลข> --skip-confirmation`

## Triage issue

- issue ใหม่จากแบบฟอร์มได้ label `needs triage` พร้อม `bug`, `enhancement` หรือ `new game` ตามแบบฟอร์ม
- ตรวจสัปดาห์ละครั้ง: ติด label ที่เกี่ยวข้อง ปิด issue ที่ซ้ำ ขอข้อมูลเพิ่ม แล้วนำ `needs triage` ออก
- งานเล็กที่อธิบายครบ → `good first issue` · งานที่ต้องการผู้ช่วย → `help wanted` (issue ที่มีสอง label นี้ทำให้ repository ปรากฏในหน้า contribute ของ GitHub)
- คำถามหรือไอเดียที่ยังไม่ชัดเจนที่เปิดเป็น issue → "Convert to discussion" · ไอเดียใน Discussions ที่ตกลงกันแล้ว → "Create issue from discussion"
- คำถามในหมวด Q&A ของ Discussions: กด "Mark as answer" ที่คำตอบ เพื่อให้ผู้อื่นค้นหาได้
- เรื่องที่ผู้ใช้แจ้งจากในแอปไม่ได้กลายเป็น issue ผู้ดูแลระบบอ่านและปิดเรื่องที่ `/admin` ([`operations.md`](operations.md))
- รายงานช่องโหว่มาทาง Security → Advisories (ส่วนตัว) หรืออีเมล `info@biggo-analytics.com` ตอบรับภายในไม่กี่วัน แก้ไขใน private fork ของ advisory แล้วจึงเปิดเผยหลัง deploy การแก้ไข
  - ก่อนเผยแพร่ advisory ให้ใส่ชื่อผู้รายงานใน Credits (หากผู้รายงานต้องการ) และกด **Request CVE** หากช่องโหว่กระทบผู้ใช้จริง (GitHub เป็น CNA และออกหมายเลข CVE ให้โดยไม่มีค่าใช้จ่าย)
- รายงานเรื่องจรรยาบรรณให้ดำเนินการตาม [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md)

## วันหยุดราชการของปีถัดไป

บ้านที่ใช้ระบบลาได้วันหยุดของปีจาก [`packages/protocol/src/holidays.ts`](../packages/protocol/src/holidays.ts) รายการนี้ต้องเพิ่มปีละครั้ง

1. เปิดหน้า[วันหยุดของสถาบันการเงิน](https://www.bot.or.th/th/financial-institutions-holiday.html)ของธนาคารแห่งประเทศไทย ปีถัดไปมักประกาศในครึ่งหลังของปี
2. เพิ่มปีนั้นใน `TH_HOLIDAYS` วันละหนึ่งบรรทัดเรียงตามวันที่ `day` เป็น ค.ศ. `name` ตามที่ธนาคารเขียน และ `short` เป็นชื่อสั้นสำหรับช่องปฏิทิน ไม่ใส่วันหยุดของบางภาคหรือของธนาคารแห่งเดียว
3. ส่งเป็น pull request แบบ `feat/` พร้อมประกาศให้คนใช้

บ้านหนึ่งหลังได้รายการนี้ครั้งเดียว เมื่อมีคนเปิดหน้าลาและบ้านยังไม่มีวันหยุดของปีนั้น บ้านที่ใส่วันหยุดเองแล้วยังใช้ของตัวเอง ถ้ารัฐประกาศวันหยุดเพิ่มระหว่างปี ให้แก้รายการนี้ด้วย บ้านที่ได้รายการเดิมไปแล้วจะไม่ได้วันใหม่เอง แต่หน้า **วันหยุดบริษัท** จะมีปุ่มเติมวันที่ยังขาด จึงควรบอกไว้ในประกาศ

## Dependabot

ค่าอยู่ใน [`.github/dependabot.yml`](../.github/dependabot.yml) ตรวจทุกเดือน (เขตเวลา Asia/Bangkok) และรวม PR เป็นกลุ่ม

| กลุ่ม                | ครอบคลุม                                                                                 |
| ------------------ | --------------------------------------------------------------------------------------- |
| `github-actions`   | GitHub Actions ทั้งหมดใน PR เดียว                                                          |
| `vitest`           | `vitest` และ `@vitest/*` ทุกการอัปเดต รวม major (ต้องเป็นเวอร์ชันเดียวกันเสมอ)                  |
| `tooling`          | dev dependency รุ่น minor และ patch                                                       |
| `runtime`          | production dependency รุ่น minor และ patch                                                |
| ไม่รวมกลุ่ม (`cargo`) | crate ของ Rust สำหรับ Wasm ใน `apps/worker/rust` ตัวละหนึ่ง PR                              |
| `images`           | base image ของ `apps/speech/Dockerfile` และ `.devcontainer/Dockerfile` ซึ่งปักไว้ด้วย digest |

- Dependabot รอเจ็ดวันก่อนเสนอเวอร์ชันใหม่ เพราะรุ่นที่ถูกแทรกโค้ดมักถูกพบภายในไม่กี่วัน ส่วน security update ไม่ต้องรอ
- Node ใน base image อยู่รุ่นเดียวกับที่ CI ใช้ (`node-version` ใน `.github/actions/setup/action.yml`) Dependabot จึงเสนอเฉพาะ build ใหม่ของ tag เดิม และเสนอโดยไม่รอเจ็ดวัน เมื่อจะเปลี่ยนรุ่นของ Node ให้แก้ CI และ image ใน PR เดียวกัน
- major version อื่นมาเป็น PR เดี่ยว และอาจต้องแก้โค้ดตาม · PR ของ npm เปิดค้างได้ไม่เกิน 5 รายการ และของ cargo ไม่เกิน 3 รายการ
- security update มาเป็น PR แยกทันทีที่มี advisory
- Dependabot ติด label ให้ PR ของตนเอง (`dependencies` และ label ของ ecosystem) workflow `label` จึงข้าม PR เหล่านี้
- CI รันครบเหมือน PR อื่น (ต้องมี Dependabot secret `ART_DEPLOY_KEY`) แต่ไม่มี preview · merge แล้วจะ deploy ทันที จึงควรอ่าน changelog ของ dependency ที่ขึ้น production ก่อน ได้แก่ `hono` และ `valibot` (Worker) และ `preact`, `@preact/signals`, `valibot`, `@paxalabs/poopeyasr` และ `@sapphi-red/web-noise-suppressor` (หน้าเว็บ)
- `dependency-review` ไม่ผ่าน หมายถึง dependency ที่เพิ่มมีช่องโหว่ระดับ moderate ขึ้นไป หรือใช้สัญญาอนุญาต GPL หรือ AGPL ดูรายละเอียดใน summary ของ job หากต้องยกเว้นราย package ให้เพิ่ม `allow-ghsas` หรือ `allow-dependencies-licenses` ใน `ci.yml` พร้อมเหตุผล
- `dependency-review` รันเฉพาะ event `pull_request` และเฉพาะเมื่อ repository เป็นสาธารณะ ใน merge queue และบน `main` job นี้ถูกข้าม ซึ่ง GitHub นับเป็นผ่านสำหรับ check ที่บังคับ
- PR ของ Dependabot ที่เปิดไว้ก่อนมี check บังคับตัวใหม่: แสดงความเห็น `@dependabot rebase`

## Scorecard

- `scorecard.yml` ให้คะแนนแนวปฏิบัติด้าน supply chain (OpenSSF Scorecard) ทุกวันจันทร์ 09:00 ตามเวลาประเทศไทย และทุกครั้งที่ push เข้า `main` คะแนนแสดงใน badge ของ README
- ข้อที่ได้คะแนนต่ำจะเป็น alert ใน Security → Code scanning (tool "Scorecard") ข้อที่ไม่เกี่ยวกับโครงการนี้ (เช่น Fuzzing) ให้ปิดเป็น "Won't fix" พร้อมเหตุผล

## เพิ่ม maintainer

เกณฑ์และขั้นตอนการตัดสินใจอยู่ใน [`GOVERNANCE.md`](../GOVERNANCE.md) ขั้นตอนทางเทคนิคมีดังนี้

1. Settings → Collaborators and teams → ให้สิทธิ์ **Write** (หรือ Maintain)
2. เปิด PR เพิ่มชื่อใน [`.github/CODEOWNERS`](../.github/CODEOWNERS) (เมื่อมี maintainer หลายคน ควรสร้าง team ใน organization แล้วใส่ team แทน)
3. ให้สิทธิ์อ่าน `biggo-analytics/tangwong-art` เพื่อให้รันหน้าเว็บได้
4. ให้สิทธิ์ Cloudflare เฉพาะผู้ที่ต้อง rollback หรือจัดการ secret
