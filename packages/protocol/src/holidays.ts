/*
 * The public holidays a house starts with: those that the Bank of Thailand announces for banks, which most offices keep
 * too. Each house has its own copy in its list of holidays, where every day can be taken out or renamed.
 *
 * A new year is one more entry here, as soon as the bank has announced it. Holidays for one part of the country or for
 * one bank only are left out.
 */
export const TH_HOLIDAYS_SOURCE = 'https://www.bot.or.th/th/financial-institutions-holiday.html';

export interface ThHoliday {
  day: string;
  /** As the bank writes it. */
  name: string;
  /** For the small cells of a calendar. */
  short: string;
}

/** By calendar year (2027 is B.E. 2570: announcement 37/2569, 18 days). */
export const TH_HOLIDAYS: Readonly<Record<number, readonly ThHoliday[]>> = {
  2027: [
    { day: '2027-01-01', name: 'วันขึ้นปีใหม่', short: 'วันขึ้นปีใหม่' },
    { day: '2027-02-22', name: 'ชดเชยวันมาฆบูชา (วันอาทิตย์ที่ 21 กุมภาพันธ์ 2570)', short: 'ชดเชยวันมาฆบูชา' },
    { day: '2027-04-06', name: 'วันพระบาทสมเด็จพระพุทธยอดฟ้าจุฬาโลกมหาราช และวันที่ระลึกมหาจักรีบรมราชวงศ์', short: 'วันจักรี' },
    { day: '2027-04-13', name: 'วันสงกรานต์', short: 'วันสงกรานต์' },
    { day: '2027-04-14', name: 'วันสงกรานต์', short: 'วันสงกรานต์' },
    { day: '2027-04-15', name: 'วันสงกรานต์', short: 'วันสงกรานต์' },
    { day: '2027-05-03', name: 'ชดเชยวันแรงงานแห่งชาติ (วันเสาร์ที่ 1 พฤษภาคม 2570)', short: 'ชดเชยวันแรงงาน' },
    { day: '2027-05-04', name: 'วันฉัตรมงคล', short: 'วันฉัตรมงคล' },
    { day: '2027-05-20', name: 'วันวิสาขบูชา', short: 'วันวิสาขบูชา' },
    {
      day: '2027-06-03',
      name: 'วันเฉลิมพระชนมพรรษา สมเด็จพระนางเจ้าสุทิดา พัชรสุธาพิมลลักษณ พระบรมราชินี',
      short: 'วันเฉลิมฯ พระราชินี',
    },
    { day: '2027-07-19', name: 'ชดเชยวันอาสาฬหบูชา (วันอาทิตย์ที่ 18 กรกฎาคม 2570)', short: 'ชดเชยวันอาสาฬหบูชา' },
    { day: '2027-07-28', name: 'วันเฉลิมพระชนมพรรษาพระบาทสมเด็จพระเจ้าอยู่หัว', short: 'วันเฉลิมฯ ในหลวง' },
    {
      day: '2027-08-12',
      name: 'วันคล้ายวันพระราชสมภพ สมเด็จพระนางเจ้าสิริกิติ์ พระบรมราชินีนาถ พระบรมราชชนนีพันปีหลวง และวันแม่แห่งชาติ',
      short: 'วันแม่แห่งชาติ',
    },
    { day: '2027-10-13', name: 'วันนวมินทรมหาราช', short: 'วันนวมินทรมหาราช' },
    { day: '2027-10-25', name: 'ชดเชยวันปิยมหาราช (วันเสาร์ที่ 23 ตุลาคม 2570)', short: 'ชดเชยวันปิยมหาราช' },
    {
      day: '2027-12-06',
      name: 'ชดเชยวันคล้ายวันพระบรมราชสมภพพระบาทสมเด็จพระบรมชนกาธิเบศร มหาภูมิพลอดุลยเดชมหาราช บรมนาถบพิตร วันชาติ และวันพ่อแห่งชาติ (วันอาทิตย์ที่ 5 ธันวาคม 2570)',
      short: 'ชดเชยวันพ่อแห่งชาติ',
    },
    { day: '2027-12-10', name: 'วันรัฐธรรมนูญ', short: 'วันรัฐธรรมนูญ' },
    { day: '2027-12-31', name: 'วันสิ้นปี', short: 'วันสิ้นปี' },
  ],
};

/** The short name of a holiday, when a house keeps it under the name the bank gives it. */
export function thHolidayShort(day: string, name: string): string {
  const known = TH_HOLIDAYS[Number(day.slice(0, 4))]?.find((h) => h.day === day);
  return known?.name === name ? known.short : name;
}
