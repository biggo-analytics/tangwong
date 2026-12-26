import { dayKey } from '@tangwong/meeting';
import { type TeamTask, type TeamView, teamReferences } from '@tangwong/protocol/team';
import { tokens } from './knowledge';

const day = 86_400_000;
const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / day;
const features = (task: TeamTask) => ({
  title: new Set(tokens(task.title)),
  lead: Math.log1p(Math.max(0, span(dayKey(task.created), task.due))),
  source: task.source?.split(':')[0] ?? 'local',
});

/** k nearest neighbours on features known at intake. Never fit on final status, time spent or a person's identity. */
function forecast(tasks: TeamTask[]) {
  const samples = tasks.flatMap((t) =>
    t.status === 'done' && t.due && t.completedAt !== undefined
      ? [{ ...features(t), late: dayKey(t.completedAt) > t.due }]
      : [],
  );
  function predict(task: TeamTask) {
    if (!task.due || samples.length < 6) return;
    const x = features(task);
    // Keep the original input order on ties. No full array of distances or full sort.
    const nearest: { distance: number; late: boolean }[] = [];
    for (const s of samples) {
      const base = Math.abs(s.lead - x.lead) + (s.source === x.source ? 0 : 0.4);
      if (base > 1.5) continue;
      let common = 0;
      for (const word of x.title) if (s.title.has(word)) common++;
      const distance = base + 1 - common / Math.max(1, s.title.size + x.title.size - common);
      if (!(distance <= 1.5)) continue;
      let at = nearest.length;
      while (at && distance < nearest[at - 1]!.distance) at--;
      if (at === 9) continue;
      nearest.splice(at, 0, { distance, late: s.late });
      if (nearest.length > 9) nearest.pop();
    }
    if (nearest.length < 3) return;
    const late = nearest.filter((n) => n.late).length;
    return { late, total: nearest.length, high: late * 2 >= nearest.length };
  }
  return { samples: samples.length, predict };
}

export function analyse(view: TeamView, today: string, now: number) {
  const tasks = view.enabled.includes('manager') && view.enabled.includes('work') ? view.tasks : [];
  const model = forecast(tasks);
  const done = tasks.filter((t) => t.status === 'done');
  const recent = done.filter((t) => {
    const closed = t.completedAt ?? t.reportedAt;
    if (closed === undefined) return false;
    const age = span(dayKey(closed), today);
    return age >= 0 && age < 7;
  });
  const pulls = view.enabled.includes('github') && !view.stale.includes('github') ? view.data.github?.pulls : [];
  const failed = new Set(
    pulls
      ?.filter((p) => ['เปิด', 'ร่าง'].includes(p.state) && ['ไม่ผ่าน', 'เกิดข้อผิดพลาด'].includes(p.checks))
      .map((p) => p.url),
  );
  const members = new Set(view.people.map((p) => p.uid));
  const active = tasks
    .filter((t) => t.status !== 'done')
    .map((task) => {
      const days = task.due ? span(today, task.due) : undefined;
      const near = days !== undefined && days >= 0 && days <= 2;
      const late = days !== undefined && days < 0;
      const stuck = task.status === 'blocked';
      const elapsed =
        stuck && task.blockedSince !== undefined
          ? Math.floor(Math.max(0, now - task.blockedSince) / 3600000)
          : undefined;
      const ci = teamReferences(task).some((r) => r.url && failed.has(r.url));
      const absent = !members.has(task.owner);
      const estimate = late ? undefined : model.predict(task);
      const reasons: string[] = [];
      if (late) reasons.push(`เกินกำหนด ${-days} วัน`);
      if (stuck) reasons.push(`ติดปัญหา${elapsed === undefined ? '' : elapsed === 0 ? 'ไม่ถึง 1 ชม.' : ` ${elapsed} ชม.`}`);
      if (ci) reasons.push('การตรวจ PR ไม่ผ่าน');
      if (absent) reasons.push('ผู้รับผิดชอบออกจากทีมแล้ว');
      if (near) reasons.push(days === 0 ? 'ครบกำหนดวันนี้' : `เหลือ ${days} วัน`);
      if (!task.due) reasons.push('ยังไม่กำหนดวันส่ง');
      const priority = late ? 4 : stuck || ci || absent ? 3 : estimate?.high ? 2 : near || !task.due ? 1 : 0;
      const advice = absent
        ? 'มอบหมายให้สมาชิกปัจจุบัน'
        : stuck
          ? task.helper
            ? 'ติดตามผลกับผู้ช่วย'
            : 'หาคนช่วยปลดปัญหา'
          : ci
            ? 'เปิด GitHub เพื่อตรวจผลการทดสอบ'
            : late
              ? 'แจ้งทีมและทบทวนงานที่เหลือ'
              : !task.due
                ? 'ตกลงวันส่งกับทีม'
                : task.status === 'review'
                  ? 'ติดตามผู้ตรวจงาน'
                  : 'เช็กงานที่เหลือและกำลังทีม';
      return { task, near, late, stuck, reasons, estimate, priority, advice };
    })
    .sort((a, b) => b.priority - a.priority || (a.task.due || '~').localeCompare(b.task.due || '~'));
  return {
    total: tasks.length,
    done: done.length,
    recent: recent.length,
    active,
    samples: model.samples,
    near: active.filter((a) => a.near).length,
    late: active.filter((a) => a.late).length,
    blocked: active.filter((a) => a.stuck).length,
  };
}
