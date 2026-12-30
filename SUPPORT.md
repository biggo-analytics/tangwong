# Support · การขอความช่วยเหลือ

> [English](#english) · [ภาษาไทย](#ภาษาไทย)

This file has an English section and a Thai section with the same content. เอกสารนี้มีเนื้อหาภาษาอังกฤษและภาษาไทยที่ตรงกัน

## English

TangWong is maintained by a small team. These channels help us answer you quickly and keep the answers useful to
others. You may write in Thai or English.

### Where to go

| You want to                                                 | Go to                                                                                                                                                                         |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Learn how to use the app                                    | The [user guides](docs/guide/README.en.md)                                                                                                                                    |
| Report a problem or suggest something from inside the app   | **แจ้งปัญหาหรือเสนอไอเดีย** ("Report an issue or suggest an idea") on the home page. You need no GitHub account. See [Reports from inside the app](#reports-from-inside-the-app). |
| Ask a question, discuss an idea, or show something you made | [GitHub Discussions](https://github.com/biggo-analytics/tangwong/discussions)                                                                                                 |
| Report a bug                                                | [New issue](https://github.com/biggo-analytics/tangwong/issues/new/choose) → bug report form                                                                                  |
| Suggest a feature                                           | [New issue](https://github.com/biggo-analytics/tangwong/issues/new/choose) → feature form. Check the [roadmap](docs/plan/ROADMAP.md) first.                                   |
| Suggest a new game                                          | [New issue](https://github.com/biggo-analytics/tangwong/issues/new/choose) → new game form. Read the [game guide](docs/games/README.en.md) first.                             |
| Report a security vulnerability                             | Privately, as described in [`SECURITY.md`](SECURITY.md). Never in a public issue.                                                                                             |
| Report behaviour that breaks the Code of Conduct            | Email [info@biggo-analytics.com](mailto:info@biggo-analytics.com), as described in [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                                 |
| Ask about personal data in the production app               | The contact on the app's `/privacy` page. You can also [erase your data yourself](#erasing-your-own-data).                                                                    |
| Contribute code or documentation                            | [`CONTRIBUTING.en.md`](CONTRIBUTING.en.md)                                                                                                                                    |

The issue forms are in [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/). Blank issues are turned off, so every
issue starts from one of the forms.

### Reports from inside the app

Everyone who has entered a name can send a report, with or without a linked account.

1. Press **แจ้งปัญหาหรือเสนอไอเดีย** ("Report an issue or suggest an idea") on the home page. In a house, open
   **อื่น ๆ** ("More") and press **แจ้ง/เสนอ** ("Report or suggest").
2. Choose a category, write up to 600 characters and add up to three pictures if they help.
3. Send it. The app shows a receipt number. The status and the answer of the team appear under **เรื่องที่ฉันแจ้ง**
   ("My reports") in the same window.

- One person can send five reports in 24 hours.
- Only the operators of the site can read a report. For a question whose answer helps other people too, use GitHub.
- When the team closes a report, its text and pictures are deleted. The result stays until 30 days after you sent the
  report, and a report that nobody closed is deleted at the same age.

### Erasing your own data

- **One house**: open **อื่น ๆ** ("More") and press **ออกและลบข้อมูลของฉัน** ("Leave and erase my data").
- **Everything**: open `/privacy` and press **ลบข้อมูลของฉันทั้งหมด** ("Erase all my data").

An owner first hands the house over to another member or deletes it. Neither step can be undone.

### Before you open an issue

- Search the [open and closed issues](https://github.com/biggo-analytics/tangwong/issues?q=is%3Aissue) and
  Discussions. Someone may have asked already.
- Report one problem per issue, with the steps to reproduce it, your device, your browser or the version of the app, and
  where it happened (production, a pull request preview, or your own copy).
- Do not post personal data, invite links, or screenshots that show other people's names or faces without their
  permission.

A maintainer reads new issues, labels them and replies. There is no guaranteed response time.

### What is supported

- **Production** at https://tangwong.biggo-analytics.dev. Every merge to `main` is deployed there, and bugs are fixed on
  `main` only. Releases on GitHub that are tagged with a date are summaries of `main`, not versions that are maintained
  separately.
- **The apps for Mac, Android and Windows**, offered on the home page under **ติดตั้งแอปตั้งวง** ("Get TangWong"). They open
  the production site, so most changes arrive without a new installation. Their own versions are the releases tagged
  `mac-v…`, `android-v…` and `windows-v…`. They need macOS 14 or later, Android 8 or later, or x64 Windows 10 (build 19041
  or later) or 11 with WebView2. On iPhone, add the site to the Home Screen from Safari.
- **Running TangWong yourself** ([`docs/DEPLOY.en.md`](docs/DEPLOY.en.md)) is supported on a best-effort basis. Ask in
  Discussions, and say which commit of `main` you run. Note that the pixel art is not in this repository: building
  the full web client needs read access to the private art repository. Without it, `pnpm art --placeholders` installs grey
  stand-ins for development and tests (see [`docs/art.en.md`](docs/art.en.md)).
- **Forks and modified copies** are not supported, but you are welcome to ask in Discussions.

---

## ภาษาไทย

ตั้งวงดูแลโดยทีมขนาดเล็ก ช่องทางด้านล่างช่วยให้เราตอบได้เร็ว และทำให้คำตอบเป็นประโยชน์ต่อผู้อื่นด้วย เขียนเป็นภาษาไทยหรือภาษาอังกฤษก็ได้

### ช่องทางตามเรื่อง

| ต้องการ                                  | ช่องทาง                                                                                                                                               |
| --------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| เรียนรู้วิธีใช้แอป                            | [คู่มือผู้ใช้](docs/guide/README.md)                                                                                                                       |
| แจ้งปัญหาหรือเสนอแนะจากในแอป               | ปุ่ม **แจ้งปัญหาหรือเสนอไอเดีย** ที่หน้าแรก ไม่ต้องมีบัญชี GitHub ดู[การแจ้งเรื่องจากในแอป](#การแจ้งเรื่องจากในแอป)                                                       |
| ถามคำถาม คุยเรื่องไอเดีย หรือแสดงผลงาน       | [GitHub Discussions](https://github.com/biggo-analytics/tangwong/discussions)                                                                        |
| แจ้งปัญหา (bug)                           | [เปิด issue ใหม่](https://github.com/biggo-analytics/tangwong/issues/new/choose) แล้วเลือกแบบฟอร์มแจ้งปัญหา                                                 |
| เสนอฟีเจอร์                               | [เปิด issue ใหม่](https://github.com/biggo-analytics/tangwong/issues/new/choose) แล้วเลือกแบบฟอร์มเสนอฟีเจอร์ โปรดดู [roadmap](docs/plan/ROADMAP.md) ก่อน     |
| เสนอเกมใหม่                              | [เปิด issue ใหม่](https://github.com/biggo-analytics/tangwong/issues/new/choose) แล้วเลือกแบบฟอร์มเสนอเกมใหม่ โปรดอ่าน[คู่มือเขียนเกม](docs/games/README.md)ก่อน |
| รายงานช่องโหว่ความปลอดภัย                  | แจ้งแบบส่วนตัวตาม [`SECURITY.md`](SECURITY.md) ห้ามแจ้งใน issue สาธารณะ                                                                                   |
| แจ้งพฤติกรรมที่ขัดกับหลักปฏิบัติ                  | อีเมล [info@biggo-analytics.com](mailto:info@biggo-analytics.com) ตาม [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md)                                      |
| สอบถามเรื่องข้อมูลส่วนบุคคลในแอปบน production | ช่องทางติดต่อในหน้า `/privacy` ของแอป และคุณ[ลบข้อมูลของตนเอง](#การลบข้อมูลของตนเอง)ได้                                                                        |
| ร่วมพัฒนาโค้ดหรือเอกสาร                     | [`CONTRIBUTING.md`](CONTRIBUTING.md)                                                                                                                 |

แบบฟอร์ม issue อยู่ใน [`.github/ISSUE_TEMPLATE/`](.github/ISSUE_TEMPLATE/) ระบบปิดการเปิด issue เปล่า ทุก issue จึงเริ่มจากแบบฟอร์มใดแบบฟอร์มหนึ่ง

### การแจ้งเรื่องจากในแอป

ทุกคนที่ตั้งชื่อแล้วแจ้งเรื่องได้ ไม่ว่าจะผูกบัญชีหรือไม่

1. กด **แจ้งปัญหาหรือเสนอไอเดีย** ที่หน้าแรก หรือในบ้านให้เปิด **อื่น ๆ** แล้วกด **แจ้ง/เสนอ**
2. เลือกหมวด เขียนข้อความไม่เกิน 600 ตัวอักษร และแนบรูปได้ไม่เกินสามรูปถ้าช่วยให้เข้าใจง่ายขึ้น
3. กดส่ง แอปจะแสดงเลขรับเรื่อง สถานะและคำตอบของทีมอยู่ที่แท็บ **เรื่องที่ฉันแจ้ง** ในหน้าต่างเดียวกัน

- แต่ละคนแจ้งได้ 5 เรื่องใน 24 ชั่วโมง
- ผู้ที่อ่านรายงานได้มีเฉพาะผู้ดูแลระบบของเว็บ คำถามที่คำตอบเป็นประโยชน์ต่อผู้อื่นด้วยควรถามบน GitHub
- เมื่อทีมปิดเรื่อง ข้อความและรูปของคุณจะถูกลบ ส่วนผลจะอยู่จนครบ 30 วันนับจากวันที่แจ้ง และเรื่องที่ยังไม่ได้ปิดจะถูกลบเมื่อครบกำหนดเดียวกัน

### การลบข้อมูลของตนเอง

- **เฉพาะบ้านหนึ่งหลัง** เปิด **อื่น ๆ** ในบ้านแล้วกด **ออกและลบข้อมูลของฉัน**
- **ทั้งหมด** เปิดหน้า `/privacy` แล้วกด **ลบข้อมูลของฉันทั้งหมด**

เจ้าของบ้านต้องโอนบ้านให้สมาชิกคนอื่นหรือลบบ้านก่อน ทั้งสองวิธีย้อนกลับไม่ได้

### ก่อนเปิด issue

- ค้นหาใน [issue ทั้งที่เปิดอยู่และปิดแล้ว](https://github.com/biggo-analytics/tangwong/issues?q=is%3Aissue) และใน Discussions เพราะอาจมีผู้ถามไว้แล้ว
- แจ้งหนึ่งปัญหาต่อหนึ่ง issue พร้อมขั้นตอนการทำซ้ำ อุปกรณ์ browser หรือรุ่นของแอปที่ใช้ และสถานที่ที่พบปัญหา (production, preview ของ pull request หรือสำเนาที่รันเอง)
- ห้ามใส่ข้อมูลส่วนบุคคล ลิงก์เชิญ หรือภาพหน้าจอที่เห็นชื่อหรือใบหน้าของผู้อื่นโดยไม่ได้รับอนุญาต

maintainer จะอ่าน issue ใหม่ ติด label และตอบกลับ แต่ไม่มีการรับประกันระยะเวลาตอบ

### สิ่งที่ได้รับการดูแล

- **Production** ที่ https://tangwong.biggo-analytics.dev ทุกการ merge เข้า `main` จะ deploy ขึ้นที่นี่ และการแก้ปัญหาทำบน `main` เท่านั้น release บน GitHub ที่ติดแท็กตามวันที่เป็นสรุปการเปลี่ยนแปลงของ `main` ไม่ใช่เวอร์ชันที่ดูแลแยกต่างหาก
- **แอปสำหรับ Mac, Android และ Windows** ดาวน์โหลดได้ที่หน้าแรก หัวข้อ **ติดตั้งแอปตั้งวง** แอปเปิดเว็บ production การเปลี่ยนแปลงส่วนใหญ่จึงมาถึงโดยไม่ต้องติดตั้งใหม่ รุ่นของตัวแอปคือ release ที่ติดแท็ก `mac-v…`, `android-v…` และ `windows-v…` ใช้ได้บน macOS 14 ขึ้นไป Android 8 ขึ้นไป และ Windows 10 (build 19041 ขึ้นไป) หรือ 11 แบบ x64 ที่มี WebView2 ส่วน iPhone ให้เพิ่มเว็บลงหน้าจอโฮมจาก Safari
- **การรันตั้งวงเอง** ([`docs/DEPLOY.md`](docs/DEPLOY.md)) ช่วยเหลือเท่าที่ทำได้ (best effort) โปรดถามใน Discussions และระบุ commit ของ `main` ที่ใช้ ทั้งนี้ภาพ pixel art ไม่ได้อยู่ใน repository นี้ การ build หน้าเว็บให้ครบต้องมีสิทธิ์อ่าน repository ภาพที่เก็บแบบส่วนตัว ถ้าไม่มีสิทธิ์ `pnpm art --placeholders` จะติดตั้งภาพตัวแทนสีเทาสำหรับการพัฒนาและการทดสอบ (ดู [`docs/art.md`](docs/art.md))
- **Fork และสำเนาที่แก้ไขเอง** ไม่อยู่ในขอบเขตการดูแล แต่ถามใน Discussions ได้
