// Runs independently of the module graph, including first visits and pages controlled by an old worker.
addEventListener('load', async () => {
  const entry = document.querySelector('script[type="module"][src^="/assets/index-"]');
  if (!entry) return;
  const key = 'tw-startup-retry';
  if (!document.querySelector('#root:empty')) {
    // A failed stylesheet can leave an empty or unreadable CSSStyleSheet. Check the app's base style instead.
    if (!getComputedStyle(document.documentElement).getPropertyValue('--f-body')) {
      for (const link of document.querySelectorAll('link[rel="stylesheet"][href^="/assets/index-"]')) {
        link.href += `?retry=${Date.now()}`;
      }
    }
    try {
      sessionStorage.removeItem(key);
    } catch {
      // Storage may be disabled.
    }
    return;
  }

  const status = document.querySelector('#startup [role="status"]');
  const again = document.querySelector('#startup a');
  again.href = location.href;
  again.addEventListener('click', (event) => {
    event.preventDefault();
    location.reload();
  });
  try {
    if (!sessionStorage.getItem(key) && navigator.onLine !== false) {
      // A failed module URL stays failed for this document. Refresh its HTTP cache and start a new
      // document once, keeping the canonical URL that lazy screens also import.
      const res = await fetch(entry.src, { cache: 'reload', redirect: 'error', signal: AbortSignal.timeout(8000) });
      if (res.ok && /^(text|application)\/javascript(;|$)/i.test(res.headers.get('content-type') || '')) {
        await res.arrayBuffer();
        if (!document.querySelector('#root:empty')) return;
        sessionStorage.setItem(key, '1');
        location.reload();
        return;
      }
    }
  } catch {
    // No storage, offline or still receiving a mismatched release. Keep the manual retry available.
  }
  status.textContent = 'เปิดตั้งวงไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง';
});
