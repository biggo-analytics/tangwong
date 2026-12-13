# Governance · การกำกับดูแลโครงการ

> [English](#english) · [ภาษาไทย](#ภาษาไทย)

This file has an English section and a Thai section with the same content. เอกสารนี้มีเนื้อหาภาษาอังกฤษและภาษาไทยที่ตรงกัน

## English

This document explains who runs TangWong, how decisions are made, and how people take on more responsibility. The
day-to-day work of maintainers (reviews, merges, deploys, rollbacks) is in
[`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md). Where this document describes a process that was not written
down before, that process applies from 2026-12-10.

### Ownership

TangWong is owned by BigGo Analytics. BigGo Analytics holds the copyright in the code ([`LICENSE`](LICENSE)), the
GitHub organization `biggo-analytics` with this repository and the private art repository `tangwong-art`, and the
Cloudflare account that runs production at https://tangwong.biggo-analytics.dev.

### Roles

| Role        | GitHub permission                                               | Responsibilities                                                                                                                          |
| ----------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Contributor | none (works in a fork)                                          | Opens issues, takes part in Discussions, opens pull requests.                                                                             |
| Team member | write                                                           | Works on branches of this repository and gets automatic previews.                                                                         |
| Maintainer  | write, and listed in [`.github/CODEOWNERS`](.github/CODEOWNERS) | Reviews, approves and merges pull requests, triages issues, enforces the Code of Conduct, handles security reports.                       |
| Admin       | admin, with access to the Cloudflare account                    | Configures the repository and its secrets, rolls back production, and merges past the rules when necessary. Appointed by BigGo Analytics. |

The current maintainers are [@chaiyaphum](https://github.com/chaiyaphum) and [@kitty301](https://github.com/kitty301).
`.github/CODEOWNERS` is the authoritative list: whoever is listed there is a maintainer.

Write access lets a person push a branch, and a workflow on a branch of this repository can use the CI secrets. Write
access is therefore given only to people who are trusted to deploy to production.

### How decisions are made

- **Changes to the code and documentation** are proposed and decided in pull requests. Normally, a code owner other than
  the author approves the change and all required checks pass before merge. The [maintainer guide](docs/MAINTAINING.en.md#merging-a-pr-with-bypass)
  lists the exceptions. Every merge to `main` is deployed to production.
- **Design decisions that are hard to reverse**, such as a new Durable Object, a change to stored data, a change to
  the protocol, or a change to how the project is built and deployed, are recorded as an ADR in
  [`docs/adr/`](docs/adr/README.md), in the same pull request as the change.
- **Ideas and larger proposals** start in an issue or in GitHub Discussions, so that people can comment before work
  begins.
- Maintainers aim for agreement in the discussion. If the maintainers cannot agree, BigGo Analytics decides.
- **The project principles** in the README ([Project principles](README.md#project-principles)), such as no real
  money and no gambling games, change only with the agreement of all maintainers and of BigGo Analytics.
- **In an emergency**, for example a security fix or a broken production, an admin may merge past the rules. The
  change is reviewed afterwards in a pull request.

### Becoming a maintainer

Anyone who contributes regularly can become a maintainer. Maintainers look for a person who:

- has contributed over time, for example several merged pull requests and helpful reviews or answers;
- understands the project principles, the security model ([`SECURITY.md`](SECURITY.md)) and the contribution flow;
- follows the [Code of Conduct](CODE_OF_CONDUCT.md).

The process:

1. An existing maintainer proposes the person to the other maintainers in private.
2. All current maintainers agree, and BigGo Analytics approves, because the role includes write access.
3. A maintainer asks the person whether they accept.
4. The technical steps in [`docs/MAINTAINING.en.md`](docs/MAINTAINING.en.md) ("Adding a maintainer") are followed,
   including a pull request that adds the person to `.github/CODEOWNERS`.

A maintainer may step down at any time by opening a pull request that removes them from `.github/CODEOWNERS`. A
maintainer who has not been active for a long time is asked whether they want to continue. When a person stops being
a maintainer, their write access and their access to the art repository are removed. A maintainer may also be removed
for a serious breach of the Code of Conduct, by decision of the other maintainers and BigGo Analytics.

### Code of Conduct

The maintainers enforce the [Code of Conduct](CODE_OF_CONDUCT.md). Reports go to
[info@biggo-analytics.com](mailto:info@biggo-analytics.com) and are handled privately. A maintainer who is the subject
of a report, or is otherwise involved, does not take part in handling it.

### Security

Security reports are handled privately by the maintainers, as described in [`SECURITY.md`](SECURITY.md).

### Licence

- The code and documentation are published under the [MIT License](LICENSE). By submitting a contribution, you agree
  that it is published under the same licence. The project uses no Contributor License Agreement.
- The pixel art is not covered by the MIT License and is not in this repository. See [`NOTICE.md`](NOTICE.md) and
  [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md).

### Changing this document

Changes to this document are made in a pull request and need the agreement of all maintainers and of BigGo Analytics.

---

## ภาษาไทย

เอกสารนี้อธิบายว่าใครดูแลตั้งวง การตัดสินใจทำอย่างไร และผู้ร่วมพัฒนารับบทบาทที่มากขึ้นได้อย่างไร งานประจำของ maintainer (review, merge, deploy และ rollback) อยู่ใน [`docs/MAINTAINING.md`](docs/MAINTAINING.md) กระบวนการใดในเอกสารนี้ที่ไม่เคยเขียนไว้มาก่อน ให้มีผลตั้งแต่วันที่ 2026-12-10

### ความเป็นเจ้าของ

ตั้งวงเป็นของ BigGo Analytics ซึ่งถือลิขสิทธิ์ของโค้ด ([`LICENSE`](LICENSE)) เป็นเจ้าของ GitHub organization `biggo-analytics` ที่มี repository นี้และ repository ภาพแบบส่วนตัว `tangwong-art` และเป็นเจ้าของบัญชี Cloudflare ที่ให้บริการ production ที่ https://tangwong.biggo-analytics.dev

### บทบาท

| บทบาท                  | สิทธิ์บน GitHub                                              | หน้าที่                                                                                             |
| ---------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ผู้ร่วมพัฒนา (contributor) | ไม่มี (ทำงานใน fork)                                        | เปิด issue ร่วมพูดคุยใน Discussions และเปิด pull request                                              |
| ทีม (team member)       | write                                                     | ทำงานบน branch ของ repository นี้ และได้ preview อัตโนมัติ                                             |
| maintainer             | write และมีชื่อใน [`.github/CODEOWNERS`](.github/CODEOWNERS) | review อนุมัติ และ merge pull request คัดกรอง issue บังคับใช้หลักปฏิบัติ และดูแลรายงานด้านความปลอดภัย          |
| admin                  | admin และมีสิทธิ์เข้าบัญชี Cloudflare                            | ตั้งค่า repository และ secret, rollback production และ merge ข้ามกฎเมื่อจำเป็น แต่งตั้งโดย BigGo Analytics |

maintainer ปัจจุบันคือ [@chaiyaphum](https://github.com/chaiyaphum) และ [@kitty301](https://github.com/kitty301) โดยถือ `.github/CODEOWNERS` เป็นรายชื่อที่ถูกต้อง ผู้ที่มีชื่อในไฟล์นั้นคือ maintainer

สิทธิ์ write ทำให้ push branch ได้ และ workflow บน branch ของ repository นี้ใช้ secret ของ CI ได้ จึงให้สิทธิ์ write เฉพาะผู้ที่ไว้วางใจให้ deploy ขึ้น production ได้

### การตัดสินใจ

- **การเปลี่ยนแปลงโค้ดและเอกสาร** เสนอและตัดสินใน pull request โดยปกติ code owner ที่ไม่ใช่ผู้เปิดต้องอนุมัติและผลตรวจที่บังคับต้องผ่านทั้งหมดก่อน merge ดูข้อยกเว้นใน[คู่มือผู้ดูแล](docs/MAINTAINING.md#การ-merge-pr-โดยข้ามกฎ) ทุกการ merge เข้า `main` จะ deploy ขึ้น production
- **การตัดสินใจด้านการออกแบบที่ย้อนกลับได้ยาก** เช่น เพิ่ม Durable Object เปลี่ยนรูปแบบข้อมูลที่เก็บ เปลี่ยน protocol หรือเปลี่ยนวิธี build และ deploy ให้บันทึกเป็น ADR ใน [`docs/adr/`](docs/adr/README.md) ใน pull request เดียวกับการเปลี่ยนแปลง
- **ไอเดียและข้อเสนอขนาดใหญ่** เริ่มจาก issue หรือ GitHub Discussions เพื่อให้ผู้อื่นแสดงความเห็นก่อนเริ่มงาน
- maintainer พยายามหาข้อตกลงร่วมกันในการพูดคุย หาก maintainer ตกลงกันไม่ได้ BigGo Analytics เป็นผู้ตัดสิน
- **หลักการของโครงการ** ใน README ([Project principles](README.md#project-principles)) เช่น ไม่มีเงินจริงและไม่มีเกมการพนัน จะเปลี่ยนได้เมื่อ maintainer ทุกคนและ BigGo Analytics เห็นชอบ
- **ในกรณีฉุกเฉิน** เช่น การแก้ช่องโหว่ หรือ production ใช้งานไม่ได้ admin อาจ merge ข้ามกฎได้ และต้อง review การเปลี่ยนแปลงนั้นใน pull request ภายหลัง

### การเป็น maintainer

ผู้ที่ร่วมพัฒนาอย่างสม่ำเสมอเป็น maintainer ได้ โดย maintainer จะพิจารณาผู้ที่

- ร่วมพัฒนามาระยะหนึ่ง เช่น มี pull request ที่ merge แล้วหลายรายการ และช่วย review หรือตอบคำถามอย่างเป็นประโยชน์
- เข้าใจหลักการของโครงการ โมเดลความปลอดภัย ([`SECURITY.md`](SECURITY.md)) และขั้นตอนการร่วมพัฒนา
- ปฏิบัติตาม[หลักปฏิบัติ](CODE_OF_CONDUCT.md)

ขั้นตอน

1. maintainer คนใดคนหนึ่งเสนอชื่อต่อ maintainer คนอื่นแบบส่วนตัว
2. maintainer ทุกคนเห็นชอบ และ BigGo Analytics อนุมัติ เนื่องจากบทบาทนี้มีสิทธิ์ write
3. maintainer สอบถามผู้ได้รับการเสนอชื่อว่ายินดีรับบทบาทหรือไม่
4. ดำเนินการทางเทคนิคตาม [`docs/MAINTAINING.md`](docs/MAINTAINING.md) หัวข้อการเพิ่ม maintainer รวมถึงเปิด pull request เพื่อเพิ่มชื่อใน `.github/CODEOWNERS`

maintainer ลาออกได้ทุกเมื่อโดยเปิด pull request เพื่อลบชื่อตนเองออกจาก `.github/CODEOWNERS` maintainer ที่ไม่ได้ทำงานในโครงการเป็นเวลานานจะได้รับการสอบถามว่าต้องการทำต่อหรือไม่ เมื่อผู้ใดพ้นจากการเป็น maintainer สิทธิ์ write และสิทธิ์เข้า repository ภาพจะถูกถอน นอกจากนี้ maintainer อาจถูกถอดถอนได้หากละเมิดหลักปฏิบัติอย่างร้ายแรง โดยการตัดสินของ maintainer คนอื่นและ BigGo Analytics

### หลักปฏิบัติ

maintainer เป็นผู้บังคับใช้[หลักปฏิบัติ](CODE_OF_CONDUCT.md) การแจ้งเรื่องส่งไปที่ [info@biggo-analytics.com](mailto:info@biggo-analytics.com) และพิจารณาเป็นการส่วนตัว maintainer ที่เป็นผู้ถูกแจ้งหรือมีส่วนเกี่ยวข้องจะไม่มีส่วนร่วมในการพิจารณา

### ความปลอดภัย

maintainer ดูแลรายงานด้านความปลอดภัยเป็นการส่วนตัวตาม [`SECURITY.md`](SECURITY.md)

### สัญญาอนุญาต

- โค้ดและเอกสารเผยแพร่ภายใต้ [MIT License](LICENSE) การส่งผลงานเข้ามาถือว่ายินยอมให้เผยแพร่ภายใต้สัญญาอนุญาตเดียวกัน และโครงการไม่ใช้ Contributor License Agreement
- ภาพ pixel art ไม่อยู่ภายใต้ MIT License และไม่ได้อยู่ใน repository นี้ ดู [`NOTICE.md`](NOTICE.md) และ [`docs/ASSET_LICENSES.md`](docs/ASSET_LICENSES.md)

### การแก้ไขเอกสารนี้

การแก้ไขเอกสารนี้ทำผ่าน pull request และต้องได้รับความเห็นชอบจาก maintainer ทุกคนและ BigGo Analytics
