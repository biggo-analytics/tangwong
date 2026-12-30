# ADR 0001: Monorepo ด้วย pnpm + Turborepo, Biome, Vitest

- สถานะ: ยอมรับ · 2026-11-21 · ปรับ 2026-12-10 และ 2026-12-31
- บริบท: มีโค้ดที่ server และ client ต้องใช้ร่วมกัน (กติกาเกม, protocol) และต้อง deploy ซ้ำได้
- ตัดสินใจ: pnpm workspaces (`apps/*`, `packages/*`) + Turborepo สำหรับ task graph · Biome ทำทั้ง lint และ format (ตัวเดียว เร็ว) · Vitest 4 (`@cloudflare/vitest-plugin` สำหรับ test ใน workerd) · TypeScript 5.9 strict + `noUncheckedIndexedAccess`
- package ภายใน export ไฟล์ `.ts` ตรง ๆ (ไม่มีขั้น build) เพราะทั้ง Vitest และ wrangler (esbuild) อ่าน TS ได้
- ผลกระทบ: `@cloudflare/vitest-pool-workers` ถูกเปลี่ยนชื่อเป็น `@cloudflare/vitest-plugin` และใช้ `cloudflareTest()` เป็น Vite plugin

## ปรับ 2026-12-10

- โครงสร้าง monorepo, Turborepo, Biome และการ export ไฟล์ `.ts` ตรงโดยไม่มีขั้น build ยังเป็นไปตามที่ตัดสินใจไว้
- เวอร์ชันเปลี่ยนแล้ว: TypeScript เป็น 7 และ Vitest เป็น 5 เวอร์ชันที่ใช้จริงดูได้จาก `package.json` ที่รากและของแต่ละ package ส่วน `strict` และ `noUncheckedIndexedAccess` ยังเปิดอยู่ใน `tsconfig.base.json`
- แต่ละ package วัด coverage และกำหนดเกณฑ์ขั้นต่ำเอง: worker ใช้ istanbul (`apps/worker/vitest.config.ts`) ส่วน `packages/*` และ `apps/web` ใช้ v8 (`vitest.config.ts` ของแต่ละ package และ `apps/web/vite.config.ts`) เกณฑ์ของ web ตั้งไว้ต่ำกว่าตัวเลขปัจจุบันเล็กน้อย เพราะหน้าจอและ canvas ทดสอบด้วย Playwright แทน

## ปรับ 2026-12-31

- `packages/*` ยังไม่มีขั้น build แต่ Worker กับหน้าเว็บมีส่วนที่เขียนด้วย Rust แล้ว ตั้งแต่ 2026-12-24 คำสั่ง dev, test, typecheck, e2e และ build คอมไพล์ส่วนนั้นเป็น WebAssembly ให้ก่อน (`apps/worker/scripts/build-wasm.mjs`) เหตุผลอยู่ใน [ADR 0034](0034-rust-wasm.md), [ADR 0039](0039-browser-wasm.md) และ [ADR 0042](0042-dummy-hints.md)
- เครื่องที่ใช้พัฒนาจึงต้องมี Rust รุ่นที่ระบุใน `apps/worker/rust/rust-toolchain.toml` เพิ่มจาก Node และ pnpm
- `apps/` มีมากกว่าหน้าเว็บกับ Worker แล้ว: `speech` (บริการถอดเสียงส่วนตัวบน Cloudflare), `asr` (เกตเวย์บนเครื่อง GPU ส่วนตัว) และแอป `android`, `apple` กับ `windows` ห้าโฟลเดอร์นี้ไม่มี `package.json` จึงไม่อยู่ใน task graph ของ Turborepo
