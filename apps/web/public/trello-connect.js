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
  if (!state || !token) return say('ยกเลิกการเชื่อม Trello แล้ว ปิดแท็บนี้และกลับไปที่พื้นที่ทีม');
  fetch('/api/team/connect/trello', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ state, token }),
  })
    .then((res) =>
      say(
        res.ok
          ? 'ยืนยันกับ Trello แล้ว ปิดแท็บนี้ กลับไปที่พื้นที่ทีมแล้วกด "เลือกบอร์ด"'
          : 'เชื่อม Trello ไม่สำเร็จ ปิดแท็บนี้แล้วกดเชื่อมใหม่จากพื้นที่ทีม',
      ),
    )
    .catch(() => say('เชื่อม Trello ไม่สำเร็จ ตรวจการเชื่อมต่อแล้วกดเชื่อมใหม่'));
})();
