# TangWong (ตั้งวง)

[English](README.md) · ภาษาไทย · [ติดตั้งบน Mac และ iPhone หรือเปิดต้นแบบใน Xcode](apps/apple/README.md)

[![CI](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml/badge.svg)](https://github.com/biggo-analytics/tangwong/actions/workflows/ci.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/biggo-analytics/tangwong/badge)](https://scorecard.dev/viewer/?uri=github.com/biggo-analytics/tangwong)
[![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/biggo-analytics/tangwong)

**ตั้งวง (TangWong)** คือบ้านและออฟฟิศเสมือนแบบ pixel art สำหรับทีมงานหรือกลุ่มเพื่อน ผู้ใช้เดินไปมาในบ้านหลังเดียวกัน
คุยกับคนที่อยู่ใกล้ด้วยเสียงและวิดีโอ แชร์หน้าจอ แชท ประชุม และนั่งโต๊ะเล่นเกมไพ่และเกมกระดานแบบไทยกับเพื่อนหรือบอท

ระบบทำงานบน Cloudflare Workers และ Durable Objects ใช้งานได้ภายใน free tier ของ Cloudflare และติดตั้งเป็นแอปได้ (PWA)
เว็บของโปรเจกต์เองให้บริการที่ <https://tangwong.biggo-analytics.dev>

> **ชิปไม่มีมูลค่าเป็นเงิน** ไม่มีผู้ใดซื้อชิปด้วยเงินจริงหรือแลกชิปเป็นเงินได้ สมาชิกทุกคนได้รับชิปฟรีเป็นรายวัน
> แอปนี้ไม่มีเกมการพนัน ไม่มีการเติมเงิน และไม่มีขั้นตอนการชำระเงิน

ชื่อ _ตั้งวง_ หมายถึงการมานั่งล้อมวงกัน แบบที่เพื่อนนั่งล้อมเสื่อเพื่อกินข้าว พูดคุย และเล่นไพ่ด้วยกัน

> **เกี่ยวกับภาพ** ภาพของบ้าน ห้อง เฟอร์นิเจอร์ และตัวละคร เป็น pixel art ที่โปรเจกต์ซื้อจาก LimeZu
> สัญญาอนุญาตของภาพชุดนี้อนุญาตให้ใช้ในเกม แต่ห้ามแจกจ่ายต่อ ภาพเหล่านี้จึง**ไม่อยู่**ใน repository นี้
> สมาชิกในทีมคัดลอกภาพเข้ามาด้วยคำสั่ง `pnpm art` ส่วนคนอื่นใช้ `pnpm art --placeholders` ซึ่งวาดภาพตัวแทนสีเทาขนาดเท่ากัน
> จึง build และรัน test ได้ครบ ดูหัวข้อ [การ build โดยไม่มีภาพ](#การ-build-โดยไม่มีภาพ)

---

## สารบัญ

- [ความสามารถ](#ความสามารถ)
- [เทคโนโลยีที่ใช้](#เทคโนโลยีที่ใช้)
- [สถาปัตยกรรม](#สถาปัตยกรรม)
- [โครงสร้าง repository](#โครงสร้าง-repository)
- [เริ่มต้นใช้งาน](#เริ่มต้นใช้งาน)
  - [การ build โดยไม่มีภาพ](#การ-build-โดยไม่มีภาพ)
- [คำสั่งในโปรเจกต์](#คำสั่งในโปรเจกต์)
- [การตั้งค่า](#การตั้งค่า)
- [การทดสอบ](#การทดสอบ)
- [การ deploy](#การ-deploy)
- [โมเดลความปลอดภัย](#โมเดลความปลอดภัย)
- [การแจกไพ่อย่างยุติธรรม](#การแจกไพ่อย่างยุติธรรม)
- [ขีดจำกัดและโควตา](#ขีดจำกัดและโควตา)
- [หลักการของโปรเจกต์](#หลักการของโปรเจกต์)
- [แผนงาน](#แผนงาน)
- [เอกสาร](#เอกสาร)
- [การร่วมพัฒนา](#การร่วมพัฒนา)
- [สัญญาอนุญาต](#สัญญาอนุญาต)

---

## ความสามารถ

### ตัวบ้าน

เลือก **มุมมองบ้าน** ได้ที่หน้าแรกหรือข้างชื่อตำแหน่งในบ้าน เบราว์เซอร์จะจำตัวเลือกล่าสุด
เมื่อสลับมุมมอง คุณยังอยู่ในห้องเดิมและคุยต่อได้

- **แผนที่ 2D** เป็นมุมมองเริ่มต้น ใช้สร้างห้อง แต่งบ้าน และจัดของบนโต๊ะทำงาน
- **แบบง่าย** แสดงห้องและคนออนไลน์ แตะห้องเพื่อเข้า หรือแตะชื่อคนเพื่อชวนคุยส่วนตัว
  ใช้ปุ่มด้านล่างเพื่อเปิดไมค์ กล้อง หรือแชร์จอหากเบราว์เซอร์รองรับ เมื่อเปลี่ยนห้องหรือวางสายส่วนตัวในแบบง่าย
  ระบบจะปิดไมค์ กล้อง และหยุดแชร์จอ การล็อกห้องและระยะได้ยินยังทำงานตามเดิม
- **ออฟฟิศ 3D** ใช้ WebGL แสดงผังบ้านและคนในบ้าน เดินด้วยปุ่ม WASD หรือคลิกพื้น
  ลากเพื่อหมุนและปรับมุมกล้อง กด Shift ค้างแล้วลากเพื่อเลื่อนกล้อง เลื่อนล้อเมาส์เพื่อซูม
  คลิกชื่อคน ป้ายห้อง หรือโต๊ะเพื่อใช้งาน กดปุ่มกลับไปที่ตัวเองเพื่อรีเซ็ตกล้อง
  ของตกแต่งและตัวละครบางส่วนแสดงแบบลดรายละเอียด หากใช้ WebGL ไม่ได้ ระบบจะกลับไปที่แผนที่ 2D

- **โลกพิกเซล** วาดบน Canvas 2D ภาพบ้าน ห้อง พื้น ผนัง ประตู เฟอร์นิเจอร์ และตัวละคร ใช้ pixel art ของ LimeZu
  ที่มีสัญญาอนุญาตและเก็บไว้นอก repository นี้ ส่วนไอคอน ไพ่ ชิป ของที่ปา กระดานเกม และแสงยามกลางคืน วาดด้วยโค้ด
  เสียงเอฟเฟกต์สังเคราะห์ด้วย Web Audio
- **แผนที่หลายรุ่น** บ้านที่สร้างใหม่เริ่มด้วยใต้ถุนบ้านขนาดเล็กลงและปีกออฟฟิศครบชุด ได้แก่ ห้องทำงาน ห้องประชุม แพนทรี
  ห้องน้ำ ห้องส่วนตัวแปดห้อง และทางเดินเชื่อมระหว่างห้อง บ้านที่สร้างไว้ก่อนหน้ายังคงใช้แผนที่เดิมที่สร้างไว้
- **สร้างและแต่งบ้าน** เจ้าของบ้านและสมาชิกที่บทบาทให้สิทธิ์เพิ่มที่ดิน ห้อง ทางเดิน ผนัง และประตูอัตโนมัติได้
  วางห้องสำเร็จรูปหรือผังออฟฟิศทั้งชุดได้ และแต่งบ้านด้วยเฟอร์นิเจอร์มากกว่า 1,400 ชิ้น ชุดโต๊ะเกมวางที่ใดในบ้านก็ได้
  และย้อนการเปลี่ยนแปลงล่าสุดได้ แผนการออกแบบอยู่ใน [`docs/ROOM_BUILDER_PLAN.md`](docs/ROOM_BUILDER_PLAN.md)
- **ห้องและโต๊ะทำงาน** สมาชิกเป็นเจ้าของห้องส่วนตัวได้ ล็อกห้องได้ และให้ผู้มาเยือนเข้าห้องเมื่อเคาะประตู
  สมาชิกยังจองโต๊ะทำงานประจำได้ แต่ละห้องเลือกได้ว่าเสียงในห้องได้ยินทั่วทั้งห้อง หรือได้ยินเฉพาะคนที่อยู่ใกล้กัน
- **ตัวละคร** ประกอบจากชิ้นส่วนหลายชั้น ได้แก่ ร่างกาย ตา ชุด ทรงผม และเครื่องประดับ ตัวละครทำท่าทางค้างไว้ได้
  เช่น อ่านหนังสือ เล่นมือถือ ถือของ หรือนอน
- **การเคลื่อนที่** ใช้ปุ่ม WASD หรือปุ่มลูกศร กด Shift ค้างเพื่อวิ่ง คลิกหรือแตะเพื่อเดิน หรือใช้จอยสติกบนหน้าจอสัมผัส
  คลิกที่คนอื่นเพื่อเปิดเมนูการกระทำ
- **การโต้ตอบ** อีโมต ข้อความลอย การปาของ สถานะ (ว่าง โฟกัส พักกลางวัน ประชุม ไม่อยู่ และอื่น ๆ)
  และเสียง "เรียก" เพื่อขอให้อีกคนมาคุยด้วย

### คุยและประชุม

- **เสียงตามระยะ** แต่ละคนมีวงเสียงของตัวเอง สองคนได้ยินกันเมื่ออยู่ภายในวงที่เล็กกว่าของทั้งสองคน
  และเสียงดังขึ้นเมื่อเข้าใกล้กัน
- **คุยตัวต่อตัวและคุยกลุ่ม** ขอคุยส่วนตัวกับอีกคนหนึ่งได้ หรือชวนคนอื่นได้สูงสุดเจ็ดคนเข้ากลุ่มคุย
  ซึ่งสมาชิกในกลุ่มได้ยินเฉพาะกันเอง
- **วิดีโอเหนือหัว** แสดงภาพจากกล้องเหนือตัวละครของแต่ละคน **การแชร์หน้าจอ** เปิดในมุมมองขนาดใหญ่พร้อมปุ่มเต็มจอ
  และผู้ชมวาดปากกาบนหน้าจอที่แชร์ได้เมื่อผู้แชร์อนุญาต
- **การควบคุมการคุย** มีโหมดคอลทั้งบ้าน กด Space ค้างเพื่อพูด (push-to-talk) ตัดเสียงรบกวน เลือกอุปกรณ์
  ปรับเสียงรายคน ปิดเสียงทั้งหมด (deafen) ตัวเปลี่ยนเสียงพร้อมป้ายบอกให้คนอื่นรู้ ตัวบอกว่าใครกำลังพูด
  และหน้าต่างคอลแบบลอยในเบราว์เซอร์ที่รองรับ Document Picture-in-Picture
- **ป้องกันลืมปิดไมค์ กล้อง และแชร์จอ** แถบด้านบนแสดงเวลาเปิดใช้งาน กดปิดทีละอย่างหรือปิดทั้งหมดได้
  เลือกระดับได้ที่ **อื่น ๆ → ป้องกันลืมปิด** หรือปุ่มรูปโล่ในมุมมองแบบง่าย ค่าเริ่มต้นคือ **ทั่วไป**
  ระบบจะเตือนเมื่อไม่ได้ใช้งาน 15 นาที โดยไม่ปิดอุปกรณ์อัตโนมัติ
  หากต้องการให้ระบบปิดอุปกรณ์เมื่อไม่ตอบ ให้เลือก **แนะนำ** (เตือนเมื่อไม่ได้ใช้งาน 5 นาที รอตอบ 60 วินาที)
  หรือ **ความเป็นส่วนตัวสูง** (เตือนเมื่อไม่ได้ใช้งาน 2 นาที รอตอบ 30 วินาที) ทั้งสองระดับเริ่มนับถอยหลังเมื่ออยู่คนเดียวครบ 1 นาทีด้วย
  ระหว่างประชุม คอล หรือแชร์จอที่ยังมีคนอื่นอยู่ ระบบจะเตือนอย่างเดียวเมื่อไม่ได้ใช้งาน
  ในมุมมองแผนที่และออฟฟิศ 3D เมื่อกดออกจากห้องประชุม ระดับทั่วไปจะถามว่าต้องการแชร์จอต่อหรือไม่
  อีกสองระดับจะหยุดแชร์จอเมื่อออกจากห้อง หากออกจากห้องโดยไม่ยืนยัน ระบบจะปิดอุปกรณ์ทั้งหมดทุกระดับ
  หากต้องการแจ้งเตือนบนเครื่อง ให้เปิดตัวเลือกนี้และอนุญาตในเบราว์เซอร์
- **แชทแบบ Slack** แชททั้งบ้าน แชทกับคนใกล้ ๆ ห้องแชท (channel ซึ่งตั้งเป็นห้องส่วนตัวได้) ข้อความส่วนตัว เธรด
  อีโมจิตอบกลับ ปักหมุด บันทึกข้อความ เครื่องหมายยังไม่อ่าน การค้นหา Markdown และรายการไฟล์และลิงก์ที่แชร์ในแต่ละบทสนทนา
- **บอร์ด** โน้ตแปะ ไวท์บอร์ดที่วาดร่วมกันแบบ real time วาดทายคำ และไฟล์ที่แชร์ในบ้าน
- **สมุดประจำบ้าน** เปิดจากรูปตัวละครหรือรายชื่อสมาชิกเพื่อดูความทรงจำแยกตามบ้าน ระดับ 5 ขั้นนับจากวันที่ร่วมกิจกรรม
  เว้นวันได้โดยระดับไม่ลด มีเข็มกลัด 8 แบบจากการร่วมวง คำขอบคุณ และการอยู่ครบ 100 วัน
  เลือกติดข้างชื่อได้ 1 อันหรือเก็บไว้ดูคนเดียว ส่งคำขอบคุณให้เพื่อนได้วันละ 1 คนตามเวลาไทย
  ระดับและเข็มกลัดไม่มีผลต่อชิป สิทธิ์ในบ้าน หรือลำดับในลีก
- **การแชร์ไฟล์** แนบ วาง หรือลากไฟล์ลงในแชทได้ ไฟล์ละไม่เกิน 10 MB รูปภาพเปิดดูได้ในหน้าเดิม
- **เพลงในบ้าน** คิวเพลงจาก YouTube ที่ทุกคนในบ้านฟังพร้อมกัน การค้นหาด้วยคำต้องมี `YOUTUBE_API_KEY`
  ส่วนการวางลิงก์ใช้ได้เสมอ
- **นัดวง** นัดเล่นเกม นัดพบปะ หรือนัดประชุม ตอบว่ามา อาจจะมา หรือไม่มา และแชร์คำเชิญไปยัง LINE
- **แจ้งเตือนในกลุ่ม LINE** (ไม่บังคับ) ผูกบ้านกับกลุ่ม LINE แล้วบอทจะโพสต์นัดใหม่และเตือนก่อนเริ่ม 30 นาที
- **การแจ้งเตือน** (ไม่บังคับ ใช้ Web Push) สมาชิกแต่ละคนเปิดแยกต่อบ้านจากปุ่มกระดิ่ง การเตือนนัดส่งถึงสมาชิกทุกคนที่เปิดรับ
  แม้กำลังเปิดบ้านอยู่ ส่วนเวลา Daily standup ข้อความส่วนตัว การกล่าวถึง การตอบในเธรดที่ติดตาม และเรื่องยืมชิป
  ส่งเฉพาะเมื่อสมาชิกไม่ได้เปิดบ้านไว้ในหน้าจอใด ผู้ดูแลระบบเปิดใช้ Web Push ด้วยคำสั่ง `pnpm vapid`
  ([ADR 0019](docs/adr/0019-web-push.md))
- **เตือนให้พัก** สำหรับผู้ที่ใช้งานต่อเนื่องเป็นเวลานาน

### กิจกรรมในบ้าน

กด **กิจกรรม** ที่แถบซ้าย บนแผนที่มือถือ หรือที่ส่วนหัวของมุมมองแบบง่าย

- **เพื่อน** ชวนเพื่อนเข้าโต๊ะทันที โหวตเวลาว่างแล้วเปลี่ยนช่วงที่ได้คะแนนสูงสุดเป็นนัด ส่งของฝากให้คนที่ออฟไลน์ได้
  ช่วยกันทำภารกิจเพื่อปลดล็อกฉากถ่ายรูป เลือกท่าแล้วร่วมถ่ายรูปตัวละครแบบนับถอยหลัง ดูรูปหมู่ล่าสุด 12 รูป
  ดูเรื่องที่พลาดตั้งแต่เข้าใช้ครั้งก่อนบนเครื่องนี้ และฝากแคปซูลเวลาให้เพื่อนหรือทั้งบ้าน
- **ออฟฟิศ** จับเวลาทำงานและพักพร้อมกัน ติดป้ายขอความช่วยเหลือ ดูงานที่ได้รับมอบหมาย อัปเดต Daily และนัดในหน้าเดียว
  จองห้องประชุมล่วงหน้าได้ 15 นาทีถึง 4 ชั่วโมงต่อครั้ง ผู้จองที่อยู่ในช่วงจองและผู้มีสิทธิ์สร้างห้องเปิดเวทีให้ผู้ชมถามตอบได้
- **บ้าน** เลือกห้องส่วนตัวที่ว่าง เปลี่ยนพื้น ผนัง และจัดของในห้องของตัวเอง ใช้ลิฟต์ไปชั้น 2 ดาดฟ้าและสวนหลังบ้านบนแผนที่ 2D
  พาสุนัขเดิน ให้อาหาร เล่นด้วยกัน ดูแลแปลงผัก 6 แปลง และเก็บผลผลิตเข้าตู้เย็น เลือกใช้เครื่องชงกาแฟ ตู้เพลง ทีวี เตียง
  และบันทึกชุดโปรดตามกิจกรรม ผู้มีสิทธิ์แต่งบ้านเลือกอากาศหรือจัดสงกรานต์ ลอยกระทง และปีใหม่ แต่ละคนเปิดเสียงบรรยากาศเองได้

การเพิ่มนัดลง Google Calendar ทำทีละนัด เปิดแบบฟอร์มของ Google ได้ทันที หรือเลือกเชื่อมและอนุญาตให้เว็บบันทึกนัดในปฏิทินหลัก
วิธีหลังใช้ OAuth ของ Google เดิม เปิด Google Calendar API ในโปรเจกต์นั้นและตั้งค่าขอบเขต `calendar.events.owned` ที่หน้าขอความยินยอม
การยกเลิกการจองไม่ลบสำเนาในปฏิทิน

### ห้องประชุม

สำหรับประชุมออนไลน์และ Daily standup ([ADR 0016](docs/adr/0016-meeting-room.md)) ห้องประชุมสำเร็จรูปที่วางในบ้าน
ทำงานแบบเดียวกับห้องประชุมในตัวของบ้านรุ่นเก่า

- **เข้าร่วมได้สองแบบ** และสลับได้ตลอดเวลา
  - **ประชุมออนไลน์** การประชุมแบบเต็มจอและเปิดไมโครโฟน
  - **นั่งในห้อง** แผนที่ยังแสดงอยู่บนจอ เห็นวิดีโอรอบโต๊ะ วงแสดงผู้ที่กำลังพูด ไฟส่องผู้พูดในช่วง standup
    และเครื่องหมายผู้ยกมือ การเดินเข้าทางประตูก็เปิดมุมมองนี้เช่นกัน
- **โต๊ะประชุม** มีเก้าอี้แปดตัว คนในห้องได้ยินกันเอง คนนอกห้องไม่ได้ยิน
- **เวที** วิดีโอของผู้เข้าร่วม หน้าจอที่แชร์แสดงขนาดใหญ่ (เลือกได้เมื่อมีผู้แชร์หลายคน) คลิกเพื่อขยายภาพของผู้ใด
  ผู้หนึ่ง และไวท์บอร์ดของห้องประชุมซึ่งแยกจากไวท์บอร์ดของบ้าน
- **ตัวช่วยดำเนิน Daily standup** เรียงทุกคนในห้องตามลำดับที่เข้ามาหรือสุ่มลำดับ จับเวลาผู้พูดแต่ละคน (60, 90, 120 หรือ
  180 วินาที) มีปุ่มถัดไป ข้าม เข้าคิวใหม่ และจบ และเก็บสรุปเวลาของแต่ละคนพร้อมอุปสรรคของวันนั้น
- **อัปเดตแบบเขียน** (ทำเสร็จแล้ว วันนี้จะทำ อุปสรรค) ส่งจากนอกห้องได้สำหรับผู้ที่เข้าร่วมไม่ได้
- **วาระและงานที่ต้องทำ** พร้อมผู้รับผิดชอบและช่องทำเครื่องหมาย คัดลอกบันทึกการประชุมเป็นข้อความได้
- **แชทกลาง** สำหรับทุกคนในห้อง เก็บทุกข้อความไว้ให้ผู้ที่มาทีหลังอ่านย้อนหลังได้
- **ยกมือ** พร้อมหมายเลขคิว และอีโมจิตอบสนองบนภาพของผู้เข้าร่วม
- **เวลา Daily ประจำ** เจ้าของบ้านและผู้มีสิทธิ์สร้างและปรับห้องกำหนดเวลาและวันในสัปดาห์ (เวลาประเทศไทย)
  และทุกคนที่เปิดบ้านอยู่จะได้รับการเตือน
- **ล็อกห้อง** ผู้ที่อยู่ในห้องล็อกห้องได้ ผู้อื่นต้องเคาะประตูและรอให้คนในห้องอนุญาต ล็อกปลดเองเมื่อคนสุดท้ายออกจากห้อง
  และเจ้าของบ้านหรือผู้มีสิทธิ์สร้างและปรับห้องปลดล็อกจากด้านนอกได้

### เกม

เกมบนโต๊ะทุกเกมเป็นแพ็กเกจแยกที่สร้างบน `@tangwong/game-sdk` และใช้ table Durable Object ตัวเดียวกัน
([ADR 0015](docs/adr/0015-game-modules.md), [`docs/games`](docs/games/README.md)) ผู้เล่นเข้าโต๊ะได้จากทุกจุดในบ้าน
และคนที่นั่งโต๊ะเดียวกันได้ยินเสียงกันไม่ว่าจะยืนอยู่ที่ใด

| เกม        | ผู้เล่น                | เล่นเพื่อ  | หมายเหตุ                                                             |
| ---------- | ------------------- | ------- | ------------------------------------------------------------------- |
| ป๊อกเด้ง     | 2–9 ที่นั่ง คนจริงและบอท | ชิป      | กติกาค้นคว้าจาก 13 แหล่ง ([`pokdeng.md`](docs/design/games/pokdeng.md)) |
| ดัมมี่        | 2–4 คนจริงและบอท     | แต้มแมตช์ | ไพ่รัมมี่แบบไทย ([`dummy.md`](docs/design/games/dummy.md))              |
| โอเอ็กซ์     | 2                   | แต้ม     | โมดูลตัวอย่างสำหรับผู้ที่จะเขียนเกมใหม่                                       |
| หมากฮอส    | 2                   | แต้ม     | บังคับกิน                                                              |
| หมากรุกสากล | 2                   | แต้ม     | กติกาการเดินและการเสมอตาม FIDE ครบถ้วน                                 |
| หมากรุกไทย  | 2                   | แต้ม     | มีกติกาการนับศักดิ์ ([`makruk.md`](docs/design/games/makruk.md))          |
| หาสายลับ    | 3–8                 | แต้ม     | เกมปาร์ตี้ที่มีสายลับหนึ่งคนและสถานที่ลับหนึ่งแห่ง                                 |

- **ป๊อกเด้ง** บอทเล่นได้สามระดับ (ง่าย กล้า และยาก) ไพ่สับด้วยตัวสุ่มเชิงวิทยาการเข้ารหัส และผูกมัดด้วย SHA-256
  ก่อนที่ผู้เล่นจะตัดไพ่ (ดู [การแจกไพ่อย่างยุติธรรม](#การแจกไพ่อย่างยุติธรรม)) ผู้เล่นบีบไพ่เปิดดูได้
  และเกมมีตัวจับเวลาตา คำแนะนำจากโค้ช การดูตาย้อนหลัง และการ์ดไฮไลต์สำหรับแชร์
- **การตั้งค่าวง** สำหรับเจ้าของบ้านและผู้มีสิทธิ์จัดวงเกม ([ADR 0014](docs/adr/0014-table-settings.md)) แต่ละเกมกำหนดจำนวนวงสูงสุด
  ไว้เอง (`maxTables` ในโมดูลของเกม เช่น ป๊อกเด้ง 4 วงและดัมมี่ 2 วง) ผู้มีสิทธิ์ตั้งชื่อวง เลือกระดับเดิมพันหรือกำหนดเดิมพันเอง
  กำหนดจำนวนที่นั่ง เวลาต่อตา และกติกาบ้าน และปิดการเติมบอทได้ การเปลี่ยนแปลงระหว่างตามีผลในตาถัดไป
  และการปิดวงจะคืนชิปให้ผู้เล่นที่นั่งอยู่ทุกคน
- **วาดทายคำ** บนบอร์ด เล่นเพื่อแต้ม
- **คลังชิปและลีก** ชิปรายวัน การโอนชิประหว่างเพื่อน ตารางลีก สรุปผลคืนนี้ เหรียญ และฉายา **การยืมชิป** ระหว่างสมาชิก
  ย้ายชิปเมื่อผู้ยืมกดรับแล้วเท่านั้น ([ADR 0020](docs/adr/0020-chip-loans.md))
- **ผู้ชม** ดูโต๊ะได้โดยไม่ต้องนั่ง

### สมาชิกและความเป็นส่วนตัว

- **ไม่ต้องสมัครสมาชิก** ตั้งชื่อแล้วเข้าใช้งานได้ทันทีด้วย session แบบผู้เยี่ยมชมที่ลงลายเซ็นไว้
- **เข้าสู่ระบบด้วย LINE, Google, Facebook, Discord, Microsoft หรือ GitHub** (ไม่บังคับ) เพื่อใช้บัญชีเดียวกันบนหลายอุปกรณ์
  ขอจากผู้ให้บริการเพียงรหัสผู้ใช้และชื่อที่แสดง ส่วน Google ขออีเมลด้วย ซึ่งแสดงให้เจ้าของบัญชีเห็นเท่านั้น
  ([ADR 0021](docs/adr/0021-more-sign-in-providers.md))
- **ลิงก์ชวน** ลงลายเซ็นด้วย HMAC และมีอายุ 1 ถึง 30 วัน
- **บทบาท** ([ADR 0023](docs/adr/0023-house-roles-and-permissions.md)) เจ้าของบ้านสร้างบทบาทได้ แต่ละบทบาทมีชื่อ สี
  และสิทธิ์ที่เลือกจาก 9 อย่าง (แต่งบ้าน สร้างและปรับห้อง จัดวงเกม ดูแลโต๊ะทำงาน ดูแลแชท ดูแลบอร์ด โน้ต ไฟล์
  เห็นห้องแชทลับทุกห้อง เชิญคนออก และติดบทบาทให้คนอื่น) แล้วมอบให้สมาชิก สมาชิกถือได้หลายบทบาทและได้สิทธิ์รวมของทุกบทบาท
  ทุกบ้านเริ่มด้วยสองบทบาท คือ ผู้ช่วยดูแล (ทุกสิทธิ์ยกเว้นติดบทบาทให้คนอื่น) และช่างตกแต่ง (แต่งบ้าน)
  มีเพียงเจ้าของบ้านที่แก้บทบาท เปลี่ยนชื่อบ้าน ผูกกลุ่ม LINE โอนบ้าน หรือลบบ้านได้
  ผู้ที่ถูกเชิญออกจะหลุดจากบ้านทันทีและใช้ลิงก์เดิมกลับเข้ามาไม่ได้
- **เจ้าของร่วม** ([ADR 0032](docs/adr/0032-house-co-owners.md)) เฉพาะเจ้าของบ้านเท่านั้นที่ตั้งหรือถอดเจ้าของร่วมได้ในเมนู **สมาชิก**
  ตรวจชื่อและรหัสสมาชิกก่อนยืนยัน เจ้าของร่วมเปลี่ยนธีมและ[เทศกาล](docs/festivals.md) แต่งบ้าน สร้างและปรับห้อง จัดวงเกม
  ดูแลโต๊ะทำงาน และเชิญสมาชิกออกได้ตามขอบเขตสิทธิ์ มอบหรือถอดได้เฉพาะบทบาทที่มีสิทธิ์อยู่ในกลุ่มแต่งบ้าน สร้างและปรับห้อง
  จัดวงเกม และดูแลโต๊ะทำงาน แม้ตนจะมีสิทธิ์อื่นด้วย การแต่งตั้งไม่เพิ่มสิทธิ์ดูแชทส่วนตัว เข้าถึงโครงการทีม หรือจัดการแพ็กเกจ
  การถอดเจ้าของร่วมมีผลทันทีและยังคงบทบาทอื่นไว้ เมื่อโอนบ้าน สิทธิ์เจ้าของร่วมทุกคนจะสิ้นสุดลง
- **ความเป็นส่วนตัว** มีนโยบายความเป็นส่วนตัวที่ `/privacy` ตามพระราชบัญญัติคุ้มครองข้อมูลส่วนบุคคล (PDPA)
  สมาชิกออกจากบ้านพร้อมลบสิ่งที่ตนเขียนไว้ได้ ลบข้อมูลทั้งหมดของตนพร้อมกันได้ และลบการผูกบัญชีที่ใช้เข้าสู่ระบบได้
  ([ADR 0012](docs/adr/0012-privacy-notice-and-erasure.md))

### แอป

- **ติดตั้งเป็น PWA ได้** และมีหน้าออฟไลน์ service worker เก็บล่วงหน้าเฉพาะไฟล์ build ที่มี hash ในชื่อ และไม่เก็บ `/api/*`
- **ใช้บนมือถือได้ดี** เมนูแบบเลื่อนออกแทนแผงด้านข้าง แถบควบคุมพอดีกับจอแคบ และโต๊ะไพ่จัดวางใหม่ให้ไพ่ในมือไม่ซ้อนกัน
- ส่วนติดต่อผู้ใช้เป็นภาษาไทย รองรับแป้นพิมพ์ การจัดการโฟกัส และป้าย ARIA

---

## เทคโนโลยีที่ใช้

เวอร์ชันในตารางเป็นเวอร์ชันที่ระบุในไฟล์ `package.json` ณ วันที่ 2026-12-10

| ชั้น                             | เทคโนโลยี                                                                                              | เหตุผล                                                                    |
| ------------------------------ | ----------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ภาษา                           | TypeScript 7.0 (`strict`, `noUncheckedIndexedAccess`)                                                 | แชร์กติกาและชนิดข้อมูลระหว่างเว็บกับ Worker                                      |
| การคำนวณใน Worker              | Rust ที่คอมไพล์เป็น WebAssembly ตาม [ADR 0034](docs/adr/0034-rust-wasm.md)                                | คำนวณระยะในบ้าน ประมวลผลเฟรมไบนารี และเลือกตาเดินของบอต                      |
| Monorepo                       | pnpm 10.17 workspaces และ Turborepo 2.11                                                              | server และ client ใช้กติกาเกมและ protocol ชุดเดียวกัน                         |
| Lint และ format                | Biome 2.6                                                                                             | เครื่องมือเดียวที่เร็ว ครอบคลุม lint, format และกฎด้านการเข้าถึง                    |
| Runtime                        | Cloudflare Workers (Wrangler 4)                                                                       | ทำงานใกล้ผู้ใช้และมี free tier เพียงพอ                                         |
| HTTP API                       | Hono 4.13                                                                                             | เล็ก มี type และมี middleware มาตรฐาน                                       |
| State และ real time            | Durable Objects ที่เก็บข้อมูลด้วย SQLite, WebSocket Hibernation และ alarm                                   | หนึ่ง object ต่อบ้าน ต่อโต๊ะ และต่อคลังชิป object ที่ว่างไม่มีค่าใช้จ่าย                  |
| Validation                     | Valibot 1.6                                                                                           | schema ขนาดเล็กที่ใช้ได้ทั้งสองฝั่ง                                               |
| การยืนยันตัวตน                    | คุกกี้ที่ลงลายเซ็นด้วย HMAC-SHA256 (Web Crypto), invite token ที่ลงลายเซ็น และ OpenID Connect (ไม่บังคับ)          | ไม่มีรหัสผ่านและไม่มีฐานข้อมูลผู้ใช้                                                |
| เสียง วิดีโอ และหน้าจอ             | WebRTC mesh, signalling ผ่าน Durable Object ของบ้าน, STUN ของ Cloudflare และตัวเลือก TURN กับ Realtime SFU | ไม่ต้องมี media server สำหรับกลุ่มเล็ก                                          |
| Front end                      | Vite 8.4, Preact 11.3 และ @preact/signals 2.11                                                        | bundle เล็ก (CI กำหนดงบ JS และ CSS ของแอปไว้ที่ 450 KiB หลัง gzip)            |
| การวาดโลก                      | Canvas 2D: sprite และ atlas ของ LimeZu ที่มีสัญญาอนุญาต ร่วมกับ sprite ที่วาดด้วยโค้ด                            | วาดพิกเซลได้ตรงทุกจุด และภาพที่มีสัญญาอนุญาตอยู่นอก repository                      |
| เสียง                           | Web Audio สังเคราะห์ด้วยโค้ด                                                                              | ไม่มีไฟล์เสียง                                                               |
| PWA                            | Web App Manifest และ service worker                                                                   | ติดตั้งได้ เปิดเร็ว และมีหน้าออฟไลน์                                              |
| Unit test และ integration test | Vitest 5.1, fast-check 4.11, `@cloudflare/vitest-plugin` 1.10 (รันใน `workerd`) และ happy-dom 21       | ทดสอบ Durable Objects, WebSocket และ ledger ใน runtime เดียวกับ production |
| End-to-end test                | Playwright 1.65 บน Google Chrome และ WebKit พร้อมกล้องและไมโครโฟนจำลอง                                  | ผู้ใช้สองคนบนเบราว์เซอร์จริง รวมการเชื่อมต่อ WebRTC จริง                           |
| CI/CD                          | GitHub Actions                                                                                        | check และ kernels ตามด้วย e2e 8 ชุด, deploy และ smoke test                 |
| Observability                  | Workers Logs พร้อม log แบบ JSON                                                                        | ดูข้อผิดพลาดได้ใน dashboard ของ Cloudflare                                   |

รายละเอียดเพิ่มเติมอยู่ใน [`docs/design/tech-stack.md`](docs/design/tech-stack.md)

---

## สถาปัตยกรรม

Worker ใช้ TypeScript และ Rust ที่คอมไพล์เป็น WebAssembly ใน isolate เดียวกันบน Cloudflare
TypeScript ดูแลคำขอ ตัวตน การจัดเก็บ สถานะเกมที่ใช้ร่วมกับเว็บ และ WebRTC ส่วน Rust คำนวณการเคลื่อนไหว
แปลงเฟรมไบนารี เลือกการเดินของบอต ตรวจขีดจำกัดเสียง และคำนวณเวลานัด เว็บยังใช้โปรโตคอล v1
Worker ตรวจผู้รับแชตใกล้ตัว เส้นวาดบนจอแชร์ และเส้นทาง SFU เป็นกลุ่ม การแต่งห้อง หมากรุกสากล หมากรุกไทย ดัมมี่ การเลือกข้อความสรุปประชุม และการนับโหวตแบบไม่เปิดชื่อ ใช้โมดูล Wasm เดียวกัน
ดู [คู่มือ backend](docs/rust-wasm.md) และ [ADR 0034](docs/adr/0034-rust-wasm.md)

```mermaid
flowchart LR
  subgraph Browser[PWA in the browser]
    UI[Preact UI + Canvas world]
    SW[Service worker]
    RTC[WebRTC mesh / optional SFU]
  end
  UI -- HTTPS JSON + signed cookie --> W[Worker / Hono<br/>auth, origin check, rate limit]
  UI -- WebSocket: JSON + binary movement --> SP[SpaceDO<br/>one per house]
  UI -- WebSocket JSON --> TB[TableDO<br/>one per table]
  W --> SP & TB & BK & FD[FileDO] & AC[AccountDO] & DR[DirectoryDO]
  W & SP & TB & BK & FD -.-> RS[Rust / Wasm in the Worker]
  TB -- RPC buyIn / cashOut / recordRound --> BK[BankDO<br/>chips for one house]
  TB -- RPC tableUpdate --> SP
  RTC <-. signalling via SpaceDO .-> SP
  RTC <== audio / video / screen, P2P via STUN/TURN ==> RTC
  RTC <== large calls ==> SFU[Cloudflare Realtime SFU]
  W -- static assets + _headers --> UI
```

| ส่วนประกอบ                                           | หน้าที่                                                                                                                                                                                      |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Worker** (`apps/worker/src/index.ts`)             | REST API, คุกกี้ session, ลิงก์ชวน, ตรวจ origin และ content type, จำกัดอัตราการเรียก, endpoint ของผู้ดูแลระบบ และส่งต่อ WebSocket ไปยัง Durable Objects พร้อม header ระบุตัวตนที่ Worker เท่านั้นตั้งได้           |
| **SpaceDO** (`space-do.ts`)                         | บ้านหนึ่งหลัง: สมาชิกและบทบาท, presence, การส่งต่อการเดิน, แชท, signalling ของ WebRTC, โน้ต, นัดวง, ไวท์บอร์ด, เพลง, ห้องและของแต่งบ้าน, ห้องประชุม, วาดทายคำ, การเตือนผ่าน LINE และ Web Push และสรุปสถานะโต๊ะ |
| **TableDO** (`table-do.ts`)                         | table host ของทุกเกม: โหลดโมดูลเกมตาม id ของโต๊ะ ตรวจข้อความด้วย schema ของโมดูล รันบอทและเวลาต่อตาด้วย alarm ถือชิปไว้ใน escrow และส่งให้ผู้เล่นแต่ละคนเฉพาะมุมมองของตน                                     |
| **DummyDO** (`dummy-do.ts`)                         | table host ตัวเดียวกัน วงดัมมี่อยู่ใน namespace เดิมที่สร้างไว้ (ADR 0015)                                                                                                                             |
| **BankDO** (`bank-do.ts`)                           | ledger ชิปของบ้าน: บันทึกแบบ double-entry พร้อม idempotency key, escrow ของโต๊ะ, ชิปรายวัน, การโอน, การยืม และสถิติลีก                                                                                |
| **FileDO** (`file-do.ts`)                           | ไฟล์ที่แชร์ในบ้านหนึ่งหลัง เก็บเป็นชิ้นละ 1 MB ใน SQLite และมีโควตา (ไม่ใช้ R2 bucket)                                                                                                                   |
| **AccountDO** (`account-do.ts`)                     | ทะเบียนกลางของตัวตนจากการเข้าสู่ระบบ (เก็บเป็น HMAC), โปรไฟล์ที่ผูกไว้ และรหัสผูกกลุ่ม LINE แบบใช้ครั้งเดียว                                                                                                  |
| **DirectoryDO** (`directory-do.ts`)                 | รายชื่อบ้านทั้งหมดสำหรับเครื่องมือผู้ดูแลระบบ และโควตาการค้นหา YouTube รายวัน                                                                                                                           |
| **Web client** (`apps/web`)                         | Preact UI, canvas engine, WebSocket client, สื่อ WebRTC mesh และ SFU และโครงของ PWA                                                                                                         |
| **แพ็กเกจเกม** (`packages/game-*`, `packages/games`) | โมดูลเกมแบบ pure และ deterministic, บอท, ทะเบียนเกม และวาดทายคำ                                                                                                                             |
| **`@tangwong/meeting`**                             | ตรรกะของห้องประชุม: ตัวช่วยดำเนิน standup, อัปเดต, วาระ, งานที่ต้องทำ และการยกมือ (pure)                                                                                                            |
| **`@tangwong/protocol`**                            | schema ข้อความแบบ Valibot ที่มีเวอร์ชัน, รูปแบบ binary ของการเดิน และโมเดลผังบ้าน                                                                                                                   |

หลักการออกแบบ

- reducer ของเกมเป็น pure function `(state, action, { rng, now }) → state | reject` client ได้รับเฉพาะมุมมองของผู้เล่นคนนั้น
- Durable Objects ทำงานตามเหตุการณ์ (WebSocket Hibernation และ alarm) ไม่มี timer ที่ทำให้ object ตื่นอยู่ตลอด
- ข้อความขาเข้าทุกข้อความผ่านการตรวจ schema จำกัดขนาด และจำกัดอัตรา
- ฝั่ง client แยก `lib/` (ตรรกะและการเชื่อมต่อ ทดสอบกับ WebSocket จำลอง) ออกจาก `ui/` (component)

แผนภาพลำดับการทำงานอยู่ใน [`docs/design/architecture.md`](docs/design/architecture.md) README ของแต่ละแพ็กเกจอธิบายแต่ละส่วน
ได้แก่ [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md) และ
[`packages/protocol`](packages/protocol/README.md)

---

## โครงสร้าง repository

```text
apps/
  web/                    Vite + Preact client (PWA)
    src/art/              Sprites drawn in code, map data, catalogues (decor.json, rooms.json, chars.json); the
                          licensed images are copied here by `pnpm art`
    src/world/            Canvas engine: movement, collision, camera, rooms and doors, seats, hearing
    src/lib/              API client, store, house and table connections, media, WebRTC mesh and SFU, push
    src/ui/               Screens: home, house, chat, call, meeting room, board, schedule, league, members, privacy
    src/games/            One screen per game, plus a shared kit for tables and boards
    public/               Manifest, service worker, _headers (CSP and security headers), offline page
    scripts/              Art pipeline (needs the bought LimeZu packs), app icons, PWA build test
    e2e/                  Playwright end-to-end tests
    test/                 Unit tests (happy-dom)
    *-pilot.html          Design pilot pages, served by the dev server only
  worker/                 Cloudflare Worker
    rust/src/             Rust computations compiled to WebAssembly for the Worker
    src/wasm.ts           Loads the module and exposes its shared scratch buffer
    src/index.ts          Hono routes and security middleware
    src/auth.ts           Session cookies, invite tokens, HMAC helpers
    src/space-do.ts       House Durable Object
    src/table-do.ts       Table host Durable Object (every game)
    src/dummy-do.ts       Table host for Dummy tables (legacy namespace)
    src/bank-do.ts        Chip ledger Durable Object
    src/file-do.ts        Shared files Durable Object
    src/account-do.ts     Sign-in identities and LINE link codes
    src/directory-do.ts   House list and YouTube search quota
    src/oauth.ts          Optional sign-in with six providers (OpenID Connect or OAuth 2.0)
    src/line.ts           LINE Messaging API (webhook signature, push, reply)
    src/push.ts           Web Push (RFC 8291 encryption, VAPID)
    src/youtube.ts        YouTube lookup and search for the house music
    src/ice.ts            STUN and TURN configuration
    scripts/admin.mjs     Operator tool (`pnpm admin`)
    test/                 Integration tests that run inside workerd
    .dev.vars.example     Template for local secrets
packages/
  game-sdk/               The game module contract, table messages, cards, RNG, commit–reveal, conformance kit
  game-pokdeng/           Pok Deng
  game-dummy/             Dummy
  game-xo/                XO, the reference module to copy when writing a new game
  game-hos/               Thai checkers
  game-chess/             Chess
  game-makruk/            Thai chess
  game-spy/               Find the spy
  games/                  The game registry, re-exports of every game, and draw & guess
  meeting/                The meeting room logic (pure)
  protocol/               Shared message schemas, types and the house layout model
docs/                     Guides, design notes, ADRs and the roadmap (see Documentation)
scripts/
  art.mjs                 Copies the private art in (`pnpm art`)
  smoke.mjs               Read-only check of a deployed copy (`pnpm smoke`)
  vapid.mjs               Creates the Web Push key (`pnpm vapid`)
  strip-traces.mjs        Removes images from Playwright traces before CI uploads them
  github-setup.sh         Applies the repository settings (rulesets, environments, labels)
.github/                  Workflows, the art action, issue and PR templates, CODEOWNERS, Dependabot, labeler
.devcontainer/            Dev container for GitHub Codespaces
art.lock                  The tangwong-art commit this commit builds with
```

คำอธิบายในผังด้านบนเขียนเป็นภาษาอังกฤษเพื่อให้ตรงกับชื่อไฟล์และโค้ด

---

## เริ่มต้นใช้งาน

### สิ่งที่ต้องมี

- **Node.js 22** ขึ้นไป
- **pnpm 10** สั่ง `corepack enable` เพื่อใช้เวอร์ชันที่ระบุไว้ใน `package.json` (`packageManager`)
- **[rustup](https://rustup.rs/)** สำหรับ Worker โดย [ไฟล์กำหนดรุ่น](apps/worker/rust/rust-toolchain.toml) ระบุรุ่น Rust และ target `wasm32-unknown-unknown`
  คำสั่ง `pnpm dev`, `pnpm start`, `pnpm e2e` และ `pnpm run build:release` สร้าง Wasm ให้อัตโนมัติ
- **สิทธิ์อ่าน repository ส่วนตัว `biggo-analytics/tangwong-art`** และ credential ของ git ที่ดึง repository นั้นได้
  (เช่น `gh auth login`) เฉพาะสมาชิกในทีมเท่านั้นที่มีสิทธิ์นี้ ผู้ที่ไม่มีสิทธิ์ดูหัวข้อ
  [การ build โดยไม่มีภาพ](#การ-build-โดยไม่มีภาพ)
- **Google Chrome** และ WebKit ของ Playwright ใช้สำหรับ end-to-end test เท่านั้น
- การพัฒนาในเครื่อง**ไม่ต้อง**มีบัญชี Cloudflare เพราะ Wrangler จำลองทุกอย่างในเครื่อง

### ติดตั้งและรัน

```bash
git clone https://github.com/biggo-analytics/tangwong.git
cd tangwong
corepack enable
pnpm install
pnpm art          # คัดลอก pixel art จาก tangwong-art ตาม commit ที่ระบุใน art.lock

# secret ของ Worker สำหรับเครื่องนี้ (ห้าม commit ไฟล์นี้)
cp apps/worker/.dev.vars.example apps/worker/.dev.vars
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
# นำผลลัพธ์ไปใส่ต่อจาก SESSION_SECRET= ใน apps/worker/.dev.vars

pnpm dev          # Vite ที่ http://localhost:5173 พร้อม hot reload และ Worker ที่พอร์ต 8787
# หรือ
pnpm start        # build แบบ production แล้วให้ Worker เสิร์ฟที่ http://localhost:8787
```

`apps/worker/.dev.vars` เก็บ secret ของ Worker สำหรับเครื่องนี้ และ Wrangler อ่านไฟล์นี้โดยอัตโนมัติ

| Key               | ใช้สำหรับ        | หมายเหตุ                                                                                                                                                                      |
| ----------------- | -------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SESSION_SECRET`  | ทุกส่วน          | อักขระสุ่มอย่างน้อย 32 ตัว ถ้าไม่มี API ทุกตัวจะตอบ `server_misconfigured`                                                                                                              |
| `ALLOWED_ORIGINS` | `pnpm dev`     | ไฟล์ตัวอย่างตั้งเป็น `http://localhost:5173` ซึ่งเป็น Vite dev server ที่ส่งต่อ `/api`                                                                                                    |
| อื่น ๆ              | ความสามารถเสริม | TURN, การเข้าสู่ระบบด้วยบัญชีของผู้ให้บริการ, บอท LINE, การค้นหาเพลง และ Web Push แต่ละบรรทัดใน `.dev.vars.example` ระบุว่าเปิดใช้อะไร คำสั่ง `pnpm vapid --local` เขียน key ของ Web Push ลงไฟล์นี้ |

คำอธิบายของทุก key อยู่ใน [`docs/configuration.md`](docs/configuration.md)

เปิดแอป ตั้งชื่อ สร้างบ้าน แล้วคัดลอกลิงก์ชวนจากในบ้าน

**ทดลองเป็นสองคนในเครื่องเดียว** เปิด `http://127.0.0.1:8787` และ `http://localhost:8787` คู่กัน ทั้งสองเป็นคนละ origin
จึงได้คุกกี้ session แยกกัน

**Pixel art** คำสั่ง `pnpm art` คัดลอกภาพจากโฟลเดอร์ `app/` ของ `biggo-analytics/tangwong-art` มาไว้ที่พาธเดียวกันใน
working tree นี้ ตาม commit ที่ระบุใน [`art.lock`](art.lock) คำสั่งนี้คัดลอกเฉพาะไฟล์ภาพ และไม่เขียนทับไฟล์ที่ git ติดตามอยู่
`pnpm art --check` แสดงรายการไฟล์ที่ขาด และ `pnpm art --update` ขยับ commit ที่ระบุไปยัง `main` ล่าสุดของ tangwong-art
git ละเว้นไฟล์ภาพเหล่านี้ และห้าม commit ภาพเข้า repository นี้ ดู [`docs/art.md`](docs/art.md)

**GitHub Codespaces** dev container ติดตั้ง dependency รัน `pnpm art` และเขียน `.dev.vars` ให้โดยอัตโนมัติ
ขั้นตอนดึงภาพต้องใช้สิทธิ์ของทีมเช่นเดียวกัน ถ้าไม่มีสิทธิ์ dev container จะวาดภาพตัวแทนให้แทน

### การ build โดยไม่มีภาพ

ผู้ที่อยู่นอกทีมดึง `biggo-analytics/tangwong-art` ไม่ได้ คำสั่ง `pnpm art` จึงหยุดพร้อมข้อผิดพลาด repository นี้ไม่รวมภาพเกมของเว็บ
โดย [`art.manifest`](art.manifest) ระบุภาพทุกไฟล์ที่ web client ต้องใช้พร้อมขนาด จึงวาดภาพตัวแทนแทนได้

```bash
pnpm art --placeholders
```

ภาพตัวแทนแต่ละภาพเป็นตารางหมากรุกสีเทาโปร่งแสงขนาดตรงกับภาพจริง เมื่อมีภาพตัวแทนแล้ว `pnpm dev`, `pnpm build`, `pnpm test`
และ `pnpm e2e` ใช้ได้ทั้งหมด แต่ตัวละคร ห้อง และเฟอร์นิเจอร์ทุกชิ้นจะเป็นสี่เหลี่ยมสีเทา จึงดูหน้าตาของการเปลี่ยนแปลงไม่ได้
ห้าม deploy ภาพตัวแทน และ `pnpm art` จะแทนที่ภาพตัวแทนด้วยภาพจริงเมื่อได้รับสิทธิ์

pull request จาก fork ไม่ได้รับ secret เช่นกัน job `check` และ `e2e` จึงใช้ภาพตัวแทนด้วย และ maintainer จะตรวจหน้าตากับภาพจริง
ก่อน merge ผู้ที่ต้องการรันเกมฉบับเต็มของตนเองต้องมีภาพของตนเองตามพาธและขนาดใน `art.manifest`
หรือมีสัญญาอนุญาตของชุดภาพ LimeZu เอง รายละเอียดอยู่ใน [`docs/art.md`](docs/art.md) และ [`NOTICE.md`](NOTICE.md)

---

## คำสั่งในโปรเจกต์

รันคำสั่งต่อไปนี้ที่ root ของ repository รายการตรงกับ `package.json`

| คำสั่ง                   | หน้าที่                                                                                                                                          |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm dev`             | รัน Vite dev server และ `wrangler dev` พร้อมกัน (Turborepo)                                                                                      |
| `pnpm start`           | build web client แล้วให้ Worker ในเครื่องเสิร์ฟที่พอร์ต 8787                                                                                           |
| `pnpm build`           | build ทุกแพ็กเกจที่มีขั้น build (คือ web client)                                                                                                      |
| `pnpm run wasm:build`  | คอมไพล์ Rust เป็น Wasm และสร้างไฟล์ประกาศชนิดข้อมูล TypeScript สำหรับ Worker                                                                          |
| `pnpm run wasm:test`   | ตรวจรูปแบบด้วย rustfmt รันเทสต์ Rust แบบ native และตรวจด้วย Clippy                                                                                 |
| `pnpm test`            | unit test และ integration test พร้อมวัด coverage ในทุกแพ็กเกจ (แพ็กเกจ web จะ build และรัน PWA test ด้วย)                                            |
| `pnpm e2e`             | end-to-end test ด้วย Playwright บน Chrome และ WebKit โดยเปิด Worker ของตัวเองที่พอร์ต 8788 หรือตาม `E2E_PORT`                                        |
| `pnpm e2e:sfu`         | จำลองไมค์และ SFU ใน Chrome 9 คน แล้วลดเหลือ 8 คนเพื่อตรวจการกลับไปใช้ mesh                                                                           |
| `pnpm load:test`       | ตรวจการส่งข้อมูลในบ้านทดสอบแยก รวมไคลเอนต์รุ่นเก่า                                                                                                    |
| `pnpm typecheck`       | `tsc --noEmit` ในทุกแพ็กเกจ                                                                                                                     |
| `pnpm lint`            | `biome check .`: lint ตรวจ format และลำดับ import                                                                                              |
| `pnpm format`          | จัด format ด้วย Biome                                                                                                                           |
| `pnpm check`           | รัน `architecture`, `lint`, `typecheck`, `test`, `recovery:drill` และ `e2e` ตามลำดับ                                                            |
| `pnpm run deploy`      | build web client แล้วสั่ง `wrangler deploy` ด้วยมือ ต้องใช้ `pnpm run deploy` เพราะ `pnpm deploy` เป็นคำสั่งอื่นของ pnpm ตามปกติ CI จะ deploy `main` ให้เอง |
| `pnpm smoke <url>`     | smoke test แบบอ่านอย่างเดียวกับเว็บที่ deploy แล้ว (`scripts/smoke.mjs`)                                                                              |
| `pnpm admin <command>` | เครื่องมือผู้ดูแลระบบ: `houses`, `house <id>`, `delete <id> --yes`, `forget <house> <uid> --yes`, `forget-account <uid> --yes`                      |
| `pnpm vapid`           | สร้าง key ของ Web Push และเก็บเป็น secret `VAPID_PRIVATE_KEY` ของ Worker (`--local` เขียนลง `.dev.vars`, `--rotate` เปลี่ยน key)                    |
| `pnpm art`             | คัดลอก pixel art ส่วนตัว (`--check` เพื่อตรวจ, `--update` เพื่อขยับ `art.lock`, `--placeholders` เมื่อไม่มีสิทธิ์)                                           |

---

## การตั้งค่า

Worker อ่านตัวแปรทั่วไปจาก `apps/worker/wrangler.jsonc` (`vars`) และอ่าน secret จาก `apps/worker/.dev.vars` เมื่อรันในเครื่อง
หรือจาก `wrangler secret put` บน production secret ทุกตัวไม่บังคับ ยกเว้นตัวที่ระบุว่าจำเป็น

| ชื่อ                                                   | ประเภท            | หน้าที่                                                                    |
| ---------------------------------------------------- | ----------------- | ----------------------------------------------------------------------- |
| `SESSION_SECRET`                                     | secret, **จำเป็น** | ใช้ลงลายเซ็นคุกกี้ session และลิงก์ชวน (อย่างน้อย 32 อักขระ)                      |
| `ALLOWED_ORIGINS`                                    | var               | origin เพิ่มเติมที่เรียก API ได้ คั่นด้วยจุลภาค origin ของ Worker เองได้รับอนุญาตเสมอ |
| `APP_NAME`                                           | var               | ชื่อแอปที่แสดง (ค่าเริ่มต้น `ตั้งวง`)                                             |
| `TURN_KEY_ID`, `TURN_KEY_API_TOKEN`                  | secret            | TURN ของ Cloudflare Realtime สำหรับเครือข่ายที่เข้มงวด                        |
| `SFU_APP_ID`, `SFU_APP_SECRET`                       | secret            | Cloudflare Realtime SFU สำหรับคอลใหญ่ (ไม่บังคับ)                            |
| `ADMIN_TOKEN`                                        | secret            | เปิด `/api/admin` และ `pnpm admin` (อย่างน้อย 32 อักขระ)                    |
| `PRIVACY_CONTACT`                                    | secret            | อีเมลหรือลิงก์ `https://` สำหรับคำขอเรื่องข้อมูลส่วนบุคคล แสดงที่ `/privacy`         |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`           | secret            | ปุ่ม "Continue with Google"                                               |
| `LINE_LOGIN_CHANNEL_ID`, `LINE_LOGIN_CHANNEL_SECRET` | secret            | ปุ่ม "Continue with LINE"                                                 |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET`             | secret            | ปุ่ม "Continue with Facebook"                                             |
| `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`         | secret            | ปุ่ม "Continue with Discord"                                              |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`     | secret            | ปุ่ม "Continue with Microsoft"                                            |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`           | secret            | ปุ่ม "Continue with GitHub"                                               |
| `LINE_BOT_CHANNEL_SECRET`, `LINE_BOT_ACCESS_TOKEN`   | secret            | การแจ้งเตือนในกลุ่ม LINE                                                    |
| `YOUTUBE_API_KEY`                                    | secret            | ค้นหาเพลงด้วยคำในแผงเพลงของบ้าน                                            |
| `VAPID_PRIVATE_KEY`                                  | secret            | การแจ้งเตือนผ่าน Web Push (ตั้งด้วย `pnpm vapid`)                             |

binding ใน `wrangler.jsonc` ได้แก่ Durable Objects `SPACE`, `TABLE`, `DUMMY`, `BANK`, `FILES`, `ACCOUNTS` และ
`DIRECTORY`, ตัวจำกัดอัตรา `LIMITER` (30 คำขอต่อ 60 วินาทีต่อผู้ใช้และต่อกลุ่มคำสั่ง) และ `CF_VERSION_METADATA`
(เวอร์ชันที่ `/api/health` รายงาน) static asset มาจาก `apps/web/dist` โดยส่งกลับหน้าแอปเมื่อไม่พบไฟล์ (single-page app)
และคำขอ `/api/*` ถึง Worker ก่อนเสมอ ตัวแปร `E2E_*` ใช้กับ server ของ end-to-end test เท่านั้น และห้ามตั้งบน production

กติกาบ้านของแต่ละเกมกำหนดและตรวจสอบในแพ็กเกจของเกมนั้น เช่น
[`packages/game-pokdeng/src/rules.ts`](packages/game-pokdeng/src/rules.ts) เจ้าของบ้านและผู้มีสิทธิ์จัดวงเกมเปลี่ยนกติกาของแต่ละวงได้ในแอป

ข้อมูลอ้างอิงฉบับเต็ม รวมถึง secret ของ CI (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ART_DEPLOY_KEY`)
และตัวแปรสภาพแวดล้อมของสคริปต์ต่าง ๆ อยู่ใน [`docs/configuration.md`](docs/configuration.md)

---

## การทดสอบ

```bash
pnpm run wasm:test
pnpm lint && pnpm typecheck && pnpm test
pnpm --filter @tangwong/web exec playwright install webkit   # ครั้งแรกครั้งเดียว สำหรับโปรเจกต์ WebKit
pnpm e2e                                                      # หรือ pnpm e2e --project=chrome
```

| ชุดทดสอบ     | ตำแหน่ง                                        | ครอบคลุม                                                                                                                                                                                                                                         |
| ----------- | --------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| กติกาเกม     | `packages/game-*/test`, `packages/games/test` | ทุกโมดูลเกมผ่านชุดตรวจสัญญา `@tangwong/game-sdk/testing` (บอทเล่นจนจบรอบ มุมมองไม่มีความลับ state บันทึกและโหลดกลับได้ ชิปไม่หายหรือเกิน การเปลี่ยนกติการอให้จบตา และ seed เดียวกันได้เกมเดียวกัน) รวมถึงกติกา บอท การคิดแต้ม การตรวจการแจกไพ่ และ property test ด้วย fast-check |
| Protocol    | `packages/protocol/test`                      | schema ของข้อความ ขีดจำกัดขนาด การเดินแบบ binary ผังบ้าน ห้องสำเร็จรูป และรุ่นของแผนที่                                                                                                                                                                      |
| ห้องประชุม    | `packages/meeting/test`                       | ลำดับและเวลาของ standup อัปเดตแบบเขียน วาระและงานที่ต้องทำ การยกมือ เวลา Daily และการลบข้อมูล                                                                                                                                                            |
| Rust / Wasm | `apps/worker/rust/src`, `apps/worker/test`    | ทดสอบ Rust โดยตรง ตรวจ Clippy เทียบผลกับ TypeScript ใน workerd จับเวลาใน Node และจำลองโหลดในบ้านแยก                                                                                                                                                 |
| Worker      | `apps/worker/test` รันใน `workerd`             | session การตรวจ CSRF และ origin บ้าน ลิงก์ชวนและบทบาท บ้านแบบ real time แชท โต๊ะและบอท ledger ชิปและการยืม ไฟล์ ห้องประชุม การสร้างห้อง เพลง การเข้าสู่ระบบกับผู้ให้บริการจำลอง LINE, Web Push และ API ของผู้ดูแลระบบ                                                  |
| Web unit    | `apps/web/test` ใช้ happy-dom                  | API client การเชื่อมต่อบ้านและโต๊ะกับ WebSocket จำลอง สื่อ ผังโลกและเครื่องมือ และตัวช่วยด้านภาพ                                                                                                                                                               |
| PWA         | `apps/web/scripts/pwa.test.mjs`               | manifest ไอคอน ไม่มี inline script การลงทะเบียน service worker รายการ precache header ของ CSP และไม่มีภาพ pilot ใน build                                                                                                                             |
| End-to-end  | `apps/web/e2e` บน Chrome และ WebKit           | ผู้ใช้สองคนบนเบราว์เซอร์จริง: บ้านและลิงก์ชวน แชท เสียงที่เชื่อมต่อ WebRTC จริง การแชร์หน้าจอ ทุกเกม ห้องประชุม การสร้างและแต่งบ้าน เพลง การแจ้งเตือน ความเป็นส่วนตัว และหน้าจอมือถือ                                                                                           |

**มีการวัดและบังคับ coverage** คำสั่ง `pnpm test` จะล้มเมื่อ coverage ต่ำกว่าเกณฑ์ที่ตั้งไว้ในไฟล์ตั้งค่า Vitest ของแต่ละแพ็กเกจ
แพ็กเกจเกม `packages/meeting` และ `packages/protocol` ใช้ coverage แบบ V8 ส่วน `apps/worker` ใช้ Istanbul
เพราะเก็บ coverage แบบ V8 ภายใน `workerd` ไม่ได้ และ `apps/web` ใช้ V8 กับตรรกะ คอมโพเนนต์ และ canvas
Playwright ทดสอบการใช้งานผ่านหน้าจอ ส่วน GitHub Actions รันเทสต์ Rust แบบ native แยกต่างหาก

ชุด end-to-end ใช้อุปกรณ์สื่อจำลองในทั้งสองเบราว์เซอร์ จึงไม่ต้องมีกล้องหรือไมโครโฟน WebKit ในที่นี้เป็นรุ่นของ Playwright
ไม่ใช่ Safari โดยตรง การทดสอบบน iPhone จริงจึงยังมีประโยชน์ CI แบ่งชุดทดสอบเป็น 8 shard และหลัง deploy ทุกครั้ง
`pnpm smoke` จะตรวจเว็บที่ใช้งานจริง

คู่มือการทดสอบฉบับเต็มอยู่ใน [`docs/testing.md`](docs/testing.md) และการเขียน test ของเกมอยู่ใน
[`docs/games/testing.md`](docs/games/testing.md)

---

## การ deploy

เว็บของโปรเจกต์ deploy โดยอัตโนมัติ ทุกครั้งที่ merge เข้า `main` ระบบจะรัน CI ครบชุด และเมื่อผ่านจะ deploy ขึ้น production
แล้วรัน smoke test

| Workflow                                           | เมื่อใด                                                                  | หน้าที่                                                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [`apple.yml`](.github/workflows/apple.yml)         | เมื่อโครงการ Apple สคริปต์ตรวจหรือ workflow เปลี่ยนใน PR หรือ main และเมื่อสั่งเอง | ตรวจโครงการ Xcode รันเทส macOS และ build สำหรับ iPhone Simulator                                                                                |
| [`ci.yml`](.github/workflows/ci.yml)               | pull request, merge queue, push เข้า `main` หรือสั่งเอง                    | รัน `check` และ `kernels` พร้อมกัน เมื่อผ่านทั้งสองงานจึงรัน `e2e` 8 shard บน `main` จะรับรองที่มาของ build จากนั้น deploy และรัน smoke test                  |
| [`preview.yml`](.github/workflows/preview.yml)     | pull request จาก branch ใน repository นี้                                | อัปโหลด preview ชื่อ `pr-<n>` ด้วย `wrangler preview` รัน smoke test ใส่ลิงก์ในความเห็นของ PR และลบเมื่อปิด PR แต่ละ preview มี Durable Objects ว่างของตัวเอง |
| [`label.yml`](.github/workflows/label.yml)         | pull request                                                           | ติดป้ายให้ pull request สำหรับ release notes                                                                                                      |
| [`scorecard.yml`](.github/workflows/scorecard.yml) | การ push เข้า `main` และทุกสัปดาห์                                         | OpenSSF Scorecard                                                                                                                             |

การ deploy ฉบับของตนเอง (ต้องมีภาพ ดู [การ build โดยไม่มีภาพ](#การ-build-โดยไม่มีภาพ))

```bash
pnpm install
pnpm art
cd apps/worker
pnpm exec wrangler login
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))" | pnpm exec wrangler secret put SESSION_SECRET
cd ../..
pnpm run deploy        # ไม่ใช่ `pnpm deploy` ซึ่งเป็นคำสั่งอื่นของ pnpm
```

ก่อน deploy ครั้งแรก **ต้องแก้หรือลบ `routes` ใน `apps/worker/wrangler.jsonc`** เพราะค่านี้ระบุ custom domain ของโปรเจกต์
เมื่อไม่มี `routes` Worker จะให้บริการที่ `https://tangwong.<your-subdomain>.workers.dev` ตรวจ `https://<host>/api/health`
แล้วสร้างบ้านและชวนอุปกรณ์เครื่องที่สองเข้ามา

- **ย้อนเวอร์ชัน:** `cd apps/worker && pnpm exec wrangler rollback` ข้อมูลใน Durable Objects ยังอยู่ครบ
- **เครื่องมือผู้ดูแลระบบ:** ตั้ง `ADMIN_TOKEN` เก็บ token เดียวกันไว้ใน `~/.tangwong-admin-token` (หรือ
  `TANGWONG_ADMIN_TOKEN`) แล้วใช้ `pnpm admin` ตัวแปร `TANGWONG_URL` ใช้เลือกเว็บที่จะจัดการ
- **Web Push:** `pnpm vapid` สร้าง key และเก็บเป็น secret โดยไม่แสดง key ออกมา

รายการตรวจฉบับเต็มอยู่ใน [`docs/DEPLOY.md`](docs/DEPLOY.md) การตั้ง secret ของ CI, preview, การรีวิว และการย้อนเวอร์ชัน
อยู่ใน [`docs/MAINTAINING.md`](docs/MAINTAINING.md)

---

## โมเดลความปลอดภัย

หัวข้อนี้เป็นบทสรุป โมเดลฉบับเต็มและขั้นตอนการรายงานช่องโหว่อยู่ใน [`SECURITY.md`](SECURITY.md)

- **ตัวตน** คุกกี้ `tw_session` เป็นข้อมูลที่ลงลายเซ็นด้วย HMAC-SHA256 ตั้งค่า `HttpOnly`, `SameSite=Lax` และ `Secure`
  เมื่อใช้ HTTPS ระบบไม่มีรหัสผ่าน
- **การให้สิทธิ์** ทุกคำขอที่เกี่ยวกับบ้านตรวจความเป็นสมาชิกใน SpaceDO ตัวตนส่งถึง Durable Objects ผ่าน header `x-tw-*`
  ที่ Worker ตั้งเองหลังลบ header ชื่อเดียวกันที่ client ส่งมา โต๊ะไม่เชื่อ id ผู้เล่นที่อยู่ในข้อความ
- **CSRF และการขโมย WebSocket ข้ามเว็บ** ตรวจ header `Origin` ในทุกคำขอที่เปลี่ยนสถานะและทุกการ upgrade เป็น WebSocket
  body ของคำขอต้องเป็น `application/json` และไม่เกิน 8 KB ยกเว้นการอัปโหลดไฟล์ (`application/octet-stream` ไม่เกิน
  10 MB) และ webhook ของ LINE (ไม่เกิน 64 KB)
- **ข้อมูลขาเข้า** ทุกข้อความผ่านการตรวจด้วย schema ของ Valibot ที่มีเวอร์ชันและจำกัดขนาด (โต๊ะ 4 KiB บ้าน 16 KiB การเจรจา SFU ในคอลที่ได้รับอนุญาตสูงสุด 256 KiB) และปฏิเสธอักขระควบคุม
- **จำกัดอัตรา** ข้อความในบ้าน 20 ข้อความต่อวินาที (80 สำหรับ signalling ของ WebRTC) ข้อความในโต๊ะ 20 ข้อความต่อวินาที
  การเดินไม่เกิน 10 Hz และการเขียนผ่าน API 30 ครั้งต่อนาทีต่อผู้ใช้และต่อกลุ่มคำสั่ง
- **Header** Content Security Policy แบบเข้มงวดด้วย `script-src 'self'` และไม่มี inline script แหล่งภายนอกมีเพียง beacon
  ของ Cloudflare Web Analytics, player และภาพตัวอย่างของ YouTube สำหรับเพลงในบ้าน และ Google Fonts นอกจากนี้มี
  `frame-ancestors 'none'`, `nosniff`, `Referrer-Policy`, COOP และ `Permissions-Policy`
  ([`apps/web/public/_headers`](apps/web/public/_headers)) และคำตอบของ API เป็น `no-store`
- **ความเป็นส่วนตัวของสื่อ** การต่อตรงเข้ารหัสระหว่างเครื่อง ส่วน SFU เข้ารหัสแต่ละขาระหว่างเบราว์เซอร์กับ Cloudflare ตั้งวงไม่เก็บไฟล์เสียงหรือวิดีโอ เมื่อเปิดบริการถอดเสียงประชุม ระบบจะถอดเสียงไมค์ที่เปิดให้ห้องได้ยินโดยอัตโนมัติ คนที่อยู่ในห้องดู[ข้อความย้อนหลัง](SECURITY.md)ได้สูงสุด 90 วัน ปิดไมค์จะส่งความเงียบ ปิดกล้องจะหยุดถ่ายภาพ
- **ไฟล์ที่แชร์** เข้าถึงได้เฉพาะสมาชิก แสดงในหน้าเว็บได้เฉพาะภาพแบบ raster ไฟล์อื่นทั้งหมดรวมถึง SVG และ HTML
  ส่งเป็นไฟล์ดาวน์โหลดพร้อม CSP แบบ sandbox, `nosniff` และนโยบาย resource แบบ same-origin
- **การเข้าสู่ระบบ (ไม่บังคับ)** ใช้ OpenID Connect พร้อม PKCE, state และ nonce เก็บตัวตนเป็น HMAC และ redirect ไปได้เฉพาะ
  พาธในเว็บเดียวกัน
- **ห่วงโซ่อุปทานของซอฟต์แวร์** `main` รับการเปลี่ยนแปลงผ่าน pull request เท่านั้น โดยปกติต้องได้รับอนุมัติจาก code owner
  และผ่านการตรวจทุกขั้น pull request จาก fork ไม่ได้รับ secret action ของบุคคลที่สามตรึงไว้ที่ commit
  และไฟล์บน production มี attestation ที่ลงลายเซ็นยืนยันที่มาของ build
  (`gh attestation verify <file> --repo biggo-analytics/tangwong`)

ข้อมูลที่ระบบเก็บและระยะเวลาการเก็บแสดงไว้ในหน้านโยบายความเป็นส่วนตัวของแอป (`/privacy`)

โปรดรายงานช่องโหว่เป็นการส่วนตัว ไม่ใช่ใน issue สาธารณะ ดู [`SECURITY.md`](SECURITY.md)

---

## การแจกไพ่อย่างยุติธรรม

ป๊อกเด้งใช้ **commit–reveal ร่วมกับการตัดไพ่ของผู้เล่น** ส่วนดัมมี่ใช้การผูกมัดแบบเดียวกันแต่ไม่มีการตัดไพ่

1. server สับไพ่ด้วย `crypto.getRandomValues` โดยใช้ rejection sampling จึงไม่มีความเอนเอียงจากการหารเอาเศษ
2. server เผยแพร่ `SHA-256(deck | salt)` ก่อนที่ผู้ใดจะเห็นไพ่
3. ผู้เล่นคนหนึ่งตัดไพ่ เคาะ หรือขอสับใหม่ได้หนึ่งครั้ง
4. เมื่อจบตา server เปิดเผยสำรับและ salt และ client ใดก็ได้รัน `verifyDeal` เพื่อตรวจว่าสำรับที่ผูกมัดไว้ การตัด
   และไพ่ที่แจกตรงกันทั้งหมด

client ได้รับเฉพาะไพ่ในมือของตนเท่านั้น test ตรวจว่าไม่มีไพ่ของผู้เล่นอื่น ลำดับสำรับ หรือ salt ปรากฏในข้อความใด ๆ
โค้ดอยู่ใน [`packages/game-sdk/src/cards.ts`](packages/game-sdk/src/cards.ts) และ
[ADR 0003](docs/adr/0003-commit-reveal-with-cut.md)

---

## ขีดจำกัดและโควตา

ค่าในตารางมาจากโค้ด ณ วันที่ 2026-12-10 คอลัมน์ที่มาระบุตำแหน่งในโค้ดไว้สำหรับตรวจค่าปัจจุบัน

| ขีดจำกัด                           | ค่า                                                                                                           | ที่มา                                                                      |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------ |
| การเชื่อมต่อที่เปิดอยู่ต่อบ้านหนึ่งหลัง       | 50                                                                                                           | `MAX_PEERS` ใน `apps/worker/src/space-do.ts`                             |
| รัศมีการส่งต่อการเดิน                 | 640 px                                                                                                       | `INTEREST_RADIUS` ใน `space-do.ts`                                       |
| รัศมีแชทคนใกล้                      | 160 px                                                                                                       | `NEAR_RADIUS` ใน `space-do.ts`                                           |
| วงเสียง                           | 24 ถึง 240 px ต่อคน (ค่าเริ่มต้น 112)                                                                              | `ring` ในข้อความ `state` ของ `packages/protocol/src/index.ts`             |
| การเชื่อมต่อเสียงและวิดีโอต่อคน         | mesh เลือก 8 คู่สายก่อน หากเปิด SFU คอลตั้งแต่ 9 คนรับได้สูงสุด 49 ไมค์ 8 กล้อง และ 4 จอแชร์                                | `MAX_MEDIA_LINKS` ใน `apps/web/src/world/engine.ts`                      |
| กลุ่มคุย                            | 8 คน นับรวมคำเชิญที่ยังไม่ตอบ                                                                                      | `MAX_GROUP` ใน `packages/protocol/src/index.ts`                          |
| ห้องประชุม                         | เก้าอี้ 8 ตัว วาระและงานที่ต้องทำอย่างละ 40 รายการ ไวท์บอร์ด 1,500 เส้น อัปเดตแบบเขียนเก็บ 14 วัน สรุป standup 10 ครั้งล่าสุด    | `packages/meeting/src/index.ts`                                          |
| ไฟล์ที่แชร์                          | ไฟล์ละ 10 MB บ้านละ 9.5 GB (แสดงในแอปเป็น 10 GB) เก็บไว้จนกว่าจะถูกลบ และบ้านที่เต็มจะปฏิเสธการอัปโหลดใหม่ด้วย `quota_full` | `MAX_FILE_BYTES`, `HOUSE_FILE_QUOTA` ใน `packages/protocol/src/index.ts` |
| ประวัติแชท                         | เก็บทั้งหมดจนกว่าผู้เขียนจะลบข้อมูลของตนหรือบ้านถูกลบ                                                                    | `space-do.ts`                                                            |
| โน้ต เส้นบนไวท์บอร์ดของบ้าน นัดที่ยังไม่ถึง | 60, 800, 30                                                                                                  | `space-do.ts`                                                            |
| ห้องแชท และของแต่งบ้านต่อบ้าน         | 20, 300                                                                                                      | `MAX_CHANNELS`, `MAX_DECOR` ใน `packages/protocol/src/index.ts`          |
| ชิปเริ่มต้น และชิปรายวัน               | 1,000 แล้วได้ 200 ต่อสมาชิกต่อวันตามเวลากรุงเทพฯ                                                                    | `START_CHIPS`, `DAILY_CHIPS` ใน `packages/protocol/src/index.ts`         |
| การยืมชิป                          | ครั้งละ 1 ถึง 5,000 ชิป คืนภายใน 1 ถึง 14 วัน ค้างได้ 3 รายการต่อคู่ และ 10 รายการต่อคน                                   | `packages/protocol/src/loan.ts`                                          |
| การค้นหาเพลง                      | 20 ครั้งต่อคนและ 40 ครั้งต่อ IP address ต่อวัน ภายในเพดานรายวันของทั้งเว็บ                                               | `apps/worker/src/directory-do.ts`                                        |

---

## หลักการของโปรเจกต์

- **ไม่มีเงินจริง** ใช้ชิปเท่านั้น ไม่มีการเติม การถอน หรือการชำระเป็นเงินบาท รายได้ในอนาคต (ถ้ามี) จำกัดเฉพาะของตกแต่ง
  หรือการสมัครสมาชิก
- **ไม่มีเกมการพนัน** แอปไม่มีเกมอย่างไฮโล ถั่ว น้ำเต้าปูปลา บาคาร่า หรือสล็อต และส่วนติดต่อผู้ใช้หลีกเลี่ยงคำศัพท์ของคาสิโน
  และการพนัน
- **ใช้ asset ที่มีสัญญาอนุญาต บันทึกไว้ และไม่แจกจ่ายต่อ** ไพ่ ชิป ไอคอน และเสียง วาดหรือสังเคราะห์ด้วยโค้ด ภาพบ้าน ห้อง
  ของแต่งบ้าน ประตู และตัวละคร มาจากชุดภาพของ LimeZu ที่ซื้อมา ซึ่งใช้ในเกมได้แต่ห้ามแจกจ่ายต่อ ภาพเหล่านี้จึงอยู่ใน
  repository ส่วนตัวและไม่เข้ามาใน repository นี้ CI จะล้มเมื่อมีการ commit ภาพ ลบภาพออกจาก trace ของการทดสอบก่อนอัปโหลด
  และกันภาพ pilot ไม่ให้เข้าไปใน build ที่ deploy asset ทุกชิ้นที่ไม่ใช่ของโปรเจกต์เองบันทึกไว้ใน
  [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)
- **ได้แรงบันดาลใจ แต่ไม่ลอกเลียน** ผลิตภัณฑ์ออฟฟิศเสมือนอื่นใช้เป็นกรณีศึกษาด้านความสามารถและประสบการณ์ผู้ใช้เท่านั้น
  ไม่มีการคัดลอกโค้ด sprite tileset เสียง ข้อความ โลโก้ หรือแบรนด์
- **ภาษา** แอปเป็นภาษาไทย เอกสารเขียนเป็นภาษาไทย และคู่มือหลักมีฉบับภาษาอังกฤษคู่กัน (`name.en.md`) โค้ด ชื่อไฟล์
  ข้อความ commit และชื่อ pull request เป็นภาษาอังกฤษ

---

## แผนงาน

สถานะ ณ วันที่ 2026-12-10 รายละเอียดอยู่ใน [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md) และรายการการเปลี่ยนแปลงอยู่ใน
[`CHANGELOG.md`](CHANGELOG.md)

- [x] บ้านพิกเซล ตัวละคร การเดิน อีโมต และห้องกระซิบ
- [x] เสียงตามระยะ วิดีโอเหนือหัว การแชร์หน้าจอ คอลทั้งบ้าน และ push-to-talk
- [x] แชท โน้ต ไวท์บอร์ด นัดวงพร้อมการตอบรับ และการเตือนให้พัก
- [x] ป๊อกเด้งพร้อมบอท การตัดและบีบไพ่ การแจกไพ่ที่ตรวจสอบได้ การดูย้อนหลัง และการ์ดไฮไลต์
- [x] คลังชิป ชิปรายวัน การโอน และลีก
- [x] session แบบผู้เยี่ยมชม ลิงก์ชวน บทบาท และการเชิญออก
- [x] PWA, CI ที่ deploy เมื่อ merge และ end-to-end test ที่ใช้ WebRTC
- [x] การแชร์ไฟล์ และวาดทายคำ
- [x] ดัมมี่พร้อมบอท
- [x] การเข้าสู่ระบบด้วย Google และ LINE (ไม่บังคับ) และการแจ้งเตือนในกลุ่ม LINE
- [x] การตั้งค่าวง และเกมแบบโมดูลบน table host ตัวเดียว
- [x] ห้องประชุมพร้อม Daily standup วาระ งานที่ต้องทำ และการล็อกห้อง
- [x] [พื้นที่ทีม](docs/team-hub.md) พร้อมสิทธิ์รายห้อง เปิดปิด 28 เครื่องมือ และ[เชื่อม Trello, GitHub, Slack และ LINE](docs/team-integrations.md)
- [x] การสร้างบ้าน: ที่ดิน ห้อง ทางเดิน ห้องสำเร็จรูป เจ้าของห้อง โต๊ะทำงาน และของแต่งบ้าน
- [x] เกมเพิ่มเติม: หมากฮอส หมากรุกสากล หมากรุกไทย และหาสายลับ
- [x] แชทแบบ Slack เพลงในบ้านจาก YouTube และหน้าต่างคอลแบบลอย
- [x] การยืมชิป และการแจ้งเตือนผ่าน Web Push
- [x] เสียงแยกตามห้อง กลุ่มคุย ตัวเปลี่ยนเสียง และการเล่นเกมบนโต๊ะจากทุกจุดในบ้าน
- [x] การเข้าสู่ระบบด้วย Facebook, Discord, Microsoft และ GitHub
- [x] [Cloudflare Realtime SFU](docs/adr/0024-realtime-sfu.md) สำหรับคอลทั้งบ้านและห้องประชุมตั้งแต่ 9 คน เมื่อเปิดใช้งาน
- [x] ธีมบ้าน 4 แบบ เจ้าของบ้านและเจ้าของร่วมดูตัวอย่างและเปลี่ยนได้ใน สมาชิก → ตั้งค่าบ้าน → ธีมบ้าน โดยโหมดกลางวันกลางคืนส่วนตัวและห้องที่สร้างเองยังคงเดิม
- [x] [เทศกาลของบ้าน 16 งาน](docs/festivals.md) พร้อมปฏิทินเวลาไทย กิจกรรมที่ช่วยกันทำ และสมุดสะสมของที่ระลึก
- [x] [ทดสอบโหลดในเครื่อง](docs/load-test.md) และ [จำลองมือถือกับเครือข่ายล่าช้า](docs/mobile-qa.md)
- [ ] ตรวจรับกับ Realtime SFU จริง มือถือจริง และเครือข่ายต่างบ้าน

---

## เอกสาร

ดัชนีเอกสารทั้งหมดซึ่งจัดตามกลุ่มผู้อ่านอยู่ใน [`docs/README.md`](docs/README.md)

| หัวข้อ                                        | ภาษาไทย                                                                                                             | ภาษาอังกฤษ                                                                                                                    |
| ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| จากไอเดียสู่ production (หน้าเดียว)              | [`docs/workflow.th.md`](docs/workflow.th.md)                                                                        | [`docs/workflow.en.md`](docs/workflow.en.md)                                                                                 |
| คู่มือการร่วมพัฒนา                               | [`CONTRIBUTING.md`](CONTRIBUTING.md)                                                                                | [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md)                                                                                   |
| การตั้งค่า: ตัวแปร secret และ binding           | [`docs/configuration.md`](docs/configuration.md)                                                                    | [`docs/configuration.en.md`](docs/configuration.en.md)                                                                       |
| การทดสอบ: unit, coverage, e2e, smoke และ CI | [`docs/testing.md`](docs/testing.md)                                                                                | [`docs/testing.en.md`](docs/testing.en.md)                                                                                   |
| ภาพส่วนตัวและการ build โดยไม่มีภาพ              | [`docs/art.md`](docs/art.md)                                                                                        | [`docs/art.en.md`](docs/art.en.md)                                                                                           |
| การ deploy                                  | [`docs/DEPLOY.md`](docs/DEPLOY.md)                                                                                  | [`docs/DEPLOY.en.md`](docs/DEPLOY.en.md)                                                                                     |
| การรีวิว การ merge และการปล่อยเวอร์ชัน           | [`docs/MAINTAINING.md`](docs/MAINTAINING.md)                                                                        | [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md)                                                                           |
| การเขียนเกมใหม่                               | [`docs/games/README.md`](docs/games/README.md)                                                                      | [`docs/games/README.en.md`](docs/games/README.en.md)                                                                         |
| ความปลอดภัย                                  | [`SECURITY.md`](SECURITY.md) (สองภาษา)                                                                              |                                                                                                                              |
| การขอความช่วยเหลือ                            | [`SUPPORT.md`](SUPPORT.md) (สองภาษา)                                                                                |                                                                                                                              |
| การกำกับดูแลโปรเจกต์และ maintainer             | [`GOVERNANCE.md`](GOVERNANCE.md) (สองภาษา)                                                                          |                                                                                                                              |
| แนวปฏิบัติของชุมชน                              | [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                                                          |                                                                                                                              |
| สถาปัตยกรรมและแผนภาพลำดับการทำงาน             | [ไทย](docs/design/architecture.md)                                                                                  | [English](docs/design/architecture.en.md)                                                                                    |
| Rust ใน Worker                              | [ไทย](docs/rust-wasm.md)                                                                                            | [English](docs/rust-wasm.en.md)                                                                                              |
| เทคโนโลยีที่ใช้และแผนที่โค้ด                       | [ไทย](docs/design/tech-stack.md)                                                                                    | [English](docs/design/tech-stack.en.md)                                                                                      |
| บันทึกการตัดสินใจด้านสถาปัตยกรรม (ADR)            |                                                                                                                     | [`docs/adr/README.md`](docs/adr/README.md)                                                                                   |
| การออกแบบระบบสร้างห้อง                        | [`docs/ROOM_BUILDER_PLAN.md`](docs/ROOM_BUILDER_PLAN.md)                                                            |                                                                                                                              |
| กติกาเกมและแหล่งอ้างอิง                         | [ป๊อกเด้ง](docs/design/games/pokdeng.md), [ดัมมี่](docs/design/games/dummy.md), [หมากรุกไทย](docs/design/games/makruk.md) |                                                                                                                              |
| ภาพรวมของแต่ละแพ็กเกจ                         |                                                                                                                     | [`apps/web`](apps/web/README.md), [`apps/worker`](apps/worker/README.md), [`packages/protocol`](packages/protocol/README.md) |
| แผนงาน                                      | [`docs/plan/ROADMAP.md`](docs/plan/ROADMAP.md)                                                                      |                                                                                                                              |
| บันทึกการเปลี่ยนแปลง                            |                                                                                                                     | [`CHANGELOG.md`](CHANGELOG.md)                                                                                               |
| บันทึกการทำงาน                                | [`DEVLOG.md`](DEVLOG.md)                                                                                            |                                                                                                                              |
| สัญญาอนุญาตของ asset                          | [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)                                                                  | [`NOTICE.md`](NOTICE.md)                                                                                                     |
| ต้นแบบ UI ฉบับแรก                             |                                                                                                                     | [`docs/design/mockups/tangwong-ui.html`](docs/design/mockups/tangwong-ui.html)                                               |

---

## การร่วมพัฒนา

ยินดีรับการร่วมพัฒนา เริ่มจากบทสรุปหน้าเดียว ([ภาษาไทย](docs/workflow.th.md), [English](docs/workflow.en.md))
แล้วอ่านคู่มือฉบับเต็ม ([ภาษาไทย](CONTRIBUTING.md), [English](CONTRIBUTING.en.md)) โดยสรุปมีขั้นตอนดังนี้

1. งานที่ใหญ่กว่าการแก้เล็กน้อย (ความสามารถใหม่ เกมใหม่ หรือการเปลี่ยน protocol หรือการเก็บข้อมูล) ให้เปิด issue ก่อน
2. ทำงานบน branch (สำหรับสมาชิกในทีม) หรือบน fork (สำหรับผู้อื่น) โดยเขียน test คู่กับการเปลี่ยนแปลง รัน
   `pnpm lint && pnpm typecheck && pnpm test` และรัน `pnpm e2e` ด้วยหากแก้ส่วนติดต่อผู้ใช้หรือ WebRTC
3. เปิด pull request และกรอกแบบฟอร์ม การตรวจ `check`, `e2e` และ `dependency-review` ต้องผ่าน branch ใน repository นี้
   จะได้ preview ที่ใช้งานได้จริงด้วย
4. code owner รีวิว เมื่อได้รับอนุมัติและผ่านการตรวจทั้งหมด pull request จะเข้า merge queue (ทดสอบซ้ำบน `main` ล่าสุด)
   แล้ว squash-merge **ทุกการ merge เข้า `main` จะ deploy ขึ้น production**

การเปลี่ยนแปลงเข้าสู่ `main` ผ่าน pull request เท่านั้น ไม่มีผู้ใด push เข้า `main` โดยตรง admin ของ repository merge pull
request ได้โดยไม่ต้องรอครบทุกเงื่อนไข ตามกติกาใน [`docs/MAINTAINING.md`](docs/MAINTAINING.md) ชื่อ pull request
จะกลายเป็น commit บน `main` จึงต้องเขียนเป็นภาษาอังกฤษในรูปคำสั่ง ("Add file sharing" ไม่ใช่ "Added file sharing")
ตรรกะของเกมต้องเป็น pure function และแยกหนึ่งแพ็กเกจต่อหนึ่งเกมตาม [`docs/games`](docs/games/README.md)
และการตัดสินใจด้านการออกแบบที่สำคัญให้บันทึกเป็น ADR ใหม่ใน `docs/adr/`

ผู้ร่วมพัฒนาจากนอกทีมดึงภาพไม่ได้ จึง build และ test ด้วยภาพตัวแทน CI ของ pull request จาก fork ก็เช่นกัน
(ดู [การ build โดยไม่มีภาพ](#การ-build-โดยไม่มีภาพ)) และ maintainer จะตรวจหน้าตากับภาพจริงก่อน merge

คำถามและไอเดียส่งได้ที่ [Discussions](https://github.com/biggo-analytics/tangwong/discussions) ดู
[`SUPPORT.md`](SUPPORT.md) ประกอบ วิธีการตัดสินใจและรายชื่อผู้ดูแลโปรเจกต์อยู่ใน [`GOVERNANCE.md`](GOVERNANCE.md)
โปรดปฏิบัติตาม[แนวปฏิบัติของชุมชน](CODE_OF_CONDUCT.md) และรายงานปัญหาด้านความปลอดภัยเป็นการส่วนตัวตามที่อธิบายไว้ใน
[`SECURITY.md`](SECURITY.md)

---

## สัญญาอนุญาต

[MIT](LICENSE) ลิขสิทธิ์ของ BigGo Analytics สัญญาอนุญาตนี้ครอบคลุมโค้ดใน repository นี้ และสิ่งที่โค้ดวาดหรือสังเคราะห์ขึ้นเอง
ได้แก่ sprite ที่วาดด้วยโค้ด เสียง และรายการคำศัพท์

**ส่วนที่ไม่อยู่ภายใต้ MIT License** และไม่อยู่ใน repository นี้ (ดู [`NOTICE.md`](NOTICE.md) และ
[`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md))

- pixel art ของ LimeZu ("Modern Interiors" และชุดที่เกี่ยวข้อง [limezu.itch.io](https://limezu.itch.io)) ได้แก่ บ้าน ห้อง
  พื้นและผนัง ของแต่งบ้าน ประตู ชิ้นส่วนตัวละคร และไอคอนแอปที่ประกอบจากชิ้นส่วนเหล่านั้น โปรเจกต์ได้รับอนุญาตให้ใช้ในเกม
  และห้ามแจกจ่ายต่อ สำเนาของ repository นี้จะ build web client ฉบับเต็มได้ก็ต่อเมื่อผู้ใช้จัดหาภาพของตนเองมาวางที่พาธเดียวกัน
- ตัวหมากรุกสากล ซึ่งใช้โดยได้รับอนุญาตจากศิลปิน และภาพต้นไม้ ซึ่งเป็นผลงานของเจ้าของโปรเจกต์ ทั้งสองส่วนไม่ได้เผยแพร่ภายใต้ MIT

ฟอนต์บนเว็บ (Anuphan, Kanit, Pixelify Sans) โหลดจาก Google Fonts ภายใต้ SIL Open Font License 1.1
และไม่ได้เป็นส่วนหนึ่งของ repository นี้

ติดต่อ: [info@biggo-analytics.com](mailto:info@biggo-analytics.com)
