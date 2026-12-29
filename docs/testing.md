# การทดสอบ

> ภาษาไทย · [English](testing.en.md)

เอกสารนี้อธิบายการทดสอบทุกประเภทของตั้งวง วิธีรันทั้งหมดหรือทีละไฟล์ เกณฑ์ coverage งานที่ CI รัน วิธีแก้ปัญหาเมื่อ e2e ล้ม และการทดสอบใดที่ต้องใช้ภาพ pixel art แนวทางเขียนเทสของโมดูลเกมอยู่ใน [`games/testing.md`](games/testing.md)

## สรุปคำสั่ง

รันทุกคำสั่งที่โฟลเดอร์รากของ repository

| ประเภท                    | คำสั่ง               | ทำอะไร                                                      | ต้องใช้ภาพ               |
| ------------------------- | ------------------ | ----------------------------------------------------------- | ---------------------- |
| Lint และรูปแบบโค้ด          | `pnpm lint`        | `biome check .` ตรวจ lint และรูปแบบของทั้ง repository          | ไม่                     |
| จัดรูปแบบโค้ด                | `pnpm format`      | `biome format --write .`                                    | ไม่                     |
| ตรวจ type                 | `pnpm typecheck`   | `tsc --noEmit` ทุกแพ็กเกจผ่าน turbo                            | ไม่                     |
| Unit และ integration test | `pnpm test`        | สคริปต์ `test` ของทุกแพ็กเกจผ่าน turbo รวม coverage และ PWA test | ใช่ (เฉพาะ `apps/web`)¹ |
| End-to-end                | `pnpm e2e`         | Playwright บน Chrome และ WebKit กับ Worker จริง               | ใช่¹                    |
| Smoke test                | `pnpm smoke <url>` | ตรวจเว็บที่ deploy แล้วแบบอ่านอย่างเดียว                           | ไม่                     |
| ตรวจทั้งระบบ                | `pnpm check`       | ตรวจสถาปัตยกรรม โค้ด ชนิดข้อมูล เทสต์ การกู้คืน และ e2e              | ใช่¹                    |

¹ ใช้ภาพตัวแทนได้: `pnpm art --placeholders` ([การทดสอบที่ต้องใช้ภาพ](#การทดสอบที่ต้องใช้ภาพ))

turbo อาจใช้ผลจาก cache เมื่อไม่มีไฟล์เปลี่ยน ถ้าต้องการรันใหม่ทั้งหมด ให้เติม `--force` เช่น `pnpm test --force`

## การทดสอบ Rust และ WebAssembly

ติดตั้ง [rustup](https://rustup.rs/) โดยใช้ [ไฟล์กำหนดรุ่นของ Worker](../apps/worker/rust/rust-toolchain.toml) เพื่อเลือก Rust, `rustfmt`, Clippy และ target `wasm32-unknown-unknown` การรันครั้งแรกอาจต้องดาวน์โหลดเครื่องมือ

- `pnpm run wasm:test` ตรวจรูปแบบโค้ด รันเทสต์ Rust แบบ native แล้วตรวจด้วย Clippy แยกจาก `pnpm test`
- `pnpm run wasm:build` สร้างโมดูล Wasm และไฟล์ประกาศชนิดข้อมูล TypeScript ใน `apps/worker/src/generated/` สำหรับเทสต์ใน `workerd`
- สคริปต์ `dev`, `test` และ `typecheck` ของ Worker สร้าง Wasm ให้อัตโนมัติ เช่นเดียวกับ `pnpm e2e`, `pnpm load`, `pnpm run recovery:drill` และ `pnpm run build:release` ที่รากโครงการ

หากเรียก Vitest โดยตรง ให้สร้าง Wasm ก่อนเพื่อให้ใช้โค้ดที่แก้ล่าสุด ตัวอย่างนี้เปรียบเทียบผลกับ TypeScript โดยไม่ต้องมีภาพ ดูขอบเขตงานใน [คู่มือ backend](rust-wasm.md) และ [ADR 0034](adr/0034-rust-wasm.md)

ค่า coverage ของ Worker วัดเฉพาะ TypeScript ส่วนผลเทสต์ Rust แบบ native ของ Worker หลักอยู่ในงาน `Rust, Wasm and real-time parity` บริการถอดเสียงส่วนตัวทดสอบในงาน `check`

```bash
pnpm run wasm:build
pnpm run wasm:test
(
  cd apps/worker
  mkdir -p ../web/dist
  pnpm exec vitest run test/*-rust.test.ts test/spatial.test.ts test/hos.test.ts test/binary.test.ts
  pnpm exec vitest run --config scripts/benchmark.config.ts
)
```

เมื่อสร้าง Wasm สำเร็จ [งาน `kernels`](../.github/workflows/ci.yml) จะรันคำสั่ง Vitest ทั้งสองแยกขั้นกัน แม้ขั้นตรวจ Rust แบบ native ล้มเหลว เว้นแต่จะยกเลิกงาน ชุดทดสอบใน `workerd` เปรียบเทียบพฤติกรรม เช่น [ชุดทดสอบการเลือกผู้รับ](../apps/worker/test/audience-rust.test.ts) ตรวจลำดับผู้รับ การแยกวงสนทนาส่วนตัว การส่งแชทระยะใกล้กลับถึงผู้ส่ง การตัดผู้วาดออกจากผู้รับเส้นปากกา และการเข้าออกโหมด SFU ตามจำนวนคนในแต่ละห้อง

### วิธีอ่านผลจับเวลาใน Node

[การตั้งค่า Node](../apps/worker/scripts/benchmark.config.ts) ให้รัน `scripts/benchmark.test.ts`, `scripts/*.benchmark.test.ts` และ `scripts/*.benchmark.test.mjs` ทีละไฟล์ เวลาที่วัดรวมการเรียกผ่านโค้ดเชื่อมต่อของ Worker และการคัดลอกข้อมูลสำหรับ Wasm รุ่น release ชุดทดสอบครอบคลุมบอตหมากฮอส การแปลงเฟรมตำแหน่ง กติกาและมุมมองเกม การตรวจผังบ้าน การคำนวณรายงาน การนับคะแนนโหวต การสุ่มคิวเพลง และการตรวจรายการบัญชี

[ชุดประชุม](../apps/worker/scripts/meeting.benchmark.test.ts) ใช้ข้อมูลการเข้าห้อง อัปเดต การจอง และมุมมองโหวตชุดเดียวกันทั้งสองฝั่ง [ชุดเรียงงาน](../apps/worker/scripts/task-order.benchmark.test.mjs) และ[ชุดสถิติระบบ](../apps/worker/scripts/analytics.benchmark.test.mjs) รวมเวลาคิวรี SQLite ในหน่วยความจำบน Node โดยเทียบกับ SQL เดิม ผลที่วัดจึงรวมผลจากการปรับคิวรีและการรวมงาน ตรวจความเข้ากันได้กับ Durable Object ใน workerd แยกจากการจับเวลาใน Node

[ชุดจับเวลาการเลือกผู้รับ](../apps/worker/scripts/audience.benchmark.test.ts) ใช้ข้อมูลจำลอง 10, 20, 30 และ 50 คน เพื่อวัดการเลือกผู้รับแชทระยะใกล้ เส้นปากกา และการตัดสินใจใช้ SFU ในชุดนี้ค่า `TS` มาจากลูป TypeScript ที่เรียก Wasm ทีละคน เทียบกับการตัดสินใจหลายคนในครั้งเดียว ทั้งสองแบบไม่รวมการรับส่งผ่านซ็อกเก็ตหรือการส่งสื่อ ส่วน[ชุดทดสอบโหลด](load-test.md) ส่งตำแหน่งและแชททั้งบ้านผ่าน WebSocket แยกต่างหาก

[ตัวช่วยจับเวลา](../apps/worker/scripts/compare.ts) สลับลำดับการรันและตรวจว่าผลรวมของค่าที่ได้ในแต่ละคู่ตรงกัน ตัดสองคู่แรกที่ใช้อุ่นเครื่องออก แล้วรายงานค่ามัธยฐานของเวลาต่อครั้งจากเจ็ดคู่ที่เหลือ หาก `TS/Worker` มากกว่า 1 แสดงว่าวิธีที่สองใช้เวลาน้อยกว่าสำหรับข้อมูลและเครื่องที่ใช้รอบนั้น CI ไม่กำหนดเกณฑ์ความเร็วสำหรับการเปรียบเทียบนี้ การใช้ CPU บน Cloudflare และคุณภาพการสนทนาต้องวัดแยกกัน

### คอนเทนเนอร์ถอดเสียงส่วนตัว

เปิด Docker แล้วรันคำสั่งตาม[ขั้นตอนตรวจบริการถอดเสียงของงาน `check`](../.github/workflows/ci.yml) ที่รากโครงการ ขั้นสร้างอิมเมจดาวน์โหลด Paxa SDK รุ่นที่กำหนดและตรวจสอบไฟล์น้ำหนักโมเดล การรันคอนเทนเนอร์ทั้งสองครั้งใช้ CPU 1 ตัว หน่วยความจำ 2 GiB และปิดเครือข่ายภายนอก ใช้เฉพาะข้อมูลสังเคราะห์

```bash
node apps/speech/build-pcm.mjs --check
node --test apps/speech/*.test.mjs
docker build --target benchmark -t tangwong-speech-ci apps/speech
docker run --rm --network none --memory 2g --cpus 1 tangwong-speech-ci node main.mjs --smoke
docker run --rm --network none --memory 2g --cpus 1 tangwong-speech-ci node benchmark.mjs
pnpm --filter @tangwong/worker exec wrangler deploy --config ../speech/wrangler.jsonc --dry-run --containers-rollout none
```

[สคริปต์สร้างโมดูล](../apps/speech/build-pcm.mjs) ใช้ Rust รุ่นที่โครงการกำหนด สร้าง `apps/speech/dist/pcm.wasm` แยกจาก Worker หลัก และปฏิเสธโมดูลที่นำเข้าฟังก์ชันจากโฮสต์ เมื่อใส่ `--check` จะตรวจรูปแบบโค้ด รัน Clippy และทดสอบ Rust แบบ native ด้วย [ชุดทดสอบใน Node](../apps/speech/pcm.test.mjs) เทียบค่า PCM16 ครบ 65,536 ค่ากับตัวแปลง JavaScript เดิม ตรวจขอบเขตขนาดและการแยกข้อมูลแต่ละคลิป

Smoke test ตรวจเซิร์ฟเวอร์ HTTP และโมเดลจริงแบบออฟไลน์ [ชุดจับเวลา](../apps/speech/benchmark.mjs) สลับลำดับตัวแปลงทั้งสองแบบกับคลิปสังเคราะห์ยาว 100 มิลลิวินาที 1 วินาที และ 10 วินาที ตัดสองคู่แรกที่ใช้อุ่นเครื่องออกในแต่ละกรณี แล้วรายงานค่ามัธยฐานเป็นมิลลิวินาทีต่อครั้ง โดยวัดการแปลงรวมการคัดลอกและล้างบัฟเฟอร์ 7 คู่ และวัดคำขอ HTTP ภายในเครื่องรวมการถอดเสียง 3 คู่ ข้อความที่ได้ในแต่ละคู่ต้องตรงกัน อิมเมจ production ปกติจะไม่มีชุดจับเวลาและตัวแปลงอ้างอิง

เวลาที่วัดไม่รวมการเริ่มโมเดล และไม่มีเกณฑ์ตัดสินความเร็ว ข้อมูลสังเคราะห์อาจให้ข้อความว่าง การเปรียบเทียบนี้จึงยืนยันความตรงกันเฉพาะข้อมูลทดสอบ ความแม่นยำในการถอดเสียงภาษาไทยและความหน่วงขณะประชุมจริงต้องประเมินแยกต่างหาก

### เกตเวย์บนเครื่อง GPU

งานเดียวกันรันชุดทดสอบสัญญาของ[เกตเวย์ที่ตรวจสิทธิ์](../apps/asr/README.th.md) โดยใช้ตัวแทนของบริการทั้งสองด้านหลัง จึงไม่ต้องมีโมเดล เครือข่าย หรือรหัสใดๆ ส่วนข้อเสนอของโมเดลสำหรับบอร์ดงานวัดแยกจาก CI ด้วย[ประชุมที่แต่งขึ้น](../apps/asr/benchmarks/README.th.md) คำตอบที่บันทึกไว้ผ่านกฎของ Worker ใน `apps/worker/test/meet-plan-check.test.ts` ซึ่งไม่ผ่านเมื่อมีข้อที่ผิดแต่ถูกนับว่าแน่ชัด

### การตรวจการทำงานเดิมในระยะที่ 4

ใช้ GitHub Actions ชุดเดิม เทียบจอแชร์แบบไบนารีและผู้รับหลายรุ่น สมาชิกแต่ละห้อง SFU เวลาเริ่มและจบคลิป แท็บที่ขาดการติดต่อ การเปิดหลายแท็บ และเวลาเที่ยงคืนไทย เทียบผลผังหลายห้องและสถิติหลายบ้านกับวิธีเดิม ตรวจตาเดิน ข้อมูลที่แต่ละที่นั่งเห็น การปฏิเสธคำสั่ง และการตั้งเวลาบอต ทดสอบกฎหลายข้อในรอบดึงข้อมูลเดียวกัน ตรวจผลก่อนอ่านตัวเลขความเร็ว และรวมเวลาเตรียมข้อมูลและคัดลอกผลด้วย

ระยะที่ 5 ทดสอบแทร็ก SFU ที่สลับลำดับหรือหมดอายุ การย้ายห้องระหว่างถอดเสียง เวลาจบประชุม การปัดเศษข้ามเที่ยงคืน
การตรวจล็อกหลังกลับเข้าบ้าน การคืนพื้นที่ 64 แปลง ความเป็นส่วนตัวของการโหวต และลำดับหน้าแชท โดยใช้ SQLite ตรวจสิทธิ์ข้อความในห้องและแชทส่วนตัว คำค้นที่มีอักขระพิเศษ ลำดับเมื่อเวลาเท่ากัน และจำนวนพารามิเตอร์ทั้งก่อนและหลังเกณฑ์แบ่งหน้าลึก
ตัววัดร่วมใน GitHub Actions แสดงค่ามัธยฐานจากเจ็ดรอบและ p95 ของค่าเฉลี่ยแต่ละกลุ่ม หน่วยเป็นมิลลิวินาทีต่อครั้ง
ให้แยกผลจับเวลาบนเครื่องรันออกจากเวลารอ SQL และเครือข่าย

## Lint และการตรวจ type

- `pnpm lint` ใช้ Biome ตามการตั้งค่าใน [`biome.json`](../biome.json) แก้ปัญหาที่แก้อัตโนมัติได้ด้วย `pnpm exec biome check --write .`
- `pnpm typecheck` รัน `tsc --noEmit -p .` ในทุกแพ็กเกจ รันแพ็กเกจเดียวได้ เช่น `pnpm --filter @tangwong/worker typecheck`
- type ของ binding ของ Worker อยู่ใน `apps/worker/worker-configuration.d.ts` ซึ่ง `wrangler types` สร้างจาก `wrangler.jsonc` หลังแก้ `wrangler.jsonc` ให้รัน `pnpm --filter @tangwong/worker types` แล้ว commit ไฟล์นั้น CI ตรวจด้วย `wrangler types --check` (ดู [`configuration.md`](configuration.md) เรื่องชื่อคีย์ใน `.dev.vars`)

## Unit และ integration test

ทุกแพ็กเกจใช้ [Vitest](https://vitest.dev) สคริปต์ `test` ของทุกแพ็กเกจเปิด coverage ด้วย (`vitest run --coverage`)

| แพ็กเกจ                                                  | ไฟล์เทส                    | สภาพแวดล้อม                                                                            | coverage provider                                   |
| ------------------------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------- |
| `packages/game-*`, `packages/games`, `packages/meeting` | `test/**/*.test.ts`       | Node.js                                                                               | v8                                                  |
| `packages/protocol`                                     | `test/**/*.test.ts`       | Node.js                                                                               | v8                                                  |
| `apps/worker`                                           | `test/**/*.test.ts`       | `workerd` จริงผ่าน `@cloudflare/vitest-plugin` ได้ Durable Objects, SQLite และ alarm จริง | istanbul เพราะ v8 เก็บ coverage ภายใน `workerd` ไม่ได้ |
| `apps/web`                                              | `test/**/*.test.{ts,tsx}` | happy-dom ([`test/setup.ts`](../apps/web/test/setup.ts) จำลอง canvas ให้)              | v8                                                  |

หมายเหตุของแต่ละแพ็กเกจ

- **Worker:** [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts) อ่าน `wrangler.jsonc` และตั้ง secret เป็นค่าทดสอบ Miniflare ใช้หน้าเว็บทดสอบใน `apps/worker/test/assets` จึงรันพร้อมกับ Vite ที่กำลังสร้าง `apps/web/dist` ได้ ส่วน Playwright กับ smoke test ใช้เว็บที่ build จริง
- **Web:** สคริปต์ `test` ของ `apps/web` รันสามขั้นตามลำดับ ได้แก่ `vitest run --coverage`, `vite build` และ `node --test scripts/pwa.test.mjs`

คำสั่งที่รากโครงการยังรัน `node --test scripts/*.test.mjs` โดยการทดสอบระบบภาพใช้ Git repository ชั่วคราวในเครื่อง เทสต์ความจุของ Worker ใช้สมาชิก 5 คน คนละ 10 แท็บใน workerd ตรวจการปฏิเสธผู้เข้าเกินเพดานและการเข้าใหม่เมื่อมีคนออก ผลนี้ยืนยันพฤติกรรมที่เพดานของบ้าน การวัด throughput และ latency ต้องใช้ staging ที่มีทราฟฟิกใกล้เคียงการใช้งานจริง

### เกณฑ์ coverage

เกณฑ์ขั้นต่ำอยู่ในไฟล์ config ของแต่ละแพ็กเกจ ถ้า coverage ต่ำกว่าเกณฑ์ `test` จะล้ม ค่าด้านล่างเป็นค่า ณ วันที่ 2026-12-24 ไฟล์ config คือแหล่งอ้างอิงจริง

| แพ็กเกจ                      | ไฟล์                                                                   | lines | functions | statements | branches |
| --------------------------- | --------------------------------------------------------------------- | ----- | --------- | ---------- | -------- |
| `packages/*` (ทั้ง 12 แพ็กเกจ) | `packages/<ชื่อ>/vitest.config.ts`                                      | 90    | 90        | 90         | 85       |
| `apps/worker`               | [`apps/worker/vitest.config.ts`](../apps/worker/vitest.config.ts)     | 96    | 95        | 92         | 85       |
| `apps/web`                  | [`apps/web/vite.config.ts`](../apps/web/vite.config.ts) (บล็อก `test`) | 45    | 38        | 45         | 34       |

- เกณฑ์ของ Worker และ web ตั้งไว้ใกล้ค่าปัจจุบัน เพื่อให้ coverage เพิ่มขึ้นได้อย่างเดียว เมื่อ coverage สูงขึ้นให้ปรับเกณฑ์ขึ้นตาม
- เว็บวัด coverage จาก Vitest ทั้งส่วนตรรกะ หน้าจอ และ canvas มีเกณฑ์บรรทัดเพิ่มสำหรับ `src/lib` ที่ 96% และ `src/modules` ที่ 80% ผล Playwright นับแยกต่างหาก
- รายงานอยู่ในโฟลเดอร์ `coverage/` ของแต่ละแพ็กเกจ (เปิด `coverage/index.html` ในเบราว์เซอร์) โฟลเดอร์นี้อยู่ใน `.gitignore`

### รันแพ็กเกจเดียวหรือไฟล์เดียว

```bash
pnpm --filter @tangwong/protocol test                                  # ทั้งแพ็กเกจ พร้อม coverage
pnpm --filter @tangwong/game-xo exec vitest run test/xo.test.ts        # ไฟล์เดียว ไม่ตรวจ coverage
pnpm --filter @tangwong/game-xo exec vitest run -t "<ชื่อเทส>"          # เฉพาะเทสที่ชื่อตรงกับข้อความ
pnpm --filter @tangwong/protocol exec vitest                           # watch mode รันใหม่เมื่อไฟล์เปลี่ยน
```

- การรันผ่าน `exec vitest` ไม่เปิด coverage จึงไม่ล้มเพราะเกณฑ์

### PWA test

[`apps/web/scripts/pwa.test.mjs`](../apps/web/scripts/pwa.test.mjs) ใช้ `node:test` ตรวจผล build ใน `apps/web/dist` หลัง `vite build` ดังนี้

- manifest ผ่านเงื่อนไขการติดตั้งของ Chrome และขนาดไอคอนตรงกับที่ประกาศ
- `index.html` ลิงก์ manifest โหลด bundle ที่ลงทะเบียน service worker และไม่มี inline script
- service worker มีเวอร์ชัน cache หน้าหลักของแอป และไม่ cache `/api/`
- `_headers` มี Content Security Policy ที่คาดไว้ และห้ามฝังหน้าเว็บในเฟรม (`frame-ancestors 'none'`)
- ผล build ไม่มีโฟลเดอร์ `_pilot` และ `.assetsignore` ระบุ `_pilot` ([`art.md`](art.md))

รันซ้ำหลัง build ได้ด้วย `node --test apps/web/scripts/pwa.test.mjs`

## End-to-end (Playwright)

e2e ทดสอบทั้งระบบด้วยเบราว์เซอร์จริงสองบริบท (เท่ากับผู้ใช้สองคน) กับ Worker และ Durable Objects จริงใน `wrangler dev` การตั้งค่าอยู่ใน [`apps/web/playwright.config.ts`](../apps/web/playwright.config.ts) และ spec อยู่ใน `apps/web/e2e/*.spec.ts`

### ติดตั้งเบราว์เซอร์ (ครั้งเดียว)

```bash
pnpm --filter @tangwong/web exec playwright install --with-deps chrome webkit
```

ถ้าเครื่องมี Google Chrome อยู่แล้ว ติดตั้งเฉพาะ WebKit ได้ด้วย `pnpm --filter @tangwong/web exec playwright install webkit`

### project และเซิร์ฟเวอร์ทดสอบ

| project  | เบราว์เซอร์                                                                                   |
| -------- | ------------------------------------------------------------------------------------------- |
| `chrome` | Google Chrome ที่ติดตั้งในเครื่อง พร้อมกล้องและไมโครโฟนจำลอง WebRTC จึงทำงานได้โดยไม่ต้องขออนุญาต         |
| `webkit` | WebKit ของ Playwright (engine ของ Safari) ที่ความละเอียด 1x เทสบนโทรศัพท์จะเปลี่ยนเป็นโปรไฟล์ iPhone |

- เมื่อรันในเครื่อง Playwright จะ build web client แล้วเปิด `wrangler dev` ที่ `127.0.0.1` port 8788 (เปลี่ยนด้วย `E2E_PORT`) พร้อมตัวแปรทดสอบ (`E2E_FAKE_YOUTUBE`, `E2E_FAKE_PUSH`, `E2E_OLD_MAP`) และเก็บข้อมูลไว้ที่ `.wrangler/e2e` ([`configuration.md`](configuration.md))
- Playwright ไม่ใช้เซิร์ฟเวอร์ที่เปิดอยู่แล้ว port จึงต้องว่าง
- เทสรันทีละเทส (worker เดียว) เวลาจำกัดเทสละ 90 วินาที และ `expect` รอได้ 10 วินาที
- ใน CI เทสที่ล้มจะถูกลองซ้ำหนึ่งครั้ง Playwright รายงานเทสที่ผ่านเฉพาะตอนลองซ้ำว่า flaky ให้แก้เทสนั้นแทนการพึ่งการลองซ้ำ

### คำสั่ง

```bash
pnpm e2e                                         # ทุก spec ทั้งสอง project
pnpm e2e --project=chrome                        # project เดียว
pnpm e2e e2e/xo.spec.ts --project=chrome         # spec เดียว
pnpm e2e -g "<ชื่อเทส>"                           # เฉพาะเทสที่ชื่อตรงกับข้อความ
pnpm e2e --shard=2/8                             # แบ่งชุดในเครื่องตามวิธีของ Playwright
E2E_PORT=8790 pnpm e2e                           # ใช้ port อื่น เช่น เมื่อรันสองชุดพร้อมกัน
E2E_MAP=v2 pnpm e2e                              # บ้านทุกหลังในรอบนี้ใช้แผนที่ล่าสุด
```

### จอเล็ก การหมุนจอ และคีย์บอร์ด

ชุดนี้ตรวจปุ่มหลักที่ขนาดจอ 320×568 ถึง 1360×820 รวมถึงการหมุนจอขณะพิมพ์แชต ประชุม และเล่นเกม
เทสจำลองพื้นที่ที่คีย์บอร์ดและขอบจอกินไป ตรวจซ้ำบนโทรศัพท์จริงเมื่อเปลี่ยนวิธีจัดการคีย์บอร์ดหรือแถบที่อยู่ของเบราว์เซอร์

```bash
pnpm e2e '(mobile|responsive)\.spec\.ts$'
E2E_MAP=v2 pnpm e2e '(mobile|responsive)\.spec\.ts$'
```

### แก้ปัญหาเมื่อ e2e ล้ม

1. **ในเครื่อง:** Playwright เก็บ trace ของเทสที่ล้มไว้ใน `apps/web/test-results/<ชื่อเทส>/trace.zip` เปิดดูด้วย

   ```bash
   pnpm --filter @tangwong/web exec playwright show-trace test-results/<ชื่อเทส>/trace.zip
   ```

   trace แสดงทุก action, console, รายการ network และภาพหน้าจอตามลำดับเวลา
2. **ดูเบราว์เซอร์ขณะรัน:** เติม `--headed` เพื่อเปิดหน้าต่างเบราว์เซอร์ `--debug` เพื่อหยุดทีละขั้น หรือ `--ui` เพื่อเปิด UI mode ของ Playwright เช่น `pnpm e2e e2e/xo.spec.ts --project=chrome --headed`
3. **ใน CI:** เมื่อ shard ใดล้ม CI จะอัปโหลด artifact ชื่อ `playwright-traces-<เลข shard>` ซึ่งเก็บไว้ 7 วัน ดาวน์โหลดได้จากหน้าสรุปของ run แล้วเปิดด้วย `show-trace` เช่นเดียวกัน
   - ก่อนอัปโหลด [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs) ลบไฟล์ภาพออกจาก trace เพราะภาพของ LimeZu แจกต่อไม่ได้ (ดู [`art.md`](art.md)) เฟรม screencast ยังอยู่ ภาพหน้าจอตามลำดับเวลาจึงยังดูได้ แต่ภาพใน DOM snapshot จะหายไป
   - ถ้าลบภาพไม่สำเร็จ CI จะไม่อัปโหลด artifact ในกรณีนั้นให้รันเทสเดียวกันในเครื่อง
4. ถ้าเทสล้มเฉพาะบน WebKit ใน CI มักเป็นเรื่องเวลา ให้ใช้ assertion ที่รอเองอย่าง `toContainText` แทนการรอเวลาตายตัว (ดู [`games/testing.md`](games/testing.md))

## คอลใหญ่ ธีมบ้าน โหลด และมือถือ

ติดตั้งเบราว์เซอร์และภาพแล้วรันจาก root ทีละคำสั่ง

```bash
pnpm e2e e2e/house-theme.spec.ts e2e/mobile-network.spec.ts
pnpm e2e e2e/sfu.spec.ts --project=chrome
TW_LARGE_VOICE=1 pnpm e2e e2e/voice-large.spec.ts --project=chrome
pnpm e2e:sfu
pnpm load:test
```

- ชุด mesh 10 คนตรวจเสียงสองทิศทางระหว่างผู้พูดที่อยู่ไกลกันและผู้ฟังอีก 8 คน ทั้งในห้องรวมและประชุม เมื่อเปิดเพิ่มเป็น 4 ไมค์ต้องได้ยินครบ 36 ทิศทาง เมื่อผู้ฟัง 1 คนออกต้องเหลือ 32 ทิศทาง และเมื่อปิด 2 ไมค์ต้องเหลือ 16 ทิศทาง ส่วนชุด SFU ตรวจว่าแทร็กเสียง 81 แทร็กเดิมยังอยู่และไบต์กับพลังงานเสียงเพิ่มครบ 72 ทิศทางหลังเปิดและปิดกล้องหรือแชร์จอแต่ละครั้ง
- ชุดธีมบ้านตรวจสิทธิ์เจ้าของ การเปลี่ยนธีมพร้อมกัน การโหลดหน้าใหม่ และหน้าจอมือถือ
- ชุด SFU ที่ใช้เบราว์เซอร์เดียวส่งสื่อ WebRTC จริงผ่านการเชื่อมต่อในเครื่องสองเส้นและจำลองบริการส่งสัญญาณ ส่วน `pnpm e2e:sfu` ผ่าน Worker และ Chrome 9 โปรไฟล์ที่ใช้ไมค์จำลอง ใช้พอร์ต 8792 และ 8793 ตาม `E2E_PORT=8792` ที่สคริปต์กำหนด จุดเริ่ม Worker เฉพาะการทดสอบส่งคำขอของบริการไปที่ Chrome ในเครื่อง ตรวจเสียงขาเข้า 8 คนต่อเครื่อง ไมค์ขาออกชุดเดียว การเปิดปิดกล้องและแชร์จอ การกลับไปต่อโดยตรงเมื่อเหลือ 8 คน และกลับไปใช้ SFU เมื่อมีคนที่ 9 เข้ามาอีกครั้ง ไม่ต้องใช้บัญชี Realtime ตัวจำลองต้องเข้ารหัสวิดีโอซ้ำต่อผู้รับ จึงลดขนาดภาพเฉพาะสำเนาที่ส่งออกจากตัวจำลองเพื่อลดการใช้ CPU ตรวจว่าผู้รับถอดรหัสภาพได้และเสียงถึงครบ 72 เส้นทาง ยังใช้วัดคุณภาพภาพหรือความจุของ Cloudflare ไม่ได้
- [ชุดทดสอบโหลด](load-test.md) วัดการส่งถึงปลายทางของแชทและตำแหน่งผ่าน WebSocket ในเครื่อง [คู่มือมือถือ](mobile-qa.md) แยกการจำลองบนเบราว์เซอร์ออกจากการใช้เครื่องจริงและเครือข่ายต่างกัน

### ผลทดสอบในเครื่องวันที่ 13 ธันวาคม 2026

ใช้โค้ดในเครื่องที่พัฒนาต่อจาก `2623f4a` บน macOS ทั้ง 13 แพ็กเกจผ่านโดยไม่ใช้แคช Turbo (Vitest 1,616 กรณี และ PWA 4 กรณี) เครื่องมือโหลดผ่าน 7 กรณี [การทดสอบ 200 คน](load-test.md) ครอบคลุมแชทกับการเดินใน 4 บ้าน มีผลทั้งรอบที่ทำพร้อมงานอื่นและรอบแยกที่ผ่านเกณฑ์

Playwright รอบเต็มผ่าน 270 จาก 286 กรณี ไม่ผ่าน 4 และข้าม 12 กรณี เมื่อรันเฉพาะส่วนซ้ำ ผ่านทั้งกรณีท่าทางที่ Chrome ปิดก่อนเริ่ม 2 กรณี การปรับขนาดภาพแชร์แท็บบน WebKit และการ์ดสมาชิกบนจอมือถือ สองกรณีบน WebKit ยังผ่านเพิ่มอีกกรณีละ 3 รอบ เปิดแผนที่ v2 เพื่อทดสอบอีก 10 กรณีที่ข้ามไว้ กรณีประตูข้างที่ล็อกผ่านทั้งสองเบราว์เซอร์หลังปรับให้ตัวทดสอบยืนตรงช่องประตู นับผลผ่านต่างกันรวม 284 กรณี อีก 2 กรณีบน WebKit ข้ามเพราะใช้เครื่องมือเฉพาะ Chrome สำหรับ Push กับ SFU ในเครื่อง หลังแก้โค้ดรันซ้ำเฉพาะส่วนที่เกี่ยวข้อง

ชุดแยก `pnpm e2e:sfu --repeat-each=2` ผ่านทั้งสองรอบบน Chrome 9 โปรไฟล์ รวมการเปิดปิดกล้อง แชร์จอ กลับไปต่อเสียงโดยตรงเมื่อมีคนออก และตรวจว่าไม่มีแทร็กค้างที่บริการจำลองหลังจบ ยังไม่ได้ทดสอบกับบริการ Cloudflare เครื่องจริง เครือข่ายต่างบ้าน หรือการสลับเครือข่ายมือถือจริง

### การตรวจรับ SFU กับบริการจริง

ใช้บ้านชั่วคราวและแอปทดสอบแยกตาม[คู่มือติดตั้ง](DEPLOY.md) ให้ผู้ร่วมคอลทั้งบ้าน 9 คนเปิด `?voicecheck=1` ตรวจว่าแต่ละคนเห็น `SFU connected` 8 รายและไบต์เสียงเพิ่มเมื่ออีกฝั่งพูด ทำซ้ำในห้องประชุมที่ได้ยินทั้งห้อง ตรวจปิดไมค์ กล้อง แชร์จอ ปักหมุด คุยส่วนตัว การถูกปฏิเสธเข้าห้อง เชิญออกและกลับเข้าใหม่ คนที่อยู่นอกคอลต้องไม่ได้รับสื่อทาง SFU ลดจำนวนเหลือ 8 คนและตรวจเสียงสองทางผ่าน mesh ทดสอบตัดและต่อเครือข่ายใหม่จากคนละเครือข่าย บันทึกเฉพาะรุ่นแอป จำนวน ระยะเวลา ประเภทเครื่อง และผลผ่านหรือไม่ผ่าน งดเก็บคีย์ SDP ที่อยู่เครือข่าย หรือเสียงและภาพในสาย ผลในเครื่องยังบอกความหน่วงของบริการจริงและคุณภาพเสียงบนมือถือจริงไม่ได้

## ระดับเสียงรายคนและการชวนเพื่อนเข้าโต๊ะ

- ตรวจระดับเสียงผู้ฟังที่ 0%, 50% และ 100% ทั้งแบบ mesh และ SFU เมื่อสลับระบบต้องไม่ได้ยินเสียงคนที่ปิดไว้
  ลองสลับบัญชีในเบราว์เซอร์เดียวกันแล้วตรวจว่าระดับเสียงแยกจากกัน ตรวจการล้างข้อมูลด้วย
  `person-volume.test.ts`, `person-volume-ui.test.tsx` และ `privacy-controls.test.tsx` ใน `apps/web/test`
- ใช้ `game-invite-many.test.tsx` ตรวจการเลือกเพื่อน เวลารอก่อนชวนซ้ำ และจำนวนที่นั่ง
  ส่วน `apps/web/e2e/game-invite.spec.ts` ทดสอบการส่งคำชวนจริงที่โต๊ะโอเอ็กซ์ผ่านสองเบราว์เซอร์

## Smoke test

[`scripts/smoke.mjs`](../scripts/smoke.mjs) ตรวจเว็บที่ deploy แล้ว ทั้ง production และ preview ส่งเฉพาะคำขอ GET ไม่เก็บคุกกี้ และไม่สร้างข้อมูล จึงรันกับ production ได้ทุกเมื่อ

```bash
pnpm smoke https://tangwong.biggo-analytics.dev
node scripts/smoke.mjs <url> --expect-tag <commit> --dist apps/web/dist --wait 120
```

| ตัวเลือก                  | ความหมาย                                                                     |
| ----------------------- | ---------------------------------------------------------------------------- |
| `--expect-tag <commit>` | รอจน `/api/health` รายงาน tag ของเวอร์ชันเป็น commit นี้                          |
| `--dist <โฟลเดอร์>`      | หน้าเว็บต้องอ้าง assets ชุดเดียวกับ build ในเครื่อง (รอระหว่างที่ build เก่ายังตอบอยู่)      |
| `--wait <วินาที>`         | เวลารอสูงสุด ค่าเริ่มต้น 120                                                       |
| `--edge <url>`          | ที่อยู่สาธารณะต้องตอบด้วย ทั้งตัวเว็บเอง หรือหน้า bot challenge ของ Cloudflare ที่อยู่ด้านหน้า |

รายการที่ตรวจ

1. `/api/health` ตอบ `ok: true` (และ tag ตรงเมื่อใช้ `--expect-tag`)
2. หน้า `/` ตอบ 200 มี Content Security Policy ที่มี `script-src 'self'` และ `frame-ancestors 'none'` มี `X-Content-Type-Options: nosniff` และไฟล์ `/assets/*.js` กับ `*.css` ทุกไฟล์ที่หน้าอ้างตอบ 200
3. เมื่อใช้ `--dist` หน้าเว็บต้องอ้างอิงไฟล์เริ่มต้นชุดเดียวกับ build ของ commit นี้ และทุกไฟล์ JS กับ CSS รวมทั้งไฟล์ที่โหลดภายหลังต้องตอบด้วยชนิดเนื้อหาที่ถูกต้อง เพื่อจับกรณีเซิร์ฟเวอร์ส่งหน้า HTML กลับมาแทนไฟล์ที่หายไป หลัง deploy ไฟล์ใหม่อาจยังได้ SPA fallback หรือ 404 ในบางตำแหน่ง จึงถามไฟล์เหล่านั้นซ้ำจนหมดเวลา `--wait` (ไม่เกิน 60 วินาที) ถ้าใช้ `--wait 0` จะถามไฟล์ละครั้งเดียว
4. `/privacy` (SPA fallback), `/manifest.webmanifest`, `/sw.js`, `/api/me` ที่ไม่มีคุกกี้ได้ `me: null`, `/api/auth/providers`, `/api/about`, และเส้นทาง API ที่ไม่มีอยู่ตอบ 404
5. `/_pilot/premade-01.png` ไม่ถูกเสิร์ฟเป็นภาพ
6. เมื่อใช้ `--edge` ที่อยู่สาธารณะตอบ `/api/health` หรือ Cloudflare ตอบด้วย bot challenge (`cf-mitigated: challenge`)

CI และงานตรวจ production รันในดาต้าเซ็นเตอร์ของ GitHub ซึ่ง Bot Fight Mode ของโซน `biggo-analytics.dev` ตอบด้วย challenge (HTTP 403) จึงตรวจ Worker ตัวเดียวกันที่ที่อยู่ workers.dev และส่งที่อยู่สาธารณะเป็น `--edge` ซึ่งยังยืนยันได้ว่า DNS, TLS และ edge ตอบอยู่

```bash
node scripts/smoke.mjs https://tangwong.biggo-analytics-tech.workers.dev --edge https://tangwong.biggo-analytics.dev
```

exit code 0 หมายถึงผ่านทุกข้อ exit code 1 หมายถึงมีข้อที่ไม่ผ่าน และ exit code 2 หมายถึงใช้คำสั่งผิดรูปแบบ

## งานที่ CI รัน

workflow หลักคือ [`.github/workflows/ci.yml`](../.github/workflows/ci.yml) ทำงานเมื่อมี pull request, เมื่อ pull request เข้า merge queue, เมื่อ push เข้า `main` และเมื่อสั่งด้วยมือ (Run workflow) check ที่ต้องผ่านก่อน merge คือ `check`, `e2e` และ `dependency-review`

| Job                         | ทำงานเมื่อ                                                 | ขั้นตอน                                                                                                                                     |
| --------------------------- | -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `kernels`                   | ทุกครั้ง                                                    | สร้าง Wasm ตรวจ Rust แบบ native เทียบผลใน `workerd` จับเวลาใน Node แล้วรัน `load:test` และ[ทดสอบโหลด 5 รอบ](load-test.md)                      |
| `check`                     | ทุกครั้ง                                                    | ตรวจไฟล์และโค้ด → `pnpm run wasm:build` → ทดสอบระบบถอดเสียง → ตรวจ type ของ Worker และทุกแพ็กเกจ → `pnpm test` → ตรวจขนาดและการรวมไฟล์ → ซ้อมกู้คืน |
| `dependency-review`         | pull request เท่านั้น (ขณะ repository เป็นสาธารณะ)           | ปฏิเสธ dependency ใหม่ที่มีช่องโหว่ระดับ moderate ขึ้นไป หรือมีสัญญาอนุญาต GPL หรือ AGPL                                                                 |
| `e2e shard 1/16` ถึง `16/16` | พร้อม `check`, `kernels` และ `dependency-review` ถ้ามี      | ชุด 1–3 ทดสอบเพิ่มเรื่องการสลับ SFU 9 คนกลับเป็น mesh, mesh 10 คน และ Access จำลองกับเสียงขาดหายตามลำดับ ชุด 7 ทดสอบจุดเข้าสำนักงาน v2 บนทั้งสองเบราว์เซอร์  |
| `e2e`                       | หลังงานตรวจและทั้ง 16 shard จบ                              | ต้องผ่าน `check`, `kernels` และทุก shard ส่วน `dependency-review` ต้องผ่านเมื่อเป็น PR ใน repository สาธารณะ และต้องข้ามในกรณีอื่น                      |
| `deploy`                    | push หรือสั่งเองบน `main` หลังผ่านการตรวจและ staging หากเปิดใช้ | build → รับรองที่มา → `wrangler deploy` → smoke test บน production ([`DEPLOY.md`](DEPLOY.md))                                                |

ก่อนดึงภาพ แต่ละ runner ที่ทดสอบเบราว์เซอร์จะตรวจไฟล์ใน Git ว่ามีข้อมูลลับหรือภาพนอกบัญชีที่อนุญาตหรือไม่ PR จาก fork ใช้ภาพตัวแทน
เครื่องทดสอบนับการสร้างผู้ใช้ชั่วคราวจาก IP เดียวตลอดการรัน Playwright แม้เปลี่ยนโปรเซส โดยเก็บเฉพาะเวลาในโฟลเดอร์ผลทดสอบ เว้นที่ให้คำขออื่นและตรวจผลตอบกลับตามเดิม
แต่ละ runner จะ build Wasm และเว็บครั้งเดียว โดย `TW_E2E_PREBUILT=1` มีผลเฉพาะใน GitHub Actions
ชุดทดสอบเสริมใช้ไฟล์ที่ build ไว้ใน runner เดียวกัน แต่แยกพอร์ตและพื้นที่เก็บข้อมูลของ Worker ไม่มีการส่งต่อภาพจาก repository ส่วนตัวหรือไฟล์ที่ build ระหว่าง runner

`node scripts/e2e-shards.mjs <index>` รันชุดปกติตามหมายเลข 1–16 [สคริปต์](../scripts/e2e-shards.mjs) จัดไฟล์ลงแต่ละชุดตาม[เวลาที่เคยวัดได้](../scripts/e2e-durations.json) ของแต่ละเบราว์เซอร์ โดยเผื่อเวลาสำหรับชุดเสริมไว้ด้วย
ไฟล์ใหม่ใช้ค่ามัธยฐานของเบราว์เซอร์นั้น แต่ละไฟล์อยู่ในชุดเดียวต่อเบราว์เซอร์ ชุด 1–6 รันเฉพาะ Chrome ส่วนชุด 7–16 ติดตั้งและรัน WebKit ถ้าเครื่องใช้มิเรอร์ Azure จะดาวน์โหลดแพ็กเกจระบบจากคลังหลักของ Ubuntu ก่อน โดยคงมิเรอร์เดิมไว้สำรอง
เมื่อรัน `pnpm e2e` ในเครื่องจะ build และทดสอบทั้งสองเบราว์เซอร์ตามเดิม

การรันทั้ง 16 ชุดพร้อมกันต้องมี runner ว่าง 16 เครื่องนอกเหนือจากที่ใช้กับงาน CI อื่น ถ้าเครื่องว่างไม่พอ บางชุดจะรอคิว การติดตั้งและ build แยกกันทุกชุดอาจทำให้เวลารวมที่ใช้บน runner เพิ่มขึ้น

[เทสต์ PWA](../apps/web/scripts/pwa.test.mjs) ตรวจขนาด JS กับ CSS หลัง gzip โดยจำกัดหน้าแรกที่ 180 KiB ไฟล์ของผู้เล่นทั้งหมดรวมกันที่ 720 KiB พื้นที่ทีมที่โหลดเมื่อเปิดที่ 48 KiB และหน้า `/admin` (ไฟล์ `Monitor-*` ที่ผู้เล่นไม่ได้โหลด) ที่ 32 KiB ขั้น `check` ใช้ผล build เดิมกับ `wrangler deploy --dry-run --outdir dist` เทสต์ประตูข้างและการย้ายเฟอร์นิเจอร์สร้างบ้าน v2 โดยตรง จึงรันได้ในชุดทดสอบปกติ โดยนับพื้นที่ทีมส่วนหลักรวมในงบผู้เล่นด้วย เฉพาะส่วนจัดการ 4 ชุดที่โหลดเมื่อเปิดเมนูมีงบเพิ่มรวมไม่เกิน 18 KiB เครื่องมือเจ้าของบ้านจำกัด 5 KiB เทศกาลบ้าน 22 KiB และออฟฟิศ 3D 52 KiB (ไฟล์ `OfficeView-*` ที่โหลดเมื่อเลือกมุมมองนี้) ส่วนหน้าราคา การจัดการแพ็กเกจ และข้อมูลราคาที่ใช้ร่วมกันจำกัดรวม 16 KiB เมื่อเปิดเท่านั้น ห้ามรวมใน HTML เริ่มต้นและรายการที่ Service Worker โหลดไว้ล่วงหน้า

[`.github/workflows/preview.yml`](../.github/workflows/preview.yml) สร้าง preview ของ pull request จาก branch ใน repository นี้ แล้วรัน smoke test กับ preview ด้วย `--dist apps/web/dist`

## การทดสอบที่ต้องใช้ภาพ

| ต้องใช้ภาพ                                                   | ไม่ต้องใช้ภาพ                     |
| ---------------------------------------------------------- | ------------------------------ |
| test ของ `apps/web` (unit test, `vite build` และ PWA test) | `pnpm lint`                    |
| `pnpm e2e`                                                 | `pnpm typecheck`               |
| `pnpm dev`, `pnpm start`                                   | test ของแพ็กเกจใน `packages/`   |
|                                                            | test ของ `apps/worker`         |
|                                                            | `pnpm smoke` กับเว็บที่ deploy แล้ว |

ผู้ที่ไม่มีสิทธิ์อ่าน repository ภาพให้วาดภาพตัวแทนก่อน แล้วจะรัน test ได้ทุกชุด รวมถึง `pnpm e2e`

```bash
pnpm art --placeholders
pnpm test
```

test ตรวจพฤติกรรม ไม่ได้ตรวจหน้าตา จึงผ่านด้วยภาพตัวแทน CI ของ pull request จาก fork ก็ทำแบบเดียวกัน ถ้าต้องการรันเฉพาะชุดที่ไม่ต้องใช้ภาพเลย

```bash
pnpm exec turbo run test --filter='!@tangwong/web'
```

รายละเอียดอยู่ใน [`art.md`](art.md#ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ)

## การทดสอบโมดูลเกม

เกมหนึ่งเกมทดสอบสี่ชั้น ได้แก่ กติกา (unit), สัญญาของโมดูล (`checkGameModule`), เซิร์ฟเวอร์ (Worker) และ e2e แนวทางและตัวอย่างทั้งหมดอยู่ใน [`games/testing.md`](games/testing.md)
