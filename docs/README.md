# เอกสารของตั้งวง (TangWong documentation)

> ภาษาไทย · หัวข้อและชื่อเอกสารมีภาษาอังกฤษกำกับ (headings and document names are also given in English)

หน้านี้รวมเอกสารทั้งหมดของ repository แบ่งตามกลุ่มผู้อ่าน เอกสารที่มีสองภาษามีลิงก์ทั้งสองฉบับ ช่องที่เป็น – หมายถึงยังไม่มีฉบับภาษานั้น ถ้าเนื้อหาในเอกสารขัดกับโค้ด ให้ถือโค้ดเป็นหลัก และแจ้งด้วย issue หรือ pull request

## เริ่มจากสิ่งที่อยากทำ (Start here)

| อยากทำอะไร (I want to)                       | เปิดอ่าน (Read)                                                                        |
| -------------------------------------------- | ------------------------------------------------------------------------------------ |
| ใช้บ้านครั้งแรก (use a house for the first time) | [คู่มือการใช้งาน](guide/README.md) · [User guide](guide/README.en.md)                    |
| ดูแลบ้านของทีม (look after a team's house)      | [สำหรับเจ้าของบ้าน](guide/house-owner.md) · [For house owners](guide/house-owner.en.md) |
| รู้จักโปรเจกต์ (get to know the project)         | [README ภาษาไทย](../README.th.md) · [README in English](../README.md)                |
| รันและแก้โค้ด (run and change the code)         | [คู่มือร่วมพัฒนา](../CONTRIBUTING.md) · [Contributing guide](../CONTRIBUTING.en.md)       |
| เพิ่มเกม (add a game)                          | [ระบบเกมแบบโมดูล](games/README.md) · [Game modules](games/README.en.md)               |
| เปิดเว็บของตัวเอง (host your own copy)          | [การ deploy](DEPLOY.md) · [Deploying](DEPLOY.en.md)                                  |
| ดูแลเว็บที่ใช้งานจริง (run the live site)          | [คู่มือ maintainer](MAINTAINING.md) · [Maintainer guide](MAINTAINING.en.md)             |

## ผู้เล่นและเจ้าของบ้าน (Players and hosts)

### คู่มือการใช้งาน (User guides)

| คู่มือ (Guide)                       | เนื้อหา                                                                   | ไทย                                        | English                                          |
| --------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------ | ------------------------------------------------ |
| เริ่มใช้ตั้งวง (Getting started)       | สิบนาทีแรก หน้าจอ และปุ่มลัด                                                  | [README.md](guide/README.md)               | [README.en.md](guide/README.en.md)               |
| ตัวบ้าน (The house)                 | เดิน ตัวละคร มุมมองสามแบบ โต๊ะทำงาน สร้างและแต่งบ้าน และพื้นที่ข้างบ้าน              | [house.md](guide/house.md)                 | [house.en.md](guide/house.en.md)                 |
| คุยและแชท (Talk and chat)          | เสียงตามระยะ คอล กล้อง แชร์จอ แชท บอร์ด โหวต เพลง นัดวง และการแจ้งเตือน        | [talk-and-chat.md](guide/talk-and-chat.md) | [talk-and-chat.en.md](guide/talk-and-chat.en.md) |
| เล่นเกม (Play)                     | เก้าเกม วาดทายคำ ชิป ลีก กิจกรรม รถ สมุดประจำบ้าน และเทศกาล                   | [play.md](guide/play.md)                   | [play.en.md](guide/play.en.md)                   |
| บอร์ดงาน (Task boards)             | บอร์ดแบบ Trello, Sprint, โปรเจกต์ คำสั่ง และการนำเข้า                        | [task-boards.md](guide/task-boards.md)     | [task-boards.en.md](guide/task-boards.en.md)     |
| พื้นที่ทีม (Team space)                | เครื่องมือของห้องโครงการ สิทธิ์ และแพ็กเกจ                                      | [team-space.md](guide/team-space.md)       | [team-space.en.md](guide/team-space.en.md)       |
| การประชุม (Meetings)               | ห้องประชุม Daily standup บทถอดเสียง สรุป และการ์ดจากประชุม                    | [meetings.md](guide/meetings.md)           | [meetings.en.md](guide/meetings.en.md)           |
| ปฏิทิน (Calendar)                   | นัดหมาย วันสำคัญ หาเวลาที่ว่างตรงกัน และดูใน Google Calendar, Apple หรือ Outlook | [calendar.md](guide/calendar.md)           | [calendar.en.md](guide/calendar.en.md)           |
| สำหรับเจ้าของบ้าน (For house owners) | ลิงก์ชวน บทบาท เจ้าของร่วม การลา และสิทธิ์ของ AI                               | [house-owner.md](guide/house-owner.md)     | [house-owner.en.md](guide/house-owner.en.md)     |
| ติดตั้งแอป (Get the app)             | Mac, Windows, Android, iPhone และเบราว์เซอร์                              | [apps.md](guide/apps.md)                   | [apps.en.md](guide/apps.en.md)                   |

### เรื่องเฉพาะ (Special topics)

| เอกสาร (Document)                                 | เนื้อหา                                                                                                     | ไทย                                                                                                    | English                                            |
| ------------------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------- |
| เทศกาลของบ้าน (House festivals)                    | เทศกาล 16 งาน สมุดสะสม และนับถอยหลังปีใหม่                                                                     | [festivals.md](festivals.md)                                                                           | [festivals.en.md](festivals.en.md)                 |
| สแตนด์อัปและติดตามงาน (Standup and work tracking)    | งานรายวัน ถอดเสียง สรุปงาน ขอคนช่วย และส่งต่องาน ดู[ต้นแบบที่ใช้ข้อมูลสมมติ](../apps/web/office-brief-pilot.html)ประกอบ | [office-brief.md](design/office-brief.md)                                                              | [office-brief.en.md](design/office-brief.en.md)    |
| พื้นที่ทีม (Team workspace)                            | ห้องของทีมและผู้ดูแลห้อง                                                                                        | [team-hub.md](team-hub.md)                                                                             | [team-hub.en.md](team-hub.en.md)                   |
| เครื่องมือองค์กรและตรวจรุ่น (Team modules and releases) | เครื่องมือ 28 อย่างที่เปิดปิดแยกกันได้                                                                              | [team-modules.md](team-modules.md)                                                                     | [team-modules.en.md](team-modules.en.md)           |
| การเชื่อมต่อ (Team integrations)                     | Trello, GitHub, Slack และ LINE                                                                            | [team-integrations.md](team-integrations.md)                                                           | [team-integrations.en.md](team-integrations.en.md) |
| กฎอัตโนมัติ (Workflow automation)                    | กฎของห้องทีมที่เริ่มจากเหตุการณ์ใน Trello หรือ GitHub                                                              | [team-automation.md](team-automation.md)                                                               | [team-automation.en.md](team-automation.en.md)     |
| ภาระงาน เวลา และต้นทุน (Workload and costs)         | วางแผนกำลังคน ลงเวลา และดูงบของโครงการ                                                                      | [team-resources.md](team-resources.md)                                                                 | [team-resources.en.md](team-resources.en.md)       |
| ภาพรวมผู้บริหาร (Executive dashboard)                | สถานะของหลายโครงการในหน้าเดียว                                                                              | [team-executive.md](team-executive.md)                                                                 | [team-executive.en.md](team-executive.en.md)       |
| ผู้ช่วยโครงการและการค้นหา (Local AI)                  | จัดลำดับงานที่ควรติดตามและค้นหาความรู้ในห้อง คำนวณในเบราว์เซอร์                                                      | [team-intelligence.md](team-intelligence.md)                                                           | [team-intelligence.en.md](team-intelligence.en.md) |
| แพ็กเกจและการใช้งาน (Plans and usage)               | โครงการนำร่อง โควตา และการดูปริมาณใช้งาน                                                                      | [subscriptions.md](subscriptions.md)                                                                   | [subscriptions.en.md](subscriptions.en.md)         |
| กติกาเกม (Game rules)                              | กติกาที่ค้นคว้าและเลือกใช้ พร้อมแหล่งอ้างอิง                                                                         | [ป๊อกเด้ง](design/games/pokdeng.md) · [ดัมมี่](design/games/dummy.md) · [หมากรุกไทย](design/games/makruk.md) | –                                                  |
| การแสดงผลและแป้นพิมพ์ (Display and accessibility)    | ภาษา ธีม การติดตั้ง และการใช้งานด้วยแป้นพิมพ์                                                                      | [accessibility.md](accessibility.md)                                                                   | –                                                  |

### ความเป็นส่วนตัว ความช่วยเหลือ และสัญญาอนุญาต (Privacy, support and licence)

- **นโยบายความเป็นส่วนตัว (Privacy notice)**: หน้า `/privacy` ในแอป (โค้ดอยู่ที่ `apps/web/src/ui/Privacy.tsx`) บอกข้อมูลที่เก็บ ระยะเวลาเก็บ และวิธีลบข้อมูลของตัวเอง
- **มีอะไรใหม่ (What’s new)**: หน้า `/updates` ในแอป วิธีเขียนข่าวอยู่ใน [ไทย](updates.md) · [English](updates.en.md)
- **การขอความช่วยเหลือ (Support)**: [`SUPPORT.md`](../SUPPORT.md) (ไทยและอังกฤษในไฟล์เดียว) ช่องทางถามคำถามและแจ้งปัญหา
- **แนวปฏิบัติของชุมชน (Code of Conduct)**: [`CODE_OF_CONDUCT.md`](../CODE_OF_CONDUCT.md) (ไทย) ข้อตกลงเรื่องการปฏิบัติต่อกันและช่องทางแจ้งเหตุ
- **สัญญาอนุญาตและภาพ (Licence and art notice)**: [`NOTICE.md`](../NOTICE.md) (อังกฤษ) และ [`LICENSE`](../LICENSE) สิ่งที่ MIT ครอบคลุม และสิ่งที่ไม่ครอบคลุม

## ผู้ร่วมพัฒนา (Contributors)

### เริ่มต้น (First steps)

| เอกสาร (Document)                               | เนื้อหา                                                       | ไทย                                                                                            | English                                     |
| ----------------------------------------------- | ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | ------------------------------------------- |
| จากไอเดียถึง production (From idea to production) | ขั้นตอนตั้งแต่เปิด issue จนถึง deploy ในหน้าเดียว                    | [workflow.th.md](workflow.th.md)                                                               | [workflow.en.md](workflow.en.md)            |
| คู่มือร่วมพัฒนา (Contributing guide)                 | การตั้งเครื่อง การเปิด pull request และสิ่งที่ผู้รีวิวตรวจ               | [CONTRIBUTING.md](../CONTRIBUTING.md)                                                          | [CONTRIBUTING.en.md](../CONTRIBUTING.en.md) |
| ภาพ pixel art (Pixel art)                       | ที่มาของภาพ วิธีดึงด้วย `pnpm art` และการ build เมื่อไม่มีสิทธิ์เข้าถึงภาพ | [art.md](art.md)                                                                               | [art.en.md](art.en.md)                      |
| การตั้งค่า (Configuration)                         | ตัวแปร secret binding และ `.dev.vars` ทั้งหมด                  | [configuration.md](configuration.md)                                                           | [configuration.en.md](configuration.en.md)  |
| ข่าวของการเปลี่ยนแปลง (Writing the news)           | วิธีเขียนรายการในหน้า มีอะไรใหม่                                  | [updates.md](updates.md)                                                                       | [updates.en.md](updates.en.md)              |
| แบบฟอร์ม (Templates)                             | สิ่งที่ต้องกรอกเมื่อเปิด pull request หรือ issue                     | [PR template](../.github/PULL_REQUEST_TEMPLATE.md) · [issue forms](../.github/ISSUE_TEMPLATE/) | ใช้ไฟล์เดียวกัน                                 |
| คำแนะนำสำหรับ AI coding agent (`CLAUDE.md`)      | คำสั่งที่ใช้บ่อย สถาปัตยกรรม และกติกาของ repository                 | –                                                                                              | [CLAUDE.md](../CLAUDE.md)                   |

### สถาปัตยกรรมและโค้ด (Architecture and code)

| เอกสาร (Document)                    | เนื้อหา                                                      | ไทย                                        | English                                         |
| ------------------------------------ | ---------------------------------------------------------- | ------------------------------------------ | ----------------------------------------------- |
| สถาปัตยกรรม (Architecture)            | ส่วนประกอบ การไหลของข้อมูล และแผนภาพลำดับการทำงาน              | [architecture.md](design/architecture.md)  | [architecture.en.md](design/architecture.en.md) |
| เทคโนโลยีและแผนที่โค้ด (Tech stack)      | เครื่องมือและไลบรารีที่ใช้ พร้อมเหตุผล                              | [tech-stack.md](design/tech-stack.md)      | [tech-stack.en.md](design/tech-stack.en.md)     |
| Rust บนเว็บและ Worker (Rust and Wasm) | งานที่ Rust คำนวณ วิธี build และวิธีวัด                           | [rust-wasm.md](rust-wasm.md)               | [rust-wasm.en.md](rust-wasm.en.md)              |
| เว็บ (`apps/web`)                     | โครงสร้างของแอปฝั่งเบราว์เซอร์                                  | –                                          | [README.md](../apps/web/README.md)              |
| Worker (`apps/worker`)               | API และ Durable Objects ฝั่ง server                          | –                                          | [README.md](../apps/worker/README.md)           |
| Protocol (`packages/protocol`)       | schema ของข้อความระหว่าง client กับ server และกติกาความเข้ากันได้ | –                                          | [README.md](../packages/protocol/README.md)     |
| ห้องประชุม (`packages/meeting`)        | reducer ของห้องประชุม                                        | [README.md](../packages/meeting/README.md) | –                                               |
| เพิ่มโมดูลเว็บ (Web modules)             | สร้างแผงเล็กพร้อมสไตล์และเทสต์                                  | [modules.md](modules.md)                   | –                                               |
| แอป Mac และ iPhone (`apps/apple`)    | build ทดสอบ และเผยแพร่                                      | [README.md](../apps/apple/README.md)       | –                                               |
| แอป Windows (`apps/windows`)         | build ทดสอบ และเผยแพร่                                      | [README.md](../apps/windows/README.md)     | –                                               |
| แอป Android (`apps/android`)         | build ทดสอบ และเผยแพร่                                      | [README.md](../apps/android/README.md)     | –                                               |
| ข้อเสนอแอป iPhone (iPhone proposal)   | แนวทางและงานที่เหลือก่อนขึ้น App Store                           | [iphone-plan.md](design/iphone-plan.md)    | [iphone-plan.en.md](design/iphone-plan.en.md)   |

### การทดสอบและประสิทธิภาพ (Testing and performance)

| เอกสาร (Document)                           | เนื้อหา                                               | ไทย                              | English                            |
| ------------------------------------------- | --------------------------------------------------- | -------------------------------- | ---------------------------------- |
| การทดสอบ (Testing)                          | unit test, coverage, e2e, smoke test และสิ่งที่ CI ตรวจ | [testing.md](testing.md)         | [testing.en.md](testing.en.md)     |
| ทดสอบโหลด (Load testing)                    | จำลองผู้ใช้หลายบ้านบน Worker ในเครื่อง                    | [load-test.md](load-test.md)     | [load-test.en.md](load-test.en.md) |
| มือถือและเครือข่าย (Mobile and network testing) | แยกการจำลองออกจากการทดสอบด้วยเครื่องจริง                | [mobile-qa.md](mobile-qa.md)     | [mobile-qa.en.md](mobile-qa.en.md) |
| ประสิทธิภาพ (Performance)                     | การประหยัดแบตเตอรี่ ปริมาณข้อมูล และผลวัด                  | [performance.md](performance.md) | –                                  |
| ความจุและต้นทุน (Capacity)                     | ผลทดสอบโหลดและแบบจำลองค่าใช้จ่าย                       | [capacity.md](capacity.md)       | –                                  |

## ผู้เขียนเกม (Game authors)

| เอกสาร (Document)              | เนื้อหา                                   | ไทย                                            | English                                              |
| ------------------------------ | --------------------------------------- | ---------------------------------------------- | ---------------------------------------------------- |
| ระบบเกมแบบโมดูล (Game modules)  | ภาพรวมและจุดเริ่มต้นของการเขียนเกม           | [README.md](games/README.md)                   | [README.en.md](games/README.en.md)                   |
| สร้างเกมใหม่ (Creating a game)   | ขั้นตอนเพิ่มเกมตั้งแต่ต้นจนจบ                   | [creating-a-game.md](games/creating-a-game.md) | [creating-a-game.en.md](games/creating-a-game.en.md) |
| สัญญาของโมดูล (Module contract)  | ช่องทั้งหมดของ `GameModule` และกฎที่ต้องทำตาม | [module-contract.md](games/module-contract.md) | [module-contract.en.md](games/module-contract.en.md) |
| การทดสอบเกม (Testing a game)   | `checkGameModule` และ e2e ของเกม        | [testing.md](games/testing.md)                 | [testing.en.md](games/testing.en.md)                 |
| UI kit ของเกม (Game UI kit)    | ชิ้นส่วนที่หน้าจอเกมใช้ได้                      | [ui-kit.md](games/ui-kit.md)                   | [ui-kit.en.md](games/ui-kit.en.md)                   |
| Game SDK (`packages/game-sdk`) | สัญญาและเครื่องมือที่ทุกเกมใช้                  | [README.md](../packages/game-sdk/README.md)    | [README.en.md](../packages/game-sdk/README.en.md)    |
| ทะเบียนเกม (`packages/games`)   | รายการเกมที่ติดตั้งและวาดทายคำ               | [README.md](../packages/games/README.md)       | –                                                    |

แพ็กเกจของแต่ละเกม (ไทย): [โอเอ็กซ์ (แม่แบบ)](../packages/game-xo/README.md) · [ป๊อกเด้ง](../packages/game-pokdeng/README.md) · [ดัมมี่](../packages/game-dummy/README.md) · [หมากฮอส](../packages/game-hos/README.md) · [หมากรุกสากล](../packages/game-chess/README.md) · [หมากรุกไทย](../packages/game-makruk/README.md) · [หาสายลับ](../packages/game-spy/README.md) · [ตอไม้กลางป่า](../packages/game-stumps/README.md)

## ผู้ดูแลและผู้ให้บริการ (Maintainers and operators)

| เอกสาร (Document)                                  | เนื้อหา                                                                   | ไทย                                                 | English                                       |
| -------------------------------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------- | --------------------------------------------- |
| คู่มือ maintainer (Maintainer guide)                  | การรีวิว การ merge การ deploy secret ของ CI และการแก้ปัญหาเมื่อ production พัง | [MAINTAINING.md](MAINTAINING.md)                    | [MAINTAINING.en.md](MAINTAINING.en.md)        |
| การ deploy (Deploying)                             | บัญชี Cloudflare, secret และความสามารถที่ไม่บังคับ                             | [DEPLOY.md](DEPLOY.md)                              | [DEPLOY.en.md](DEPLOY.en.md)                  |
| ส่งขึ้นระบบและย้อนเวอร์ชัน (Delivery)                    | staging การตรวจระบบ และ rollback                                        | [delivery.md](delivery.md)                          | –                                             |
| ดูแลบ้านและรับแจ้งปัญหา (Operations)                    | หน้าติดตามระบบ เรื่องที่ผู้ใช้แจ้ง และการเปิดปิดความสามารถ                          | [operations.md](operations.md)                      | –                                             |
| กู้คืนข้อมูล (State recovery)                           | การซ้อมกู้คืนและสำเนาแบบเข้ารหัส                                              | –                                                   | [recovery.md](recovery.md)                    |
| ข้อผิดพลาดของแอป (Client errors)                     | การนับข้อผิดพลาดโดยไม่เก็บข้อความ                                             | –                                                   | [client-errors.md](client-errors.md)          |
| สิทธิ์และประวัติในบ้าน (House security)                  | สิทธิ์ของสมาชิกและประวัติความปลอดภัย                                           | [house-security.md](house-security.md)              | –                                             |
| ตรวจความปลอดภัยของ Worker (Security review)         | session ไฟล์ และการเชื่อมต่อ                                                | –                                                   | [security-review.md](security-review.md)      |
| นโยบายความปลอดภัย (Security policy)                 | วิธีแจ้งช่องโหว่และโมเดลความปลอดภัย (สองภาษาในไฟล์เดียว)                        | [SECURITY.md](../SECURITY.md)                       | [SECURITY.md](../SECURITY.md)                 |
| Worker ถอดเสียงส่วนตัว (Private speech Worker)        | เส้นทางของคลิปเสียงและคำขอสรุป ไฟล์ การทดสอบ และการปล่อยรุ่น                    | [README.th.md](../apps/speech/README.th.md)         | [README.md](../apps/speech/README.md)         |
| ถอดเสียงไทยและสรุปบน GPU (Thai speech on a GPU)      | บริการที่ไม่บังคับ การติดตั้ง และโมเดล                                           | [README.th.md](../apps/asr/README.th.md)            | [README.md](../apps/asr/README.md)            |
| ผลวัดการถอดเสียงและสรุป (Speech and recap benchmarks) | เปรียบเทียบโมเดล สรุปงาน และการแก้บอร์ดงาน                                   | [README.th.md](../apps/asr/benchmarks/README.th.md) | [README.md](../apps/asr/benchmarks/README.md) |
| การบริหารโครงการ (Governance)                       | บทบาท การตัดสินใจ และการเป็น maintainer (สองภาษาในไฟล์เดียว)                 | [GOVERNANCE.md](../GOVERNANCE.md)                   | [GOVERNANCE.md](../GOVERNANCE.md)             |
| สัญญาอนุญาตของ asset (Asset licences)                | ภาพ ฟอนต์ และ asset อื่น                                                   | [ASSET_LICENSES.md](ASSET_LICENSES.md)              | สรุปใน [NOTICE.md](../NOTICE.md)               |

## บันทึกการออกแบบและการวางแผน (Design records and planning)

- **บันทึกการเปลี่ยนแปลง (Changelog)**: [`CHANGELOG.md`](../CHANGELOG.md) (อังกฤษ) การเปลี่ยนแปลงสำคัญเรียงตามวันที่
- **แผนการพัฒนา (Roadmap)**: [`plan/ROADMAP.md`](plan/ROADMAP.md) (ไทย) งานที่ทำแล้วและงานถัดไปพร้อมสถานะ
- **บันทึกการพัฒนา (Development log)**: [`DEVLOG.md`](../DEVLOG.md) (ไทย) บันทึกการทำงานของ maintainer
- **บันทึกการตัดสินใจ (Architecture decision records)**: [`adr/README.md`](adr/README.md) (ไทย) รายการ ADR ทั้งหมด สถานะ และแม่แบบสำหรับเขียน ADR ใหม่
- **แผนระบบสร้างห้อง (Room builder plan)**: [`ROOM_BUILDER_PLAN.md`](ROOM_BUILDER_PLAN.md) (ไทย) แผนออกแบบเดิมและสถานะการทำเทียบกับโค้ด
- **ต้นแบบหน้าตา (UI prototype)**: [`design/mockups/tangwong-ui.html`](design/mockups/tangwong-ui.html) ต้นแบบ UI v3 ไฟล์เดียวที่ใช้เป็นสเปกหน้าตา

ADR ที่ควรอ่านก่อนแก้แต่ละส่วน (decisions to read before changing a part)

| ส่วนที่จะแก้ (Part)                                           | ADR                                                                                                                                                                                                                                                                                                                                                                                                      |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| บ้าน ผัง และพื้นที่ (houses, layout and areas)                  | [0047](adr/0047-new-house-plan.md) ผังบ้านใหม่ · [0048](adr/0048-houses-without-base.md) บ้านบนที่ดินเปล่า · [0049](adr/0049-land-brush.md) แปรงทาที่ดิน · [0053](adr/0053-house-areas.md) พื้นที่ข้างบ้าน                                                                                                                                                                                                                |
| เสียง วิดีโอ และการโทร (voice, video and calls)              | [0007](adr/0007-webrtc-mesh.md) mesh · [0024](adr/0024-realtime-sfu.md) คอลใหญ่ · [0033](adr/0033-voice-continuity.md) เสียงต่อเนื่อง · [0045](adr/0045-calls-to-people-away.md) โทรหาคนที่ไม่อยู่                                                                                                                                                                                                                 |
| สมาชิก บัญชี และความเป็นส่วนตัว (members, accounts, privacy)    | [0006](adr/0006-guest-sessions-and-invites.md) session และลิงก์ชวน · [0012](adr/0012-privacy-notice-and-erasure.md) การลบข้อมูล · [0021](adr/0021-more-sign-in-providers.md) การเข้าสู่ระบบ · [0023](adr/0023-house-roles-and-permissions.md) บทบาท · [0032](adr/0032-house-co-owners.md) เจ้าของร่วม · [0036](adr/0036-mcp-read-only.md) ผู้ช่วย AI · [0054](adr/0054-shares-and-budgets.md) ส่วนแบ่งต่อวันและงบงานต่อคน |
| บอร์ดงานและไฟล์ (task boards and files)                     | [0009](adr/0009-files-in-durable-objects.md) ไฟล์ · [0038](adr/0038-task-boards.md) บอร์ดงาน · [0041](adr/0041-task-attachments.md) ไฟล์แนบ · [0050](adr/0050-agile-boards.md) Agile และโปรเจกต์ · [0052](adr/0052-mirror-cards.md) การ์ดเงา                                                                                                                                                                  |
| ประชุม บทถอดเสียง และสรุป (meetings, transcripts, summaries) | [0016](adr/0016-meeting-room.md) ห้องประชุม · [0030](adr/0030-meeting-speech.md) ถอดเสียง · [0044](adr/0044-gpu-speech.md) GPU · [0046](adr/0046-speaker-recaps.md) สรุปแยกตามผู้พูด · [0051](adr/0051-meeting-to-boards.md) จากประชุมถึงการ์ด                                                                                                                                                                     |
| ทีมและการเชื่อมต่อ (teams and connections)                    | [0031](adr/0031-team-hub.md) พื้นที่ทีม · [0037](adr/0037-team-connections.md) การเชื่อมต่อ · [0040](adr/0040-github-chat-rooms.md) GitHub ในห้องแชท · [0043](adr/0043-leave-requests.md) และ [0056](adr/0056-leave-flow.md) การลา · [0057](adr/0057-house-calendar.md) และ [0058](adr/0058-calendar-leave-teams.md) ปฏิทิน                                                                                         |
| เกมและชิป (games and chips)                                | [0003](adr/0003-commit-reveal-with-cut.md) การแจกไพ่ · [0004](adr/0004-chip-escrow.md) escrow · [0014](adr/0014-table-settings.md) ตั้งค่าวง · [0015](adr/0015-game-modules.md) โมดูลเกม · [0020](adr/0020-chip-loans.md) ยืมชิป                                                                                                                                                                                |
| Rust และ WebAssembly                                      | [0034](adr/0034-rust-wasm.md) Worker · [0035](adr/0035-private-pcm.md) PCM ในคอนเทนเนอร์ · [0039](adr/0039-browser-wasm.md) เว็บ                                                                                                                                                                                                                                                                           |
| หน้าติดตามระบบและสถิติ (monitor and statistics)               | [0027](adr/0027-admin-monitor.md) หน้าติดตามระบบ · [0028](adr/0028-usage-by-person.md) การใช้งานรายคน · [0029](adr/0029-google-analytics.md) Google Analytics                                                                                                                                                                                                                                               |
| วิธีทำงานของ repository (how the repository works)          | [0017](adr/0017-contribution-flow-and-continuous-deployment.md) merge แล้ว deploy · [0022](adr/0022-placeholder-art.md) ภาพตัวแทน · [0025](adr/0025-pr-merge-permission.md) สิทธิ์ merge                                                                                                                                                                                                                      |
