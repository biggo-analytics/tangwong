// Deliberately local. The operator token never goes into a browser, generated file or web bundle.
export const safe = (text) => String(text).replace(/[\p{Cc}\p{Cf}]/gu, ' ');
const escapeHtml = (s) => safe(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const bytes = (n) => `${(n / 1048576).toFixed(2)} MiB`;

export function dashboard(data, html = false, site = '', now = Date.now()) {
  const stamp = [safe(site), new Date(now).toISOString()].filter(Boolean).join(' · ');
  const { houses, reports, flags } = data;
  const sum = (key) => houses.reduce((total, h) => total + h[key], 0);
  const rows = [
    ['Houses on page / all', `${houses.length} / ${data.total}`],
    ['People online', sum('onlineUsers')],
    ['Open connections', sum('online')],
    ['Visitors today (UTC)', sum('daily')],
    ['House SQL', bytes(sum('storageBytes'))],
    ['Directory SQL', bytes(data.directoryBytes)],
    ['Music API units', data.musicUnits],
    ['Pending reports', data.pending],
  ];
  const tables = [
    [
      'House activity',
      ['ID', 'Name', 'Members', 'Online', 'Today', 'SQL'],
      houses.map((h) => [h.id, h.name, h.members, h.onlineUsers, h.daily, bytes(h.storageBytes)]),
    ],
    ['Features', ['Name', 'State'], Object.entries(flags).map(([name, on]) => [name, on ? 'Enabled' : 'Paused'])],
    [
      'Reports · oldest 25',
      ['ID', 'Time (UTC)', 'Category', 'Message'],
      reports.map((r) => [r.id, new Date(r.created).toISOString(), r.category, r.message]),
    ],
  ];
  const missing = data.unavailable ?? [];
  const note =
    'Activity totals cover this page. A visitor in two houses counts once in each house.' +
    (missing.length ? ` Partial totals. Unavailable houses (${missing.length}): ${missing.map(safe).join(', ')}` : '');
  const next = data.next ? `Next page: pnpm admin dashboard ${safe(data.next)}` : '';
  if (!html)
    return [
      'TangWong · Operations',
      stamp,
      note,
      ...rows.map((r) => r.map(safe).join('  ')),
      ...tables.flatMap(([name, keys, items]) => [
        '',
        name,
        keys.join('    '),
        ...items.map((line) => line.map(safe).join('    ')),
      ]),
      next,
    ].join('\n');
  return `<!doctype html><html lang="en"><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>TangWong · Operations</title>
<style>
:root{color-scheme:light dark;--bg:#f4f5fa;--ink:#18254b;--paper:#fff;--muted:#485779;--line:#dee3ef;--accent:#3e49b8}
@media(prefers-color-scheme:dark){:root{--bg:#11152b;--ink:#f5f6ff;--paper:#1e243e;--muted:#c6cee3;--line:#353c5c;--accent:#acb4ff}}
body{font:16px/1.5 system-ui,sans-serif;font-variant-numeric:tabular-nums;background:var(--bg);color:var(--ink);max-width:1080px;margin:auto;padding:4vw}
h1{margin:0;font-size:clamp(24px,4vw,34px)}h2{font-size:20px;margin:30px 0 10px}
p,dt{color:var(--muted);overflow-wrap:anywhere}
p:first-child{color:var(--accent);font-weight:650;letter-spacing:.02em;margin:0 0 6px}
dl{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
section,dl div{border-radius:14px;background:var(--paper);padding:16px;overflow:auto;border:1px solid var(--line)}
dd{margin:4px 0 0;font-size:clamp(20px,3vw,26px);color:var(--accent);font-weight:700}
table{width:100%;border-collapse:collapse;text-align:left}
td,th{padding:10px;vertical-align:top;border-bottom:1px solid var(--line)}
th{font-size:14px;color:var(--muted)}td{overflow-wrap:anywhere;min-width:70px}
td:first-child{min-width:140px}td:last-child{min-width:120px}
tr:last-child td{border:0}
@media(max-width:800px){dl{grid-template-columns:repeat(2,1fr)}dt{font-size:14px}section,dl div{padding:10px}}
</style>
<main>
<p>${escapeHtml(stamp)}</p>
<h1>TangWong · Operations</h1>
<p>${escapeHtml(note)}</p>
<dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>
${tables
  .map(([title, keys, items]) => {
    const heading = keys.map((k) => `<th scope="col">${k}</th>`).join('');
    const body = items
      .map((line) => `<tr>${line.map((x) => `<td><bdi>${escapeHtml(x)}</bdi></td>`).join('')}</tr>`)
      .join('');
    return `<h2>${title}</h2><section aria-label="${title}" tabindex="0"><table><thead><tr>${heading}</tr></thead>
  <tbody>${body || `<tr><td colspan="${keys.length}">No entries</td></tr>`}</tbody></table></section>`;
  })
  .join('')}
<p>${escapeHtml(next)}</p></main></html>`;
}
