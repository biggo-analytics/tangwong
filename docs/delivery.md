# การส่งขึ้นระบบและรับมือเมื่อพบปัญหา

เมื่อ push เข้า `main` หรือสั่ง **CI → Run workflow** บน `main` ระบบจะรัน `check` และ `kernels` พร้อมกับการทดสอบในเบราว์เซอร์ทั้ง 16 ชุด งาน `e2e` ตรวจว่าทั้งหมดผ่านก่อนเริ่มขั้นถัดไป ถ้าเปิด staging อยู่ ต้องผ่าน smoke test บน staging ด้วย จึงจะสร้างและรับรองไฟล์ production จาก commit เดียวกัน การ deploy ไป production ใช้ GitHub environment ชื่อ `production` และรันทีละงาน

## สิ่งที่ตรวจและส่งขึ้นระบบ

- งาน **Rust, Wasm and real-time parity** (`kernels`) ใช้ [Rust และ target ที่กำหนดไว้](../apps/worker/rust/rust-toolchain.toml) สร้าง Wasm รัน `pnpm run wasm:test` เทียบผลใน workerd วัดเวลาใน Node และตรวจการส่งตำแหน่งทั้งแบบรวมชุดและแบบเดิม งานนี้ไม่ต้องใช้ภาพ
- `pnpm run build:release` สร้าง Wasm ใหม่ทั้งใน preview, staging และ production โดย Wrangler รวมโมดูลไว้กับ Worker ในรุ่นเดียวกัน หากรันคำสั่งเตรียม staging ด้านล่างเอง ให้ติดตั้ง rustup และ dependency ของโครงการก่อน
- เฉพาะ production เท่านั้นที่ deploy [บริการถอดเสียงส่วนตัว](adr/0030-meeting-speech.md) แล้วตรวจด้วยเสียงสังเคราะห์ก่อน deploy แอป หากขั้นนี้ล้มเหลวให้ตรวจบริการแยกจากแอป หลัง smoke ผ่าน CI ยังตรวจ[ข่าวอัปเดตที่เผยแพร่](updates.md) กับไฟล์ของรุ่นนั้น

## เปิด staging ครั้งแรก

1. เตรียมบัญชี Cloudflare แยกสำหรับทดสอบ เปิด workers.dev แล้วตั้ง GitHub environment ชื่อ `staging` ให้ deploy ได้เฉพาะ `main` ใส่ secrets `STAGING_CLOUDFLARE_API_TOKEN` และ `STAGING_CLOUDFLARE_ACCOUNT_ID` โดยจำกัดสิทธิ์แก้ไข Workers เฉพาะบัญชีทดสอบ ต้องมี `ART_DEPLOY_KEY` สำหรับ build ตาม [คู่มือภาพ](art.md) ด้วย
2. จากราก repository ใช้บัญชี **staging** สร้าง config และใส่ค่า `SESSION_SECRET` แบบสุ่มใหม่ผ่าน prompt ของ Wrangler ตรวจสอบชื่อ Worker ว่าเป็น `tangwong-staging` ก่อนยืนยัน ถ้า Wrangler ถามให้สร้าง Worker นี้ได้ ห้ามคัดลอก secret หรือข้อมูลจาก production

   ```sh
   pnpm run wasm:build
   node scripts/delivery.mjs staging
   cd apps/worker
   pnpm exec wrangler secret put SESSION_SECRET --config .wrangler/staging.json
   ```

3. ใน GitHub **Repository variables** ตั้ง `STAGING_URL` เป็น `https://tangwong-staging.<subdomain>.workers.dev` โดยไม่มี / ต่อท้าย จากนั้นตั้ง `ENABLE_STAGING=true` หากไม่มีตัวแปรนี้ CI จะข้าม staging ตามค่าเริ่มต้น เมื่อเปิดแล้ว ถ้า URL ผิด ขาด token หรือ smoke ล้มเหลว งาน production จะหยุด
4. ครั้งแรกให้ตรวจผลที่ **Actions → CI → staging** ตรวจว่าไม่มีข้อมูลจริงในระบบทดสอบ ทั้ง staging และ production ตรวจ `version.id` ใน `/api/health` กับ ID ที่ Wrangler รายงานสำหรับ Worker และรอบที่เพิ่ง deploy รวมทั้งตรวจ `version.tag` กับ commit หาก deploy commit เดิมซ้ำ รุ่นก่อนหน้าที่มี tag เดียวกันจะไม่ผ่าน การสั่ง CI บน main จะ deploy production ต่อด้วยถ้าผ่านทุกขั้น

CI สร้าง `apps/worker/.wrangler/staging.json` จาก `wrangler.jsonc` ใหม่ทุกครั้ง แยก Durable Objects และ rate limit ของ staging ไม่คัดลอก custom domain หรือ OAuth credentials ของ production ที่อยู่ workers.dev เปิดให้เข้าถึงได้จากอินเทอร์เน็ต ให้ใช้เฉพาะข้อมูลจำลองและกำหนดอายุข้อมูลทดสอบตามนโยบายของทีม

## การตรวจและแจ้งเตือน

- `node scripts/check-secrets.mjs` ตรวจไฟล์ที่ Git ติดตามก่อนดึงภาพส่วนตัว รายงานชนิดและชื่อไฟล์ที่น่าสงสัย ตรวจได้เฉพาะรูปแบบที่รู้จักในไฟล์ปัจจุบัน ควรเปิด GitHub secret scanning และ push protection เพิ่ม หากพบข้อมูลจริงให้เพิกถอนและออก secret ใหม่ทันที
- `pnpm audit --prod --audit-level=high` ตรวจช่องโหว่ของ dependency ที่ใช้งานจริงทุกครั้งที่รัน CI และทุกวันเวลา 03:17 UTC หากไม่ผ่าน ให้ดูว่าพบช่องโหว่หรือเข้าถึง registry ไม่ได้ก่อนตัดสินใจอัปเดต
- **Actions → Production monitoring** ตรวจ production ทุกชั่วโมงที่นาที 17 ผ่าน GET โดยไม่ใช้ token ตรวจหน้าเว็บ ไฟล์หลัก PWA นโยบายความปลอดภัยและ API สาธารณะ ที่ Worker บน workers.dev เพราะ Bot Fight Mode ของโซนตอบเครื่องของ GitHub ด้วย challenge ส่วนที่อยู่สาธารณะต้องตอบได้ (`--edge`) ถ้าล้มเหลวจะรอ 30 วินาทีแล้วตรวจอีกครั้ง หากยังผิดปกติ workflow จะแสดงข้อผิดพลาด งานตามเวลาไม่มีสิทธิ์ deploy และไม่สั่ง rollback
- เปิดรับแจ้งเตือน GitHub Actions สำหรับ workflow ที่ล้มเหลวใน **Settings → Notifications → Actions** ของผู้ใช้ GitHub จะส่งการแจ้งเตือนงานตามเวลาให้ผู้ที่แก้ตารางล่าสุดตามการตั้งค่าแต่ละบัญชี ตารางของ GitHub อาจล่าช้าได้ ตรวจซ้ำได้ด้วย **Run workflow** บน main หรือ `pnpm smoke https://tangwong.biggo-analytics-tech.workers.dev --edge https://tangwong.biggo-analytics.dev`

### การแจ้งผลใน Slack

[Slack CI alerts](../.github/workflows/ci-slack.yml) ส่งผล deploy บน `main` ไปที่ **#tangwong-ci-cd** รวมทั้งเมื่อ deploy ล้มเหลว ย้อนรุ่น หรือข้ามขั้นตอนนี้ และแจ้งเมื่อ CI ของ PR จาก repository เดียวกันหรือคิว merge ล้มเหลว เมื่อ Apple บน `main` ล้มเหลว และเมื่อ Production monitoring ล้มเหลวหรือกลับมาผ่าน ระบบงดแจ้ง PR ที่ผ่าน รอบตรวจ PR ที่ยกเลิก และความล้มเหลวซ้ำของงานตามเวลา

ตั้ง `TANGWONG_CI_SLACK_WEBHOOK` เป็น repository secret แยกจากสแตนด์อัป แล้วส่งข้อความทดสอบจาก **Actions → Slack CI alerts → Run workflow** บน `main` หากไม่ได้รับ ให้ดูคำเตือนในงานแจ้งเตือนและตรวจช่องที่ผูกกับ webhook ตาม[คู่มือ](MAINTAINING.md#slack-ci-alerts) ([English](MAINTAINING.en.md#slack-ci-alerts)) การขาด webhook ไม่ขวางการ deploy หรือเพิ่ม required check

## เมื่อ production deploy ล้มเหลว

ดู **CI → deploy → Summary** และเช็ก `/api/health` กับ Cloudflare Deployments ก่อนสั่ง deploy ซ้ำ หากไม่มี token งานจะแจ้งเตือนและข้ามการ deploy ให้ตรวจ GitHub secrets ตาม [คู่มือผู้ดูแล](MAINTAINING.md)

การย้อนรุ่นอัตโนมัติมีข้อยกเว้นเพิ่มจาก ADR 0017 เฉพาะเมื่อ **ครบทุกเงื่อนไข** ต่อไปนี้

- รุ่นเดิมผ่าน smoke ก่อนส่งขึ้นระบบ มี ID และ tag ของ commit ที่เป็นบรรพบุรุษของรุ่นใหม่ ความต่างจำกัดอยู่ใน `apps/web/`, `docs/`, `DEVLOG.md` และ `CHANGELOG.md`
- Wrangler ยืนยัน ID รุ่นใหม่และ smoke เห็น ID กับ tag เดียวกันที่ production ทั้งสองครั้ง โดยตรวจพบข้อผิดพลาดของหน้าเว็บ ไฟล์ JS/CSS ที่หน้าแรกอ้างถึง หรือ header ความปลอดภัยชุดเดียวกันซ้ำหลังรอ 30 วินาที ไฟล์ที่โหลดภายหลังจะตรวจจาก build ใหม่ด้วย หากไฟล์เหล่านี้เสีย CI จะไม่ผ่านและให้ผู้ดูแลพิจารณา เพราะการตรวจก่อน deploy และหลังคืนรุ่นไม่มี build เดิมสำหรับเทียบ
- ก่อนเปลี่ยน traffic ระบบตรวจ Cloudflare อีกครั้งว่ารุ่นปัจจุบันและรุ่นก่อนหน้าตรงกับที่ตรวจไว้ ทั้งสองรุ่นรับ traffic 100% ในแต่ละ deployment ไม่มีการแบ่ง traffic หรือแทรกรุ่นอื่น

เมื่อครบเงื่อนไข CI ส่งคำขอคืนรุ่นเดิมครั้งเดียวโดยไม่บังคับข้ามการตรวจของ Cloudflare แล้วตรวจ ID ที่กลับมา การ deploy ที่มีปัญหายังคงเป็นสีแดง ให้แก้ไขหรือ revert commit ผ่าน PR ก่อนปล่อยอีกครั้ง

หากเครือข่ายขัดข้อง มี HTTP 5xx, API ผิดปกติ, ยืนยัน ID ไม่ได้ หรือมีการแก้ Worker, Wasm, protocol หรือ migration ให้ผู้ดูแลตรวจตาม[คู่มือย้อนรุ่น](MAINTAINING.md#rollback) และ[คำสั่งใน ADR 0034](adr/0034-rust-wasm.md#ย้อนรุ่น-worker-ด้วยตนเอง) การย้อน Worker จะคืน Wasm ของรุ่นนั้นด้วย โดยคงข้อมูลปัจจุบันใน Durable Objects ไว้ หาก migration ไม่เข้ากันให้แก้ไปข้างหน้า

ตั้ง repository variable `DISABLE_AUTO_ROLLBACK=true` เพื่อปิดการย้อนรุ่นก่อนเริ่มงาน เช่น ขณะเปลี่ยน secret หลีกเลี่ยงการ deploy เองระหว่างที่ CI ทำงาน เพราะ GitHub concurrency คุมเฉพาะงานในกลุ่มเดียวกัน การตรวจสถานะและการคืนรุ่นผ่าน Cloudflare เป็นคนละคำขอ

รัน `node --test scripts/delivery.test.mjs` ในเครื่องเพื่อตรวจเงื่อนไขและ smoke กับ HTTP server จำลองโดยไม่ใช้บัญชี Cloudflare
