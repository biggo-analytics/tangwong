# การตั้งค่า: ตัวแปร secret และ binding

> ภาษาไทย · [English](configuration.en.md)

เอกสารอ้างอิงนี้รวบรวมค่าทุกตัวที่ตั้งได้ในตั้งวง ได้แก่ ตัวแปรของ Worker, secret, binding ของ Cloudflare, คีย์ใน `.dev.vars`, secret ของ GitHub Actions และตัวแปรสภาพแวดล้อม (environment variable) ที่สคริปต์อ่าน แต่ละรายการระบุที่ตั้งค่า ความจำเป็น ค่าเริ่มต้น หน้าที่ และไฟล์ที่อ่านค่า ขั้นตอนการ deploy อยู่ใน [`DEPLOY.md`](DEPLOY.md)

**ห้ามใส่ค่าของ secret ลงใน repository, issue, pull request หรือเอกสาร** `.gitignore` ละเว้น `.dev.vars` และ `.env*` ไว้แล้ว

## ค่าตั้งอยู่ที่ใด

| ที่ตั้ง                                                           | ใช้กับ                                                                        | วิธีตั้ง                                                                         |
| ------------------------------------------------------------- | --------------------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| [`apps/worker/wrangler.jsonc`](../apps/worker/wrangler.jsonc) | ตัวแปร (`vars`), binding และการตั้งค่าของ Worker ทั้ง production และ preview      | แก้ไฟล์ใน pull request แล้ว deploy                                              |
| Worker secret บน Cloudflare                                   | secret ของ production                                                       | `npx wrangler secret put <ชื่อ>` ในโฟลเดอร์ `apps/worker`                       |
| Preview base config บน Cloudflare                             | secret ของ preview ของ pull request                                         | `npx wrangler preview base-config secret put <ชื่อ>` ในโฟลเดอร์ `apps/worker`   |
| `apps/worker/.dev.vars`                                       | ตัวแปรและ secret ในเครื่องของนักพัฒนา (`wrangler dev`)                           | คัดลอกจาก [`apps/worker/.dev.vars.example`](../apps/worker/.dev.vars.example) |
| GitHub Actions secret และ Dependabot secret                   | CI, deploy และ preview                                                      | `gh secret set <ชื่อ>` หรือ Settings → Secrets and variables                    |
| ตัวแปรสภาพแวดล้อมของ shell                                      | สคริปต์ใน `scripts/`, `apps/worker/scripts/`, `apps/web/scripts/` และการทดสอบ | ตั้งก่อนคำสั่ง เช่น `TANGWONG_URL=https://<host> pnpm admin houses`                |

## Worker: ตัวแปร (`vars`)

ตั้งใน `vars` และ `previews.vars` ของ `wrangler.jsonc` ค่าในไฟล์นี้เป็นข้อมูลสาธารณะ ในเครื่องของนักพัฒนา ค่าใน `.dev.vars` จะทับค่าใน `wrangler.jsonc`

| ชื่อ                | บังคับ | ค่าเริ่มต้น | หน้าที่                                                                                                                                                                  | ไฟล์ที่อ่าน                                                   |
| ----------------- | ---- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- |
| `APP_NAME`        | ไม่   | `ตั้งวง`  | ชื่อบริการ ส่งกลับใน `GET /api/health` และ `GET /api/about` หน้า `/privacy` แสดงชื่อนี้                                                                                         | [`apps/worker/src/index.ts`](../apps/worker/src/index.ts) |
| `ALLOWED_ORIGINS` | ไม่   | ค่าว่าง   | origin เพิ่มเติม คั่นด้วยจุลภาค ที่อนุญาตให้ส่งคำขอที่เปลี่ยนข้อมูลและเปิด WebSocket ได้ origin ของ Worker เองผ่านเสมอ ในเครื่องของนักพัฒนาตั้งเป็น `http://localhost:5173` สำหรับ Vite dev server | [`apps/worker/src/http.ts`](../apps/worker/src/http.ts)   |

## Worker: secret

production ตั้งด้วย `wrangler secret put` preview ตั้งใน Preview base config และในเครื่องของนักพัฒนาตั้งใน `.dev.vars` type ของ `SESSION_SECRET` สร้างโดย `wrangler types` จาก `.dev.vars.example` ส่วน type ของ secret อื่นประกาศไว้ใน [`apps/worker/src/env.d.ts`](../apps/worker/src/env.d.ts)

| ชื่อ                                                   | บังคับ                      | หน้าที่                                                                                                                                                                                                                           | ถ้าไม่ตั้ง                                                                             | ไฟล์ที่อ่าน                                                                                  |
| ---------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `SESSION_SECRET`                                     | ใช่                        | ลงนาม session, ลิงก์เชิญ และคุกกี้ของการเข้าสู่ระบบ ใช้คำนวณกุญแจที่จับคู่การเข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ (LINE, Google, Facebook, Discord, Microsoft, GitHub) กับบัญชี และใช้ hash IP เพื่อนับโควตาค้นหาเพลง ต้องยาวอย่างน้อย 32 ตัวอักษร ห้ามเปลี่ยนหลังเปิดใช้งาน | ทุกคำขอใต้ `/api/` ได้ HTTP 500 `server_misconfigured` (ค่าที่สั้นกว่า 32 ตัวอักษรให้ผลเดียวกัน) | [`http.ts`](../apps/worker/src/http.ts), [`oauth.ts`](../apps/worker/src/oauth.ts)       |
| `ADMIN_TOKEN`                                        | ไม่                        | Bearer token ของเส้นทางผู้ดูแลระบบใต้ `/api/admin` และ `pnpm admin` ต้องยาวอย่างน้อย 32 ตัวอักษร                                                                                                                                         | ทุกเส้นทางใต้ `/api/admin` ตอบ 404                                                    | [`index.ts`](../apps/worker/src/index.ts)                                                |
| `PRIVACY_CONTACT`                                    | ไม่ (ควรตั้งก่อนเปิดให้คนนอกใช้) | อีเมลหรือลิงก์ `https://` สำหรับติดต่อเรื่องข้อมูลส่วนบุคคล แสดงบนหน้า `/privacy`                                                                                                                                                            | หน้า `/privacy` แนะนำให้ติดต่อผ่านหน้าโครงการบน GitHub                                   | [`index.ts`](../apps/worker/src/index.ts)                                                |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`                  | ไม่ (ต้องตั้งคู่กัน)             | ขอ credential ของ Cloudflare Realtime TURN ให้เสียงและวิดีโอผ่าน NAT ที่เข้มงวดได้                                                                                                                                                      | ใช้ STUN ของ Cloudflare อย่างเดียว                                                    | [`ice.ts`](../apps/worker/src/ice.ts)                                                    |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`           | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย Google                                                                                                                                                                                                       | ไม่แสดงปุ่ม Google                                                                    | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย LINE                                                                                                                                                                                                         | ไม่แสดงปุ่ม LINE                                                                      | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`             | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย Facebook ใช้ App ID และ App Secret ของแอปบน Meta for Developers secret ใช้แลก code และสร้าง `appsecret_proof`                                                                                                   | ไม่แสดงปุ่ม Facebook                                                                  | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`         | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย Discord                                                                                                                                                                                                      | ไม่แสดงปุ่ม Discord                                                                   | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`     | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย Microsoft (บัญชีส่วนตัวและบัญชีของที่ทำงานหรือสถานศึกษา) client secret มีวันหมดอายุ นานสุด 24 เดือน ต้องเปลี่ยนก่อนหมด                                                                                                          | ไม่แสดงปุ่ม Microsoft                                                                 | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`           | ไม่ (ต้องตั้งคู่กัน)             | เปิดการเข้าสู่ระบบด้วย GitHub (OAuth app)                                                                                                                                                                                           | ไม่แสดงปุ่ม GitHub                                                                    | [`oauth.ts`](../apps/worker/src/oauth.ts)                                                |
| `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN`   | ไม่ (ต้องตั้งคู่กัน)             | บอท LINE สำหรับเตือนนัดในกลุ่ม secret ใช้ตรวจลายเซ็นของ webhook ส่วน token ใช้ส่งข้อความ                                                                                                                                                  | `POST /api/line/webhook` ตอบ 404 และการผูกกลุ่ม LINE ตอบ 409 `line_disabled`          | [`line.ts`](../apps/worker/src/line.ts), [`index.ts`](../apps/worker/src/index.ts)       |
| `YOUTUBE_API_KEY`                                    | ไม่                        | key ของ YouTube Data API v3 สำหรับค้นหาเพลงด้วยคำ                                                                                                                                                                                 | วางลิงก์ YouTube ได้อย่างเดียว                                                          | [`youtube.ts`](../apps/worker/src/youtube.ts)                                            |
| `VAPID_PRIVATE_KEY`                                  | ไม่                        | กุญแจ P-256 (PKCS #8 DER แบบ base64url) สำหรับ Web Push สร้างด้วย `pnpm vapid` Worker คำนวณ public key จากค่านี้                                                                                                                      | Web Push ปิด และหน้าเว็บซ่อนปุ่มแจ้งเตือน ค่าที่อ่านไม่ได้ให้ผลเดียวกัน                             | [`push.ts`](../apps/worker/src/push.ts), [`space-do.ts`](../apps/worker/src/space-do.ts) |

Worker ตรวจการตั้งค่าทุกคำขอ API รวมถึง health ใช้ค่าสุ่มที่ยาวอย่างน้อย 32 ตัวอักษรหลังตัดช่องว่างหัวท้าย ระบบปฏิเสธค่าตัวอย่างใน `.dev.vars.example` และปิดเส้นทางผู้ดูแลถ้าใช้ `ADMIN_TOKEN` ตรงกับ `SESSION_SECRET` เมื่อมีตัวแปรทดสอบด้านล่างที่ไม่ว่างหรือ secret ขึ้นต้นด้วย `test-secret-` หรือ `e2e-only-` API จะทำงานได้เฉพาะ `localhost`, `127.0.0.1`, `[::1]` และ `tangwong.test` ให้เอาตัวแปรทดสอบออกทั้ง preview และ production ระบุ `ALLOWED_ORIGINS` ให้ตรงทั้ง scheme, host และ port ระบบปฏิเสธ wildcard และ `null`

ข้อควรรู้เกี่ยวกับ `SESSION_SECRET`: ถ้าเปลี่ยนค่า ผู้ใช้ทุกคนจะหลุดจากระบบ ลิงก์เชิญเดิมใช้ไม่ได้ และ Worker จะหาบัญชีที่ผูกกับผู้ให้บริการเข้าสู่ระบบไว้ไม่พบ preview ต้องใช้ค่าคนละค่ากับ production

## Worker: ตัวแปรสำหรับการทดสอบเท่านั้น

ห้ามตั้งค่าเหล่านี้ใน production เซิร์ฟเวอร์ของ e2e ตั้งค่าผ่าน `--var` ใน [`apps/web/playwright.config.ts`](../apps/web/playwright.config.ts) และ test ของ Worker ตั้งผ่าน `miniflare.bindings` ใน [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts)

| ชื่อ                 | ผู้ตั้ง                     | หน้าที่                                                                               | ไฟล์ที่อ่าน                                                                                    |
| ------------------ | ----------------------- | ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `E2E_OLD_MAP`      | e2e และ test ของ Worker | ให้ `POST /api/houses` ขอบ้านที่ใช้แผนที่รุ่นแรก (v1) ได้                                    | [`index.ts`](../apps/worker/src/index.ts), [`space-do.ts`](../apps/worker/src/space-do.ts) |
| `E2E_FAKE_YOUTUBE` | e2e                     | การค้นหาและการตรวจลิงก์เพลงตอบข้อความคงที่ ไม่ออก network และเปิดการค้นหาแม้ไม่มี key          | [`youtube.ts`](../apps/worker/src/youtube.ts)                                              |
| `E2E_FAKE_PUSH`    | e2e                     | เปิดบริการ push จำลองที่ `/api/e2e/push/:box` บนเซิร์ฟเวอร์ทดสอบ และให้บ้านส่งแจ้งเตือนไปที่นั่นได้ | [`index.ts`](../apps/worker/src/index.ts), [`push.ts`](../apps/worker/src/push.ts)         |

นอกจากนี้ การทดสอบยังตั้ง `SESSION_SECRET`, `ADMIN_TOKEN` และคีย์ของผู้ให้บริการเข้าสู่ระบบทั้งหกรายเป็นค่าทดสอบ และสร้าง `VAPID_PRIVATE_KEY` ใหม่ทุกครั้งที่รันโดยไม่บันทึกลงไฟล์

## Binding

binding คือการเชื่อม Worker กับทรัพยากรของ Cloudflare ผ่านตัวแปร `env` ทั้งหมดประกาศใน `wrangler.jsonc` และบล็อก `previews` ประกาศซ้ำทุกตัว เพราะ preview ไม่สืบทอดค่าจาก production

### Durable Objects

Durable Object คือ object ที่มีสถานะและ storage ของตนเองบน Cloudflare ทุก class ใช้ storage แบบ SQLite

| Binding     | Class         | เก็บอะไร                                                                                                | Migration | ไฟล์                                                                                                  |
| ----------- | ------------- | ------------------------------------------------------------------------------------------------------ | --------- | ---------------------------------------------------------------------------------------------------- |
| `SPACE`     | `SpaceDO`     | บ้านหนึ่งหลัง: สมาชิกและบทบาท ตำแหน่งของผู้ใช้ แชท signalling ของ WebRTC กระดานประกาศ นัดหมาย และสรุปของโต๊ะ       | `v1`      | [`space-do.ts`](../apps/worker/src/space-do.ts)                                                      |
| `TABLE`     | `TableDO`     | โต๊ะเกมหนึ่งโต๊ะ สำหรับทุกเกมยกเว้นดัมมี่                                                                        | `v1`      | [`table-do.ts`](../apps/worker/src/table-do.ts)                                                      |
| `BANK`      | `BankDO`      | บัญชีชิปแบบ double-entry ของบ้านหนึ่งหลัง                                                                     | `v1`      | [`bank-do.ts`](../apps/worker/src/bank-do.ts)                                                        |
| `FILES`     | `FileDO`      | ไฟล์ที่แชร์ในบ้านหนึ่งหลัง เก็บใน SQLite จึงไม่ต้องใช้ R2                                                           | `v2`      | [`file-do.ts`](../apps/worker/src/file-do.ts)                                                        |
| `DUMMY`     | `DummyDO`     | โต๊ะดัมมี่ ซึ่งยังอยู่ใน namespace เดิมตั้งแต่ก่อนเกมแยกเป็นโมดูล ใช้โค้ดเดียวกับ `TableDO`                                | `v2`      | [`dummy-do.ts`](../apps/worker/src/dummy-do.ts), [`house-wipe.ts`](../apps/worker/src/house-wipe.ts) |
| `ACCOUNTS`  | `AccountDO`   | instance เดียวทั้งระบบ: การผูกบัญชีกับผู้ให้บริการเข้าสู่ระบบ (เก็บเป็น HMAC) โปรไฟล์ของบัญชีที่ผูกแล้ว และรหัสสำหรับผูกกลุ่ม LINE | `v2`      | [`account-do.ts`](../apps/worker/src/account-do.ts)                                                  |
| `DIRECTORY` | `DirectoryDO` | instance เดียวทั้งระบบ: รายชื่อบ้านสำหรับผู้ดูแลระบบ และจำนวนการค้นหา YouTube ของแต่ละวัน                           | `v3`      | [`directory-do.ts`](../apps/worker/src/directory-do.ts)                                              |

### Binding อื่น

| Binding                       | ชนิด                                           | หน้าที่                                                                                                                                                                                                                                        | ไฟล์ที่อ่าน                                             |
| ----------------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `LIMITER`                     | Workers rate limiting (`namespace_id` `1001`) | จำกัดคำขอของเส้นทางที่เรียก `limit()` ซึ่งส่วนใหญ่เป็นคำขอที่เขียนข้อมูล ไว้ที่ 30 ครั้งต่อ 60 วินาที ต่อผู้ใช้ (หรือ IP) และต่อกลุ่มของเส้นทาง เกินแล้วตอบ 429 `rate_limited` การเปิด WebSocket บ้านและโต๊ะใช้คนละกลุ่ม ถ้าไม่มี binding เส้นทางที่ต้องใช้จะตอบ 500 `server_misconfigured` | [`http.ts`](../apps/worker/src/http.ts) (`limit()`) |
| `CF_VERSION_METADATA`         | Version metadata                              | id และ tag ของเวอร์ชันที่กำลังเสิร์ฟ `GET /api/health` รายงานค่านี้ และ CI ใช้ตรวจว่า deploy commit ที่ถูกต้อง                                                                                                                                              | [`index.ts`](../apps/worker/src/index.ts)           |
| static assets (ไม่มีชื่อ binding) | `assets`                                      | เสิร์ฟ `../web/dist` ทุกเส้นทางที่ไม่พบไฟล์ได้ `index.html` (single-page application) และ `/api/*` ส่งให้ Worker ก่อนเสมอ                                                                                                                               | ไม่มี (โค้ดไม่อ่าน asset โดยตรง)                         |

Worker ไม่ใช้ KV, R2, D1, Queues หรือ binding อื่นนอกจากที่ระบุข้างต้น

## การตั้งค่าอื่นใน `wrangler.jsonc`

| คีย์                                          | ค่าปัจจุบัน                                        | หมายเหตุ                                                                                                                     |
| ------------------------------------------- | ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `name`                                      | `tangwong`                                     | ชื่อ Worker และส่วนแรกของที่อยู่ `workers.dev`                                                                                     |
| `main`                                      | `src/index.ts`                                 | จุดเริ่มของ Worker                                                                                                             |
| `compatibility_date`, `compatibility_flags` | `2026-08-01`, `nodejs_compat`                  | รุ่นของ runtime                                                                                                               |
| `migrations`                                | `v1`, `v2`, `v3`                               | migration ของ Durable Objects การเพิ่ม class ใหม่ต้องมี ADR และ rollback ข้าม migration ไม่ได้ ([`MAINTAINING.md`](MAINTAINING.md)) |
| `routes`                                    | `tangwong.biggo-analytics.dev` (custom domain) | ที่อยู่ production ของโครงการนี้ ผู้ที่ deploy เองต้องลบหรือเปลี่ยน                                                                       |
| `workers_dev`                               | `true`                                         | ที่อยู่ `workers.dev` ยังใช้ได้                                                                                                    |
| `preview_urls`                              | `true`                                         | เปิด preview ของ pull request บน `workers.dev`                                                                               |
| `observability`                             | เปิด                                            | เก็บ Workers Logs                                                                                                            |
| `upload_source_maps`                        | `true`                                         | อัปโหลด source map เพื่ออ่าน stack trace                                                                                        |

หลังแก้ `wrangler.jsonc` ให้รัน `pnpm --filter @tangwong/worker types` แล้ว commit `apps/worker/worker-configuration.d.ts` ด้วย CI ตรวจด้วย `wrangler types --check`

## `.dev.vars` ในเครื่องของนักพัฒนา

`wrangler dev` อ่าน `apps/worker/.dev.vars` เมื่อรัน `pnpm dev` และ `pnpm start` สร้างไฟล์ได้ดังนี้

```bash
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"   # นำผลไปใส่เป็น SESSION_SECRET
```

- ไฟล์ตัวอย่างเปิดใช้สองคีย์ ได้แก่ `SESSION_SECRET` (ต้องเปลี่ยนเป็นค่าสุ่ม) และ `ALLOWED_ORIGINS=http://localhost:5173` ส่วน secret ที่ไม่บังคับอยู่ในรูป comment
- `ADMIN_TOKEN` และ `PRIVACY_CONTACT` ไม่มีในไฟล์ตัวอย่าง แต่เพิ่มได้
- `pnpm vapid --local` เขียน `VAPID_PRIVATE_KEY` ลงไฟล์นี้โดยไม่แสดงค่า
- dev container ([`.devcontainer/post-create.sh`](../.devcontainer/post-create.sh)) สร้างไฟล์นี้ให้พร้อม `SESSION_SECRET` แบบสุ่ม และใน GitHub Codespaces จะเพิ่ม origin ของ port ที่ forward ลงใน `ALLOWED_ORIGINS`
- `wrangler types` ใช้ชื่อคีย์ใน `.dev.vars` สร้าง type ขณะที่ CI ใช้ชื่อคีย์จาก `.dev.vars.example` จึงควรสร้าง type ขณะที่ `.dev.vars` มีคีย์ที่ไม่เป็น comment ชุดเดียวกับไฟล์ตัวอย่าง มิฉะนั้น CI จะล้ม

## GitHub Actions

### Secret

| ชื่อ                      | ที่ตั้ง                                           | บังคับ                     | ผู้อ่าน                                                                                                                                                                                       | ถ้าไม่ตั้ง                                                        |
| ----------------------- | --------------------------------------------- | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | Actions secret                                | สำหรับ deploy และ preview | job `deploy` ใน [`ci.yml`](../.github/workflows/ci.yml) และ job `preview` และ `delete preview` ใน [`preview.yml`](../.github/workflows/preview.yml) (wrangler อ่านจาก environment variable) | ข้าม deploy, preview และ smoke test พร้อมคำเตือน CI ส่วนอื่นยังทำงาน |
| `CLOUDFLARE_ACCOUNT_ID` | Actions secret                                | สำหรับ deploy และ preview | job เดียวกับข้างบน                                                                                                                                                                            | wrangler ไม่รู้ว่าต้อง deploy เข้าบัญชีใด                             |
| `ART_DEPLOY_KEY`        | Actions secret และ Dependabot secret ชื่อเดียวกัน | ใช่ สำหรับทุก job ที่ build   | [`.github/actions/art`](../.github/actions/art/action.yml) ซึ่ง job `check`, `e2e shard`, `deploy` และ `preview` เรียกใช้                                                                      | job ล้มด้วย error `No ART_DEPLOY_KEY`                           |

workflow ยังใช้ token ที่ GitHub ออกให้อัตโนมัติ (`github.token`) เพื่อเขียน comment ลิงก์ preview ใน pull request ไม่ต้องตั้งค่าเอง

### ตัวแปร (variables) และ environment

- workflow ไม่ใช้ GitHub Actions variables (`vars.*`)
- environment `production` ใช้กับ job `deploy` และรับ deploy จาก `main` เท่านั้น ส่วน environment `preview` ใช้กับ job `preview` ทั้งสองสร้างโดย [`scripts/github-setup.sh`](../scripts/github-setup.sh)
- ค่าที่เขียนตายตัวใน workflow: `PRODUCTION_URL` และ `environment.url` ของ job `deploy` ใน `ci.yml` และ `NAME` (`pr-<เลข>`) กับ `MARKER` ใน `preview.yml`
- GitHub ตั้ง `CI=true` ให้ทุก job ซึ่ง Playwright ใช้กำหนดจำนวนครั้งที่ลองซ้ำ (ดูตารางถัดไป)

## ตัวแปรสภาพแวดล้อมของสคริปต์และเครื่องมือ

| ชื่อ                                                           | ผู้อ่าน                                                                                                                                                                                       | ค่าเริ่มต้น                                                                       | หน้าที่                                                                                                       |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `TANGWONG_ART_DIR`                                           | [`scripts/art.mjs`](../scripts/art.mjs) (action `.github/actions/art` ตั้งให้ใน CI)                                                                                                           | ไม่ตั้ง: fetch เข้า `.art-cache/tangwong-art`                                     | ใช้ clone ของ `tangwong-art` ที่มีอยู่แล้วตามสภาพที่เป็นอยู่ ([`art.md`](art.md))                                      |
| `TANGWONG_ART_REPO`                                          | `scripts/art.mjs`                                                                                                                                                                          | `https://github.com/biggo-analytics/tangwong-art.git`                         | URL ของ remote เช่น URL แบบ SSH                                                                             |
| `TANGWONG_URL`                                               | [`apps/worker/scripts/admin.mjs`](../apps/worker/scripts/admin.mjs)                                                                                                                        | `https://tangwong.biggo-analytics.dev`                                        | ที่อยู่ของเว็บที่ `pnpm admin` เรียก                                                                               |
| `TANGWONG_ADMIN_TOKEN`                                       | `apps/worker/scripts/admin.mjs`                                                                                                                                                            | ไม่ตั้ง: อ่านไฟล์ `~/.tangwong-admin-token`                                        | token ของผู้ดูแลระบบ                                                                                          |
| `E2E_PORT`                                                   | [`apps/web/playwright.config.ts`](../apps/web/playwright.config.ts)                                                                                                                        | `8788`                                                                        | port ของ Worker ที่ e2e เปิดเอง ตั้งค่าอื่นเพื่อรัน e2e หลายชุดพร้อมกัน                                                  |
| `PW_CHANNEL`                                                 | `apps/web/playwright.config.ts`                                                                                                                                                            | `chrome`                                                                      | channel ของเบราว์เซอร์ใน project `chrome`                                                                    |
| `CI`                                                         | `apps/web/playwright.config.ts`                                                                                                                                                            | ผู้ให้บริการ CI ตั้งให้                                                              | ถ้ามีค่า Playwright จะลองเทสที่ล้มซ้ำหนึ่งครั้ง                                                                       |
| `E2E_MAP`                                                    | [`apps/web/e2e/helpers.ts`](../apps/web/e2e/helpers.ts)                                                                                                                                    | `v1`                                                                          | `v2` ทำให้บ้านทุกหลังที่สร้างใน e2e รอบนั้นใช้แผนที่ล่าสุด                                                               |
| `LIMEZU_DIR`                                                 | สคริปต์สร้างภาพใน [`apps/web/scripts/`](../apps/web/scripts/) (`decor.mjs`, `rooms.mjs`, `chars.mjs`, `house.mjs`, `thai-props.mjs`, `rooms-pilot.mjs`, `rooms-pilot-v1.mjs`, `cut-audit.py`) | โฟลเดอร์ในเครื่องของผู้ดูแล                                                         | โฟลเดอร์ของแพ็ก LimeZu "Modern Interiors" (สำหรับ `rooms-pilot*.mjs` และ `cut-audit.py` คือโฟลเดอร์แม่ที่มีหลายแพ็ก) |
| `OFFICE_DIR`                                                 | `decor.mjs`, `house.mjs`                                                                                                                                                                   | `decor.mjs` ใช้โฟลเดอร์ข้าง `LIMEZU_DIR` ส่วน `house.mjs` ใช้โฟลเดอร์ในเครื่องของผู้ดูแล | โฟลเดอร์ของแพ็ก LimeZu "Modern Office"                                                                       |
| `SWATCH`                                                     | `rooms-pilot.mjs`, `rooms-pilot-v1.mjs`                                                                                                                                                    | ไม่ตั้ง                                                                          | ถ้าตั้ง จะเขียนภาพตัวอย่างของพื้นและผนังทุกแบบเพิ่ม                                                                    |
| `CODESPACE_NAME`, `GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN` | [`.devcontainer/post-create.sh`](../.devcontainer/post-create.sh)                                                                                                                          | GitHub Codespaces ตั้งให้                                                        | เพิ่ม origin ของ port 5173 และ 8787 ลงใน `ALLOWED_ORIGINS` ของ `.dev.vars` ที่สร้างใหม่                          |

สคริปต์ `scripts/smoke.mjs`, `scripts/vapid.mjs` และ `scripts/strip-traces.mjs` รับตัวเลือกทาง command line ไม่อ่านตัวแปรสภาพแวดล้อม web client ไม่มีตัวแปร `VITE_*` โค้ดใช้เพียง `import.meta.env.PROD` ของ Vite เพื่อลงทะเบียน service worker เฉพาะใน build สำหรับ production
