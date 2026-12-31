import { useEffect, useState } from 'preact/hooks';
import { ConfirmButton, focusNow } from '../common';
import type { TeamProps } from './OpenTeam';
import { roomDocument } from './room-document';
import { External, type Panel } from './shared';

export function ProjectLinks({ view, send, enter, house }: Panel & TeamProps) {
  const [title, set] = useState('');
  const [url, link] = useState('');
  const [opened, show] = useState<{ id: string; url: string }>();
  const online = house.status.value === 'open';
  const selected = online && opened && view.links.find((l) => l.id === opened.id && l.url === opened.url);
  useEffect(() => {
    if (!selected) show(undefined);
  }, [selected]);
  const preview = selected && roomDocument(selected.url);
  const booking = house.office.value.bookings.filter((b) => b.zone === view.zone && b.end > house.serverNow());
  return (
    <section class="th-stack">
      <div class="th-bar">
        <span>
          {view.people.length} คน · นัดที่กำลังจะถึง {booking.length} รายการ
        </span>
        {enter && (
          <button type="button" class="th-btn" onClick={() => enter(view.zone)}>
            เข้าห้องประชุม
          </button>
        )}
      </div>
      <p class="th-muted">
        ปักลิงก์ของทีมที่นี่ เปิดดู Google Docs, Sheets, Slides และ Miro ในห้องได้ตามสิทธิ์ที่ต้นทาง เมื่อกดเปิด เบราว์เซอร์จะติดต่อผู้ให้บริการนั้น
      </p>
      {view.admin && (
        <form
          class="th-card th-tint"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await send({ kind: 'link', title: title.trim(), url: url.trim() })) {
              set('');
              link('');
            }
          }}
        >
          <div class="th-row">
            <label class="th-field">
              ชื่อลิงก์
              <input maxLength={140} value={title} required onInput={(e) => set(e.currentTarget.value)} />
            </label>
            <label class="th-field">
              ลิงก์ HTTPS
              <input
                type="url"
                pattern="https://.+"
                maxLength={1024}
                placeholder="https://"
                value={url}
                required
                onInput={(e) => link(e.currentTarget.value)}
              />
            </label>
          </div>
          <small>ทั้งทีมเห็นลิงก์นี้ อย่าใส่ลิงก์ที่มีรหัสผ่านหรือรหัสเข้าถึง</small>
          <div>
            <button class="th-btn th-primary" type="submit" disabled={!title.trim() || !url.trim()}>
              เพิ่มลิงก์
            </button>
          </div>
        </form>
      )}
      {selected && preview && (
        <article class="th-card th-stack">
          <div class="th-bar">
            <b>
              {selected.title} · {preview.provider}
            </b>
            <button type="button" ref={focusNow} class="th-btn" onClick={() => show(undefined)}>
              ปิดเอกสาร
            </button>
          </div>
          <iframe
            key={preview.src}
            title={selected.title}
            class="th-document"
            sandbox="allow-scripts allow-same-origin"
            referrerPolicy="no-referrer"
            src={preview.src}
          />
          <small>
            หากเปิดไม่ได้หรือจำเป็นต้องเข้าสู่ระบบ <External url={selected.url}>เปิดที่ต้นทาง</External>
          </small>
        </article>
      )}
      <div class="th-grid">
        {view.links.map((l) => (
          <div class="th-card" key={l.id}>
            <b>{l.title}</b>
            <div class="th-bar">
              <External url={l.url} />
              {roomDocument(l.url) && (
                <button
                  type="button"
                  class="th-btn"
                  disabled={!online}
                  aria-expanded={selected === l}
                  onClick={() => show(selected === l ? undefined : { id: l.id, url: l.url })}
                >
                  {selected === l ? 'ปิดในห้อง' : 'เปิดในห้อง'}
                </button>
              )}
              {view.admin && (
                <ConfirmButton
                  class="th-btn th-danger"
                  label="นำลิงก์ออก"
                  confirm="ยืนยันนำออก"
                  onConfirm={() => void send({ kind: 'unlink', id: l.id })}
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
