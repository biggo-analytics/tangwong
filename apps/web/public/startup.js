// Runs independently of the module graph, including first visits and pages controlled by an old worker.

// Opening a house link: ask for the house's files side by side as soon as the page's own code has run, while the page finds
// out who this is. Otherwise each one waits for the one before it. (Not sooner: on a slow line they would hold the page's
// code back.) Only in a browser that has been in a house: someone new makes a character first. The build writes the names
// here: the page's entry script, the house's files with what each one is (its code last), and the picture of the furniture.
{
  const [entry, files, picture] = ['__HOUSE_FILES__'];
  const returning = () => {
    try {
      return !!localStorage.getItem('tw-device');
    } catch {
      return false; // Storage may be disabled.
    }
  };
  const preload = (href, as) => {
    const link = document.createElement('link');
    link.rel = 'preload';
    link.as = as;
    // (the same way the page asks for it later, or the browser fetches it twice)
    if (as !== 'image') link.crossOrigin = 'anonymous';
    link.fetchPriority = 'low';
    link.href = href;
    document.head.append(link);
    return link;
  };
  const ask = () => {
    const code = files.map(([href, as]) => preload(href, as)).pop();
    // (large, and the house opens without it)
    code.onload = () => preload(picture, 'image');
  };
  if (/^\/h\/[a-z0-9]{10}\/?$/.test(location.pathname) && returning()) {
    // (during an update the page can be newer than this script, and these are then not its files)
    const script = document.querySelector(`script[src="${entry}"]`);
    if (!document.querySelector('#root:not(:empty)')) script?.addEventListener('load', ask);
    else if (script) ask();
  }
}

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
