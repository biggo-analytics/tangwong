// Trello returns the token in the URL fragment, which never reaches a server by itself (ADR 0037).
(() => {
  const status = document.getElementById('status');
  const state = new URLSearchParams(location.search).get('state');
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  // Drop the token from the address bar and history before anything else.
  history.replaceState(null, '', location.pathname);
  const say = (text) => {
    status.textContent = text;
  };
  if (!state || !token) return say('ยกเลิกการเชื่อม Trello แล้ว ปิดแท็บนี้เพื่อกลับไปพื้นที่ทีม');
  fetch('/api/team/connect/trello', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state, token }),
  })
    .then((res) =>
      say(res.ok ? 'ยืนยันกับ Trello แล้ว ปิดแท็บนี้แล้วกด “เลือกบอร์ด” ในพื้นที่ทีม' : 'เชื่อม Trello ไม่สำเร็จ ปิดแท็บนี้แล้วลองใหม่ในพื้นที่ทีม'),
    )
    .catch(() => say('เชื่อม Trello ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง'));
})();
