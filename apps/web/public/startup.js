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

// In the seconds after an update some servers still have the release before it. Asked for a file they do not know, they
// answer with the page. So a page can arrive without its code or its styles: try again for about half a minute, with a
// longer wait (in seconds) before each try.
const WAITS = [0, 1, 2, 4, 8, 15];
const RETRY = 'tw-startup-retry';

/** Whether a fresh copy of the page and every file it names are there. Also puts them in the browser's cache. */
async function ready() {
  const get = (url) => fetch(url, { cache: 'reload', redirect: 'error', signal: AbortSignal.timeout(8000) });
  const html = await (await get('/')).text();
  const files = Array.from(html.matchAll(/(?:src|href)="(\/assets\/index-[\w-]+\.(js|css))"/g));
  const there = await Promise.all(
    files.map(async ([, url, kind]) => {
      const res = await get(url);
      const type = kind === 'js' ? /^(text|application)\/javascript(;|$)/i : /^text\/css(;|$)/i;
      return res.ok && type.test(res.headers.get('content-type') || '') && !!(await res.arrayBuffer());
    }),
  );
  return there.length > 0 && there.every(Boolean);
}

/** The page is empty. A script that failed stays failed for this document, so load it anew once everything is there. */
async function reopen(status) {
  // The count stays in the tab over the reloads, so that a page that can never start comes to an end.
  for (let n = Number(sessionStorage.getItem(RETRY)); navigator.onLine !== false && n < WAITS.length; ) {
    if (n) status.textContent = 'ตั้งวงอาจกำลังอัปเดตอยู่ กำลังลองเปิดให้อีกครั้ง…';
    await new Promise((done) => setTimeout(done, WAITS[n] * 1000));
    sessionStorage.setItem(RETRY, String(++n));
    const there = await ready().catch(() => false);
    if (!document.querySelector('#root:empty')) return true;
    if (!there) continue;
    location.reload();
    return true;
  }
  return false;
}

/** The app runs without its styles. (A stylesheet that failed can look like an empty one: ask for a style of the app.) */
function restyle(n) {
  if (n >= WAITS.length || getComputedStyle(document.documentElement).getPropertyValue('--f-body')) return;
  for (const link of document.querySelectorAll('link[rel="stylesheet"][href^="/assets/index-"]')) {
    link.onload = link.onerror = () => setTimeout(restyle, WAITS[n] * 1000, n + 1);
    link.setAttribute('href', `${link.getAttribute('href').split('?')[0]}?retry=${Date.now()}`);
  }
}

addEventListener('load', async () => {
  if (!document.querySelector('script[type="module"][src^="/assets/index-"]')) return;
  const done = () => {
    try {
      sessionStorage.removeItem(RETRY);
    } catch {
      // Storage may be disabled.
    }
  };
  if (!document.querySelector('#root:empty')) {
    restyle(0);
    done();
    return;
  }

  const status = document.querySelector('#startup [role="status"]');
  const again = document.querySelector('#startup a');
  again.href = location.href;
  again.addEventListener('click', (event) => {
    event.preventDefault();
    location.reload();
  });
  // (without storage nothing would count the reloads: then only by hand)
  if (await reopen(status).catch(() => false)) return;
  done();
  status.textContent = 'เปิดตั้งวงไม่ได้ ตรวจสอบการเชื่อมต่อแล้วลองอีกครั้ง';
});
