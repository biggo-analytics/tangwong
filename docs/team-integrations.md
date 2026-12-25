# เชื่อมเครื่องมือกับพื้นที่ทีม

[English](team-integrations.en.md) · [สแตนด์อัปประจำวัน](design/office-brief.md)

เริ่มจากบ้านทดสอบหนึ่งหลัง ห้องประชุมหนึ่งห้อง งานตัวอย่าง และปลายทางสำหรับทดสอบ เจ้าของบ้านเปิด **กิจกรรมในบ้าน → พื้นที่ทีม → ตั้งค่าห้อง** เพื่อเลือกเครื่องมือและเพิ่มสมาชิก แต่ละห้องมีรายชื่อทีมแยกกัน ตรวจรายชื่อก่อนเปิดการนำเข้า สมาชิกทีมทุกคนเห็นข้อมูลที่นำเข้า รวมถึงคนที่ไม่มีบัญชีในระบบต้นทาง

## ตั้งค่า Worker

[โค้ดเชื่อมต่อใน TypeScript](../apps/worker/src/team-integrations.ts) ดูแลข้อมูลรับรอง ตรวจลายเซ็น webhook และส่งคำขอภายนอก ส่วน[กฎอัตโนมัติ](team-automation.md) ส่งเฉพาะรหัสเหตุการณ์และผลเปรียบเทียบให้ Rust โมดูล Wasm ไม่ต้องใช้คีย์ของผู้ให้บริการหรือ URL รับผลแยก

ตั้งค่า secret ชื่อ `TEAM_INTEGRATIONS` เมื่อต้องการเชื่อมบริการ ค่าที่ใช้เป็นอาร์เรย์ JSON แต่ละรายการระบุบ้านและห้องประชุม ใช้รหัสบ้าน 10 ตัวอักษรและรหัสห้อง `meet` หรือ `rm` ตามด้วยเลขจำนวนเต็มบวก กำหนดได้หนึ่งรายการต่อคู่บ้านและห้อง ลบส่วนของบริการที่ไม่ใช้ออกทั้งหมด แทนค่าตัวอย่างในที่ปลอดภัย หากรายการใดผิดรูปแบบ ระบบจะไม่โหลดการตั้งค่าชุดนี้

```json
[
  {
    "house": "abcdefgh12",
    "zone": "rm2",
    "trello": {
      "board": "<24 lowercase hex characters>",
      "key": "<API key>",
      "token": "<user token>",
      "webhookSecret": "<Power-Up application secret>",
      "write": false
    },
    "github": {
      "repo": "example-org/example-repo",
      "clientId": "<GitHub App client ID>",
      "installation": "<numeric installation ID as a string>",
      "privateKey": "<base64 of PKCS8 DER>",
      "webhookSecret": "<GitHub App webhook secret>",
      "write": false
    },
    "slack": {
      "channel": "<channel ID>",
      "token": "<bot token>",
      "teamId": "<workspace ID for shortcuts>",
      "signingSecret": "<Slack app signing secret for shortcuts>"
    },
    "line": { "to": "<group or room ID>", "token": "<channel access token>" }
  }
]
```

สำหรับทดสอบในเครื่อง ใส่ JSON บรรทัดเดียวใต้ชื่อนี้ในไฟล์ `apps/worker/.dev.vars` ที่ Git ละเว้น สำหรับระบบที่ให้บริการ ตรวจ Worker เป้าหมายแล้วเรียก `pnpm --filter @tangwong/worker exec wrangler secret put TEAM_INTEGRATIONS` ใส่ค่า JSON บรรทัดเดียวเมื่อระบบถามแบบซ่อนข้อความ การแทนที่ secret นี้มีผลกับ **ทุกห้อง** ในห้องที่เปลี่ยนค่าให้ตรวจลิงก์ Slack ที่รออยู่ก่อนแก้ไข เพราะลิงก์เดิมจะถูกซ่อนและต้องดึงข้อมูลต้นทางใหม่ เก็บค่าเดิมในระบบจัดการความลับเพื่อย้อนกลับ ห้ามใส่ข้อมูลลับในอาร์กิวเมนต์คำสั่ง เบราว์เซอร์ บันทึกระบบ หรือไฟล์ที่นำเข้า Git

### ตั้งค่าแต่ละบริการ

- **Trello** ใช้บัญชีเฉพาะที่เข้าถึงได้เฉพาะบอร์ดเป้าหมาย ขอ [API key และโทเคนของผู้ใช้](https://developer.atlassian.com/cloud/trello/guides/rest-api/authorization/) ที่มีสิทธิ์อ่าน ใส่รหัสบอร์ดแบบเต็มใน `board` ระบบดึง[รายการ การ์ดที่มองเห็น ชื่อบัญชีสมาชิก และเช็กลิสต์](https://developer.atlassian.com/cloud/trello/guides/rest-api/nested-resources/) หากต้องการให้ผู้ดูแลทีม[สร้างการ์ด ย้ายการ์ด และเปลี่ยนสถานะข้อในเช็กลิสต์](https://developer.atlassian.com/cloud/trello/rest/api-group-cards/) ให้เพิ่มสิทธิ์เขียนที่ Trello และตั้ง `write` เป็น `true` วันที่กำหนดส่งตอนสร้างการ์ดใช้เวลา 17:00 น. ตามเวลาไทย
- **GitHub** ติดตั้ง [GitHub App](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app) เฉพาะคลังโค้ดที่เลือก ให้สิทธิ์อ่าน Contents, Issues, Pull requests, Checks, Commit statuses และ Deployments ระบบขอโทเคนใหม่เฉพาะคลังและการทำงานแต่ละครั้ง ใช้รหัสไคลเอนต์ของแอปและรหัสการติดตั้ง แปลง[กุญแจส่วนตัวของแอป](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/managing-private-keys-for-github-apps) เป็น PKCS#8 DER แบบไม่เข้ารหัสในระบบจัดการความลับที่ปลอดภัย เข้ารหัสไบต์ด้วย Base64 มาตรฐานบรรทัดเดียวโดยไม่มีหัวและท้าย PEM ปกป้องค่านี้เช่นเดียวกับกุญแจต้นฉบับ ข้อมูลเข้าสู่ระบบด้วย GitHub แยกจากการเชื่อมนี้ หากต้องการ[สร้าง Issue](https://docs.github.com/en/rest/issues/issues#create-an-issue) ให้เพิ่มสิทธิ์เขียน Issues และตั้ง `write` เป็น `true`
- **Slack** เชิญบอตที่มีสิทธิ์ [chat:write](https://docs.slack.dev/reference/methods/chat.postMessage/) เข้าช่องปลายทาง ใช้โทเคนของบอตและรหัสช่อง สรุปจากพื้นที่ทีมเป็นข้อความธรรมดาที่ผ่านการตรวจทาน ส่วนสรุป Daily ใช้ `SLACK_STANDUP` แยกต่างหาก ผู้เริ่มรอบต้องตรวจและยืนยันก่อนส่ง ตรวจว่าทั้งสองระบบส่งไปที่ช่องเดียวกันหรือไม่
- **LINE** เชิญบอต LINE Official Account เข้ากลุ่มหรือห้องที่เลือก ใช้โทเคนช่องทางและรหัสกลุ่มหรือห้องเพื่อ[ส่งข้อความ](https://developers.line.biz/en/reference/messaging-api/#send-push-message) ตัวอย่างก่อนส่งแสดงรหัสปลายทางเจ็ดตัวแรกและห้าตัวท้าย ให้ตรวจเทียบกับผู้รับที่ต้องการ การที่ LINE รับคำขอยังยืนยันไม่ได้ว่าทุกคนเห็นข้อความแล้ว

### ทางลัดจากข้อความใน Slack

หากส่งสรุปอย่างเดียว ให้ลบ `teamId` และ `signingSecret` ออก เมื่อต้องการเสนองานจาก Slack ให้เปิด **งานของฉัน** และ **ส่งสรุปไป Slack** ในโครงการ จับคู่รหัสพื้นที่ทำงานและช่องทางเดียวกับโครงการเดียวสำหรับทางลัด

1. ใน Slack App เปิด[ทางลัดจากข้อความ](https://docs.slack.dev/interactivity/implementing-shortcuts/) เพิ่มสิทธิ์ `commands` และติดตั้งแอปใหม่หากมีการเปลี่ยนสิทธิ์ กำหนดที่อยู่รับคำขอ Interactivity เป็น `https://example.invalid/api/team/slack/shortcut` โดยใช้โดเมนจริง กำหนด callback ID ของทางลัดจากข้อความเป็น `tangwong_team_task`
2. ใส่รหัสพื้นที่ทำงานของ Slack ใน `teamId` และ[กุญแจตรวจลายเซ็นของแอป](https://docs.slack.dev/authentication/verifying-requests-from-slack/) ใน `signingSecret` ระบบตรวจลายเซ็นของแบบฟอร์มต้นฉบับ เวลาที่คลาดได้ไม่เกินห้านาที รหัสพื้นที่ทำงาน และรหัสช่องที่กำหนด ไม่รับข้อความส่วนตัว
3. ลองใช้ทางลัดกับข้อความทดสอบ Slack จะส่ง[ข้อมูลข้อความ](https://docs.slack.dev/reference/interaction-payloads/shortcuts-interaction-payload/) มาเพื่อตรวจสอบ ระบบเก็บลิงก์ไว้ให้ผู้ดูแลพิจารณาและทิ้งเนื้อหา ไฟล์ ข้อมูลผู้ใช้ และที่อยู่ตอบกลับ คิวเก็บได้ 30 ลิงก์ต่อโครงการนานไม่เกิน 24 ชั่วโมง ผู้ดูแลเลือกนำลิงก์ออกหรือเปิดดูใน Slack แล้วตั้งชื่องานและยืนยันการสร้างได้ งานและลิงก์ที่สร้างแล้วจะปรากฏให้สมาชิกทีมเห็นจนกว่าจะลบ

### ตั้งค่า Webhook ตามต้องการ

หากยังไม่ตั้งค่า Webhook ให้กดดึงข้อมูลเอง เมื่อต้องการใช้ ให้ใส่ `webhookSecret` ของบริการนั้นอย่างน้อย 16 ตัวอักษร ลงทะเบียนที่อยู่ HTTPS ให้ตรงทุกตัวอักษร โดยแทนโดเมน รหัสบ้าน และรหัสห้องในตัวอย่าง ใช้ข้อมูลแบบ JSON

- [Trello](https://developer.atlassian.com/cloud/trello/guides/rest-api/webhooks/) ใช้ `https://example.invalid/api/team/hooks/trello/abcdefgh12/rm2` กำหนด `idModel` เป็นรหัสบอร์ดที่ตั้งไว้ ปลายทางต้องตอบ HEAD ลายเซ็นครอบคลุมเนื้อหาคำขอและที่อยู่ callback ที่ลงทะเบียน หลีกเลี่ยงการเปลี่ยนที่อยู่หรือส่งต่อคำขอ
- [GitHub App](https://docs.github.com/en/webhooks/using-webhooks/validating-webhook-deliveries) ใช้ `https://example.invalid/api/team/hooks/github/abcdefgh12/rm2` ที่อยู่ของแอปชี้ไปยังห้องเดียว เลือกเหตุการณ์ที่ต้องการจาก `issues`, `pull_request`, `pull_request_review`, `check_run`, `check_suite`, `status`, `deployment`, `deployment_status` และ `push` ระบบตรวจลายเซ็น รหัสการติดตั้ง และชื่อคลังโค้ด ทดสอบด้วยเหตุการณ์ของคลังโค้ดที่รองรับ การส่ง ping ระดับแอปไม่ทำให้โหลดข้อมูลใหม่

ระบบปฏิเสธคำขอที่ใหญ่กว่า 64 KiB เหตุการณ์ที่ผ่านการตรวจมีผลเพียงนัดเวลาอ่านจากต้นทางใหม่ ระบบกรองเหตุการณ์ซ้ำและรวมเหตุการณ์ที่มาติดกันไว้ในการดึงครั้งเดียว เก็บข้อมูลที่คัดมาแสดงไม่เกิน 24 ชั่วโมง การปิด Trello หรือ GitHub ล้างข้อมูลนำเข้าของบริการนั้น งานและลิงก์ที่สร้างในพื้นที่ทีมยังอยู่จนกว่าจะลบ

## ตรวจสอบก่อนเปิดใช้จริง

1. เปิดหนึ่งบริการใน **ตั้งค่าห้อง** แล้วบันทึก เข้าแท็บบริการนั้นแล้วดึงข้อมูล ตรวจชื่องาน ผู้รับผิดชอบ และวันที่เทียบต้นทาง สำหรับ GitHub ให้แยกตรวจ[คำขอรีวิว](https://docs.github.com/en/graphql/reference/pulls) [ผลตรวจโค้ด](https://docs.github.com/en/graphql/reference/commits) และ[สถานะการติดตั้ง](https://docs.github.com/en/graphql/reference/deployments) การรวม PR ไม่ปิดงานของทีมโดยอัตโนมัติ
2. ตรวจว่าสมาชิกทีมอีกคนอ่านข้อมูลได้และส่งออกผ่านระบบไม่ได้ ตรวจว่าสมาชิกบ้านที่อยู่นอกทีมเข้าถึงไม่ได้ ชื่อบัญชีใช้ช่วยกรองรายการเท่านั้น การเปิดลิงก์ต้องมีสิทธิ์ที่ต้นทาง
3. เปลี่ยนการ์ดตัวอย่างหรือ Issue ที่ต้นทาง ทดสอบการดึงรอบถัดไปผ่าน Webhook ที่รองรับหรือกดดึงเอง ระบบแสดงได้สูงสุด 50 รายการ 100 การ์ด สมาชิก 10 คนและข้อในเช็กลิสต์ 20 ข้อต่อการ์ด งาน GitHub ที่เปิดอยู่ 25 รายการ PR ที่อัปเดตล่าสุด 25 รายการ ผู้รับรีวิวหรือผู้รับมอบหมาย 10 บัญชีต่อรายการ และการติดตั้ง 10 รายการ หาก JSON ที่บริการส่งกลับใหญ่กว่า 128 KiB การดึงจะไม่สำเร็จ ข้อมูลที่เก็บเพื่อแสดงมีเพดาน 100 KiB ต่อบริการ
4. เมื่อได้รับอนุญาต ให้ผู้ดูแลทีมทดสอบเขียนในปลายทางทดสอบ ตรวจปลายทางและตัวอย่างก่อนยืนยันทุกครั้ง ร่าง Slack และ LINE จำกัด 2,500 ตัวอักษร หากยืนยันผลไม่ได้ ให้ตรวจที่ปลายทางก่อนส่งซ้ำ การลบข้อมูลในตั้งวงไม่ลบข้อความ การ์ด หรือ Issue ที่ส่งออกแล้ว
5. เมื่อต้องเปลี่ยนปลายทางหรือย้อนกลับ ให้ปิดเครื่องมือที่ได้รับผลกระทบในห้องก่อน เพิกถอนข้อมูลเข้าถึงที่เลิกใช้และลบ Webhook ที่ไม่ใช้ คืนค่าหรือเปลี่ยน secret ทั้งชุด โหลดหน้าใหม่ ตรวจปลายทางแล้วจึงเปิดใช้งานอีกครั้ง เมื่อต้องการเลิกเชื่อม ให้ลบส่วนของบริการนั้นออกจากการตั้งค่า

## ให้ผู้ดูแลห้องเชื่อมเอง

ผู้ดูแลห้องเปิดเครื่องมือ GitHub หรือบอร์ด Trello ใน **ตั้งค่าห้อง** บันทึก แล้วกด **เชื่อม GitHub** หรือ **เชื่อม Trello** การเชื่อมแบบนี้อ่านอย่างเดียว ค่าใน `TEAM_INTEGRATIONS` มีผลก่อนและแก้จากในแอปไม่ได้ เหตุผลอยู่ใน [ADR 0037](adr/0037-team-connections.md)

### secret ใหม่

ทุกตัวไม่บังคับ ตั้งด้วย `pnpm --filter @tangwong/worker exec wrangler secret put <ชื่อ>`

| ชื่อ                           | ค่า                                                            |
| ---------------------------- | ------------------------------------------------------------- |
| `TEAM_GITHUB_APP_ID`         | App ID ของ GitHub App                                         |
| `TEAM_GITHUB_PRIVATE_KEY`    | กุญแจส่วนตัวของแอป เป็น PKCS#8 DER แบบ Base64 บรรทัดเดียว           |
| `TEAM_GITHUB_CLIENT_SECRET`  | Client secret ของแอป                                          |
| `TEAM_GITHUB_WEBHOOK_SECRET` | Webhook secret ของแอป อย่างน้อย 16 ตัวอักษร                       |
| `TEAM_TRELLO_KEY`            | Trello API key                                                |
| `TEAM_TOKEN_KEY`             | สุ่ม 32 ไบต์แบบ Base64 (`openssl rand -base64 32`) ใช้เข้ารหัสโทเคน |

ปุ่ม GitHub แสดงเมื่อมีสามตัวแรก ปุ่ม Trello แสดงเมื่อมีสองตัวสุดท้าย

### สร้าง GitHub App

1. สร้าง GitHub App ที่ให้บัญชีใดก็ติดตั้งได้ สิทธิ์อ่าน Contents, Issues, Pull requests, Checks, Commit statuses และ Deployments
2. ตั้ง **Callback URL** และ **Setup URL** เป็น `https://<โดเมน>/api/team/connect/github/callback`
3. ตั้ง **Webhook URL** เป็น `https://<โดเมน>/api/team/hooks/github-app` ใส่ webhook secret และเลือกเหตุการณ์ Issues, Pull request, Pull request review, Check run, Check suite, Status, Deployment, Deployment status และ Push
4. สร้าง client secret และ private key แล้วแปลงกุญแจด้วย `openssl pkcs8 -topk8 -nocrypt -in app.pem -outform DER | base64 | tr -d '\n'`

### Trello

สร้าง Power-Up ที่ <https://trello.com/power-ups/admin> คัดลอก API key และเพิ่มที่อยู่ของเว็บใน **Allowed origins**

## GitHub ในห้องแชท ([ADR 0038](adr/0038-github-chat-rooms.md))

ใช้ GitHub App ความลับ และที่อยู่ webhook ชุดเดียวกับข้างบน ไม่ต้องตั้งค่าอะไรเพิ่ม เจ้าของบ้านเปิด **ตั้งค่าบ้าน → GitHub** กด
**เพิ่ม repo** ลงชื่อเข้าใช้ที่ GitHub แล้วกลับมาที่บ้านเพื่อเลือก repo ที่จะเก็บไว้ (รายการโหลดเองเมื่อกลับมาที่แท็บ หรือกด
**โหลดรายการใหม่**) repo ต้องติดตั้งแอปไว้แล้ว จากนั้น ตั้งค่าห้องแชทจะแสดง repo ของบ้านใต้ **ห้องนี้รับจาก GitHub** แต่ละตัวมีสวิตช์และ
branch ของตัวเอง คนที่มีสิทธิ์ `chat` ของบ้านและจัดการห้องนั้นได้เพิ่มหรือแก้ การ์ดขึ้นในห้องแชท หนึ่งใบต่อ PR หรือการรัน
ห้องประชุมแสดงการ์ดจากห้องแชทหลายห้องได้ (**แสดงการ์ดจาก**) และกรองในแชทของห้องประชุม ใช้ webhook เดียวกับที่ห้องใช้อยู่แล้ว
`/api/team/hooks/github-app` ถ้าแอปเสียสิทธิ์ repo แถวนั้นจะขึ้นว่าขาดการเชื่อมจนกว่าเจ้าของจะเอาออกหรือคืนสิทธิ์
