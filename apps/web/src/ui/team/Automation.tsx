import {
  type AutomationEvent,
  type AutomationRule,
  type AutomationRun,
  additionsLimited,
  automationEvents,
  automationLabels,
  automationSource,
  automationText,
  type TeamView,
} from '@tangwong/protocol/team';
import { useState } from 'preact/hooks';
import { ConfirmButton } from '../common';
import { Intake } from './Intake';
import { External, type Panel, person, when } from './shared';

const status = {
  draft: 'ร่างในห้อง',
  limited: 'เก็บเป็นร่างเพราะเพิ่งส่ง Slack',
  uncertain: 'ยังยืนยันผลไม่ได้ ตรวจใน Slack ก่อน',
  sent: 'Slack รับข้อความแล้ว',
};

function RuleForm({ view, send, open }: Panel) {
  const events = automationEvents.filter((event) => {
    const service = automationSource(event);
    return view.enabled.includes(service) && view.destinations?.[service];
  });
  const [choice, choose] = useState<AutomationEvent>();
  const [list, filter] = useState('');
  const event = choice && events.includes(choice) ? choice : events[0];
  if (!event) return <p>เปิด Trello หรือ GitHub ในตั้งค่าห้อง แล้วให้ผู้ดูแลระบบเชื่อมบอร์ดหรือคลังโค้ดและตั้งค่าเว็บฮุกให้ห้องนี้</p>;
  const service = automationSource(event);
  const source = view.destinations![service]!;
  const data = view.data[service];
  const lists = service === 'trello' ? view.data.trello?.lists : undefined;
  const selected = lists?.find((item) => item.id === list);
  const lostList = service === 'trello' && !!list && !selected;
  return (
    <form
      class="th-card th-tint"
      onSubmit={(e) => {
        e.preventDefault();
        if (lostList) return;
        void send({
          kind: 'automation',
          action: { kind: 'add', event, source, ...(selected && { list: selected.id }) },
        });
      }}
    >
      <div class="th-row">
        <label class="th-field">
          เมื่อเกิดเหตุการณ์
          <select
            value={event}
            onChange={(e) => {
              choose(e.currentTarget.value as AutomationEvent);
              filter('');
            }}
          >
            {events.map((key) => (
              <option key={key} value={key}>
                {automationLabels[key]}
              </option>
            ))}
          </select>
        </label>
        {lists && (
          <label class="th-field">
            คอลัมน์ปลายทาง
            <select value={selected?.id ?? ''} onChange={(e) => filter(e.currentTarget.value)}>
              <option value="">ทุกคอลัมน์</option>
              {lists.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <small>ต้นทาง · {source}</small>
      {lostList && (
        <div class="th-row">
          <small class="th-danger">ไม่พบคอลัมน์ที่เลือก โปรดเลือกคอลัมน์ใหม่</small>
          <button type="button" class="th-btn" onClick={() => filter('')}>
            ใช้ทุกคอลัมน์
          </button>
        </div>
      )}
      {(!data || view.stale.includes(service)) && (
        <div class="th-row">
          <small>ดึงข้อมูลตั้งต้นไว้ก่อน ครั้งแรกจะไม่แจ้งเตือน</small>
          <button class="th-btn" type="button" onClick={() => open(service)}>
            ไปดึงข้อมูลต้นทาง
          </button>
        </div>
      )}
      {additionsLimited(event, view.data) && (
        <small class="th-danger">
          รายชื่อ{event === 'cardAdded' ? 'การ์ด' : ' Issue ที่เปิดอยู่'}ไม่ครบ ระบบจะตรวจหารายการเพิ่มเมื่อได้รายการครบสองรอบติดกัน
        </small>
      )}
      <div>
        <button type="submit" class="th-btn th-primary" disabled={lostList}>
          เพิ่มกฎแบบเก็บร่าง
        </button>
      </div>
    </form>
  );
}

function Rule({ view, rule, send }: Panel & { rule: AutomationRule }) {
  const { id, event, source, list, slack } = rule;
  const provider = automationSource(event);
  const matches = view.destinations?.[provider] === source;
  const channel =
    view.enabled.includes('slack') && view.writable.includes('slack') ? view.destinations?.slack : undefined;
  const active = matches && slack && slack.channel === channel;
  const column = list && (view.data.trello?.lists.find((item) => item.id === list)?.name ?? list);
  const preview = automationText(rule, { count: 1, refs: [provider === 'github' ? '42' : 'AbCd1234'] });
  return (
    <article class="th-card">
      <div class="th-bar">
        <b>
          {automationLabels[event]}
          {column && ` → ${column}`}
        </b>
        <span class="th-badge" data-state={active ? 'done' : ''}>
          {active ? `ส่งอัตโนมัติ · ${channel}` : matches ? 'ร่างในห้อง' : 'หยุดชั่วคราว'}
        </span>
      </div>
      <small>
        {source} · สร้างโดย {person(view, rule.by)}
        {slack && ` · อนุมัติโดย ${person(view, slack.by)} สำหรับ ${slack.channel}`}
      </small>
      {!matches && <p class="th-danger">ต้นทางเปลี่ยนไปแล้ว ให้เพิ่มกฎสำหรับต้นทางปัจจุบัน</p>}
      {slack && !active && <p class="th-danger">การเชื่อมต่อไม่ตรงกับกฎเดิม ปิดการส่งอัตโนมัติเพื่อยกเลิกสิทธิ์เดิมก่อนอนุมัติใหม่</p>}
      {!slack && matches && channel && (
        <details key={channel}>
          <summary>ตั้งค่าการส่งเข้า Slack</summary>
          <div class="th-stack">
            <small>ตัวอย่างข้อความ</small>
            <p>{preview}</p>
            <p class="th-danger">
              เมื่อยืนยัน ระบบจะส่งเหตุการณ์ครั้งถัดไปของกฎนี้เข้า Slack ช่อง {channel} โดยไม่ถามอีก ทุกคนในช่องจะเห็นประเภทเหตุการณ์ จำนวน
              และรหัสอ้างอิง แม้ไม่ได้อยู่ในห้องนี้
            </p>
            <div>
              <ConfirmButton
                class="th-btn"
                label="เปิดส่งอัตโนมัติ"
                confirm={`ยืนยันส่งอัตโนมัติไป ${channel}`}
                onConfirm={() =>
                  void send({
                    kind: 'automation',
                    action: { kind: 'authorize', id, event, source, ...(list && { list }), channel, confirm: true },
                  })
                }
              />
            </div>
          </div>
        </details>
      )}
      <div class="th-row">
        {slack && (
          <button
            type="button"
            class="th-btn"
            onClick={() => void send({ kind: 'automation', action: { kind: 'draft', id } })}
          >
            ปิดการส่งอัตโนมัติ
          </button>
        )}
        <ConfirmButton
          class="th-btn th-danger"
          label="ลบกฎ"
          confirm="ยืนยันลบกฎและประวัติ"
          onConfirm={() => void send({ kind: 'automation', action: { kind: 'remove', id } })}
        />
      </div>
    </article>
  );
}

/** Enrich a history entry only while its original resource is visible in the current source snapshot. */
function origin(view: TeamView, rule: AutomationRule, ref: string) {
  const service = automationSource(rule.event);
  if (view.destinations?.[service] !== rule.source || view.stale.includes(service)) return;
  if (service === 'trello') {
    const card = view.data.trello?.cards.find((c) => c.url === `https://trello.com/c/${ref}`);
    if (card) return { title: card.title, url: card.url, source: `trello:${card.id}` };
    return;
  }
  const issue = rule.event === 'issueAdded';
  const records = issue ? view.data.github?.issues : view.data.github?.pulls;
  const item = records?.find((r) => String(r.number) === ref);
  if (item) return { title: item.title, url: item.url, source: `github:${issue ? 'issue' : 'pr'}:${ref}` };
}

function Result(props: Panel & { run: AutomationRun; rule: AutomationRule }) {
  const { run, rule, view, send } = props;
  return (
    <article class="th-card">
      <div class="th-bar">
        <small>
          {when(run.at)} · {status[run.status]}
          {run.channel && ` · ${run.channel}`}
        </small>
        <button
          type="button"
          class="th-btn"
          onClick={() => void send({ kind: 'automation', action: { kind: 'dismiss', id: run.id } })}
        >
          นำออกจากประวัติ
        </button>
      </div>
      <b>{automationText(rule, run)}</b>
      {run.refs.map((ref) => {
        const from = origin(view, rule, ref);
        return (
          from && (
            <div key={ref} class="th-bar">
              <External url={from.url}>{from.title}</External>
              <Intake {...props} from={from} />
            </div>
          )
        );
      })}
    </article>
  );
}

export function Automation(props: Panel) {
  const { view } = props;
  const state = view.automation;
  if (!view.admin || !state || !view.enabled.includes('automation')) return null;
  return (
    <section class="th-stack">
      <p>
        ระบบตรวจความเปลี่ยนแปลงเมื่อได้รับเว็บฮุกหรือหลังแก้ไขที่ต้นทางผ่านห้องนี้ กฎใหม่จะเก็บร่างให้ผู้ดูแลตรวจ
        การดึงข้อมูลเองจะใช้ข้อมูลล่าสุดเป็นจุดเริ่มต้นสำหรับรอบถัดไป
      </p>
      <RuleForm {...props} />
      <div class="th-bar">
        <h3>กฎในห้อง · {state.rules.length}/12</h3>
        <small>ส่ง Slack รวมได้ไม่เกินหนึ่งข้อความต่อนาที ส่วนเกินเก็บเป็นร่าง</small>
      </div>
      {!view.destinations?.slack || !view.enabled.includes('slack') ? (
        <small>หากต้องการส่งอัตโนมัติ ให้เชื่อมและเปิดใช้ Slack ของห้องก่อน</small>
      ) : null}
      {state.rules.map((rule) => (
        <Rule {...props} key={rule.id} rule={rule} />
      ))}
      <h3>ผลล่าสุด · {state.history.length}/30</h3>
      {!state.history.length && <small>ยังไม่มีเหตุการณ์ที่ตรงกับกฎ</small>}
      {state.history.map((run) => {
        const rule = state.rules.find((item) => item.id === run.rule);
        return rule && <Result {...props} key={run.id} run={run} rule={rule} />;
      })}
    </section>
  );
}
