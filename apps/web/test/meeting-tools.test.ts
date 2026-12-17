import { expect, it } from 'vitest';
import { diagram, MAX_STEPS, recap, shareSteps, steps } from '../src/lib/meeting-tools';

it('turns spoken transitions into editable lines, preserving literal connectors after editing', () => {
  expect(steps('ขอสิทธิ์ก่อน ถึงจะทดสอบ iOS แล้วค่อยเปิดใช้', true)).toEqual(['ขอสิทธิ์ก่อน', 'ทดสอบ iOS', 'เปิดใช้']);
  expect(steps('เลือกเมนู จากนั้นกดยืนยัน ต่อด้วยกรอกรหัส แล้วกดบันทึก', true)).toEqual(['เลือกเมนู', 'กดยืนยัน', 'กรอกรหัส', 'กดบันทึก']);
  expect(steps('check then Test -> ปล่อย → เสร็จแล้ว', true)).toEqual(['check', 'Test', 'ปล่อย', 'เสร็จแล้ว']);
  expect(steps('เปิดแล้วปิด\r\n \nเลือก\tบันทึก')).toEqual(['เปิดแล้วปิด', 'เลือก บันทึก']);
});

it('shares one readable line and ignores malformed or excessive chat diagrams', () => {
  const labels = ['ตั้งค่า', '<ทดสอบ>', 'ยืนยัน'];
  expect(diagram(shareSteps(labels, false))).toEqual(labels);
  expect(shareSteps(labels, true)).toBe('[คู่มือ] 1) ตั้งค่า · 2) <ทดสอบ> · 3) ยืนยัน');
  expect(diagram(shareSteps(labels, true))).toBeNull();
  expect(diagram('ตั้งค่า → ยืนยัน')).toBeNull();
  expect(diagram('[แผนผัง] ขั้นเดียว')).toBeNull();
  expect(diagram('[แผนผัง] เปิด →  → ปิด')).toBeNull();
  expect(diagram(shareSteps(['ก'.repeat(500), 'บันทึก'], false))).toBeNull();
  expect(diagram(shareSteps(Array(MAX_STEPS + 1).fill('ก'), false))).toBeNull();
});

it('groups recent sources without promoting a question into a decision or inventing missing messages', () => {
  const msg = (id: number, text: string) => ({ id, at: id, text, uid: 'u', name: 'ต้น' });
  const messages = [msg(1, 'อดีต'), msg(2, 'ตกลงกันได้ไหม'), msg(3, 'มติเปิดใช้'), msg(4, 'รับทราบ'), msg(5, '[คู่มือ] 1) คลิก')];
  expect(recap(messages, 2)).toEqual([
    ['คำถาม', [messages[1]]],
    ['ข้อความที่อาจเป็นข้อสรุป', [messages[2]]],
    ['บทสนทนา', [messages[3]]],
    ['แผนผังและคู่มือ', [messages[4]]],
  ]);
  expect(recap(messages, 6)).toEqual([]);
  expect(
    recap(
      Array.from({ length: 41 }, (_, i) => msg(i, 'ข้อมูล')),
      0,
    )[0]?.[1],
  ).toHaveLength(40);
});
