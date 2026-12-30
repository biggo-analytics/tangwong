import { describe, expect, it } from 'vitest';
import { REPORT_AI_NOTE, REPORT_MARKS, readReport, reportHtml, reportParts, reportTitle } from '../src/index';

const header = 'สรุปการประชุม · 4 ม.ค. 2027 · 09:00–09:12 น. (เวลาไทย)';
const text = [
  REPORT_AI_NOTE,
  '⚠️ งานค้างหรือปัญหา · เมฆ',
  '',
  'ต้น',
  '✅ ทำแล้ว',
  '• หน้าค้นหา — แก้เสร็จแล้ว',
  '• ส่งรายงานให้ลูกค้าแล้ว',
  '📋 รายการงาน',
  '• หน้าชำระเงิน — กำหนดส่ง 8 ม.ค. 2027',
  '  ยังไม่ปิด · กำลังทำ',
  '  ทำต่อ 5 ม.ค. 2027',
  '• คู่มือผู้ใช้ — ยังไม่ระบุกำหนดส่ง',
  '',
  'เมฆ',
  '⚠️ งานค้างหรือปัญหา',
  '• รอไฟล์จากทีมออกแบบ',
].join('\n');

describe('the layout of a summary', () => {
  it('reads a person as a name, groups, points with a title, and details', () => {
    expect(reportParts(text.split('\n\n')[1]!)).toEqual([
      { kind: 'head', text: 'ต้น' },
      { kind: 'mark', mark: '✅', text: 'ทำแล้ว' },
      {
        kind: 'list',
        points: [
          { title: 'หน้าค้นหา', text: 'แก้เสร็จแล้ว', details: [] },
          { title: '', text: 'ส่งรายงานให้ลูกค้าแล้ว', details: [] },
        ],
      },
      { kind: 'mark', mark: '📋', text: 'รายการงาน' },
      {
        kind: 'list',
        points: [
          {
            title: 'หน้าชำระเงิน',
            text: 'กำหนดส่ง 8 ม.ค. 2027',
            details: ['ยังไม่ปิด · กำลังทำ', 'ทำต่อ 5 ม.ค. 2027'],
          },
          { title: 'คู่มือผู้ใช้', text: 'ยังไม่ระบุกำหนดส่ง', details: [] },
        ],
      },
    ]);
  });

  it('knows every mark, also without the invisible sign for its coloured form, and no other emoji', () => {
    for (const mark of Object.values(REPORT_MARKS))
      for (const typed of [mark, mark.replace('\uFE0F', '')])
        expect(reportParts(`${typed} หัวข้อ`)).toEqual([{ kind: 'mark', mark, text: 'หัวข้อ' }]);
    for (const line of ['🎉 ฉลองกัน', '✅', '✅ทำแล้ว', 'ทำแล้ว ✅ ครบ'])
      expect(reportParts(line)).toEqual([{ kind: 'text', text: line }]);
  });

  it('shows what people type by hand the way they meant it', () => {
    expect(reportParts('- แก้หน้าแรก\n* ตรวจรูป\n– ส่งงาน')).toEqual([
      { kind: 'list', points: ['แก้หน้าแรก', 'ตรวจรูป', 'ส่งงาน'].map((t) => ({ title: '', text: t, details: [] })) },
    ]);
    // sentences are neither names nor points
    expect(reportParts('ประชุมจบเร็ว\nเจอกันพรุ่งนี้')).toEqual([
      { kind: 'text', text: 'ประชุมจบเร็ว' },
      { kind: 'text', text: 'เจอกันพรุ่งนี้' },
    ]);
    // a minus, a detail with nothing above it, and a point without words
    expect(reportParts('-5 องศา\n  ในห้องเย็น\n•')).toEqual(
      ['-5 องศา', 'ในห้องเย็น', '•'].map((t) => ({ kind: 'text', text: t })),
    );
    expect(reportParts('• ซื้อของ\n  • แก้ว 20 ใบ\n  จาน')).toEqual([
      { kind: 'list', points: [{ title: 'ซื้อของ', text: '', details: ['แก้ว 20 ใบ', 'จาน'] }] },
    ]);
    expect(reportParts(' \n\n')).toEqual([]);
  });

  it('takes only a short lead for a title', () => {
    const long = 'ก'.repeat(81);
    for (const line of [`${long} — จบ`, long])
      expect(reportParts(`• ${line}\n  รายละเอียด`)).toEqual([
        { kind: 'list', points: [{ title: '', text: line, details: ['รายละเอียด'] }] },
      ]);
    expect(reportParts('•  — ไม่มีหัวเรื่อง')).toEqual([
      { kind: 'list', points: [{ title: '', text: '— ไม่มีหัวเรื่อง', details: [] }] },
    ]);
    expect(reportParts('• งาน — ครึ่งแรก — ครึ่งหลัง')).toEqual([
      { kind: 'list', points: [{ title: 'งาน', text: 'ครึ่งแรก — ครึ่งหลัง', details: [] }] },
    ]);
  });

  it('puts the time and the source of the points in the small print, wherever the reviewer left the line', () => {
    expect(reportTitle(header)).toEqual({ title: 'สรุปการประชุม · 4 ม.ค. 2027', note: '09:00–09:12 น. (เวลาไทย)' });
    expect(reportTitle('ประชุมทั่วไป')).toEqual({ title: 'ประชุมทั่วไป', note: '' });
    const read = readReport(header, `${text}\n \n${REPORT_AI_NOTE} `);
    expect(read).toMatchObject({
      title: 'สรุปการประชุม · 4 ม.ค. 2027',
      note: `09:00–09:12 น. (เวลาไทย) · ${REPORT_AI_NOTE}`,
    });
    expect(read.paragraphs.map((parts) => parts[0])).toEqual([
      { kind: 'mark', mark: '⚠️', text: 'งานค้างหรือปัญหา · เมฆ' },
      { kind: 'head', text: 'ต้น' },
      { kind: 'head', text: 'เมฆ' },
    ]);
    expect(readReport('ประชุมทั่วไป', 'จบแล้ว')).toEqual({
      title: 'ประชุมทั่วไป',
      note: '',
      paragraphs: [[{ kind: 'text', text: 'จบแล้ว' }]],
    });
  });

  it('reads a line of thousands of tabs or dots as fast as any other', () => {
    const start = performance.now();
    const line = `*${'\t'.repeat(60_000)}x\u2028x`;
    expect(reportParts(line)).toEqual([{ kind: 'list', points: [{ title: '', text: 'x\u2028x', details: [] }] }]);
    expect(reportTitle(`${'a · '.repeat(60_000)}\u2028`).title).toBe('a · a');
    expect(performance.now() - start).toBeLessThan(1000);
  });

  it('copies names in bold and points as lists', () => {
    expect(reportHtml(header, text)).toBe(
      [
        `<p><b>สรุปการประชุม · 4 ม.ค. 2027</b><br>09:00–09:12 น. (เวลาไทย) · ${REPORT_AI_NOTE}</p>`,
        '<p>⚠️ งานค้างหรือปัญหา · เมฆ</p>',
        '<p><b>ต้น</b><br>✅ ทำแล้ว</p><ul><li><b>หน้าค้นหา</b> แก้เสร็จแล้ว</li><li>ส่งรายงานให้ลูกค้าแล้ว</li></ul>' +
          '<p>📋 รายการงาน</p><ul><li><b>หน้าชำระเงิน</b> กำหนดส่ง 8 ม.ค. 2027<ul><li>ยังไม่ปิด · กำลังทำ</li>' +
          '<li>ทำต่อ 5 ม.ค. 2027</li></ul></li><li><b>คู่มือผู้ใช้</b> ยังไม่ระบุกำหนดส่ง</li></ul>',
        '<p><b>เมฆ</b><br>⚠️ งานค้างหรือปัญหา</p><ul><li>รอไฟล์จากทีมออกแบบ</li></ul>',
      ].join('<br>'),
    );
  });

  it('never lets words become markup', () => {
    const bad = '<img src=x onerror="alert(1)"> & <b>';
    const html = reportHtml(bad, `${bad}\n✅ ${bad}\n• ${bad} — ${bad}\n  ${bad}\n${bad}`);
    expect(html).not.toMatch(/<img|onerror="/);
    expect(html.replace(/<\/?(?:p|b|ul|li|br)>/g, '')).not.toMatch(/[<>"]|&(?!amp;|lt;|gt;|quot;)/);
    expect(html.split('&lt;img src=x onerror=&quot;alert(1)&quot;&gt; &amp; &lt;b&gt;')).toHaveLength(8);
  });
});
