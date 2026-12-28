# สัญญาอนุญาตของ asset

> ภาษาไทย · English summary: [`NOTICE.md`](../NOTICE.md) and [`art.en.md`](art.en.md)

เอกสารนี้บันทึกที่มาและสัญญาอนุญาต (licence) ของภาพ เสียง ข้อความ และฟอนต์ทุกชิ้นที่ตั้งวงใช้ วิธีที่ระบบนำภาพเข้ามาและมาตรการป้องกันไม่ให้ภาพเผยแพร่ออกไปอธิบายไว้ใน [`art.md`](art.md)

## สรุป

- MIT License ของโครงการ ([`LICENSE`](../LICENSE)) ครอบคลุมโค้ดใน repository นี้ และภาพ เสียง และข้อความที่โค้ดของโครงการวาดหรือสังเคราะห์เอง
- ภาพส่วนใหญ่ในเกมมาจากชุดภาพของ LimeZu ที่โครงการซื้อมา ภาพเหล่านี้ไม่อยู่ภายใต้ MIT License
- ภาพที่ใช้ build เกมบนเว็บและไอคอน PWA เก็บใน repository ส่วนตัว `biggo-analytics/tangwong-art` และ `pnpm art` คัดลอกเข้ามาตอนตั้งเครื่องและใน CI
- ไอคอนบ้านกับกล่องข้อความบน Mac และ iPhone วาดขึ้นใหม่สำหรับโครงการ ภายใต้ MIT License โดยไม่ใช้ภาพ LimeZu เก็บใน [AppIcon.appiconset](../apps/apple/TangWong/Assets.xcassets/AppIcon.appiconset) และอนุญาตเฉพาะพาธที่ระบุใน [รายการยกเว้น](../.github/allowed-images.txt)
- repository นี้เปิดเป็นสาธารณะหลังเขียนประวัติ git ใหม่ให้ไม่มีภาพ ประวัติเดิมเก็บไว้ในคลังส่วนตัว
- ผู้ที่ไม่มีสิทธิ์อ่าน `tangwong-art` ไม่ได้รับภาพของ LimeZu

## เงื่อนไขของ LimeZu

ชุดภาพของ [LimeZu](https://limezu.itch.io) ("Modern Interiors" และ "Modern Office") ซื้อมาภายใต้เงื่อนไขต่อไปนี้

- ใช้และแก้ไขในเกมได้
- ห้ามขายหรือแจกจ่ายไฟล์ต่อ
- ต้องให้เครดิต LimeZu

เกมแสดงเครดิตในสามตำแหน่ง ได้แก่ หน้าแต่งตัวละคร ([`Profile.tsx`](../apps/web/src/ui/Profile.tsx)) แผงแต่งบ้าน (`DECOR_CREDIT` ใน [`decor.ts`](../apps/web/src/art/decor.ts)) และแผงสร้างห้อง (`ROOMS_CREDIT` ใน [`layout.ts`](../apps/web/src/world/layout.ts))

ฉากบ้านและภาพประกอบฟีเจอร์ในหน้าแรกสร้างตอน build ด้วย [welcome-art.mjs](../apps/web/scripts/welcome-art.mjs) และ [welcome-features.mjs](../apps/web/scripts/welcome-features.mjs) โดยวาดฉากด้วยโค้ดและประกอบตัวละครกับของตกแต่งจากชุดภาพที่ระบุไว้ด้านล่าง ภาพที่ประกอบแล้วมีส่วนของ LimeZu จึงใช้เงื่อนไขเดียวกับไอคอน PWA

## ส่วนที่เป็นของโครงการ (MIT License)

| Asset                                                                          | ที่มา                                                                           | ไฟล์                                                                                                    |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| ไพ่                                                                             | วาดด้วยโค้ด                                                                     | [`apps/web/src/art/cards.js`](../apps/web/src/art/cards.js)                                            |
| ชิป                                                                             | วาดด้วยโค้ด                                                                     | [`apps/web/src/art/chips.js`](../apps/web/src/art/chips.js)                                            |
| ไอคอนของหน้าจอ สนามหญ้า และส่วนของแผนที่ที่ยังวาดด้วยโค้ด                                | วาดด้วยโค้ด                                                                     | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js)                                                |
| กระดานและหมากของโต๊ะโอเอ็กซ์และหมากฮอส                                            | วาดด้วยโค้ด                                                                     | [`apps/web/src/games/board/pixel.ts`](../apps/web/src/games/board/pixel.ts)                            |
| ชิ้นเด่นของการ์ดเกมหาสายลับที่ LimeZu ไม่มี (เช่น รถไฟ เครื่องบิน ชุดเจ้าสาว) และไอคอนของการ์ด | วาดด้วยโค้ด ภาพส่งออกของชิ้นเหล่านี้ (`src/art/spy-drawn/*.png`) เก็บใน `tangwong-art` | [`spy-drawn.ts`](../apps/web/src/art/spy-drawn.ts), [`spy-icons.ts`](../apps/web/src/art/spy-icons.ts) |
| เสียงเอฟเฟกต์ (และเสียงวิทยุ 8 บิตเดิม ซึ่งยังอยู่ในโค้ดแต่หน้าจอไม่ได้ใช้แล้ว)                   | สังเคราะห์ด้วย Web Audio ในโค้ด                                                   | [`apps/web/src/art/art.js`](../apps/web/src/art/art.js)                                                |
| คำศัพท์ของเกมวาดทายคำ                                                            | เขียนขึ้นเองสำหรับโครงการ                                                         | [`packages/games/src/drawguess/words.ts`](../packages/games/src/drawguess/words.ts)                    |
| เสาไม้ของบ้าน (`src/art/house/pillar.png`)                                       | วาดด้วยสคริปต์                                                                   | [`apps/web/scripts/house.mjs`](../apps/web/scripts/house.mjs)                                          |
| ของใช้ไทยที่วาดเอง (ส่วนที่ไม่มีพิกเซลของ LimeZu)                                       | วาดด้วยสคริปต์ โดยใช้ชุดสีที่เก็บจากชิ้นของ LimeZu แต่ไม่ได้คัดลอกพิกเซล                      | [`apps/web/scripts/thai-props.mjs`](../apps/web/scripts/thai-props.mjs)                                |
| ภาพของชิ้นที่แผนที่รุ่นแรกเคยวาดด้วยโค้ด (`src/art/house/legacy-*.png`)                  | ผลงานของโครงการ                                                               | เก็บใน `tangwong-art`                                                                                   |

ไฟล์ภาพสำหรับเกมบนเว็บที่เป็นของโครงการเก็บใน `tangwong-art` ร่วมกับภาพอื่น แต่ยังเป็นผลงานของโครงการภายใต้ MIT License

## ส่วนที่มาจาก LimeZu (สัญญาอนุญาตของ LimeZu)

| Asset                                                                              | พาธในโฟลเดอร์ทำงาน                                                                    | ที่มา                                                                                                                                                                                                                                                | สร้างด้วย                                                |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| atlas ของเฟอร์นิเจอร์และของแต่งบ้าน                                                     | `apps/web/public/decor/limezu-16.png` (catalog: `apps/web/src/art/decor.json`)       | "Modern Interiors" ฉบับเต็ม โฟลเดอร์ `1_Interiors/16x16/Theme_Sorter_Singles/` และชีต `Theme_Sorter` ตามธีมที่ระบุใน `decor-catalog.mjs` และ `scripts/decor/*.txt` รวมถึง "Modern Office" (`4_Modern_Office_singles/16x16/`) คัดเฉพาะชิ้นที่ตั้งเดี่ยวได้และไม่ถูกตัดขาด | [`decor.mjs`](../apps/web/scripts/decor.mjs)           |
| atlas ของพื้นและผนัง (โหมดสร้างห้อง)                                                    | `apps/web/public/rooms/limezu-rooms-16.png` (catalog: `apps/web/src/art/rooms.json`) | "Modern Interiors" ชีต Room Builder (`Room_Builder_Floors_16x16.png`, `Room_Builder_Walls_16x16.png`) เฉพาะสไตล์ที่ระบุใน [`rooms-catalog.mjs`](../apps/web/scripts/rooms-catalog.mjs)                                                                  | [`rooms.mjs`](../apps/web/scripts/rooms.mjs)           |
| ชิ้นส่วนตัวละคร                                                                        | `apps/web/public/chars/` (catalog: `apps/web/src/art/chars.json`)                    | "Modern Interiors" Character Generator เฉพาะแถวที่เกมใช้                                                                                                                                                                                              | [`chars.mjs`](../apps/web/scripts/chars.mjs)           |
| ประตูอัตโนมัติ                                                                         | `apps/web/public/doors/animated_door_condominium_2.png`                              | "Modern Interiors" ชีตประตูเคลื่อนไหว ใช้ตามที่ชีตเป็นโดยไม่แก้พิกเซล ตำแหน่งเฟรมอยู่ใน [`door-art.ts`](../apps/web/src/world/door-art.ts)                                                                                                                        | ไม่มี                                                    |
| ชิ้นส่วนของบ้าน (ยกเว้น `pillar.png`, ของใช้ไทยที่วาดเอง และ `legacy-*.png`)               | `apps/web/src/art/house/`                                                            | ชิ้นเดี่ยวของ "Modern Interiors" และ "Modern Office" ตามรายการใน `house.mjs` และเก้าอี้นั่งพื้นของห้องกระซิบ (`whisper-chairs.png`) พื้นและผนังหลังบ้านใช้ atlas ของโหมดสร้างห้อง                                                                                       | [`house.mjs`](../apps/web/scripts/house.mjs)           |
| ต้นไม้                                                                               | `apps/web/src/art/trees/` (รายการ: `apps/web/src/art/trees.json`)                    | "Modern Farm" (ต้นไม้ 6_Trees และต้นไม้ผลไม้ 5_Fruit_Trees) และ "Modern Exteriors" (ต้นไม้ชิ้นเดี่ยว) ตัดเป็นภาพรายต้นและรวมแผ่นเดียว ใช้เป็นต้นไม้ในฉากและต้นไม้ที่ปลูกแล้วโตในโหมดแต่งบ้าน                                                                                   | ซื้อจาก LimeZu ใช้และดัดแปลงในเกมได้ ห้ามแจกจ่ายไฟล์ต่อ         |
| ของใช้ไทยที่ประกอบจากชิ้นจริงของ LimeZu                                                  | `apps/web/src/art/house/` และ `apps/web/src/art/house/proposal/`                     | ชิ้นเดี่ยวใน `Theme_Sorter_Singles` ที่ `thai-props.mjs` อ่านจาก `LIMEZU_DIR` ผ่านฟังก์ชัน `lz()` ไฟล์ที่ใช้ฟังก์ชันนี้มีพิกเซลของ LimeZu                                                                                                                                | [`thai-props.mjs`](../apps/web/scripts/thai-props.mjs) |
| ห้องประชุม                                                                           | `apps/web/src/art/rooms/meeting-*.png`                                               | "Modern Office" ประกอบเป็นภาพห้องและชิ้นเฟอร์นิเจอร์                                                                                                                                                                                                      | ไม่มีใน repository นี้                                     |
| ไอคอนของแอป (favicon 16/32/48, apple-touch-icon, icon-192, icon-512, maskable-512) | `/icons/*.png` (สร้างใหม่ทุกครั้งที่ build ไม่มีไฟล์ใน repository)                             | ฉากประตูห้องที่ประกอบจาก atlas ของ decor และ rooms ข้างต้น พร้อมป้ายชื่อที่วาดเอง แบบร่างอยู่ใน `apps/web/icon-pilot.html`                                                                                                                                        | [`icons.mjs`](../apps/web/scripts/icons.mjs)           |
| การ์ดเกมหาสายลับ                                                                     | ประกอบในเบราว์เซอร์ ไม่มีไฟล์ภาพของตนเอง                                                  | ฉากของสถานที่ประกอบจาก atlas ของ decor, rooms และ chars ร่วมกับชิ้นที่วาดด้วยโค้ด                                                                                                                                                                            | [`spy-scenes.ts`](../apps/web/src/art/spy-scenes.ts)   |
| ภาพของหน้าออกแบบ (`*-pilot.html`)                                                   | `apps/web/pilot-assets/`, `apps/web/public/_pilot/`, `apps/web/src/art/pilot/`       | มีชีตของ LimeZu ตามที่ซื้อมา ใช้เฉพาะ dev server และไม่อยู่ใน build                                                                                                                                                                                          | สคริปต์ `rooms-pilot*.mjs` และอื่น ๆ                       |

ไอคอนของแอปถูกเสิร์ฟเป็นไฟล์สาธารณะเพื่อให้ติดตั้งเว็บเป็นแอปได้ ยังไม่ได้ยืนยันกับผู้ขายว่าการเสิร์ฟไอคอนในลักษณะนี้นับเป็นการแจกจ่ายไฟล์หรือไม่ ควรสอบถามผู้ขายถ้ามีข้อสงสัย

## ส่วนที่มีเงื่อนไขอื่น

| Asset                              | พาธในโฟลเดอร์ทำงาน         | ที่มา                                                                                                                                                             | เงื่อนไข                                                                                                                |
| ---------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| ตัวหมากรุกสากล                       | `apps/web/src/art/chess/` | ภาพโดย Rangersimi (โพสต์ "Sets of chess pieces" ใน r/PixelArt ลายเซ็น DrSmev) แปลงจากไฟล์พิกเซลของเจ้าของโครงการ ผู้วาดอนุญาตให้ตั้งวงใช้ (เจ้าของโครงการยืนยันเมื่อ 2026-12-02) | ใช้โดยได้รับอนุญาตจากผู้วาด ไม่อยู่ภายใต้ MIT License เครดิตแสดงในกติกาของโต๊ะ ("ตัวหมาก: ภาพโดย Rangersimi / DrSmev (r/PixelArt)") |
| ฟอนต์ Anuphan, Kanit, Pixelify Sans | ไม่อยู่ใน repository         | Google Fonts โหลดจาก `fonts.googleapis.com` ตาม [`apps/web/index.html`](../apps/web/index.html)                                                                 | SIL Open Font License 1.1                                                                                             |

นอกจากรายการในเอกสารนี้ โครงการไม่ใช้ภาพ เสียง ข้อความ หรือโลโก้จากผลิตภัณฑ์อื่นหรือจากเกมที่มีเครื่องหมายการค้า

## ข้อกำหนด

- **ห้ามมีภาพของ LimeZu ใน repository นี้ ใน artifact ของ CI หรือในที่สาธารณะอื่น** เพราะไฟล์ของ LimeZu แจกจ่ายต่อไม่ได้ และ repository นี้เป็นสาธารณะ มาตรการป้องกันทั้งหมดอธิบายไว้ใน [`art.md`](art.md)
- workflow ใดที่อัปโหลดไฟล์จากการ build หรือการทดสอบ ต้องตัดภาพออกก่อนอัปโหลด แบบเดียวกับ [`scripts/strip-traces.mjs`](../scripts/strip-traces.mjs)
- แพ็กต้นฉบับของ LimeZu เก็บไว้นอก repository นี้ (ในโฟลเดอร์ `limezu/` ของ `tangwong-art`) สร้าง atlas ใหม่ด้วยสคริปต์ใน `apps/web/scripts/` โดยตั้ง `LIMEZU_DIR` (ดู [`art.md`](art.md))
- asset ใหม่ที่ไม่ใช่ผลงานของโครงการต้องเป็น CC0 หรือมีสิทธิ์ใช้ชัดเจน และต้องเพิ่มรายการในเอกสารนี้ใน pull request เดียวกับที่เริ่มใช้
