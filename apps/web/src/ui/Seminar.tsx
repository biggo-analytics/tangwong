import type { OfficeAction, OfficeStage } from '@tangwong/protocol';
import { useState } from 'preact/hooks';
import type { HouseSession } from '../lib/house';
import { clock } from '../lib/util';
import { useVisibleTick } from '../lib/visible-tick';
import { ConfirmButton } from './common';
import '../styles/office-activities.css';

export function liveStage(house: HouseSession, zone: string) {
  return house.office.value.stages.find((s) => s.zone === zone && s.until > house.serverNow());
}

function Prompt({
  label,
  button,
  limit,
  run,
}: {
  label: string;
  button: string;
  limit: number;
  run: (text: string) => void;
}) {
  const [value, set] = useState('');
  return (
    <form
      class="seminar-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) {
          run(value.trim());
          set('');
        }
      }}
    >
      <input
        aria-label={label}
        placeholder={label}
        value={value}
        maxLength={limit}
        onInput={(e) => set(e.currentTarget.value)}
      />
      <button class="btn sm primary" type="submit" disabled={!value.trim()}>
        {button}
      </button>
    </form>
  );
}

export function EndStage({ house, stage, zone }: { house: HouseSession; stage: OfficeStage; zone: string }) {
  const present = house.roster.value.some((p) => p.uid === stage.uid && p.zone === stage.zone);
  if (house.uid !== stage.uid && !house.can('build') && (stage.zone !== zone || present)) return null;
  return (
    <ConfirmButton
      label="ปิดเวที"
      confirm="ยืนยันปิดเวที"
      onConfirm={() => house.send({ t: 'office', action: { kind: 'end', id: stage.id } })}
    />
  );
}

export function Seminar({ house, zone }: { house: HouseSession; zone: string }) {
  useVisibleTick(10000);
  const send = (action: OfficeAction) => house.send({ t: 'office', action });
  const stage = liveStage(house, zone);
  const now = house.serverNow();
  const reserved = house.office.value.bookings.some(
    (b) => b.zone === zone && b.uid === house.uid && b.start <= now && b.end > now,
  );
  if (!stage)
    return (
      <section class="seminar-panel">
        <strong>เวทีสัมมนา</strong>
        <p>
          ผู้ชมเห็นจอหรือกล้องผู้บรรยาย ระบบปิดไมค์ กล้อง และการแชร์จอของผู้ชม เวทีเปิดได้สูงสุด 3 ชั่วโมง ถ้าใช้สิทธิ์ผู้จอง
          เวทีจะปิดไม่เกินเวลาที่จองไว้
        </p>
        {house.can('build') || reserved ? (
          <Prompt label="หัวข้อสัมมนา" button="เปิดเวที" limit={80} run={(title) => send({ kind: 'present', title })} />
        ) : (
          <p>เฉพาะผู้จองห้องรอบนี้หรือผู้มีสิทธิ์สร้างห้องเท่านั้นที่เปิดเวทีได้</p>
        )}
      </section>
    );
  const speaker = stage.uid === house.uid;
  const unanswered = stage.questions.filter((q) => !q.answer);
  return (
    <section class="seminar-panel" key={stage.id}>
      <strong>{stage.title}</strong>
      <p>
        {speaker ? 'คุณเป็นผู้บรรยาย' : `คุณเป็นผู้ชม · บรรยายโดย ${stage.name}`} · ถึง {clock(stage.until)} น.
      </p>
      <EndStage house={house} stage={stage} zone={zone} />
      <strong>ถามตอบ · รอตอบ {unanswered.length}</strong>
      {!speaker && (
        <Prompt
          label="คำถามถึงผู้บรรยาย"
          button="ส่งคำถาม"
          limit={180}
          run={(text) => send({ kind: 'ask', id: stage.id, text })}
        />
      )}
      {!stage.questions.length && <p>ยังไม่มีคำถาม</p>}
      {[...unanswered, ...stage.questions.filter((q) => q.answer)].map((q) => (
        <article key={q.id}>
          <small>{q.name}</small>
          <p>{q.text}</p>
          {q.answer ? (
            <blockquote>{q.answer}</blockquote>
          ) : (
            speaker && (
              <Prompt
                label={`ตอบ ${q.text}`}
                button="ส่งคำตอบ"
                limit={240}
                run={(text) => send({ kind: 'answer', id: stage.id, question: q.id, text })}
              />
            )
          )}
        </article>
      ))}
    </section>
  );
}
