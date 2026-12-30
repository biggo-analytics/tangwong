# เอกสารของตั้งวง (TangWong documentation)

> ภาษาไทย · หัวข้อและชื่อเอกสารมีภาษาอังกฤษกำกับ (headings and document names are also given in English)

หน้านี้รวมเอกสารทั้งหมดของ repository แบ่งตามกลุ่มผู้อ่าน เอกสารที่มีสองภาษาแสดงลิงก์ทั้งฉบับภาษาไทยและภาษาอังกฤษ เอกสารที่มีภาษาเดียวระบุภาษาไว้ในวงเล็บ ถ้าเนื้อหาในเอกสารขัดกับโค้ด ให้ถือโค้ดเป็นหลัก และแจ้งด้วย issue หรือ pull request

## ผู้เล่นและเจ้าของบ้าน (Players and hosts)

- [ติดตั้งและเผยแพร่แอป Mac ใช้งานบน iPhone และทดสอบใน Xcode](../apps/apple/README.md) (ไทย)
- **ภาพรวมของตั้งวง (Overview)**: [English](../README.md) · [ไทย](../README.th.md) ตั้งวงคืออะไร มีฟีเจอร์อะไร และเริ่มใช้งานอย่างไร
- **คู่มือสแตนด์อัปและติดตามงาน (Standup and work tracking guide)** [ไทย](design/office-brief.md) · [English](design/office-brief.en.md) ถอดเสียง สรุปงาน ขอคนช่วย และส่งต่องาน · [ต้นแบบแยกที่ใช้ข้อมูลสมมติ](../apps/web/office-brief-pilot.html)
- **แพ็กเกจและการใช้งาน (Plans and usage)** [ไทย](subscriptions.md) · [English](subscriptions.en.md)
- **เทศกาลของบ้าน (House festivals)** [ไทย](festivals.md) · [English](festivals.en.md)
- **มีอะไรใหม่ (What’s new)** [ไทย](updates.md) · [English](updates.en.md)
- **พื้นที่ทีมและผู้ดูแลห้อง (Team workspace and room administration)** [ไทย](team-hub.md) · [English](team-hub.en.md)
- **เครื่องมือองค์กรและตรวจรุ่น (Team modules and releases)** [ไทย](team-modules.md) · [English](team-modules.en.md)
- **เชื่อม Trello, GitHub, Slack และ LINE (Team integrations)** [ไทย](team-integrations.md) · [English](team-integrations.en.md)
- **ภาพรวมผู้บริหาร (Executive dashboard)** [ไทย](team-executive.md) · [English](team-executive.en.md)
- **กฎอัตโนมัติ (Workflow automation)** [ไทย](team-automation.md) · [English](team-automation.en.md)
- **ภาระงาน เวลา และต้นทุน (Workload and costs)** [ไทย](team-resources.md) · [English](team-resources.en.md)
- **ผู้ช่วยโครงการและการค้นหา (Local AI)** [ไทย](team-intelligence.md) · [English](team-intelligence.en.md)
- **นโยบายความเป็นส่วนตัว (Privacy notice)**: หน้า `/privacy` ในแอป (โค้ดอยู่ที่ `apps/web/src/ui/Privacy.tsx`) ข้อมูลที่เก็บ ระยะเวลาเก็บ และวิธีลบข้อมูลของตัวเอง
- **การขอความช่วยเหลือ (Support)**: [`SUPPORT.md`](../SUPPORT.md) (ไทยและอังกฤษในไฟล์เดียว) ช่องทางถามคำถามและแจ้งปัญหา
- **กติกาเกมที่ใช้ในตั้งวง (Game rules)**: [ป๊อกเด้ง](design/games/pokdeng.md), [ดัมมี่](design/games/dummy.md) และ [หมากรุกไทย](design/games/makruk.md) (ไทย) กติกาที่ค้นคว้าและเลือกใช้ พร้อมแหล่งอ้างอิง
- **สัญญาอนุญาตและภาพ (Licence and art notice)**: [`NOTICE.md`](../NOTICE.md) (อังกฤษ) และ [`LICENSE`](../LICENSE) สิ่งที่ MIT ครอบคลุม และสิ่งที่ไม่ครอบคลุม

## ผู้ร่วมพัฒนา (Contributors)

- [เพิ่มโมดูลเว็บ](modules.md) พร้อมสไตล์และเทส
- [ภาษา ธีม การติดตั้ง และการเข้าถึง](accessibility.md)
- [การประหยัดแบตเตอรี่ ปริมาณข้อมูล และผลวัดประสิทธิภาพ](performance.md)

- **คู่มือร่วมพัฒนา (Contributing guide)**: [ไทย](../CONTRIBUTING.md) · [English](../CONTRIBUTING.en.md) การตั้งเครื่อง การเปิด pull request และสิ่งที่ผู้รีวิวตรวจ
- **จากไอเดียถึง production (From idea to production)**: [ไทย](workflow.th.md) · [English](workflow.en.md) ขั้นตอนตั้งแต่เปิด issue จนถึง deploy
- **แนวปฏิบัติของชุมชน (Code of Conduct)**: [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) (ไทย) ข้อตกลงเรื่องการปฏิบัติต่อกันและช่องทางแจ้งเหตุ
- **การทดสอบ (Testing)**: [ไทย](testing.md) · [English](testing.en.md) unit test, coverage, e2e, smoke test และสิ่งที่ CI ตรวจ
- **คอลใหญ่ (Realtime SFU)** [ADR 0024](adr/0024-realtime-sfu.md) · [ทดสอบในเครื่อง](testing.md) · [Local tests](testing.en.md)
- **สมุดประจำบ้าน (House journal)** [ADR 0026](adr/0026-house-journal.md) · [กติกาและเข็มกลัด](../packages/protocol/src/journal.ts)
- **ทดสอบโหลด (Load testing)** [ไทย](load-test.md) · [English](load-test.en.md) จำลองผู้ใช้หลายบ้านบน Worker ในเครื่องและตรวจการรับส่งข้อมูล
- **แนวทางพัฒนาแอป iPhone (iPhone development proposal)** [ไทย](design/iphone-plan.md) · [English](design/iphone-plan.en.md)
- **มือถือและเครือข่าย (Mobile and network testing)** [ไทย](mobile-qa.md) · [English](mobile-qa.en.md) แยกการจำลองออกจากการทดสอบด้วยเครื่องจริง
- **การตั้งค่า (Configuration)**: [ไทย](configuration.md) · [English](configuration.en.md) ตัวแปร secret binding และ `.dev.vars` ทั้งหมด
- **ภาพ pixel art (Pixel art)**: [ไทย](art.md) · [English](art.en.md) ที่มาของภาพ วิธีดึงภาพด้วย `pnpm art` และสิ่งที่คนนอกที่ไม่มีสิทธิ์เข้าถึงภาพ build ได้
- **สถาปัตยกรรม (Architecture)**: [ไทย](design/architecture.md) · [English](design/architecture.en.md) ส่วนประกอบของระบบและการไหลของข้อมูล
- **คู่มือ Rust บนเว็บและ Worker** [ไทย](rust-wasm.md) · [English](rust-wasm.en.md)
- **Rust และ WebAssembly ใน Worker** [ไทย](adr/0034-rust-wasm.md) · [English](adr/0034-rust-wasm.en.md)
- **การแปลง PCM ในคอนเทนเนอร์ถอดเสียงส่วนตัว** [ไทย](adr/0035-private-pcm.md) · [English](adr/0035-private-pcm.en.md)
- **เซิร์ฟเวอร์ MCP แบบอ่านอย่างเดียวสำหรับผู้ช่วย AI** [ไทย](adr/0036-mcp-read-only.md) · [English](adr/0036-mcp-read-only.en.md)
- **บอร์ดงาน (แบบ Trello) ในบ้าน** [ไทย](adr/0038-task-boards.md) · [English](adr/0038-task-boards.en.md)
- **บอร์ดแบบ Agile: Sprint โปรเจกต์ และคำสั่งอัตโนมัติ** [ไทย](adr/0050-agile-boards.md) · [English](adr/0050-agile-boards.en.md)
- **จากประชุมถึงการ์ดงาน (From a meeting to task cards)** [ไทย](adr/0051-meeting-to-boards.md) · [English](adr/0051-meeting-to-boards.en.md)
- **การ์ดเงา การ์ดใบเดียวที่แสดงได้หลายที่ (Mirror cards)** [ไทย](adr/0052-mirror-cards.md) · [English](adr/0052-mirror-cards.en.md)
- **โมดูลผังบ้านและเสียงบนเว็บ** [ไทย](adr/0039-browser-wasm.md) · [English](adr/0039-browser-wasm.en.md)
- **ไฟล์แนบของบอร์ดงาน** [ไทย](adr/0041-task-attachments.md) · [English](adr/0041-task-attachments.en.md)
- **Tech stack**: [ไทย](design/tech-stack.md) · [English](design/tech-stack.en.md) เครื่องมือและไลบรารีที่ใช้ พร้อมเหตุผล
- **Web client (`apps/web`)**: [`apps/web/README.md`](../apps/web/README.md) (อังกฤษ) โครงสร้างของแอปฝั่ง browser
- **Worker (`apps/worker`)**: [`apps/worker/README.md`](../apps/worker/README.md) (อังกฤษ) API และ Durable Objects ฝั่ง server
- **Protocol (`packages/protocol`)**: [`packages/protocol/README.md`](../packages/protocol/README.md) (อังกฤษ) schema ของข้อความระหว่าง client กับ server
- **ห้องประชุม (`packages/meeting`)**: [`packages/meeting/README.md`](../packages/meeting/README.md) (ไทย) reducer ของห้องประชุม
- **คำแนะนำสำหรับ Claude Code (Guidance for Claude Code)**: [`CLAUDE.md`](../CLAUDE.md) (อังกฤษ) คำสั่งที่ใช้บ่อย ภาพรวมสถาปัตยกรรม และกติกาของ repository ที่ AI coding agent ต้องทำตาม
- **แบบฟอร์ม pull request และ issue (Templates)**: [PR template](../.github/PULL_REQUEST_TEMPLATE.md) และ [issue forms](../.github/ISSUE_TEMPLATE/) สิ่งที่ต้องกรอกเมื่อเปิด pull request หรือ issue

## ผู้เขียนเกม (Game authors)

- **ระบบเกมแบบโมดูล (Game modules)**: [ไทย](games/README.md) · [English](games/README.en.md) ภาพรวมและจุดเริ่มต้นของการเขียนเกม
- **สร้างเกมใหม่ (Creating a game)**: [ไทย](games/creating-a-game.md) · [English](games/creating-a-game.en.md) ขั้นตอนเพิ่มเกมตั้งแต่ต้นจนจบ
- **สัญญาของโมดูล (Module contract)**: [ไทย](games/module-contract.md) · [English](games/module-contract.en.md) ช่องทั้งหมดของ `GameModule` และกฎที่ต้องทำตาม
- **การทดสอบเกม (Testing a game)**: [ไทย](games/testing.md) · [English](games/testing.en.md) `checkGameModule` และ e2e ของเกม
- **UI kit ของเกม (Game UI kit)**: [ไทย](games/ui-kit.md) · [English](games/ui-kit.en.md) ชิ้นส่วนหน้าจอที่หน้าจอเกมใช้ได้
- **Game SDK (`packages/game-sdk`)**: [ไทย](../packages/game-sdk/README.md) · [English](../packages/game-sdk/README.en.md) สัญญาและเครื่องมือที่ทุกเกมใช้
- **ทะเบียนเกม (`packages/games`)**: [`packages/games/README.md`](../packages/games/README.md) (ไทย) รายการเกมที่ติดตั้งและวาดทายคำ
- **โมดูลเกมแต่ละเกม (Game packages)** (ไทย): [โอเอ็กซ์ (แม่แบบ)](../packages/game-xo/README.md), [ป๊อกเด้ง](../packages/game-pokdeng/README.md), [ดัมมี่](../packages/game-dummy/README.md), [หมากฮอส](../packages/game-hos/README.md), [หมากรุกสากล](../packages/game-chess/README.md), [หมากรุกไทย](../packages/game-makruk/README.md) และ [หาสายลับ](../packages/game-spy/README.md)

## ผู้ดูแลและผู้ให้บริการ (Maintainers and operators)

- [การยืนยันตัวตนของหน้าติดตามระบบ](adr/0027-admin-monitor.md)
- [หน้าสรุปผู้ดูแล การรับเรื่อง และการเปิดปิดฟีเจอร์](operations.md)
- [สิทธิ์และประวัติการเปลี่ยนแปลงในบ้าน](house-security.md) · [Session and file security](security-review.md)
- [ผลทดสอบโหลดและแบบจำลอง](capacity.md) · [Staging การตรวจระบบ และ rollback](delivery.md) · [Data recovery](recovery.md)

- **คู่มือ maintainer (Maintainer guide)**: [ไทย](MAINTAINING.md) · [English](MAINTAINING.en.md) การรีวิว การ merge การ deploy secret และการแก้ปัญหาเมื่อ production พัง
- **การ deploy (Deploying)**: [ไทย](DEPLOY.md) · [English](DEPLOY.en.md) การตั้งบัญชี Cloudflare secret และฟีเจอร์ที่ไม่บังคับ
- **บริการถอดเสียงไทยบน GPU และร่างสรุปด้วย Pathumma (Thai speech and meeting summaries)** [ไทย](../apps/asr/README.th.md) · [English](../apps/asr/README.md) · [ADR 0044](adr/0044-gpu-speech.md) · [English ADR](adr/0044-gpu-speech.en.md) · [ADR 0046 สรุปแยกตามผู้พูด](adr/0046-speaker-recaps.md) · [Speaker recaps](adr/0046-speaker-recaps.en.md)
- **เปรียบเทียบการถอดเสียง สรุปงาน และการแก้บอร์ดงานภาษาไทย (Thai speech, recap and task change benchmarks)** [ไทย](../apps/asr/benchmarks/README.th.md) · [English](../apps/asr/benchmarks/README.md)
- **การบริหารโครงการ (Governance)**: [`GOVERNANCE.md`](../GOVERNANCE.md) (ไทยและอังกฤษในไฟล์เดียว) บทบาท การตัดสินใจ และการเป็น maintainer
- **นโยบายความปลอดภัย (Security policy)**: [`SECURITY.md`](../SECURITY.md) (ไทยและอังกฤษในไฟล์เดียว) วิธีแจ้งช่องโหว่และเวอร์ชันที่ได้รับการแก้ไข
- **สัญญาอนุญาตของ asset (Asset licences)**: [`ASSET_LICENSES.md`](ASSET_LICENSES.md) (ไทย สรุปภาษาอังกฤษอยู่ใน [`NOTICE.md`](../NOTICE.md)) สัญญาอนุญาตของภาพ ฟอนต์ และ asset อื่น
- **บันทึกการเปลี่ยนแปลง (Changelog)**: [`CHANGELOG.md`](../CHANGELOG.md) (อังกฤษ) การเปลี่ยนแปลงสำคัญเรียงตามวันที่

## บันทึกการออกแบบและการวางแผน (Design records and planning)

- **บันทึกการตัดสินใจ (Architecture decision records)**: [`adr/README.md`](adr/README.md) (ไทย) รายการ ADR ทั้งหมด สถานะ และแม่แบบสำหรับเขียน ADR ใหม่
- **แผนการพัฒนา (Roadmap)**: [`plan/ROADMAP.md`](plan/ROADMAP.md) (ไทย) milestone และงานถัดไปพร้อมสถานะ
- **แผนระบบสร้างห้อง (Room builder plan)**: [`ROOM_BUILDER_PLAN.md`](ROOM_BUILDER_PLAN.md) (ไทย) แผนออกแบบเดิมและสถานะการทำเทียบกับโค้ด
- **ต้นแบบหน้าตา (UI prototype)**: [`design/mockups/tangwong-ui.html`](design/mockups/tangwong-ui.html) ต้นแบบ UI v3 ไฟล์เดียวที่ใช้เป็นสเปกหน้าตา
- **บันทึกการพัฒนา (Development log)**: [`DEVLOG.md`](../DEVLOG.md) (ไทย) บันทึกงานรายวันของ maintainer
