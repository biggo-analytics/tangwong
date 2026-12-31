# ADR 0029: Google Analytics 4 ผ่าน gtag.js

- สถานะ: ยอมรับ · 2026-12-17 · ปรับ 2026-12-31
- บริบท
  - เจ้าของบริการต้องการรายงานการใช้งานใน Google Analytics นอกเหนือจากหน้าติดตามระบบ (ADR 0027, ADR 0028) และเลือกติดตั้งแบบ gtag.js มาตรฐาน แทนการส่งผ่าน Worker ด้วย Measurement Protocol
  - หน้าเว็บใช้ CSP `script-src 'self'` ห้ามสคริปต์ inline และเป็นโค้ดสาธารณะที่ใครก็นำไปเปิดบริการเองได้
- การตัดสินใจ
  - Measurement ID อยู่ใน secret ตัวเลือก `GA_MEASUREMENT_ID` ของ Worker ไม่อยู่ในโค้ด เว็บอื่นที่ใช้โค้ดนี้จึงไม่ส่งข้อมูลไปที่ property ของเรา `GET` และ `POST /api/me` เพิ่มฟิลด์ตัวเลือก `analytics: { id, user? }` เมื่อตั้งค่าแล้ว จึงไม่มีคำขอเพิ่มตอนเปิดแอป หน้า `/admin` ไม่เรียก `/api/me` จึงไม่โหลด GA
  - `user` คือ HMAC ของรหัสผู้ใช้ด้วยกุญแจที่ได้จาก `SESSION_SECRET` ยาว 22 ตัวอักษร คนเดียวกันได้ค่าเดิมทุกอุปกรณ์ แต่ย้อนกลับเป็นรหัสหรือชื่อไม่ได้ ไม่ส่งชื่อ อีเมล รหัสบ้าน หรือลิงก์ชวนให้ Google
  - เว็บสร้าง `dataLayer` และ `gtag()` ในไฟล์ของเราเอง (`lib/analytics.ts`) แล้วโหลด `https://www.googletagmanager.com/gtag/js` เมื่อหน้าว่าง ตั้ง `send_page_view: false`, `allow_google_signals: false`, `allow_ad_personalization_signals: false`, `cookie_domain: 'none'` ทุก hit ใช้ที่อยู่หน้าที่ล้างแล้ว (`/`, `/h/:house`, `/privacy`) ชื่อหน้าแบบทั่วไป และ referrer เฉพาะ origin ของเว็บอื่น
  - event: `page_view` ต่อหน้าจอ, `house_enter`, `game_open` (prefix ของโต๊ะ), `media_on` (mic, camera, screen) และ `feature_use` จากชนิดข้อความที่ส่งในบ้าน ไม่เกินหนึ่งครั้งต่อชื่อและรายละเอียดต่อนาทีต่อแท็บ
  - CSP เพิ่มเฉพาะโฮสต์ที่ Google ระบุสำหรับ GA4 แบบไม่มีฟีเจอร์โฆษณา: `script-src https://www.googletagmanager.com`, `img-src https://www.googletagmanager.com https://*.google-analytics.com`, `connect-src https://www.googletagmanager.com https://*.google-analytics.com https://*.google.com` ไม่เพิ่ม doubleclick, googlesyndication หรือ `frame-src`
- ผลที่ตามมา
  - สคริปต์ของบุคคลที่สามทำงานในหน้าเดียวกับแอป เมื่อตั้งค่าแล้ว คุกกี้เซสชันเป็น HttpOnly จึงอ่านไม่ได้ แต่สคริปต์เห็นหน้าเว็บ ถ้าไม่ตั้ง Measurement ID จะไม่มีการโหลดสคริปต์ แต่ CSP ยังอนุญาตโฮสต์เหล่านี้
  - GA ใช้คุกกี้ `_ga` และ `_ga_*` (2 ปี) และ Google คำนวณตำแหน่งโดยประมาณจาก IP address หน้า `/privacy` SECURITY.md และการลบข้อมูล (ลบคุกกี้ GA ในเบราว์เซอร์) อัปเดตแล้ว ข้อมูลที่ส่งไปแล้วต้องลบใน Google Analytics โดยผู้ดูแลตามคำขอ ผู้ใช้ไม่ได้รับข้อความขอความยินยอมแยก ตามที่เจ้าของบริการเลือก
  - Enhanced measurement ของ GA อาจส่ง page_view เองเมื่อประวัติเบราว์เซอร์เปลี่ยน ให้ปิด "Page changes based on browser history events" และ "Site search" ตามคู่มือผู้ดูแล
  - ไม่เพิ่มคลาส Durable Object, binding หรือข้อความในโปรโตคอลบ้าน

## ปรับ 2026-12-31

- ตั้งแต่ 2026-12-19 หน้า `/updates` และ `/pricing` มีที่อยู่และชื่อของตัวเองในรายงานด้วย (`pageOf` ใน `apps/web/src/lib/analytics.ts`) event และโฮสต์ของ GA ใน CSP ยังเป็นไปตามที่ตัดสินใจไว้ ยกเว้น `script-src` ซึ่งแคบลงเหลือ `https://www.googletagmanager.com/gtag/` เพราะโฮสต์เดียวกันส่ง container ที่ใครก็สร้างได้ด้วย (`apps/web/public/_headers`)
