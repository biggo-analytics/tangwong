# ADR 0001: Monorepo ด้วย pnpm + Turborepo, Biome, Vitest

- สถานะ: ยอมรับ · 2026-11-21
- บริบท: มีโค้ดที่ server และ client ต้องใช้ร่วมกัน (กติกาเกม, protocol) และต้อง deploy ซ้ำได้
- ตัดสินใจ: pnpm workspaces (`apps/*`, `packages/*`) + Turborepo สำหรับ task graph · Biome ทำทั้ง lint และ format (ตัวเดียว เร็ว) · Vitest 4 (`@cloudflare/vitest-plugin` สำหรับ test ใน workerd) · TypeScript 5.9 strict + `noUncheckedIndexedAccess`
- package ภายใน export ไฟล์ `.ts` ตรง ๆ (ไม่มีขั้น build) เพราะทั้ง Vitest และ wrangler (esbuild) อ่าน TS ได้
- ผลกระทบ: `@cloudflare/vitest-pool-workers` ถูกเปลี่ยนชื่อเป็น `@cloudflare/vitest-plugin` และใช้ `cloudflareTest()` เป็น Vite plugin
