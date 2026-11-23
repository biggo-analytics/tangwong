# คู่มือ maintainer

สำหรับคนที่รีวิวและ merge PR และดูแล production · คนที่มาช่วยเขียนโค้ดอ่าน [`CONTRIBUTING.md`](../CONTRIBUTING.md) (สรุปหน้าเดียว: [ไทย](workflow.th.md) · [English](workflow.en.md)) · เหตุผลของการออกแบบอยู่ใน [ADR 0017](adr/0017-contribution-flow-and-continuous-deployment.md)

## บทบาท

| บทบาท       | สิทธิ์บน GitHub              | ทำอะไร                                                                                 |
| ----------- | ------------------------- | -------------------------------------------------------------------------------------- |
| Contributor | ไม่มี (ใช้ fork)             | เปิด issue และ PR                                                                       |
| ทีม          | write                     | ทำงานบน branch ใน repo หลัก ได้ preview อัตโนมัติ (ใช้ token ของ Cloudflare ผ่าน workflow ได้) |
| Maintainer  | write + อยู่ใน `CODEOWNERS` | รีวิว approve และ merge, triage issue                                                    |
| Admin       | admin + บัญชี Cloudflare    | ตั้งค่า repo, secret, rollback, merge ข้ามกฎเมื่อจำเป็น                                       |

ให้สิทธิ์ write เฉพาะคนที่ไว้ใจได้ระดับเดียวกับ deploy production เพราะคนที่ push branch ได้ เขียน workflow ที่ใช้ secret ของ Cloudflare ได้

## ตั้งค่าครั้งแรก (ทำครั้งเดียว)

### 1. GitHub

```bash
scripts/github-setup.sh        # ต้อง login gh เป็น admin ของ repo · รันซ้ำได้ ผลเหมือนเดิม
```

สคริปต์ตั้งค่าตามตารางนี้ (แก้ในสคริปต์แล้วรันใหม่ ไม่แก้ในหน้าเว็บ จะได้มีประวัติใน git):

| เรื่อง                     | ค่า                                                                                                                                                                     |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ruleset `main`           | ต้องผ่าน PR · approve 1 คน + code owner · push ใหม่ยกเลิก approve เดิม · resolve comment ครบ · check `check` และ `e2e` ต้องเขียว · squash เท่านั้น · ห้าม force push และลบ branch |
| ข้ามกฎ (bypass)           | admin เท่านั้น และทำได้ใน PR เท่านั้น (push ตรงเข้า `main` ไม่ได้แม้เป็น admin)                                                                                                    |
| Merge                    | squash อย่างเดียว ชื่อ PR เป็นชื่อ commit · ลบ branch หลัง merge · เปิด auto-merge และปุ่ม Update branch                                                                          |
| Actions                  | token ของ workflow อ่านอย่างเดียวถ้าไม่ขอเพิ่ม · workflow approve PR ไม่ได้                                                                                                     |
| Environment `production` | deploy ได้จาก `main` เท่านั้น                                                                                                                                              |
| Environment `preview`    | สำหรับ preview ของ PR                                                                                                                                                   |
| Labels                   | `needs triage`, `new game` (ที่เหลือใช้ของ GitHub)                                                                                                                         |
| Security                 | รับรายงานช่องโหว่แบบส่วนตัว, Dependabot alerts + security updates, secret scanning + push protection, CodeQL                                                                |

### 2. Cloudflare token สำหรับ CI

1. Cloudflare dashboard → My Profile → API Tokens → Create Token → ใช้ template **Edit Cloudflare Workers**
2. Account Resources: เลือกบัญชีที่มี Worker `tangwong` · Zone Resources: Specific zone → `biggo-analytics.dev` (ใช้กับ custom domain)
3. ตั้งเป็น secret ของ repo (คำสั่งจะถามค่า ไม่แสดงบนจอ):

   ```bash
   gh secret set CLOUDFLARE_API_TOKEN --repo biggo-analytics/tangwong     # วาง token
   gh secret set CLOUDFLARE_ACCOUNT_ID --repo biggo-analytics/tangwong    # Account ID จาก `npx wrangler whoami`
   ```

- token นี้แก้ Worker ทุกตัวในบัญชีได้ (Cloudflare จำกัดราย Worker ไม่ได้) ถ้าบัญชีมี Worker สำคัญตัวอื่น พิจารณาแยกบัญชี
- ถ้า deploy ล้มที่ขั้น custom domain ด้วย error เรื่องสิทธิ์ ให้เพิ่มสิทธิ์ Zone → DNS → Edit ของ zone เดียวกัน
- ยังไม่ตั้ง secret: CI ยังรันทุกอย่าง แต่ข้ามขั้น deploy และ preview (มีคำเตือนใน run)

### 3. Preview ของ PR

preview ไม่ได้ secret จาก production ต้องตั้ง `SESSION_SECRET` ของ preview เอง (ใช้ค่าใหม่ อย่าใช้ค่าเดียวกับ production) **ก่อน** มี PR แรก เพราะค่าใน base config ใช้กับ preview ที่สร้างหลังจากนั้นเท่านั้น

```bash
cd apps/worker
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
npx wrangler preview base-config secret put SESSION_SECRET            # วางค่าที่ได้
```

TURN, Google/LINE login และ LINE bot ไม่ต้องตั้งใน preview (ปุ่ม login ที่ไม่ได้ตั้งจะไม่แสดง เสียงใช้ STUN อย่างเดียว)

### 4. ลองทั้งเส้นทาง

เปิด PR เล็ก ๆ จาก branch → ต้องเห็น check `check`, `e2e`, `preview` และ comment ลิงก์ preview → merge → Actions ต้องมี job `deploy` เขียว และ `https://tangwong.biggo-analytics.dev/api/health` รายงาน `version.tag` เป็น commit ที่ merge

## รีวิว PR

**ลองของจริง**: กดลิงก์ preview ใน PR หรือรันในเครื่อง `gh pr checkout <เลข> && pnpm install && pnpm start`

**PR จาก fork ครั้งแรก**: อ่าน diff ก่อนกด "Approve and run" โดยเฉพาะ `.github/`, `package.json` (scripts), lockfile และ config ของ build/test

**สิ่งที่ต้องดูทุก PR**

- [ ] ทำตามที่ PR บอก และมี test ที่จะพังถ้าโค้ดผิด (ไม่ใช่แค่ test ที่ผ่าน)
- [ ] **deploy ได้ปลอดภัย** เพราะ merge = deploy:
  - Durable Object ใหม่หรือ `migrations` ใหม่ → มี ADR, rollback ข้าม migration ไม่ได้ ให้ merge ตอนพร้อมดูผล
  - ข้อมูลที่เก็บใน DO เปลี่ยนรูปแบบ → บ้านเก่าที่มีข้อมูลแบบเดิมยังเปิดได้ (มี test ที่โหลดข้อมูลแบบเก่าไหม)
  - ข้อความ client/server เปลี่ยน → client เก่าใน PWA ที่เปิดค้างไม่พัง และ server ไม่ล้มกับข้อความเก่า
  - secret หรือ binding ใหม่ → ตั้งบน Cloudflare แล้ว (`npx wrangler secret put ...`) **ก่อน** merge
- [ ] **ความปลอดภัย**: ตัวตนมาจาก Worker ไม่ใช่จาก message · ข้อความใหม่ผ่าน schema, จำกัดขนาด, rate limit · ไม่มีไพ่หรือความลับคนอื่นใน view · ไม่มี inline script หรือ `innerHTML` กับข้อมูลผู้ใช้
- [ ] **ข้อมูลส่วนตัว**: เก็บอะไรเพิ่มต้องอยู่ในหน้า `/privacy`, ถูกลบด้วย forget-me และเขียนใน `SECURITY.md`
- [ ] **หลักของโปรเจกต์**: ไม่มีเงินจริง ไม่มีเกมการพนันหรือคำศัพท์บ่อน · asset จากที่อื่นมีบันทึกใน `docs/ASSET_LICENSES.md`
- [ ] หน้าจอใช้ได้บนมือถือ ข้อความภาษาไทยอ่านเป็นธรรมชาติ ปุ่มที่มีแต่ไอคอนมี `aria-label`
- [ ] เอกสารและ ADR ตามที่ควรมี

**วิธีให้ความเห็น**: ชัดเจนและสุภาพ บอกเหตุผล · ขึ้นต้นด้วย `nit:` ถ้าไม่บังคับแก้ · ถ้าเปลี่ยนใหญ่เกินไปให้ชวนแยก PR · เสร็จแล้วใช้ "Approve" หรือ "Request changes" ให้ชัด

## Merge

- **Squash and merge** เท่านั้น · แก้ชื่อ commit ให้เป็นภาษาอังกฤษแบบสั่งงานก่อนกด
- อยากให้ merge เองเมื่อ CI ผ่าน: กด **Enable auto-merge** หลัง approve
- **PR ของ maintainer เองที่ไม่มีคนอื่นรีวิว**: admin ติ๊ก "Merge without waiting for requirements to be met (bypass rules)" ได้ แต่**ต้องรอ CI เขียวก่อน**เสมอ ข้าม CI ได้กรณีเดียวคือแก้ตัว pipeline ที่พังเอง ให้เขียนเหตุผลใน PR
- merge แล้ว deploy ทันที จึงควร merge ตอนที่ยังอยู่ดูผลได้ราว 15 นาที

## Deploy

```
push เข้า main ─► check ─► e2e ─► deploy (environment production) ─► smoke test
```

- `deploy` รัน `wrangler deploy --tag <commit>` แล้ว `scripts/smoke.mjs` รอจน `/api/health` รายงาน tag เป็น commit นั้น และตรวจหน้าเว็บ, assets ชุดเดียวกับที่ build, header ความปลอดภัย และ API ที่อ่านอย่างเดียว (ไม่สร้างข้อมูลใน production)
- ดูประวัติ: Actions → CI หรือหน้า Environments → production · ดูของจริง: `https://tangwong.biggo-analytics.dev/api/health`
- **deploy main ซ้ำ**: Actions → CI → Run workflow (เลือก `main`)
- **ตรวจ production เอง** ได้ทุกเมื่อ: `pnpm smoke https://tangwong.biggo-analytics.dev`
- **หยุด auto deploy ชั่วคราว**: Settings → Environments → production → เพิ่ม Required reviewers แล้วทุก deploy จะรอคนกดอนุมัติ (เอาออกเมื่อเลิกใช้)
- deploy จากเครื่องตัวเอง (`pnpm run deploy`) ยังทำได้สำหรับกรณีฉุกเฉิน แต่ production จะไม่ตรงกับ `main` จนกว่าจะ merge ตามไป

## Rollback

1. กลับไปเวอร์ชันก่อนหน้าทันที (ข้อมูลใน Durable Objects อยู่ครบ):

   ```bash
   cd apps/worker
   npx wrangler versions list                                  # หา version ที่ดี (tag คือ commit)
   npx wrangler rollback <version-id> --message "<เหตุผล>"     # ไม่ใส่ id = กลับไปเวอร์ชันก่อนหน้า
   ```

2. **revert PR บน GitHub** (ปุ่ม Revert ในหน้า PR → merge PR ที่ได้) ให้ `main` ตรงกับ production ไม่งั้น merge ครั้งถัดไปจะเอาโค้ดที่พังกลับขึ้นไป
3. rollback ข้าม DO migration ไม่ได้ ถ้า PR ที่พังมี migration ให้แก้ไปข้างหน้าแทน

## Preview

- workflow `Preview` สร้าง Cloudflare Worker Preview ชื่อ `pr-<เลข>` ทุกครั้งที่ push เข้า PR จาก branch ใน repo แล้ว smoke test และ comment ลิงก์
- แต่ละ preview มี Durable Objects ของตัวเอง เริ่มว่าง ไม่แตะข้อมูล production · ปิด PR แล้วลบทั้ง preview และข้อมูล
- ไม่มี preview สำหรับ PR จาก fork และ PR ของ Dependabot (ไม่ได้รับ secret)
- free plan มีได้ 100 preview ต่อ Worker เต็มแล้ว Cloudflare ลบอันเก่าสุดเอง · ลบเอง: `cd apps/worker && npx wrangler preview delete --name pr-<เลข> -y`
- smoke test ของ preview ฟ้อง `server_misconfigured` = ยังไม่ได้ตั้ง `SESSION_SECRET` ใน base config (ตั้งแล้ว ปิดและเปิด PR ใหม่เพื่อสร้าง preview ใหม่)

## Triage issue

- issue ใหม่จากฟอร์มได้ `needs triage` · ดูสัปดาห์ละครั้ง: ติด label ส่วนที่เกี่ยว ปิดอันซ้ำ ถามข้อมูลเพิ่ม แล้วเอา `needs triage` ออก
- งานเล็กที่อธิบายครบ → `good first issue` · อยากได้คนช่วย → `help wanted`
- รายงานช่องโหว่มาทาง Security → Advisories (ส่วนตัว) ตอบรับภายในไม่กี่วัน แก้ใน fork ส่วนตัวของ advisory แล้วค่อยเปิดเผย

## Dependabot

- PR อัปเดต dependency มาเดือนละครั้งแบบรวมกลุ่ม (เครื่องมือ / runtime / GitHub Actions) · อัปเดตด้านความปลอดภัยมาทันทีที่มี advisory
- CI รันครบเหมือน PR อื่น · merge แล้ว deploy จึงอ่าน changelog ของ dependency ที่ขึ้น production (`hono`, `preact`, `@preact/signals`, `valibot`) ก่อน
- major version มาเป็น PR เดี่ยว อาจต้องแก้โค้ดตาม

## เพิ่ม maintainer

1. Settings → Collaborators and teams → ให้สิทธิ์ **Write** (หรือ Maintain)
2. เปิด PR เพิ่มชื่อใน [`.github/CODEOWNERS`](../.github/CODEOWNERS) (มีหลายคนแล้วควรสร้าง team ใน org แล้วใส่ team แทน)
3. ให้สิทธิ์ Cloudflare เฉพาะคนที่ต้อง rollback หรือจัดการ secret
