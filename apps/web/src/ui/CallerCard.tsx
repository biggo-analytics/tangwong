/** What I see while calling someone who was not in the house (ADR 0045). */
export function CallerCard(props: {
  call: { uid: string; name: string; state: 'sent' | 'opened' | 'no' | 'dnd' };
  onCancel: () => void;
  onChat: (uid: string) => void;
}) {
  const { uid, name, state } = props.call;
  const [title, text] = {
    sent: [`กำลังเรียก ${name}`, 'เขาไม่ได้เปิดแอปอยู่ ส่งแจ้งเตือนไปที่เครื่องของเขาแล้ว'],
    opened: [`${name} เปิดแอปแล้ว`, 'กำลังต่อสาย…'],
    no: [`${name} ยังไม่สะดวกคุยตอนนี้`, 'ฝากข้อความไว้ในแชทได้'],
    dnd: [`ติดต่อ ${name} ไม่ได้ตอนนี้`, 'เขาห้ามรบกวนอยู่ ฝากข้อความในแชทได้'],
  }[state];
  const over = state === 'no' || state === 'dnd';
  return (
    <div class="livebar talkbar callcard callercard" data-call={state}>
      <div class="lpill">
        <span role="status">
          {title}
          <small>{text}</small>
        </span>
        <button type="button" class="btn sm" onClick={props.onCancel}>
          {over ? 'ปิด' : 'ยกเลิก'}
        </button>
        {over && (
          <button
            type="button"
            class="btn sm primary"
            onClick={() => {
              props.onCancel();
              props.onChat(uid);
            }}
          >
            เปิดแชท
          </button>
        )}
      </div>
    </div>
  );
}
