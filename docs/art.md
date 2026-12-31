# ภาพ pixel art: ที่มา การดึงเข้า และการป้องกัน

> ภาษาไทย · [English](art.en.md)

เอกสารนี้อธิบายว่าภาพ pixel art ของตั้งวงมาจากที่ใด เหตุใดจึงไม่อยู่ใน repository นี้ ระบบนำภาพเข้ามาอย่างไร มีมาตรการใดป้องกันไม่ให้ภาพเผยแพร่ออกไป และผู้ที่ไม่มีสิทธิ์เข้าถึงภาพทำอะไรได้บ้าง

## สรุป

- ภาพส่วนใหญ่ในเกมมาจากชุดภาพของ [LimeZu](https://limezu.itch.io) ที่โครงการซื้อมาสี่ชุด ได้แก่ "Modern Interiors", "Modern Office", "Modern Exteriors" และ "Modern Farm" ใช้เป็นพื้น ผนัง สนามหญ้า เฟอร์นิเจอร์ ตัวละคร ประตู ห้องประชุม ต้นไม้ พืชผล สัตว์ ยานพาหนะ และอาคาร สัญญาอนุญาต (licence) ของชุดภาพเหล่านี้อนุญาตให้ใช้และแก้ไขในเกม แต่ห้ามขายหรือแจกจ่ายไฟล์ต่อ
- ภาพของเกมบนเว็บอยู่ใน repository ส่วนตัว `biggo-analytics/tangwong-art` ไอคอนแอป Apple เป็นภาพที่โครงการวาดขึ้นเองและระบุพาธไว้ใน [รายการยกเว้น](../.github/allowed-images.txt) ส่วนไอคอนแอป Android และ Windows วาดด้วยโค้ด
- คำสั่ง `pnpm art` ([`scripts/art.mjs`](../scripts/art.mjs)) คัดลอกภาพเข้ามาในโฟลเดอร์ทำงาน ตาม commit ที่ระบุในไฟล์ [`art.lock`](../art.lock)
- ใน CI ขั้นตอน [`.github/actions/art`](../.github/actions/art/action.yml) ทำงานเดียวกันโดยใช้ secret `ART_DEPLOY_KEY`
- ผู้ที่ไม่มีสิทธิ์อ่าน `tangwong-art` ใช้ `pnpm art --placeholders` เพื่อ build web client ด้วยภาพทดสอบได้ (ดูหัวข้อ "ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ" ด้านล่าง)
- รายการ asset ทุกชิ้นพร้อมที่มาและสัญญาอนุญาตอยู่ใน [`ASSET_LICENSES.md`](ASSET_LICENSES.md) ส่วนขอบเขตของ MIT License สรุปไว้ใน [`NOTICE.md`](../NOTICE.md)

## ส่วนใดวาดด้วยโค้ด และส่วนใดมาจากภาพ

เกมไม่ได้วาดทุกอย่างด้วยโค้ด บางส่วนวาดด้วยโค้ดใน repository นี้ ส่วนที่เหลือเป็นไฟล์ภาพจาก `tangwong-art`

**วาดด้วยโค้ดใน repository นี้** (อยู่ภายใต้ MIT License ของโครงการ)

| ส่วน                                                                     | ไฟล์                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ไพ่                                                                      | [`apps/web/src/art/cards.js`](../apps/web/src/art/cards.js)                                                                                                                                                                 |
| ชิป                                                                      | [`apps/web/src/art/chips.js`](../apps/web/src/art/chips.js)                                                                                                                                                                 |
| ไอคอนของหน้าจอ ส่วนของแผนที่ที่ยังวาดด้วยโค้ด และหญ้าที่แสดงระหว่างรอโหลดภาพสนามหญ้า  | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js)                                                                                                                                                                     |
| กระดานและหมากของโต๊ะโอเอ็กซ์และหมากฮอส                                     | [`apps/web/src/games/board/pixel.ts`](../apps/web/src/games/board/pixel.ts)                                                                                                                                                 |
| ตัวหมากของโต๊ะหมากรุกไทย                                                   | [`apps/web/src/games/makruk/art.ts`](../apps/web/src/games/makruk/art.ts)                                                                                                                                                   |
| ตอไม้ โพรง และผลไม้ของเกม **ตอไม้กลางป่า**                                  | [`apps/web/src/art/stumps.js`](../apps/web/src/art/stumps.js)                                                                                                                                                               |
| ฉากเล็กบนหน้าปกของเกม                                                     | [`apps/web/src/ui/GameCover.tsx`](../apps/web/src/ui/GameCover.tsx)                                                                                                                                                         |
| ชิ้นที่วาดเองและไอคอนของการ์ดเกมหาสายลับ                                      | [`apps/web/src/art/spy-drawn.ts`](../apps/web/src/art/spy-drawn.ts), [`apps/web/src/art/spy-icons.ts`](../apps/web/src/art/spy-icons.ts)                                                                                    |
| กำปั้น และของในโหมดต่อสู้ที่ไม่มีภาพจากชุดภาพ                                     | [`apps/web/src/art/fight-items.ts`](../apps/web/src/art/fight-items.ts)                                                                                                                                                     |
| ภาพทิวทัศน์หลังบอร์ดงาน                                                      | [`apps/web/src/art/board-view.ts`](../apps/web/src/art/board-view.ts)                                                                                                                                                       |
| ภาพของเทศกาล การนับถอยหลังปีใหม่ และพลุ                                      | [`apps/web/src/ui/festival-motifs.ts`](../apps/web/src/ui/festival-motifs.ts), [`apps/web/src/ui/new-year-art.ts`](../apps/web/src/ui/new-year-art.ts), [`apps/web/src/lib/fireworks.ts`](../apps/web/src/lib/fireworks.ts) |
| ไอคอนของแอป Android และ Windows                                         | [`ic_tangwong.xml`](../apps/android/app/src/main/res/drawable/ic_tangwong.xml), [`Build.ps1`](../apps/windows/Build.ps1)                                                                                                    |
| เสียงเอฟเฟกต์ การเปลี่ยนเสียงพูด และเสียงฝน ฟ้าร้อง กับลม (สังเคราะห์ด้วย Web Audio) | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js), [`apps/web/src/lib/voicefx.ts`](../apps/web/src/lib/voicefx.ts), [`apps/web/src/ui/LifeScene.tsx`](../apps/web/src/ui/LifeScene.tsx)                               |

**ไฟล์ภาพจาก `tangwong-art`** (ไม่อยู่ภายใต้ MIT License ยกเว้นชิ้นที่โครงการวาดเอง)

| ส่วน                                                                                 | ที่มา                                                                                           | ตำแหน่งในโฟลเดอร์ทำงาน                                                           |
| ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| atlas ของเฟอร์นิเจอร์และของแต่งบ้าน                                                      | LimeZu "Modern Interiors" และ "Modern Office"                                                 | `apps/web/public/decor/`                                                       |
| atlas ของพื้นและผนัง (โหมดสร้างห้อง)                                                     | LimeZu "Modern Interiors" (Room Builder) และพื้นนอกอาคารจาก "Modern Exteriors"                  | `apps/web/public/rooms/`                                                       |
| สนามหญ้า                                                                             | ช่องหญ้าของ LimeZu "Modern Exteriors" กับกอหญ้าและดอกไม้ของ "Modern Farm"                          | `apps/web/public/rooms/limezu-grass-16.png`                                    |
| ชิ้นส่วนตัวละคร รวมถึงโทรศัพท์และหนังสือที่ถือ                                                  | LimeZu "Modern Interiors" (Character Generator) และชุด หมวก กับลำตัวเพิ่มเติมจาก "Modern Exteriors" | `apps/web/public/chars/`                                                       |
| ประตูอัตโนมัติ                                                                          | LimeZu "Modern Interiors"                                                                     | `apps/web/public/doors/`                                                       |
| ชิ้นส่วนของบ้าน                                                                         | ชิ้นที่ตัดจาก LimeZu และชิ้นที่สคริปต์ของโครงการวาด                                                      | `apps/web/src/art/house/`                                                      |
| ห้องประชุม                                                                            | LimeZu "Modern Office"                                                                        | `apps/web/src/art/rooms/`                                                      |
| ต้นไม้ และพืชผลที่ปลูกแล้วโต                                                               | LimeZu "Modern Farm" และ "Modern Exteriors"                                                   | `apps/web/src/art/trees/`                                                      |
| ชิ้นของฟาร์มในแผงแต่งบ้าน: ของใช้ พืชผล รั้ว และสัตว์                                          | LimeZu "Modern Farm"                                                                          | `apps/web/src/art/pack/`                                                       |
| ชิ้นนอกอาคารในแผงแต่งบ้าน: เมือง ยานพาหนะ บ้าน สวน ชายหาด แคมป์ โรงเรียน สถานี ร้านค้า และอื่น ๆ | LimeZu "Modern Exteriors"                                                                     | `apps/web/src/art/pack/`                                                       |
| รถที่ขับได้                                                                             | LimeZu "Modern Exteriors"                                                                     | `apps/web/src/art/cars/`                                                       |
| เครื่องมือ อาหาร และเครื่องดื่มในมือ                                                        | LimeZu "Modern Farm" และแก้วกาแฟจาก "Modern Interiors"                                         | `tools.png` และ `held.png` ใน `apps/web/src/art/pack/`                         |
| ของในโหมดต่อสู้ เอฟเฟกต์ และแผงร้านค้าในบ้าน                                               | LimeZu                                                                                        | `apps/web/public/fight/`                                                       |
| เฟอร์นิเจอร์ของธีมอวกาศ                                                                 | โครงการวาดเอง (`tools/own_space.py` ใน `tangwong-art`) จึงอยู่ภายใต้ MIT License                  | `apps/web/src/art/space/`                                                      |
| ตัวหมากรุกสากล                                                                        | ได้รับอนุญาตจากผู้วาด                                                                              | `apps/web/src/art/chess/`                                                      |
| ภาพของหน้าออกแบบ (`*-pilot.html`)                                                    | หลายแหล่ง รวมถึงชีต LimeZu ตามที่ซื้อมา                                                              | `apps/web/pilot-assets/`, `apps/web/public/_pilot/`, `apps/web/src/art/pilot/` |

นอกจากนี้ยังมีภาพที่ประกอบขึ้นจากภาพข้างต้น ภาพเหล่านี้จึงมีพิกเซลของ LimeZu ด้วย

- **ไอคอนของแอป** (`/icons/*.png`): [`apps/web/scripts/icons.mjs`](../apps/web/scripts/icons.mjs) ประกอบไอคอนจาก atlas ของ decor และ rooms ทุกครั้งที่ build
- **ภาพของหน้าแรก**: [`welcome-art.mjs`](../apps/web/scripts/welcome-art.mjs) และ [`welcome-features.mjs`](../apps/web/scripts/welcome-features.mjs) ใน `apps/web/scripts/` วาดฉากด้วยโค้ดทุกครั้งที่ build แล้วเติมตัวละคร ต้นไม้ และเฟอร์นิเจอร์จากไฟล์ภาพ
- **การ์ดเกมหาสายลับ**: [`apps/web/src/art/spy-scenes.ts`](../apps/web/src/art/spy-scenes.ts) ประกอบฉากในเบราว์เซอร์จาก atlas ของ LimeZu และชิ้นที่วาดด้วยโค้ด
- **ชุดโต๊ะเกมกระดานและชุดโซฟาของเกมหาสายลับ**: [`board-set.ts`](../apps/web/src/art/board-set.ts) และ [`spy-set.ts`](../apps/web/src/art/spy-set.ts) วาดกระดานหรือการ์ดลงบนเฟอร์นิเจอร์ของ LimeZu
- **ออฟฟิศ 3D**: อาคารและพื้นผิวสร้างด้วยโค้ด ส่วน [`office-picture.ts`](../apps/web/src/world/office-picture.ts) อ่านสี เส้นรอบรูป และด้านหน้าของเฟอร์นิเจอร์ รวมถึงภาพแขวน กระดาน และพรม จากภาพของแผนที่ในเบราว์เซอร์

ไฟล์ catalog ที่ไม่ใช่ภาพ เช่น `decor.json`, `rooms.json` และ `chars.json` ใน `apps/web/src/art/` กับรายการใน `apps/web/src/art/pack/` อยู่ใน repository นี้ตามปกติ

## Repository `tangwong-art`

`biggo-analytics/tangwong-art` เป็น repository ส่วนตัว มีสี่ส่วน

- `app/` เก็บภาพที่ build ใช้ โดยวางพาธเดียวกับ repository นี้ เช่น `app/apps/web/public/decor/limezu-16.png` จะถูกคัดลอกไปที่ `apps/web/public/decor/limezu-16.png` ส่วนนี้มีภาพที่เกมไม่ได้ใช้ด้วย ได้แก่ แผ่นภาพรวมของ catalog เฟอร์นิเจอร์ (`apps/web/cat/`) และภาพตัวอย่างของหน้า GitHub (`.github/social-preview.png`)
- `limezu/` เก็บแพ็กต้นฉบับของ LimeZu ที่ซื้อมา ได้แก่ "Modern Interiors" (สองฉบับ) "Modern Office" และชุด tile ฟรี ส่วนนี้ใหญ่ และ build ไม่ต้องใช้ แพ็กต้นฉบับของ "Modern Exteriors" และ "Modern Farm" ไม่ได้อยู่ในนี้
- `tools/` เก็บสคริปต์ Python ที่ตัดต้นไม้ รถ แผ่นภาพของแผงแต่งบ้าน และของในมือออกจากแพ็ก กับสคริปต์ที่วาดเฟอร์นิเจอร์อวกาศ สคริปต์ของแผ่นภาพเขียนรายการของชิ้นให้ด้วย ทั้งของ web client และของ server ของบ้าน
- `pixel/` เก็บตารางพิกเซลที่ใช้สร้างบางชิ้น เช่น ตัวหมากรุกสากล

สมาชิกของทีมที่ต้อง build web client ต้องได้รับสิทธิ์อ่าน `tangwong-art` ก่อน

## `art.lock`: การตรึงเวอร์ชันของภาพ

[`art.lock`](../art.lock) เก็บ commit แบบเต็ม 40 ตัวอักษรของ `tangwong-art` ที่ commit ปัจจุบันของ repository นี้ใช้ build บรรทัดที่ขึ้นต้นด้วย `#` เป็นคำอธิบาย

ผลที่ได้คือ commit หนึ่งของ `tangwong` จะได้ภาพชุดเดิมเสมอ ทั้งในเครื่องของนักพัฒนาและใน CI การเปลี่ยนภาพจึงต้องผ่าน pull request ที่แก้ `art.lock` เช่นเดียวกับการเปลี่ยนโค้ด

## `pnpm art`

| คำสั่ง                      | ผลลัพธ์                                                                                                                  |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `pnpm art`                | คัดลอกไฟล์ภาพใน `app/` ของ `tangwong-art` ณ commit ใน `art.lock` มาวางที่พาธเดียวกันใน repository นี้                          |
| `pnpm art --check`        | ตรวจว่าภาพครบทุกไฟล์และ `art.manifest` ระบุทุกภาพพร้อมขนาด โดยไม่คัดลอก ถ้าไม่ผ่านจะแสดงรายชื่อไฟล์ที่ขาดและจบด้วย exit code 1          |
| `pnpm art --release`      | ตรวจแบบออฟไลน์ว่าต้นฉบับใน Git ตรงกับ `art.lock` โฟลเดอร์ `app/` สะอาด เนื้อหาไฟล์ภาพที่ติดตั้งตรงกัน และ manifest ถูกต้อง คำสั่งนี้ไม่แก้ไฟล์ |
| `pnpm art --update`       | ตั้ง `art.lock` เป็น commit ล่าสุดของ branch `main` ของ `tangwong-art` คัดลอกภาพ และเขียน `art.manifest` ใหม่                  |
| `pnpm art --manifest`     | เขียน `art.manifest` ใหม่จาก `tangwong-art` ณ commit ใน `art.lock` แล้วคัดลอกภาพ                                           |
| `pnpm art --placeholders` | ไม่ต้องมีสิทธิ์: วาดภาพตัวแทนให้ทุกไฟล์ที่ยังขาด ([ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ](#ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ))                                            |

รัน `pnpm art` หนึ่งครั้งหลัง clone และรันอีกครั้งทุกครั้งที่ `art.lock` เปลี่ยน เช่น หลัง `git pull`

### แหล่งของภาพ

- ถ้าตั้งตัวแปร `TANGWONG_ART_DIR` สคริปต์จะใช้ clone ของ `tangwong-art` ในโฟลเดอร์นั้นตามสภาพที่เป็นอยู่ โฟลเดอร์ต้องมี `app/` ถ้า commit ของโฟลเดอร์นั้นไม่ตรงกับ `art.lock` สคริปต์จะแสดงคำเตือน แต่ยังคัดลอกต่อ
- ถ้าไม่ตั้ง สคริปต์จะ fetch commit ใน `art.lock` แบบตื้น (shallow) และเฉพาะโฟลเดอร์ `app/` (sparse checkout) ไปไว้ที่ `.art-cache/tangwong-art` โฟลเดอร์นี้อยู่ใน `.gitignore`
- ตัวแปร `TANGWONG_ART_REPO` ใช้เปลี่ยน URL ของ remote ค่าเริ่มต้นคือ `https://github.com/biggo-analytics/tangwong-art.git`

สคริปต์ใช้สิทธิ์ที่ git มีอยู่แล้ว ในเครื่องของนักพัฒนาให้ login ด้วย `gh auth login` (และ `gh auth setup-git` ถ้า git ยังไม่ได้ใช้ credential ของ `gh`) ผู้ที่ใช้ SSH ตั้งค่าได้ดังนี้

```bash
TANGWONG_ART_REPO=git@github.com:biggo-analytics/tangwong-art.git pnpm art
```

### สิ่งที่สคริปต์ทำและไม่ทำ

- คัดลอกเฉพาะไฟล์ภาพ (`.png`, `.webp`, `.jpg`, `.jpeg`, `.gif`, `.ico`) ที่อยู่ภายใน repository นี้ ไฟล์อื่นใน `tangwong-art` เช่น สคริปต์หรือ `package.json` จะถูกข้าม ผู้ที่มีสิทธิ์เขียน `tangwong-art` จึงแก้โค้ดที่ CI build และ deploy ไม่ได้
- ไม่เขียนทับไฟล์ที่ git ของ repository นี้ติดตามอยู่ (tracked) ถ้าเนื้อหาต่างกัน
- ไม่ลบไฟล์ภาพเก่าที่ไม่มีใน `tangwong-art` แล้ว ให้ลบเอง เครื่องที่ตั้งก่อนวันที่ 2026-12-31 ยังมีโฟลเดอร์ `apps/web/public/chars/farm/` ซึ่งเป็นชีตชาวไร่ที่เกมไม่เคยโหลด ลบได้ทั้งโฟลเดอร์
- ถ้าไม่มีสิทธิ์อ่าน `tangwong-art` คำสั่งจะหยุดพร้อมข้อความ `art: fetch failed. You need read access to biggo-analytics/tangwong-art` และ exit code 1 คำสั่ง `--check` ก็ต้องใช้สิทธิ์นี้เช่นกัน เพราะต้องอ่านรายชื่อไฟล์จาก `tangwong-art` มีเพียง `--placeholders` ที่ไม่ต้องใช้สิทธิ์
- `--check` ยังไม่ผ่านเมื่อ [`art.manifest`](../art.manifest) ไม่ได้ระบุภาพของ `tangwong-art` ครบทุกไฟล์พร้อมขนาดที่ตรงกัน

## ภาพใน CI

ทุก job ที่ build web client เรียก action [`.github/actions/art`](../.github/actions/art/action.yml) หลัง checkout ได้แก่ `check`, `e2e shard`, `deploy` และ `staging` (เปิดใช้เมื่อต้องการ) ใน [`ci.yml`](../.github/workflows/ci.yml) และ `preview` ใน [`preview.yml`](../.github/workflows/preview.yml) action นี้ทำงานดังนี้

1. ถ้าไม่ได้รับ secret `ART_DEPLOY_KEY` จะหยุดทันทีพร้อม error `No ART_DEPLOY_KEY` ยกเว้นใน job `check` และ `e2e` ของ pull request จาก fork ซึ่งจะวาดภาพตัวแทนแทน (`pnpm art --placeholders`) แล้วจบขั้นนี้
2. อ่าน commit จาก `art.lock`
3. checkout `biggo-analytics/tangwong-art` ณ commit นั้น เฉพาะ `app/` ไปที่ `.art-cache/tangwong-art` โดยไม่เก็บ credential ไว้
4. รัน `node scripts/art.mjs` และ `node scripts/art.mjs --check` โดยตั้ง `TANGWONG_ART_DIR` ชี้ไปที่โฟลเดอร์นั้น

`ART_DEPLOY_KEY` คือกุญแจส่วนตัวของ deploy key แบบอ่านอย่างเดียวของ `tangwong-art` ต้องตั้งไว้สองที่ ได้แก่ Actions secret และ Dependabot secret ชื่อเดียวกัน เพราะ pull request ของ Dependabot อ่านได้เฉพาะ Dependabot secret

pull request จาก fork ไม่ได้รับ secret job `check` และ `e2e` จึง build และ test ด้วยภาพตัวแทน ([ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ](#ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ)) ส่วนหน้าตาของการเปลี่ยนแปลงกับภาพจริง maintainer ตรวจในเครื่องของตนเอง

## มาตรการป้องกันไม่ให้ภาพเผยแพร่ออกไป

ภาพต้องไม่หลุดออกจาก repository ส่วนตัวผ่าน commit หรือ artifact ของ CI และเว็บต้องไม่เสิร์ฟชีตตามที่ซื้อมาซึ่งเกมไม่ได้ใช้ ได้แก่ชีตของหน้าออกแบบและชีตชาวไร่ จึงมีมาตรการสี่ชั้นและการตรวจหลัง deploy อีกหนึ่งชั้น

| #   | มาตรการ                                                                                                                                                                                                                                                          | ป้องกันอะไร                             | ไฟล์                                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | `.gitignore` ละเว้นไฟล์ภาพทุกชนิด (`png`, `webp`, `jpg`, `jpeg`, `gif`, `ico`, `avif`, `bmp`) ทุกโฟลเดอร์และทุกรูปแบบตัวพิมพ์                                                                                                                                               | การ commit ภาพโดยไม่ตั้งใจ               | [`.gitignore`](../.gitignore)                                                                                                         |
| 2   | ขั้น "No images are committed" ใน job `check` และใน `e2e shard` ทุกตัวล้มเมื่อพบไฟล์ภาพที่ git ติดตาม (รวม `tif` และ `tiff`) ยกเว้นไฟล์ที่ระบุใน allowlist ขั้นนี้รันก่อนดึงภาพ                                                                                                         | การเพิ่มภาพด้วย `git add -f`             | [`.github/actions/preflight`](../.github/actions/preflight/action.yml), [`.github/allowed-images.txt`](../.github/allowed-images.txt) |
| 3   | [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs) ลบภาพออกจาก trace ของ Playwright ก่อน CI อัปโหลดเป็น artifact ถ้าลบไม่สำเร็จหรือยังเหลือภาพ CI จะลบ `test-results` และไม่อัปโหลดไฟล์ใด                                                                             | การแจกภาพผ่าน artifact ที่ใครก็ดาวน์โหลดได้ | [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs), [`ci.yml`](../.github/workflows/ci.yml)                                    |
| 4   | `vite build` ลบโฟลเดอร์ `_pilot/` และ `chars/farm/` ออกจากผลลัพธ์ และ [`apps/web/public/.assetsignore`](../apps/web/public/.assetsignore) สั่ง Wrangler ไม่ให้อัปโหลดทั้งสองโฟลเดอร์อีกชั้นหนึ่ง [`apps/web/scripts/pwa.test.mjs`](../apps/web/scripts/pwa.test.mjs) ตรวจทั้งสองข้อ | การเสิร์ฟชีตที่เกมไม่ได้ใช้บนเว็บ              | [`apps/web/vite.config.ts`](../apps/web/vite.config.ts)                                                                               |
| 5   | [`scripts/smoke.mjs`](../scripts/smoke.mjs) ตรวจหลังทุก deploy และทุก preview ว่า `/_pilot/premade-01.png` และ `/chars/farm/body/Body_2.png` ไม่ถูกเสิร์ฟเป็นภาพ                                                                                                          | การตรวจซ้ำบนเว็บจริง                     | [`scripts/smoke.mjs`](../scripts/smoke.mjs)                                                                                           |

รายละเอียดเพิ่มเติมของมาตรการที่ 3: trace ของ Playwright เก็บทุกไฟล์ที่หน้าเว็บโหลด รวมถึงภาพของ LimeZu สคริปต์จะลบไฟล์ภาพทุกไฟล์ในไฟล์ `.zip` ของ trace ยกเว้นเฟรม screencast (`screencast/...`) ซึ่งเป็นภาพหน้าจอขณะทดสอบ ข้อมูลอื่นยังอยู่ครบ ได้แก่ action, console, รายการ network และ source

**ข้อกำหนดสำหรับ workflow ใหม่:** workflow ใดที่อัปโหลดไฟล์จากการ build หรือการทดสอบ ต้องตัดภาพออกด้วยวิธีเดียวกันก่อนอัปโหลด

**ข้อกำหนดสำหรับภาพที่สร้างเพื่อ repository นี้** (เช่น ภาพหน้าจอประกอบเอกสาร): ต้องใช้ `git add -f` อย่างตั้งใจ และเพิ่มพาธลงใน `.github/allowed-images.txt` ใน pull request เดียวกัน ห้ามใส่ภาพของ LimeZu หรือภาพใดจาก `tangwong-art` ลงใน allowlist

## การเปลี่ยนหรือเพิ่มภาพ

1. วางไฟล์ภาพใหม่ที่ `app/<พาธเดียวกับใน repository นี้>` ใน `tangwong-art` แล้ว commit และ push เข้า branch `main` ของ `tangwong-art`
2. ใน repository นี้ รัน `pnpm art --update` คำสั่งนี้ตั้ง `art.lock` เป็น commit ล่าสุดของ `main` ใน `tangwong-art` คัดลอกภาพมาให้ และเขียน `art.manifest` ใหม่
3. commit `art.lock` และ `art.manifest` พร้อมรายการทุกไฟล์ที่คู่กับภาพนั้นใน pull request เดียวกัน (ดูตารางด้านล่าง)
4. ถ้าภาพมาจากแหล่งใหม่ ให้บันทึกที่มาและสัญญาอนุญาตใน [`ASSET_LICENSES.md`](ASSET_LICENSES.md)

| ภาพ                                                 | รายการที่ต้องเปลี่ยนพร้อมกัน                                                                                   |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `public/decor/`                                     | `apps/web/src/art/decor.json` และขนาดสำหรับ server ของบ้านใน `packages/protocol/src/item-sizes.ts`        |
| `src/art/trees/`, `src/art/cars/`, `src/art/space/` | `trees.json`, `cars.json` หรือ `space.json` ใน `apps/web/src/art/` และ `item-sizes.ts` เช่นเดียวกับแถวบน    |
| `src/art/pack/<กลุ่ม>.png`                            | `apps/web/src/art/pack/<กลุ่ม>.json` และขนาดสำหรับ server ของบ้านใน `packages/protocol/src/pack/<กลุ่ม>.json` |
| `public/rooms/limezu-rooms-16.png`                  | `apps/web/src/art/rooms.json`                                                                           |
| `public/chars/`                                     | `apps/web/src/art/chars.json`                                                                           |

**ส่งภาพและรายการไปพร้อมกัน** ภาพมากับ `art.lock` ส่วนรายการมากับโค้ด ถ้าเปลี่ยนเพียงอย่างเดียว ชิ้นที่วาดจะเป็นบางส่วนของชิ้นข้าง ๆ บนแผ่นภาพ เรื่องนี้เคยเกิดกับชิ้นของฟาร์ม 104 ชิ้น และแก้แล้วเมื่อ 2026-12-30 ขณะนี้มี test สองไฟล์ที่ตรวจเรื่องนี้

- [`apps/web/test/pack-items.test.ts`](../apps/web/test/pack-items.test.ts) เทียบรายการของแผ่นภาพแต่ละแผ่นใน `src/art/pack/` กับขนาดของภาพใน `art.manifest` และกับขนาดที่ server ของบ้านใช้ test นี้อ่านขนาด ไม่ได้อ่านพิกเซล แผ่นภาพที่เปลี่ยนแต่ขนาดเท่าเดิมจึงยังผ่าน ให้เปิดดูชิ้นในเกมด้วย
- [`apps/web/test/item-sizes.test.ts`](../apps/web/test/item-sizes.test.ts) ไม่ผ่านเมื่อชิ้นใน catalog กับ `item-sizes.ts` ไม่ตรงกัน และบอกว่าต่างกันที่ใด

**อย่าทำให้ข้อมูลที่บันทึกไว้แล้วใช้ไม่ได้** บ้านบันทึก id ของเฟอร์นิเจอร์แต่ละชิ้น และบันทึกพื้นกับผนังเป็นลำดับในรายการ ส่วนชุดแต่งตัวของแต่ละคนบันทึกชิ้นส่วนตัวละครเป็นลำดับในรายการ ห้ามเปลี่ยน id หรือนำ id เดิมไปใช้กับชิ้นอื่น และให้เพิ่มพื้น ผนัง และชิ้นส่วนตัวละครใหม่ต่อท้ายรายการเท่านั้น

### สร้าง atlas ใหม่จากแพ็กต้นฉบับ

สคริปต์ใน [`apps/web/scripts/`](../apps/web/scripts/) อ่านแพ็กต้นฉบับของ LimeZu จากโฟลเดอร์ที่ระบุด้วยตัวแปรต่อไปนี้ แล้วเขียนภาพลงในพาธที่ `.gitignore` ละเว้นไว้ ค่าเริ่มต้นเป็นโฟลเดอร์ในเครื่องของผู้ดูแล จึงควรตั้งตัวแปรเองทุกครั้ง

| ตัวแปร                  | แพ็ก                                             | สคริปต์ที่อ่าน                                                            |
| ---------------------- | ----------------------------------------------- | -------------------------------------------------------------------- |
| `LIMEZU_DIR`           | "Modern Interiors"                              | `decor.mjs`, `rooms.mjs`, `chars.mjs`, `house.mjs`, `thai-props.mjs` |
| `OFFICE_DIR`           | "Modern Office"                                 | `decor.mjs`, `house.mjs`                                             |
| `LIMEZU_EXTERIORS_DIR` | "Modern Exteriors"                              | `rooms.mjs`, `grass.mjs`                                             |
| `LIMEZU_EXT_DIR`       | "Modern Exteriors" เช่นกัน สำหรับชิ้นส่วนตัวละครเพิ่มเติม | `chars.mjs`                                                          |
| `LIMEZU_FARM_DIR`      | "Modern Farm"                                   | `grass.mjs`                                                          |

| สคริปต์            | ผลลัพธ์                                                       |
| ---------------- | ----------------------------------------------------------- |
| `decor.mjs`      | `public/decor/limezu-16.png` และ `src/art/decor.json`       |
| `rooms.mjs`      | `public/rooms/limezu-rooms-16.png` และ `src/art/rooms.json` |
| `grass.mjs`      | สนามหญ้า `public/rooms/limezu-grass-16.png`                  |
| `chars.mjs`      | `public/chars/` และ `src/art/chars.json`                    |
| `house.mjs`      | ชิ้นส่วนของบ้านใน `src/art/house/`                              |
| `thai-props.mjs` | ข้อเสนอของใช้ไทยใน `src/art/house/proposal/`                  |

ตัวอย่าง (รันใน `apps/web`):

```bash
LIMEZU_DIR=/path/to/moderninteriors-win node scripts/decor.mjs
```

เมื่อได้ภาพใหม่แล้ว ให้นำไปวางใน `tangwong-art` ตามขั้นตอนข้างต้น ห้าม commit ภาพเข้ามาใน repository นี้

แผ่นภาพใน `src/art/pack/` ต้นไม้ รถ และเฟอร์นิเจอร์อวกาศมีสคริปต์อยู่ใน `tools/` ของ `tangwong-art` ส่วนไอคอนของแอปและภาพของหน้าแรกไม่ต้องสร้างเอง เพราะ build วาดให้

## ผู้ที่ไม่มีสิทธิ์เข้าถึงภาพ

ผู้ที่ไม่มีสิทธิ์อ่าน `tangwong-art` ได้แก่ contributor ภายนอกและผู้ที่ต้องการติดตั้งตั้งวงเอง (self-host) วาดภาพตัวแทน (placeholder) ใช้แทนได้

```bash
pnpm art --placeholders
```

[`art.manifest`](../art.manifest) ระบุภาพทุกไฟล์ที่ `tangwong-art` มี ณ commit ใน `art.lock` พร้อมความกว้างและความสูง (มีแต่พาธและขนาด ไม่มีภาพ) คำสั่ง `pnpm art --placeholders` เขียนภาพตารางหมากรุกสีเทาโปร่งแสงขนาดตรงกันลงทุกพาธที่ยังไม่มีไฟล์ web client จึง build ได้ test ของ web รันได้ และเปิดเกมได้ แต่หน้าตาจะไม่ถูกต้อง เพราะตัวละคร ห้อง และเฟอร์นิเจอร์ทุกชิ้นกลายเป็นสี่เหลี่ยมสีเทา คำสั่งนี้ไม่เขียนทับไฟล์ที่มีอยู่แล้ว และ `pnpm art` จะแทนที่ภาพตัวแทนด้วยภาพจริงเมื่อได้รับสิทธิ์ ภาพตัวแทนสร้างขึ้นในเครื่อง จึงไม่มีการ commit หรือเผยแพร่ภาพใด

| งาน                                                       | ไม่มีภาพ | ใช้ภาพตัวแทน | หมายเหตุ                                                 |
| --------------------------------------------------------- | ------ | ---------- | ------------------------------------------------------- |
| อ่านโค้ด เปิด issue และส่ง pull request                       | ได้     | ได้         |                                                         |
| `pnpm install` และ `pnpm lint`                            | ได้     | ได้         |                                                         |
| `pnpm typecheck`                                          | ได้     | ได้         | type ของไฟล์ภาพมาจาก `vite/client` ไม่ต้องมีไฟล์จริง          |
| test ของแพ็กเกจใน `packages/` และ test ของ Worker          | ได้     | ได้         | Worker ใช้หน้าเว็บทดสอบใน `apps/worker/test/assets`        |
| รัน Worker อย่างเดียว (`pnpm --filter @tangwong/worker dev`) | ได้     | ได้         | ได้ API ที่ port 8787 แต่ไม่มีหน้าเว็บ                          |
| test ของ web (`pnpm --filter @tangwong/web test`)         | ไม่ได้   | ได้         | unit test import โมดูลที่ import ไฟล์ภาพ แล้วจึง `vite build` |
| `pnpm dev`, `pnpm start` และ `pnpm e2e`                   | ไม่ได้   | ได้         | ต้อง build web หรือวาดไอคอนจาก atlas ตอนเริ่ม               |
| ดูว่าการเปลี่ยนแปลงแสดงผลอย่างไร                               | ไม่ได้   | ไม่ได้       | ต้องใช้ภาพจริงเท่านั้น                                        |
| `pnpm run deploy`                                         | ไม่ได้   | ไม่ได้       | การตรวจไฟล์ก่อนเผยแพร่จะปฏิเสธภาพจำลอง                      |

**CI ของ pull request จาก fork:** fork ไม่ได้รับ secret จึงดึงภาพไม่ได้ job `check` และ `e2e` จึงวาดภาพตัวแทนแทน (input `placeholders` ของ [`.github/actions/art`](../.github/actions/art/action.yml) ซึ่งตั้งเฉพาะ pull request จาก fork) และแจ้งเป็น warning ส่วน run อื่นทั้งหมด รวมถึง merge queue, `main` และ deploy ยังล้มเมื่อไม่มี key ภาพตัวแทนจึงไม่มีทางขึ้น production fork ไม่มี preview maintainer จึงตรวจหน้าตาของการเปลี่ยนแปลงกับภาพจริงก่อน merge

**การดูแล manifest:** `pnpm art --update` เขียน `art.manifest` ใหม่พร้อมกับ `art.lock` และ `pnpm art --manifest` เขียนใหม่ ณ commit ที่ระบุอยู่ คำสั่ง `pnpm art --check` ที่ CI รันหลังคัดลอกภาพจะไม่ผ่านเมื่อ manifest ไม่ตรงกับ `tangwong-art`

**การติดตั้งเอง (self-host):** ผู้ที่ต้องการ deploy ตั้งวงของตนเองต้องมีภาพของตนเองตามพาธและขนาดใน `art.manifest` หรือซื้อสัญญาอนุญาตของแพ็ก LimeZu เองแล้วสร้าง atlas ด้วยสคริปต์ข้างต้น ภาพที่ไม่ใช่ของ LimeZu เช่น ตัวหมากรุกสากลและเฟอร์นิเจอร์อวกาศ ต้องหาภาพแทนเอง และบางไฟล์ไม่มีสคริปต์สร้างใน repository นี้ ขั้นตอน deploy อยู่ใน [`DEPLOY.md`](DEPLOY.md)
