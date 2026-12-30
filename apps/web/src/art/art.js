// Pixel art for ตั้งวง. Icons and small props here are drawn in code (ported from the v3 prototype in
// docs/design/mockups/tangwong-ui.html). The trees, the house pieces and the meeting room imported below are pictures
// that are not in this repository: `pnpm art` copies them from the private tangwong-art repository (see docs/art.md
// and docs/ASSET_LICENSES.md). Plain JS on purpose: it is asset data written as drawing commands; the typed API lives
// in art.d.ts.
/* eslint-disable */
// The meeting room is built from bought LimeZu "Modern Office" art (limezu.itch.io): a background picture plus
// separate pieces that sort with people.
import appleSproutUrl from './trees/apple-1.png';
import birchSmallUrl from './trees/birch-green-1.png';
import oakSmallUrl from './trees/oak-green-1.png';
import oakMediumUrl from './trees/oak-green-2.png';
import pineDarkSmallUrl from './trees/pine-dark-1.png';
import pineSmallUrl from './trees/pine-green-1.png';
import pineMediumUrl from './trees/pine-green-2.png';
import meetBgUrl from './rooms/meeting-bg.png';
import meetTableUrl from './rooms/meeting-table.png';
import meetPlantUrl from './rooms/meeting-plant.png';
import meetSofaUrl from './rooms/meeting-sofa.png';
import meetSideUrl from './rooms/meeting-sidetable.png';
import meetVendingUrl from './rooms/meeting-vending.png';
import meetCoolerUrl from './rooms/meeting-cooler.png';
import meetChairBackUrl from './rooms/meeting-chair-back.png';
import roomsCat from './rooms.json';
import { FINISHES } from './themes';
import hPillarUrl from './house/pillar.png';
import hStairsUrl from './house/stairs.png';
import hTvUrl from './house/tv.png';
import hTvCabUrl from './house/tv-cabinet.png';
import hBoardUrl from './house/board.png';
import hHammockUrl from './house/thai-hammock.png';
import hWhisperUrl from './house/thai-whisper-bare.png';
import hSlippersUrl from './house/thai-slippers.png';
const INK = '#1C2130';
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------- icons ---------- */
const STROKE={
 mic:'<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
 cam:'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10.5l5-3v9l-5-3"/>',
 screen:'<rect x="3" y="4" width="18" height="13" rx="2.5"/><path d="M8 21h8M12 17v4M12 13.5V8.5M9.5 11l2.5-2.5 2.5 2.5"/>',
 smile:'<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5h.01M15 9.5h.01"/>',
 cards:'<rect x="4" y="7" width="11" height="14" rx="2"/><path d="M9 3.5h8.5a2 2 0 0 1 2 2V17"/>',
 chat:'<path d="M20.5 12a8.5 8.5 0 0 1-12.4 7.5L3.5 20.5l1.2-4.4A8.5 8.5 0 1 1 20.5 12z"/>',
 more:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',
 pencil:'<path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/>',
 minus:'<path d="M5 12h14"/>',
 close:'<path d="M6 6l12 12M18 6L6 18"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 restart:'<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4 4v4.5h4.5"/>',
 invite:'<circle cx="9" cy="8" r="4"/><path d="M3 20a6 6 0 0 1 12 0M19 8v6M16 11h6"/>',
 friends:'<circle cx="9" cy="8" r="4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.2a4 4 0 0 1 0 7.6M21.5 20a6.5 6.5 0 0 0-3.5-5.8"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M2.5 12h3M18.5 12h3M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.5M12 17h.01"/>',
 play:'<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
 pause:'<path d="M9 5v14M15 5v14" stroke-width="3"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
 moon:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
 pillow:'<path d="M4.5 6c3 1.2 12 1.2 15 0 1.2 3 1.2 9 0 12-3-1.2-12-1.2-15 0-1.2-3-1.2-9 0-12z"/><path d="M8 10.5c1.3.5 2.5.5 3.5.3"/>',
 target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
 pushpin:'<path d="M12 17v5M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>',
 link:'<path d="M10 13a5 5 0 0 0 7 0l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7 0l-3 3a5 5 0 0 0 7 7l1-1"/>',
 mirror:'<rect x="3" y="5" width="6" height="14" rx="1.6"/><path d="M12 3v18"/><path d="M15 5h4.4A1.6 1.6 0 0 1 21 6.6v10.8a1.6 1.6 0 0 1-1.6 1.6H15" stroke-dasharray="2.6 2.6"/>',
 pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 shop:'<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 005.3 0 2.7 2.7 0 005.4 0A2.7 2.7 0 0020 9"/><path d="M5.5 12v8h13v-8"/><path d="M10 20v-4h4v4"/>',
 shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
 speaker:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 send:'<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
 kanban:'<rect x="3.5" y="4" width="17" height="16" rx="2.5"/><path d="M9.5 4v16M15 4v16"/>',
 phone:'<path d="M5 3.5h3.5l2 5-2.5 1.6a11 11 0 0 0 5 5l1.6-2.5 5 2V18a2.5 2.5 0 0 1-2.5 2.5A16.5 16.5 0 0 1 2.5 6 2.5 2.5 0 0 1 5 3.5z"/>',
 clip:'<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8-8a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3"/>',
 hand:'<path d="M7 12.5V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a7 7 0 0 1-5.6-2.8L3.6 15a1.6 1.6 0 0 1 2.5-2L7 14"/>',
 folder:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.5h8.8A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
 minimize:'<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
 maximize:'<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
 down:'<path d="M6 9l6 6 6-6"/>',
};
const BM={
 coin:{rows:["..XXXXX..",".XyyyyyX.","XyhhyyydX","XyhyyyydX","XyyyyyydX","XyyyyyydX","XyyyyyddX",".XdddddX.","..XXXXX.."],pal:{X:'#5A3A12',y:'#E7B12F',h:'#FFE08A',d:'#B9851C'}},
 egg:{rows:["...XXX...","..XwwwX..",".XwswwwX.",".XswwwwX.","XwwwwwwwX","XwwwwwwoX","XwwwwwooX",".XwwwooX.","..XXXXX.."],pal:{X:'#3A2E22',w:'#FFF8EC',s:'#FFFFFF',o:'#E2D3BA'}},
 slipper:{rows:["..XXXX...",".XwwwwX..","XwbwwbwX.","XwwbbwwX.","XwwwbwwX.",".XwwbwX..",".XwwbwX..",".XwwwwX..","..XXXX..."],pal:{X:'#1C2130',w:'#F4F4EF',b:'#2F64C8'}},
 flower:{rows:["..XXXX...",".XrrrrX..","XrrRrrrX.","XrRrrRrX.",".XrrrrX..","..XgX....","..gXg....","...g.....","...g....."],pal:{X:'#5A1A1A',r:'#E5576A',R:'#B8324A',g:'#2F9D57'}},
 heart:{rows:[".XXX.XXX.","XrrrXrrrX","XrwrrrrrX","XrrrrrrrX",".XrrrrrX.","..XrrrX..","...XrX...","....X....","........."],pal:{X:'#5A1A1A',r:'#E5455A',w:'#FFD3DA'}},
};
const SUITBM=[
 ["...X...","..XXX..",".XXXXX.","XXXXXXX","XXXXXXX","...X...","..XXX.."],
 [".XX.XX.","XXXXXXX","XXXXXXX",".XXXXX.","..XXX..","...X..."],
 ["...X...","..XXX..",".XXXXX.","XXXXXXX",".XXXXX.","..XXX..","...X..."],
 ["..XXX..","..XXX..","XXXXXXX","XXXXXXX","XX.X.XX","...X...","..XXX.."]
];
function svgRows(rows,pal={}){
  const w=Math.max(...rows.map(r=>r.length)),h=rows.length,groups={};
  rows.forEach((row,y)=>{for(let x=0;x<row.length;x++){const ch=row[x];if(ch==='.'||ch===' ')continue;(groups[ch]=groups[ch]||[]).push(`M${x} ${y}h1v1h-1z`)}});
  let out='';for(const ch in groups)out+=`<path fill="${pal[ch]||'currentColor'}" d="${groups[ch].join('')}"/>`;
  return `<svg class="pxi" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges" aria-hidden="true" focusable="false">${out}</svg>`;
}
function icon(name){let off=false;if(name.endsWith('Off')){off=true;name=name.slice(0,-3)}
  if(STROKE[name])return `<svg class="pxi" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${STROKE[name]}${off?'<path d="M3.5 3.5l17 17"/>':''}</svg>`;
  const s=BM[name];if(!s)return '';return Array.isArray(s)?svgRows(s):svgRows(s.rows,s.pal)}
const SUIT_V=['<path d="M12 2.5C9 6 4 9.2 4 13.6a4 4 0 0 0 6.6 3L9.6 21.5h4.8l-1-4.9a4 4 0 0 0 6.6-3c0-4.4-5-7.6-8-11.1z"/>','<path d="M12 20.5C7 16.8 3.5 13.6 3.5 9.6A4.3 4.3 0 0 1 12 7.4a4.3 4.3 0 0 1 8.5 2.2c0 4-3.5 7.2-8.5 10.9z"/>','<path d="M12 2.5l7 9.5-7 9.5-7-9.5z"/>','<circle cx="12" cy="7.2" r="4.2"/><circle cx="7.2" cy="13.4" r="4.2"/><circle cx="16.8" cy="13.4" r="4.2"/><circle cx="12" cy="12.6" r="2.4"/><path d="M12 10.5l-2 11h4z"/>'];
const SV=SUIT_V.map(p=>`<svg class="sv" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${p}</svg>`);
const SUIT_SVG=SUITBM.map((rows,i)=>svgRows(rows,{X:(i===1||i===2)?'#C8372D':'#1C2130'}));
Object.assign(STROKE,{
 cog:'<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
 at:'<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>',
 reply:'<path d="M9 17l-5-5 5-5"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/>',
 chev:'<path d="M9 6l6 6-6 6"/>',
 up:'<path d="M12 20V5"/><path d="M6 11l6-6 6 6"/>',
 left:'<path d="M20 12H5"/><path d="M11 6l-6 6 6 6"/>',
 right:'<path d="M4 12h15"/><path d="M13 6l6 6-6 6"/>',
 download:'<path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 20h16"/>',
 sliders:'<path d="M5 4v16M12 4v16M19 4v16"/><circle cx="5" cy="14" r="2.2" fill="currentColor"/><circle cx="12" cy="8" r="2.2" fill="currentColor"/><circle cx="19" cy="15" r="2.2" fill="currentColor"/>',
 pip:'<rect x="3" y="5" width="18" height="14" rx="2"/><rect x="12" y="11" width="7" height="6" rx="1"/>',
 pack:'<path d="M3.5 7.5L12 3l8.5 4.5v9L12 21l-8.5-4.5z"/><path d="M3.5 7.5L12 12l8.5-4.5M12 12v9"/>',
 tag:'<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
 party:'<path d="M4 20L9 7l8 8z"/><path d="M14 4c1 1 1 2 0 3M19 9c1 0 2 0 3-1M17 3l.5 1.5M20.5 5.5L22 6"/>',
 grid:'<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
 poll:'<path d="M4 20h16"/><rect x="5.5" y="11" width="3" height="6" rx="1"/><rect x="10.5" y="6" width="3" height="11" rx="1"/><rect x="15.5" y="9" width="3" height="8" rx="1"/>',
 like:'<path d="M7 10.5v10H4.5a1 1 0 0 1-1-1v-8a1 1 0 0 1 1-1zM7 10.5l4-7.5a2.3 2.3 0 0 1 2.6 2.8L13 9.5h5.5a2 2 0 0 1 2 2.4l-1.4 7a2 2 0 0 1-2 1.6H7"/>',
 photo:'<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
 clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 fxNormal:'<circle cx="12" cy="12" r="9"/><path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01"/>',
 fxRobot:'<rect x="4" y="8" width="16" height="12" rx="2.5"/><path d="M12 8V4.5M9 13h.01M15 13h.01M9 17h6"/><circle cx="12" cy="3.5" r="1"/>',
 fxUp:'<path d="M3 12.2c1.5-1.8 3-1.8 4.5 0s3 1.8 4.5 0 3-1.8 4.5 0 3 1.8 4.5 0"/><path d="M12 9V3M9 6l3-3 3 3"/>',
 fxDown:'<path d="M2 7c3-6 7-6 10 0s7 6 10 0"/><path d="M12 15v6M9 18l3 3 3-3"/>',
 fxRadio:'<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M7 8l10-5"/><circle cx="15.5" cy="14" r="2.5"/><path d="M6 12h4M6 15h4"/>',
 fxEcho:'<path d="M3 20l6-10 4 6 3-4 5 8z"/><path d="M17 4a3 3 0 0 1 0 4M19.5 2.5a6 6 0 0 1 0 7"/>',
 sparkle:'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>',
 gift:'<rect x="3.5" y="8.5" width="17" height="4" rx="1"/><path d="M5 12.5V20h14v-7.5M12 8.5V20M12 8.5C9 8.5 7.5 7 7.5 5.7S9 3.5 10.5 4.5 12 8.5 12 8.5zM12 8.5c3 0 4.5-1.5 4.5-2.8S15 3.5 13.5 4.5 12 8.5 12 8.5z"/>',
 leaf:'<path d="M5 19c0-8 5-13 15-14 0 10-5 15-13 15M5 19c2-5 5-8 9-10"/>',
 shirt:'<path d="M8.5 4L3.5 7l2 4 2.5-1V20h8V10l2.5 1 2-4-5-3a3.5 3.5 0 0 1-7 0z"/>',
 paw:'<circle cx="7" cy="10" r="1.8"/><circle cx="11" cy="6.5" r="1.8"/><circle cx="16" cy="7" r="1.8"/><circle cx="19" cy="11.5" r="1.8"/><path d="M12 12c-3 0-5.5 3-5.5 5.5 0 1.6 1.3 2.5 3 2.2 1-.2 1.6-.5 2.5-.5s1.6.3 2.5.5c1.7.3 3-.6 3-2.2C17.5 15 15 12 12 12z"/>',
 prize:'<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1.5A3.5 3.5 0 0 0 7.5 11M17 6h3v1.5a3.5 3.5 0 0 1-3.5 3.5M12 14v3.5M8.5 20.5h7M9.5 20.5l.5-3h4l.5 3"/>',
 crown:'<path d="M4 8l4 4 4-7 4 7 4-4-1.5 10h-13zM5.5 20.5h13"/>',
 box:'<rect x="4" y="4" width="16" height="16" rx="3"/>',
 checkbox:'<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
 head:'<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3.5" y="14" width="4" height="6.5" rx="1.5"/><rect x="16.5" y="14" width="4" height="6.5" rx="1.5"/>',
 meet:'<rect x="3.5" y="10" width="17" height="5" rx="1.5"/><circle cx="8" cy="5.8" r="2.2"/><circle cx="16" cy="5.8" r="2.2"/><path d="M6 15v5M18 15v5"/>',
 timer:'<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 2.5M9.5 2.5h5M12 2.5V6"/>',
 check:'<path d="M5 12.5l4.5 4.5L19 7.5"/>',
 skip:'<path d="M5 5.5l9 6.5-9 6.5zM18 5.5v13"/>',
 copy:'<rect x="8.5" y="8.5" width="12" height="12" rx="2"/><path d="M15.5 8.5V5A1.5 1.5 0 0 0 14 3.5H5A1.5 1.5 0 0 0 3.5 5v9A1.5 1.5 0 0 0 5 15.5h3.5"/>',
 shuffle:'<path d="M3 7h3.5c4 0 6 10 11 10H21M3 17h3.5c1.8 0 3.1-2 4.2-4.3M13.3 11.3C14.4 9 15.7 7 17.5 7H21M18 4l3 3-3 3M18 14l3 3-3 3"/>',
 calendar:'<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
 trophy:'<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 21h7M10 17h4v4h-4z"/>',
 bell:'<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
 eye:'<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
 bulb:'<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2v.1h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
 replay:'<path d="M3.5 12a8.5 8.5 0 1 0 2.5-6M3.5 4v4.5H8"/><path d="M10 9l5 3-5 3z"/>',
 image:'<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>',
 bold:'<path d="M7 4.5h6a3.5 3.5 0 0 1 0 7H7zM7 11.5h7a3.5 3.5 0 0 1 0 7H7z"/>',
 italic:'<path d="M10 4.5h8M6 19.5h8M15 4.5l-6 15"/>',
 code:'<path d="M8.5 7L3.5 12l5 5M15.5 7l5 5-5 5M13.5 5l-3 14"/>',
 quote:'<path d="M4 6.5h16M10 12h10M10 17.5h10M4 12v5.5"/>',
 note:'<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/>',
 pen:'<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
 eraser:'<path d="M8 20h12M5 15l9-9 5 5-8 8H8z"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 door:'<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
 flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 coffee:'<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v3M12 3v3"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
 live:'<path d="M5 12.5a10 10 0 0 1 14 0M8 15.5a5.5 5.5 0 0 1 8 0M12 19h.01"/>',
 desk:'<rect x="5" y="5" width="14" height="10" rx="1.5"/><path d="M3 19h18"/>',
 unlock:'<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.6-1.7"/>',
 key:'<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8M16 7l3 3"/>',
 knock:'<path d="M6 20V5a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v15M3 20h18"/><circle cx="14.5" cy="12.5" r=".7"/>',
 userplus:'<circle cx="9" cy="8" r="3.5"/><path d="M3 20c0-3.5 2.7-6 6-6s6 2.5 6 6M18 8v6M15 11h6"/>',
 release:'<path d="M4 12h12M12 6l6 6-6 6M20 5v14"/>',
 swap:'<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
 brush:'<path d="M4 20c3 0 4-1 4-3a3 3 0 0 1 3-3l8-8a2 2 0 0 0-3-3l-8 8a3 3 0 0 1-3 3c-2 0-3 1-3 6z"/>',
 bed:'<path d="M3 18V6M3 14h18v4M21 14v-3a3 3 0 0 0-3-3h-7v6"/>',
 house:'<path d="M3.5 11.5L12 4l8.5 7.5M6 10v10h12V10M10 20v-5.5h4V20"/>',
 // an area of a house also shows its icon on the map (ADR 0053): such an icon is one path
 sprout:'<path d="M12 21v-9M12 12C12 8 9 6 4 6c0 4 3 6 8 6M12 12c0-5 3-8 8-8 0 5-3 8-8 8"/>',
 car:'<path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M6 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0"/>',
 sword:'<path d="M14 4h6v6L9 21l-3-3zM6 14l4 4M3 21l3-3"/>',
 ball:'<path d="M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M3 12h18M12 3c4 4 4 14 0 18M12 3c-4 4-4 14 0 18"/>',
 tree:'<path d="M12 3L6 12h3l-4 6h14l-4-6h3zM12 18v3"/>',
 squeeze:'<path d="M6 3.5h9a2 2 0 0 1 2 2V14l-6 6.5H6a2 2 0 0 1-2-2v-13a2 2 0 0 1 2-2z"/><path d="M17 14h-4a2 2 0 0 0-2 2v4.5"/>',
});
/* ---------- pixel helpers ---------- */
function mk(w,h){const c=document.createElement('canvas');c.width=w;c.height=h;return c}
function rectFn(g){return (x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h)}}
function disc(g,cx,cy,r,c){g.fillStyle=c;for(let y=-r;y<=r;y++){const w=Math.floor(Math.sqrt(r*r-y*y)+.35);g.fillRect(cx-w,cy+y,w*2+1,1)}}
function outline(src,color=INK){const c=mk(src.width,src.height),g=c.getContext('2d');for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]])g.drawImage(src,dx,dy);g.globalCompositeOperation='source-in';g.fillStyle=color;g.fillRect(0,0,c.width,c.height);g.globalCompositeOperation='source-over';g.drawImage(src,0,0);return c}
function sprite2(w,h,fn,ol='#2A1A10'){const c=mk(w+2,h+2),g=c.getContext('2d');g.translate(1,1);fn(rectFn(g),g);return ol?outline(c,ol):c}
function mulberry32(a){return function(){a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}

/* ---------- people ---------- */
const PEOPLE={
 me:{name:'คุณ',skin:'#E9B88C',hair:'#2B1D16',hairStyle:'short',shirt:'#2D4BA0',shirt2:'#223A80',pants:'#3A3F4C',bg:'#3B5BB5'},
 nui:{name:'เจ๊หน่อย',skin:'#F1C9A2',hair:'#1A1414',hairStyle:'bun',shirt:'#C8372D',shirt2:'#9E2A22',pants:'#2F3A5C',pattern:'flower',bg:'#B4473A'},
 praew:{name:'แพรว',skin:'#F3D0AA',hair:'#4A2A1A',hairStyle:'long',shirt:'#E7B12F',shirt2:'#C4921C',pants:'#5B6273',bg:'#C99A2E'},
 chan:{name:'ลุงชาญ',skin:'#C98F66',hair:'#C9CDD3',hairStyle:'bald',shirt:'#EEF1F4',shirt2:'#C9D0D8',pants:'#4B5A3A',sleeveless:true,headband:true,bg:'#5E7A4A'},
 boy:{name:'บอย',skin:'#D9A276',hair:'#151515',hairStyle:'spiky',shirt:'#2F9D57',shirt2:'#237A43',pants:'#2B2F3A',pattern:'stripe',bg:'#2F8A55'},
 ton:{name:'ต้น',skin:'#E2AE80',hair:'#2A2018',hairStyle:'short',shirt:'#7A55C0',shirt2:'#5E3FA0',pants:'#33384A',bg:'#6A4FB0'},
 mind:{name:'มายด์',skin:'#F2CBA6',hair:'#6B3B2A',hairStyle:'bob',shirt:'#E5859B',shirt2:'#C96A80',pants:'#3F4A66',bg:'#C46A82'},
 dang:{name:'ไอ้ด่าง',bot:true,bg:'#8A6A4A'},
 jam:{name:'ป้าแจ่ม',bot:true,skin:'#E2B08A',hair:'#D9D9DE',hairStyle:'bun',shirt:'#6E8BC7',shirt2:'#5470A8',pants:'#4A4F66',pattern:'flower',bg:'#7E8FC9'},
 moo:{name:'พี่หมู',bot:true,skin:'#E8B48E',hair:'#1A1414',hairStyle:'short',shirt:'#F2B92E',shirt2:'#C99520',pants:'#2B2F3A',pattern:'stripe',bg:'#D69A3A'},
};
function hair(R,p,dir){
  const h=p.hair,st=p.hairStyle;
  const band=(x,y,w)=>{for(let i=0;i<w;i++){R(x+i,y,1,1,i%2?'#C8372D':'#F3EFE6');R(x+i,y+1,1,1,i%2?'#F3EFE6':'#C8372D')}};
  if(dir==='left'){
    if(st==='bald'){R(10,4,2,3,h)}
    else{R(4,1,9,3,h);R(9,1,4,7,h);R(4,2,1,2,h);
      if(st==='long')R(9,2,4,11,h);if(st==='bob')R(9,2,4,8,h);if(st==='bun')R(11,0,3,3,h);
      if(st==='spiky'){R(5,0,1,1,h);R(8,0,1,1,h);R(11,0,1,1,h)}}
    if(p.headband)band(4,3,9);return;
  }
  if(dir==='up'){
    if(st==='bald'){R(2,4,1,3,h);R(13,4,1,3,h);R(4,8,8,2,h)}
    else{R(2,1,12,9,h);if(st==='long')R(2,9,12,4,h);if(st==='bun')R(6,0,4,2,h);
      if(st==='spiky'){R(3,0,1,1,h);R(6,0,1,1,h);R(9,0,1,1,h);R(12,0,1,1,h)}}
    if(p.headband)band(2,3,12);return;
  }
  if(st==='bald'){R(2,4,1,3,h);R(13,4,1,3,h)}
  else{R(3,1,10,3,h);R(2,2,1,5,h);R(13,2,1,5,h);R(3,4,2,1,h);R(11,4,2,1,h);
    if(st==='long'){R(2,2,2,11,h);R(12,2,2,11,h)}
    if(st==='bob'){R(2,2,2,8,h);R(12,2,2,8,h)}
    if(st==='bun')R(6,0,4,2,h);
    if(st==='spiky'){R(3,0,1,1,h);R(6,0,1,1,h);R(9,0,1,1,h);R(12,0,1,1,h)}}
  if(p.headband)band(2,3,12);
}
function drawPerson(R,p,dir,frame,sit){
  const shoe='#2A2522',step=frame===1?1:frame===2?-1:0,arm=p.sleeveless?p.skin:p.shirt;
  if(dir==='down'||dir==='up'){
    if(sit){R(3,17,10,2,p.pants)}
    else{const l=step===1?-1:0,r=step===-1?-1:0;R(4,17,3,4+l,p.pants);R(9,17,3,4+r,p.pants);R(4,21+l,3,1,shoe);R(9,21+r,3,1,shoe)}
    R(3,10,10,7,p.shirt);R(3,15,10,2,p.shirt2);
    if(p.pattern==='stripe')R(3,12,10,1,p.shirt2);
    if(p.pattern==='flower'){R(5,12,1,1,'#F6D9A8');R(9,13,1,1,'#F6D9A8');R(6,15,1,1,'#F6D9A8');R(11,11,1,1,'#F6D9A8')}
    const a=sit?0:step;R(1,11+(a>0?1:0),2,5,arm);R(13,11+(a<0?1:0),2,5,arm);R(1,16+(a>0?1:0),2,1,p.skin);R(13,16+(a<0?1:0),2,1,p.skin);
    R(3,2,10,8,p.skin);
    if(dir==='down'){R(5,6,1,2,INK);R(10,6,1,2,INK);R(4,8,1,1,'#EE9C8C');R(11,8,1,1,'#EE9C8C');R(7,8,2,1,'#A0523F')}
  }else{
    if(sit){R(3,17,9,2,p.pants)}
    else if(step===0){R(6,17,4,4,p.pants);R(6,21,4,1,shoe)}
    else{R(4,17,3,4,p.pants);R(9,17,3,3,p.pants);R(3,21,4,1,shoe);R(9,20,3,1,shoe)}
    R(4,10,8,7,p.shirt);R(4,15,8,2,p.shirt2);if(p.pattern==='stripe')R(4,12,8,1,p.shirt2);
    const sw=sit?0:step;R(6+sw,11,3,5,arm);R(6+sw,16,3,1,p.skin);
    R(4,2,9,8,p.skin);R(5,6,1,2,INK);R(4,8,1,1,'#EE9C8C');
  }
  hair(R,p,dir==='right'?'left':dir);
}
const spriteCache=new Map();
function sprite(pid,dir,frame,sit){
  const lz=LZ[pid];if(lz&&lz.sheet)return lzSprite(pid,lz,dir,sit?'sit':'still',0);
  const key=pid+'|'+dir+'|'+frame+'|'+(sit?1:0);let c=spriteCache.get(key);if(c)return c;
  const base=mk(18,25),g=base.getContext('2d');g.translate(1,1);
  if(dir==='right'){g.translate(16,0);g.scale(-1,1);drawPerson(rectFn(g),PEOPLE[pid],'left',frame,sit)}
  else drawPerson(rectFn(g),PEOPLE[pid],dir,frame,sit);
  c=outline(base);spriteCache.set(key,c);return c;
}
/* ---------- layered characters (LimeZu parts, composed on a canvas once all parts are loaded) ---------- */
const LZ={};const lzSubs=new Set();const lzImgs=new Map();
const LZ_DIR={right:0,up:1,left:2,down:3};
function lzLoad(url){let p=lzImgs.get(url);if(!p){p=new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(new Error(url));im.src=url});lzImgs.set(url,p)}return p}
function lzClear(pid){for(const k of [...spriteCache.keys()])if(k.startsWith(pid+'|'))spriteCache.delete(k);delete porCache[pid]}
/** Call back whenever a person's layered sprite finishes loading (portraits redraw). Returns an unsubscribe. */
function onLz(cb){lzSubs.add(cb);return()=>lzSubs.delete(cb)}
/** Give a person a layered look (part image urls in draw order) or clear it with null. Falls back to the chibi until loaded. */
const LZP={};
function setPersonLz(pid,urls){
  const key=urls?urls.join('|'):'';
  if(!urls){
    // back to the chibi: at once
    delete LZP[pid];
    if(LZ[pid]){delete LZ[pid];lzClear(pid)}
    return;
  }
  // same look already shown: nothing to do (a still-loading placeholder keeps its pending load)
  if(key===(LZ[pid]?.key??'')){if(LZ[pid].sheet)delete LZP[pid];return}
  if(LZP[pid]===key)return;
  LZP[pid]=key;
  const st={key,urls,sheet:null,full:null,fullP:null};
  // a person who had a layered picture keeps it until the new parts are in (the chibi would show for a moment)
  if(!LZ[pid]?.sheet){delete LZ[pid];lzClear(pid);LZ[pid]=st}
  Promise.all(urls.map(lzLoad)).then(ims=>{
    if(LZP[pid]!==key)return;
    delete LZP[pid];
    const c=mk(384,192),g=c.getContext('2d');for(const im of ims)g.drawImage(im,0,0);
    LZ[pid]=st;st.sheet=c;lzClear(pid);for(const f of lzSubs)f(pid);
  }).catch(()=>{if(LZP[pid]===key){delete LZP[pid];if(LZ[pid]===st)delete LZ[pid]}});
}
function lzReady(pid){return !!LZ[pid]?.sheet}
/** The look's key, which changes when the look does (poses cache their frames by it). */
function lzKey(pid){return LZ[pid]?.key??''}
/**
 * The whole 896x640 sheet of a layered look (every pose: phone, book, lift, pick up, gift, sleep...), loaded the first
 * time a pose needs it: null until then (this starts the load; subscribers are called when it is there).
 */
function lzFull(pid){
  const st=LZ[pid];if(!st||!st.urls)return null;
  st.fullAt=performance.now();
  if(st.full)return st.full;
  // let go by lzTrim: its parts are still loaded, so it is put together again at once
  if(st.fullIms){st.full=lzCompose(st.fullIms);return st.full}
  if(!st.fullP){
    st.fullP=Promise.all(st.urls.map(u=>lzLoad(u.replace('/chars/','/chars/full/')))).then(ims=>{
      if(LZ[pid]!==st)return;
      st.fullIms=ims;st.full=lzCompose(ims);for(const f of lzSubs)f(pid);
    }).catch(()=>{st.fullP=null});
  }
  return null;
}
function lzCompose(ims){const c=mk(896,640),g=c.getContext('2d');for(const im of ims)g.drawImage(im,0,0);return c}
/** A full sheet no pose has asked for in this long is let go (2.3 MB each; whoever poses keeps theirs). */
const FULL_KEEP_MS=180000;
/** Let go of the full sheets that no pose has needed for FULL_KEEP_MS (call it now and then, with performance.now()). */
function lzTrim(now){
  for(const pid in LZ){
    const st=LZ[pid];
    if(st.full&&now-(st.fullAt??0)>FULL_KEEP_MS){st.full.width=0;st.full=null}
  }
}
/** One frame as an 18x33 canvas: like the chibi's 18x25 with 8 more rows on top (feet on row 31 standing). */
function lzSprite(pid,st,dir,mode,i){
  const key=pid+'|'+dir+'|'+mode+'|'+i+'|lz';let c=spriteCache.get(key);if(c)return c;
  const d=LZ_DIR[dir]??3;let row,col,sit=false,sh=32;
  if(mode==='still'){row=0;col=d}
  else if(mode==='idle'){row=1;col=d*6+i}
  else if(mode==='walk'){row=2;col=d*6+i}
  else{sit=true;if(d===0||d===2){row=4;col=(d===2?6:0)+i}else{row=1;col=d*6+i;sh=mode==='sitfull'?32:29}}
  // 8 rows taller than the chibi (feet on row 31 standing) so tall hair, ears and hats are not cut off;
  // callers anchor by the canvas height
  c=mk(18,33);c.getContext('2d').drawImage(st.sheet,col*16,row*32,16,sh,1,sit?-2:0,16,sh);
  spriteCache.set(key,c);return c;
}
/** The frame to draw now: walking (6 frames), idle (6 slow frames) or sitting; the chibi when there is no layered look. */
function spriteAnim(pid,dir,moving,walk,sit,now,full){
  const st=LZ[pid];
  if(!st||!st.sheet)return sprite(pid,dir,moving?([1,0,2,0][Math.floor(walk)%4]??0):0,sit);
  if(sit)return lzSprite(pid,st,dir,full?'sitfull':'sit',Math.floor(now/300)%6);
  if(moving)return lzSprite(pid,st,dir,'walk',Math.floor(walk*1.5)%6);
  return lzSprite(pid,st,dir,'idle',Math.floor(now/300)%6);
}
const DOGFACE=sprite2(16,13,R=>{R(1,0,3,6,'#7A5230');R(12,0,3,6,'#7A5230');R(3,1,10,9,'#F4EEE2');R(4,3,4,4,'#9A6A40');R(5,4,1,2,INK);R(10,4,1,2,INK);R(7,7,2,2,INK);R(8,9,1,1,'#E77D8A');R(4,10,8,3,'#F4EEE2')},INK);
const porCache={};
function porSrc(pid){
  if(pid==='dang')return DOGFACE;
  if(porCache[pid])return porCache[pid];
  // The layered face starts on row 10, with eyes on 20–21. Leave room below for shoulders in a round portrait.
  const sp=sprite(pid,'down',0,false),layered=lzReady(pid);
  const c=mk(18,layered?18:15);
  c.getContext('2d').drawImage(sp,0,layered?-10:0);
  porCache[pid]=c;return c;
}
function portrait(pid){const s=porSrc(pid),c=mk(s.width,s.height);c.getContext('2d').drawImage(s,0,0);c.style.setProperty('--pbg',PEOPLE[pid].bg);c.setAttribute('aria-hidden','true');return c}
/* ---------- props ---------- */
const DOG=[0,1].map(f=>sprite2(22,12,R=>{const b='#F4EEE2',p='#7A5230';R(0,5,3,2,b);R(3,3-f,13,7+f,b);R(6,3-f,4,3,p);R(11,6,3,3,p);R(15,3,6,7,b);R(17,2,3,3,p);R(18,6,2,1,INK);R(20,7,1,1,INK);R(5,9,3,2,b);R(12,9,3,2,b)},INK));
const PILLAR=sprite2(16,30,R=>{R(3,0,10,26,'#9C6B42');R(3,0,2,26,'#B88458');R(11,0,2,26,'#7A5232');for(let y=5;y<24;y+=7)R(5,y,5,1,'#8A5C38');R(3,0,10,3,'rgba(0,0,0,.2)');R(1,23,14,7,'#CFCFC8');R(1,23,14,2,'#E2E2DC');R(1,29,14,1,'#A8A8A0')});
const TVCAB=sprite2(64,48,R=>{for(let i=0;i<5;i++){R(30-i,6-i,1,1,'#9A9AA2');R(34+i,6-i,1,1,'#9A9AA2')}R(25,1,1,1,'#C9C9D0');R(39,1,1,1,'#C9C9D0');
  R(12,26,40,2,'#F2EEE4');R(16,6,32,22,'#3A3A44');R(16,6,32,2,'#55555F');R(18,8,26,17,'#26262C');R(19,9,24,15,'#1E2A22');R(44,9,3,14,'#2A2A30');R(45,11,1,1,'#C9C9C9');R(45,15,1,1,'#C9C9C9');
  R(0,28,64,20,'#7A4E2B');R(0,28,64,2,'#9A6A3E');R(4,33,26,11,'#6A4224');R(34,33,26,11,'#6A4224');R(16,38,2,2,'#E7C46A');R(46,38,2,2,'#E7C46A');R(0,46,64,2,'#5A3820')});
const STAIRS=sprite2(36,128,R=>{R(0,0,4,128,'#5E3A1F');R(32,0,4,128,'#5E3A1F');for(let y=0;y<128;y+=10){R(4,y,28,8,'#8E5C34');R(4,y,28,2,'#A06A3C');R(4,y+8,28,2,'#4E301A')}R(4,0,28,14,'rgba(0,0,0,.35)');R(0,0,36,4,'rgba(0,0,0,.3)')});
const BANANA=sprite2(30,40,R=>{R(13,18,4,22,'#7E9A3E');R(13,18,1,22,'#93B24C');R(15,24,1,16,'#6A8434');
  const leaf=(x,y,dx,dy,n,c)=>{for(let i=0;i<n;i++)R(x+i*dx,y+i*dy,3,3,c)};
  leaf(13,17,-1,-1,11,'#3F8A34');leaf(15,17,1,-1,11,'#4FA040');leaf(14,15,0,-1,14,'#3F8A34');leaf(12,19,-1,0,12,'#4FA040');leaf(16,19,1,0,11,'#3F8A34');leaf(12,21,-1,1,6,'#5BAF4A');
  R(17,22,4,6,'#C9C24A');R(18,23,2,4,'#DCD45E')});
const MANGO=sprite2(56,60,(R,g)=>{R(25,36,7,24,'#6E4A2A');R(25,36,2,24,'#86603A');disc(g,28,22,21,'#2E6E2E');disc(g,18,18,11,'#3C8A38');disc(g,38,20,11,'#3C8A38');disc(g,28,12,10,'#4DA046');disc(g,22,28,8,'#357F33');
  [[14,24],[36,14],[30,30],[42,26],[20,12]].forEach(([x,y])=>{R(x,y,2,3,'#E2B53A');R(x,y,1,1,'#F2D06A')})});

function drawMat(g,x,y,w,h){const R=rectFn(g);R(x,y,w,h,'#D9B862');
  for(let yy=0;yy<h;yy+=2)for(let xx=((yy/2)%2)*2;xx<w;xx+=4)R(x+xx,y+yy,2,2,'#CDA950');
  const band=by=>{for(let xx=0;xx<w;xx+=2){R(x+xx,y+by,2,2,(xx/2)%2?'#B5452F':'#3E7D4F');R(x+xx,y+by+2,2,1,(xx/2)%2?'#3E7D4F':'#B5452F')}};
  band(Math.round(h*.16));band(Math.round(h*.8)-3);
  R(x,y,w,1,'#A5843A');R(x,y+h-1,w,1,'#A5843A');R(x,y,1,h,'#A5843A');R(x+w-1,y,1,h,'#A5843A');R(x+1,y+h,w-1,2,'rgba(0,0,0,.2)')}
function miniCard(R,x,y,red,back){if(back){R(x,y,5,7,'#B33A2C');R(x+1,y+1,3,5,'#D9705E');return}R(x,y,5,7,'#F5F1E8');R(x,y+6,5,1,'#D3CBBB');R(x+2,y+3,1,1,red?'#C8372D':INK);R(x+1,y+1,1,1,red?'#C8372D':INK)}
/** a pair of slippers centred on (cx,cy): the LimeZu-style sprite once loaded, else the two old flat slippers */
function slipPair(g,R,cx,cy){if(hOk(HI.slippers))g.drawImage(HI.slippers,cx-7,cy-6);else{slipper(R,cx-3,cy-3);slipper(R,cx+1,cy-3)}}
function slipper(R,x,y){R(x,y,3,6,'#F2F2EC');R(x,y+1,1,1,'#2F64C8');R(x+2,y+1,1,1,'#2F64C8');R(x+1,y+2,1,1,'#2F64C8')}
/* ---------- world map ---------- */
const TV={on:false,cv:null};
/* The first house's map comes in versions (packages/protocol/src/map.ts): v1 is the map every house made before versions has, v2 the smaller
   under-house of a new house. MAPS (below) holds everything that differs; useMap(ver) makes one the current map: WW, WH, FX1, FY1 and the
   lists (SOLIDS, ZONES, LABELS, LIGHTS …) are updated in place, so readers use them as they always did, and the static map is drawn again.
   Until a house says which it is, the map is v1. */
const FX0=80,FY0=64;
let WW=944,WH=448,FX1=624,FY1=352;
/** The current map's own numbers and lists (one of MAPS, set by useMap). */
let M=null;
/** What the UI and the engine ask about the current map (see MAPS for the values). */
const MAP={ver:'',fused:false,base:true,meet:true,hammock:true,gap:null,under:[380,190,80,60],spawn:{x:344,y:386},whisperDoor:[528,300,6,22],meetDoor:[732,224,4,44]};
/** Lawn in the LimeZu manner: flat green, loose groups of small "v" tufts, and oval clumps of upright blades. */
// LimeZu-like lawn: flat base, tall dark grass patches with blade-tip edges and upright blades, yellow-green sprigs at their edges
export let finish=FINISHES.classic;
function grassPatch(R,rnd,cx,cy,rx,ry,x0,y0,w,h,GR){
  for(let x=cx-rx;x<=cx+rx;x++){const t=1-((x-cx)/rx)**2;if(t<=0||x<x0||x>=x0+w)continue;const hh=ry*Math.sqrt(t);
    const top=Math.max(y0,Math.round(cy-hh-(((x>>1)*7919+cx)%4))),bot=Math.min(y0+h,Math.round(cy+hh-(((x>>1)*104729+cy)%3)));
    if(bot>top)R(x,top,1,bot-top,GR.dark)}
  for(let i=0;i<rx*ry/12;i++){const x=cx-rx+2+(rnd()*(rx*2-4)|0),y=cy-ry+2+(rnd()*(ry*2-4)|0);
    if(1-((x-cx)/rx)**2-((y-cy)/ry)**2<.15||x<x0||x>=x0+w||y<y0||y>=y0+h)continue;
    if(rnd()<.85)R(x,y,1,3+(rnd()*4|0),GR.blade);else R(x,y,1,2,GR.base)}
}
function grass(R,rnd,x0,y0,w,h,GR=finish.grass){
  R(x0,y0,w,h,GR.base);
  const tuft=(x,y,c)=>{R(x,y,1,2,c);R(x+2,y,1,2,c);R(x+1,y+1,1,1,c)};
  for(let i=0;i<w*h/260;i++)tuft(x0+rnd()*w|0,y0+rnd()*h|0,rnd()<.7?GR.dark:GR.light);
  const ps=[];
  for(let i=0;i<w*h/2560;i++){const p=[x0+rnd()*w|0,y0+rnd()*h|0,8+(rnd()*14|0),6+(rnd()*8|0)];ps.push(p);
    grassPatch(R,rnd,p[0],p[1],p[2],p[3],x0,y0,w,h,GR);
    grassPatch(R,rnd,p[0]+(rnd()*14|0)-7,p[1]+(rnd()*8|0)-4,p[2]*.7|0,p[3]*.8|0,x0,y0,w,h,GR)}
  for(const [cx,cy,rx,ry] of ps)for(let k=0;k<2;k++){const a=rnd()*Math.PI*2,x=cx+Math.cos(a)*rx*.8|0,y=cy+Math.sin(a)*ry*.8|0;
    R(x,y,1,2,GR.spark);R(x-1,y+1,1,1,GR.spark);R(x+1,y+1,1,1,GR.spark2);R(x,y+2,1,2,GR.dark)}
}
/** The pack's lawn colours when the theme has them and its pictures are in (`sheet`, see loadedLawn); else null. */
function packLawn(f,sheet=loadedLawn()){
  return f.packGrass&&sheet?{...f.grass,...f.packGrass}:null;
}
/** The one colour that carries the lawn of the live theme on past what is painted. */
export const lawnColor=()=>(packLawn(finish)??finish.grass).base;
/** A number in [0, 1) for a place and a salt: the same map tile gets the same grass in every picture and visit. */
function lawnHash(x,y,s){
  let n=x*374761393+y*668265263+s*982451653;
  n=(n^(n>>>13))*1274126177;
  return((n^(n>>>16))>>>0)/4294967296;
}
/** A lawn over the rectangle (map px, on the tile grid): the pack's grass and tufts, or the code-drawn grass above. */
export function lawn(g,rnd,x0,y0,w,h,f=finish,sheet=loadedLawn()){
  const R=rectFn(g),colors=packLawn(f,sheet);
  if(!colors)return grass(R,rnd,x0,y0,w,h,f.grass);
  R(x0,y0,w,h,colors.base);
  const cell=(i,x,y)=>g.drawImage(sheet,i*16,0,16,16,x,y,16,16);
  for(let y=y0;y<y0+h;y+=16)for(let x=x0;x<x0+w;x+=16){
    // a quarter of the tiles are the tufted one; thin small tufts over all, thicker in half of the 64 px squares
    if(lawnHash(x,y,1)<.25)cell(0,x,y);
    const thick=lawnHash(x>>6,y>>6,5)<.5?1.6:.5;
    if(lawnHash(x,y,2)<.15*thick)cell(1+(lawnHash(x,y,3)*11|0),x,y);
  }
}
/** A dirt path whose grass edges hang over it as blades. */
function dirtPath(R,rnd,x0,y0,w,h){
  const GR=packLawn(finish)??finish.grass;
  R(x0,y0,w,h,'#C17F4F');
  for(let i=0;i<w*h/14;i++)R(x0+(rnd()*w|0),y0+(rnd()*h|0),1,1,rnd()<.5?'#AB6C47':'#CF9160');
  for(let y=y0;y<y0+h;y+=2){const a=rnd()*3|0,b=rnd()*3|0;
    R(x0,y,a,2,GR.base);if(a)R(x0+a,y+(rnd()<.5?0:1),1,1,GR.edge);
    R(x0+w-b,y,b,2,GR.base);if(b)R(x0+w-b-1,y+(rnd()<.5?0:1),1,1,GR.edge)}
  R(x0-1,y0,1,h,GR.edge);R(x0+w,y0,1,h,GR.edge);
}
/** LimeZu-style bush: purple-grey outline, dark gaps, small leaf clumps lit from the upper left; optional red fruit. */
const BUSH_LOBES=[[-4,0,5,5],[4,0,5,5],[0,-4,6,5],[0,2,7,4],[-2,-6,3,2],[3,-6,3,2]];
function leafBush(R,x,y,seed,fruit){
  const r=mulberry32(seed),m=new Set(),k=(a,b)=>a*4096+b;let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;
  for(const [dx,dy,rx,ry] of BUSH_LOBES)for(let j=-ry;j<=ry;j++)for(let i=-rx;i<=rx;i++)
    if(i*i/(rx*rx+.6)+j*j/(ry*ry+.6)<=1){const X=x+dx+i,Y=y+dy+j;m.add(k(X,Y));x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y)}
  for(let i=x0+1;i<=x1-1;i++){R(i,y1+1,1,1,'rgba(20,40,30,.35)');if(i>x0+2&&i<x1-2)R(i,y1+2,1,1,'rgba(20,40,30,.22)')}
  for(const v of m)R(v/4096|0,v%4096,1,1,'#465E62');
  const W=x1-x0,H=y1-y0,put=(a,b,c)=>{if(m.has(k(a,b)))R(a,b,1,1,c)};
  for(let Y=y0;Y<=y1;Y+=2)for(let X=x0+((Y>>1)%2)*2;X<=x1;X+=3){const lx=X+(r()*2|0),ly=Y+(r()*2|0);if(!m.has(k(lx,ly)))continue;
    const lit=(1-(lx-x0)/W)*.5+(1-(ly-y0)/H)*.9+r()*.35;
    const top=lit>1.05?'#74B453':lit>.75?'#61AF5F':'#568D61',body=lit>.85?'#3D8C4F':lit>.5?'#2F7947':'#4E6E61';
    put(lx,ly,top);put(lx+1,ly,top);put(lx-1,ly+1,body);put(lx,ly+1,body);put(lx+1,ly+1,body)}
  for(const v of m){const X=v/4096|0,Y=v%4096;if(!m.has(k(X-1,Y))||!m.has(k(X+1,Y))||!m.has(k(X,Y-1))||!m.has(k(X,Y+1)))R(X,Y,1,1,'#3A3A50')}
  if(fruit)for(const [dx,dy] of [[-4,-1],[3,-3],[1,2],[-1,-5],[5,1]]){R(x+dx,y+dy,2,2,'#C8372D');R(x+dx,y+dy,1,1,'#F08A7A');R(x+dx+1,y+dy+1,1,1,'#3A3A50')}
}
/* ---------- the legacy house in LimeZu art ----------
   Floor and back wall are tiles of the room builder's atlas (same files as built rooms); pillars, stairs, TV and its
   cabinet are LimeZu pieces cut by scripts/house.mjs into ./house. Until every picture has loaded (or if one is missing)
   the old flat drawings below are used, and the map is redrawn once they are in. The pieces the packs do not have (mats,
   cot, hammock, screens) are drawn from their own files. The house's loose furniture (kitchen, bikes, clothes line, wall
   things, stools, whisper chairs) is not here: every house has it as ordinary decor pieces (packages/protocol/src/legacy.ts). */
const HOUSE_LZ=true;
const hImg=src=>{const i=new Image();i.src=src;return i};
const ROOMS_IMG=hImg(roomsCat.atlas);
const HI={pillar:hImg(hPillarUrl),stairs:hImg(hStairsUrl),tv:hImg(hTvUrl),tvcab:hImg(hTvCabUrl),board:hImg(hBoardUrl),
  // the Thai pieces the packs lack (scripts/thai-props.mjs; copied from its proposal folder): the hammock and the whisper room (without
  // its two chairs: they are furniture now). The kitchen things, bikes, clothes line, wall things, stools, whisper chairs, the pok deng mat,
  // the dummy cot, the XO easel and the fans are not drawn here any more: every house has them as ordinary decor pieces
  // (packages/protocol/src/legacy.ts).
  hammock:hImg(hHammockUrl),
  whisper:hImg(hWhisperUrl),slippers:hImg(hSlippersUrl)};
const hOk=i=>i.complete&&i.naturalWidth>0;
/* The pack's lawn needs the room atlas and its own sheet of grass and tufts; until both are in, the code-drawn grass stands. */
const GRASS_IMG=hImg('/rooms/limezu-grass-16.png');
function loadedLawn(){return hOk(ROOMS_IMG)&&hOk(GRASS_IMG)?GRASS_IMG:null}
const settled=i=>hOk(i)?Promise.resolve(true):new Promise(ok=>{i.addEventListener('load',()=>ok(true),{once:true});i.addEventListener('error',()=>ok(false),{once:true})});
/** Resolves once both are in (true), or one of them failed (false): cached pictures with a lawn are then painted again. */
export const lawnReady=Promise.all([settled(ROOMS_IMG),settled(GRASS_IMG)]).then(a=>a.every(Boolean));
const houseReady=()=>HOUSE_LZ&&hOk(ROOMS_IMG)&&Object.values(HI).every(hOk);
function houseFloor(g){
  const f=finish.floor;
  for(let ty=FY0/16;ty<FY1/16;ty++)for(let tx=FX0/16;tx<FX1/16;tx++)
    g.drawImage(ROOMS_IMG,f.x+16,f.y+(ty===FY0/16?0:16),16,16,tx*16,ty*16,16,16);
}
/** The back wall: the builder's 2-tile north wall face, end pieces at both ends, its foot on the floor's top edge. */
function houseWall(g){
  const w=finish.wall,F=M.fused;
  // a fused building has its back wall's corners (one tile left and right of the floor) too
  const t0=FX0/16-(F?1:0),t1=FX1/16+(F?1:0);
  // an entrance (v2): no wall over the gap, the floor runs on up to the map's top edge (a fused building: only through the wall), and the wall ends on both sides of it
  const [g0,g1]=M.gap?M.gap.map(v=>v/16):[-9,-9],f=finish.floor;
  for(let tx=t0;tx<t1;tx++){
    if(tx>=g0&&tx<g1){for(let ty=F?FY0/16-2:0;ty<=FY0/16;ty++)g.drawImage(ROOMS_IMG,f.x+16,f.y+16,16,16,tx*16,ty*16,16,16);continue}
    g.drawImage(ROOMS_IMG,w.x+(tx===t0||tx===g1?0:tx===t1-1||tx===g0-1?32:16),w.y,16,32,tx*16,FY0-32,16,32);
  }
}
/** A fused building's left, right and bottom walls (tiles of the same wall as the back). */
function houseShell(g){
  const w=finish.wall,t0=FX0/16-1,t1=FX1/16,y1=FY1/16;
  for(let ty=FY0/16;ty<y1;ty++)for(const tx of [t0,t1])g.drawImage(ROOMS_IMG,w.x+64,w.y,16,16,tx*16,ty*16,16,16);
  for(let tx=t0;tx<=t1;tx++)g.drawImage(ROOMS_IMG,w.x+(tx===t0?0:tx===t1?32:16),w.y+32,16,16,tx*16,y1*16,16,16);
}
function buildStatic(){
  const NEW=houseReady(),F=M.fused;
  const c=mk(WW,WH),g=c.getContext('2d'),R=rectFn(g),rnd=mulberry32(11);
  // (map v3 has no first house: the picture stays blank)
  if(M.base===false)return c;
  // (a fused building has no lawn, path or shadow round it: outside its walls is the plain ground the engine paints)
  if(!F){
  lawn(g,rnd,0,0,WW,WH);
  dirtPath(R,rnd,M.dirtX,FY1,64,WH-FY1);
  g.fillStyle='rgba(30,60,30,.22)';g.fillRect(FX0-8,FY0-4,FX1-FX0+16,FY1-FY0+12);
  }
  if(NEW)houseFloor(g);else{
  R(FX0,FY0,FX1-FX0,FY1-FY0,'#E3D8C4');
  for(let i=0;i<2800;i++)R(FX0+rnd()*(FX1-FX0)|0,FY0+rnd()*(FY1-FY0)|0,1,1,rnd()<.5?'#D7CBB3':'#EDE4D3');
  for(let x=FX0+48;x<FX1;x+=48)R(x,FY0,1,FY1-FY0,'#D2C5AC');
  for(let y=FY0+48;y<FY1;y+=48)R(FX0,y,FX1-FX0,1,'#D2C5AC');
  for(let k=0;k<8;k++){let x=FX0+rnd()*(FX1-FX0)|0,y=FY0+rnd()*(FY1-FY0)|0;for(let s=0;s<14;s++){R(x,y,1,1,'#CBBCA0');x+=rnd()<.7?1:0;y+=rnd()<.5?1:0}}
  }
  if(NEW){
    houseWall(g);
    if(F)houseShell(g);
    // the notice board stays in the map (its spot and zone are tied to it); the calendar, clock, radio shelf, tray and broom are decor pieces now
    g.drawImage(HI.board,M.boardX,40);g.drawImage(HI.board,M.boardX+26,40);
  }else{
  // back wall
  R(FX0-4,18,FX1-FX0+8,6,'#7A5234');R(FX0,24,FX1-FX0,40,'#B5845A');
  for(let x=FX0;x<FX1;x+=8){R(x,24,1,40,'#93673F');R(x+1,24,1,40,'#C59670')}
  R(FX0,24,FX1-FX0,2,'rgba(0,0,0,.25)');R(FX0,60,FX1-FX0,4,'#8A5E3B');R(FX0,FY0,FX1-FX0,5,'rgba(0,0,0,.16)');
  R(290,30,30,16,'#3A2414');for(let i=0;i<7;i++)R(292+i*4,30,2,16,'#8B5C35');
  }
  // (the pok deng mat with its cushions and card table, and the dummy cot, are decor pieces now: legacy-pok-set, legacy-dummy-set)
  // TV corner linoleum (the stools are decor pieces now)
  for(let y=0;y<56;y+=8)for(let x=0;x<104;x+=8){R(480+TVX+x,88+y,8,8,((x+y)/8)%2?'#C7D5E8':'#E7EDF5');R(483+TVX+x,91+y,2,2,'#7E97C4')}
  R(480+TVX,144,104,2,'rgba(0,0,0,.15)');
  // (the kitchen: cabinet, jar, stove, low table and the clothes line are decor pieces now)
  // hammock
  if(M.hammock){if(NEW)g.drawImage(HI.hammock,267,204);else{R(272,216,8,1,'#8A7A5A');R(328,216,8,1,'#8A7A5A');R(282,225,46,3,'rgba(0,0,0,.18)');
  const hc=['#C8372D','#E7B12F','#2F9D57','#2D4BA0'];for(let i=0;i<48;i++){const sag=Math.round(2*Math.sin(Math.PI*i/48));R(280+i,209+sag,1,12,hc[(i>>2)%4])}}}
  // (the XO easel with its two chairs is a decor piece now: legacy-xo-set)
  // yard
  if(!NEW){R(14,316,2,24,'#6E4E2A');R(68,316,2,24,'#6E4E2A');R(15,318,54,1,'#DDDDDD');
  R(20,319,8,10,'#2D4BA0');R(32,319,10,8,'#E7B12F');R(46,319,7,12,'#C8372D');R(46,322,7,1,'#F2F2EC');R(46,326,7,1,'#F2F2EC');R(56,319,8,9,'#F2F2EC')}
  // the fence along the yard with its gate: the gate's place follows the path (M.fo, how far left of v1 it is)
  const fo=M.fo;
  if(!F){
  R(0,406,304+fo,2,'#A08A4A');R(0,412,304+fo,2,'#A08A4A');R(384+fo,406,WW-384-fo,2,'#A08A4A');R(384+fo,412,WW-384-fo,2,'#A08A4A');
  for(let x=2;x<WW;x+=10){if(x>296+fo&&x<386+fo)continue;R(x,402,3,14,'#B89E58');R(x,402,3,1,'#D2B96E')}
  R(300+fo,398,6,18,'#7A5A30');R(382+fo,398,6,18,'#7A5A30');
  [[292,382],[396,382],[262,388],[428,388]].forEach(([x,y],i)=>leafBush(R,x+fo,y,3+i,i%2===0));
  }
  // whisper room (bamboo screens) + bulletin board on the wall
  const screen=(x,y,w,h)=>{R(x,y,w,h,'#C9AE6A');for(let i=0;i<w;i+=3)R(x+i,y,1,h,'#A88E4C');for(let j=0;j<h;j+=6)R(x,y+j,w,1,'#B39A57');R(x,y,w,1,'#E0C886')};
  if(NEW)g.drawImage(HI.whisper,...M.whisper);else{
  for(let i=0;i<56;i+=8)for(let j=0;j<80;j+=8)R(534+i,266+j,8,8,((i+j)/8)%2?'#D2C6AD':'#DDD3BE');
  screen(528,258,66,6);screen(528,262,6,38);screen(528,322,6,26);screen(588,262,6,86);screen(528,344,66,6);R(527,298,8,2,'#7A5A30');R(527,322,8,2,'#7A5A30');
  disc(g,562,304,9,'rgba(0,0,0,.2)');disc(g,562,302,9,'#8E5C34');disc(g,562,301,8,'#A06A3C');R(552,316,20,6,'#C8372D');R(552,282,20,6,'#2D4BA0');R(560,298,4,4,'#F2E3B0');
  }
  if(!NEW){  R(288,26,56,32,'#6E4A2A');R(290,28,52,28,'#C89B62');for(let i=0;i<30;i++)R(291+((i*17)%50),29+((i*11)%26),1,1,'#B58650');
  [[293,31,'#FFE58A'],[306,33,'#FFC2CF'],[320,30,'#BFE3FF'],[331,34,'#C9F2C7'],[298,44,'#FFC2CF'],[314,45,'#FFE58A']].forEach(([x,y,c])=>{R(x,y,10,9,c);R(x+4,y,2,2,'#D2452F')})}
  if(M.meet)drawMeetingRoom(g,R,rnd);
  return c;
}
/* meeting room (ห้องประชุม): a teak room beside the house with a long table, eight chairs and a whiteboard */
const MEET={x:736,y:96,w:184,h:232,door:[224,268]};
const MEET_EXIT=[722,248];
/* the meeting room's chairs and the things on the map that open something when clicked (filled by useMap) */
const MEET_SEATS=[],SPOTS=[];
function drawMeetingRoom(g,R,rnd){
  const {x,y,w,h}=MEET,fy=y+48,[d0,d1]=MEET.door;
  // stepping stones from the yard to the door, slippers left outside
  [[676,318],[690,300],[702,282],[712,264]].forEach(([sx,sy])=>{disc(g,sx,sy+1,5,'rgba(0,0,0,.18)');disc(g,sx,sy,5,'#B9B4A6');disc(g,sx-1,sy-1,3,'#CFCAB9')});
  slipPair(g,R,721,233);slipPair(g,R,719,265);
  g.fillStyle='rgba(30,60,30,.22)';g.fillRect(x-6,y+2,w+12,h+8);
  // inside: a plain floor until the room picture (meeting-bg.png) has loaded and is painted over it
  R(x,y,w,h,'#C9C6CE');
  // walls: right and front, and the left wall with its door
  // walls in the office set's colours
  R(x-4,y-6,w+8,6,'#3A3A50');
  const wall=(wx,wy,ww,wh)=>{R(wx,wy,ww,wh,'#C6BDD5');R(wx,wy,ww,1,'#EBE4F2');R(wx,wy+wh-1,ww,1,'#3A3A50')};
  wall(x-4,fy,4,d0-fy);wall(x-4,d1,4,y+h-d1);wall(x+w,y,4,h);wall(x-4,y+h,w+8,4);
  R(x-6,d0-2,6,2,'#3A3A50');R(x-6,d1,6,2,'#3A3A50');R(x-4,d0,4,d1-d0,'#C9C6CE');
}
let meetPaint=()=>{};
// the map's picture: one canvas for good (readers keep it), drawn again by paintStatic() when a picture arrives or the map changes
const STATIC=mk(WW,WH);
const PROPS=[];
function addProp(cv,x,base,extra){PROPS.push({y:base,draw(g,t){const c=typeof cv==='function'?cv(t):cv;g.drawImage(c,x-1,base-c.height+1);if(extra)extra(g,t)}})}
/* each legacy-house prop has two drawings: the LimeZu piece (HR true once everything has loaded) and the old code-drawn one */
let HR=false;
function dualProp(y,lz,old){PROPS.push({y,draw(g,t){(HR?lz:old)(g,t)}})}
const oldProp=(cv,x,base,extra)=>(g,t)=>{const c=typeof cv==='function'?cv(t):cv;g.drawImage(c,x-1,base-c.height+1);if(extra)extra(g,t)};
const drawLz=(im,x,base)=>(g)=>g.drawImage(im,x,base-im.naturalHeight+1);
let TVX=0; // how far left of v1 the TV corner stands
let tvT=0;
/* What the TV's idle screen is drawn from at time t: the scan line's row, each dot's x, then the white dot's offsets (the old TV has 4 rows
   of dots on a 24 x 15 screen, the LimeZu one 3 on 25 x 11). The same numbers give the same picture, so the map's idle loop repaints the
   screen only when tvKey changes. Everything moves on the scan line's beat, a row every 70 ms: with the dots each on a beat of their own
   there was a new picture about 40 times a second. */
const tvPic=(now,old)=>{const t=now-now%70,x=(old?515:514)+TVX,k=t/900,n=old?4:3,o=[(t/70|0)%(old?15:11)];
  for(let i=0;i<n;i++)o.push(x+3+((i*5+Math.sin(k+i)*3+30)%(old?9:8))|0,x+13+((i*4+Math.cos(k*1.2+i)*3+30)%8)|0);
  o.push(Math.round(Math.sin(k*1.7)*7),Math.round(Math.cos(k*1.3)*(old?4:3)));return o};
/** Changes exactly when the TV's idle screen does; null while it shows a shared screen (a moving picture). */
const tvKey=t=>TV.on&&TV.cv?null:tvPic(t,!HR).join();
const makeOldTv=()=>oldProp(TVCAB,496+TVX,86,(g,t)=>{const R=rectFn(g),x=515+TVX,y=47;if(TV.on&&TV.cv){g.imageSmoothingEnabled=true;g.drawImage(TV.cv,x,y,24,15);g.imageSmoothingEnabled=false;R(x,y+((t/70|0)%15),24,1,'rgba(255,255,255,.14)');return}R(x,y,24,15,'#2F7D46');for(let i=0;i<4;i++)R(x+i*6,y,3,15,'#358A4E');R(x+12,y,1,15,'#E8F0E8');R(x,y,24,1,'#E8F0E8');R(x,y+14,24,1,'#E8F0E8');
  const q=tvPic(t,true);for(let i=0;i<4;i++){R(q[1+2*i],y+2+i*3,1,2,'#E04848');R(q[2+2*i],y+3+i*3,1,2,'#3E6FE0')}
  R(x+10+q[9],y+7+q[10],1,1,'#FFFFFF');R(x,y+q[0],24,1,'rgba(255,255,255,.14)')});
// LimeZu TV on two low wooden cabinets; the screen (25 x 11 inside the TV's frame) shows the shared screen
const lzTv=(g,t)=>{
  const R=rectFn(g);g.drawImage(HI.tvcab,495+TVX,66);g.drawImage(HI.tvcab,527+TVX,66);g.drawImage(HI.tv,512+TVX,49);
  const x=514+TVX,y=52,w=25,h=11;
  if(TV.on&&TV.cv){g.imageSmoothingEnabled=true;g.drawImage(TV.cv,x,y,w,h);g.imageSmoothingEnabled=false;R(x,y+((t/70|0)%h),w,1,'rgba(255,255,255,.14)');return}
  R(x,y,w,h,'#1E2A22');const q=tvPic(t,false);
  for(let i=0;i<3;i++){R(q[1+2*i],y+1+i*3,1,2,'#E04848');R(q[2+2*i],y+2+i*3,1,2,'#3E6FE0')}
  R(x+10+q[7],y+4+q[8],1,1,'#FFFFFF');R(x,y+q[0],w,1,'rgba(255,255,255,.14)');
};
// the meeting room picture goes onto the static map once loaded (v1 only); its furniture sorts with people
const MEET_PROPS=[];
{
  const img=src=>{const i=new Image();i.src=src;return i};
  const bg=img(meetBgUrl);
  const paint=()=>{if(MAP.meet&&bg.naturalWidth)STATIC.getContext('2d').drawImage(bg,MEET.x,MEET.y)};
  meetPaint=paint;
  if(bg.complete)paint();else bg.onload=paint;
  for(const [src,x,base] of [[meetTableUrl,46,176],[meetPlantUrl,4,80],[meetPlantUrl,164,80],[meetSofaUrl,6,228],[meetSideUrl,40,228],[meetVendingUrl,134,228],[meetCoolerUrl,164,228],
    // the bottom row's chairs face away: their backs stand in front of whoever sits there
    [meetChairBackUrl,48,194],[meetChairBackUrl,71,194],[meetChairBackUrl,94,194],[meetChairBackUrl,117,194]]){
    const im=img(src);
    MEET_PROPS.push({y:MEET.y+base,draw(g){if(im.complete&&im.naturalWidth)g.drawImage(im,MEET.x+x,MEET.y+base-im.naturalHeight)}});
  }
}
// the kitchen (cabinet, jar, stove, low table, clothes line), the two motorbikes, the shoes, the wall things, the TV corner's stools and the
// whisper room's chairs used to be drawn here; they are ordinary decor pieces now (packages/protocol/src/legacy.ts)
// the OX easel with its two school chairs, the pok deng mat, the dummy cot and the two fans are decor pieces now too (legacy-xo-set …)
// the map's trees (LimeZu, src/art/trees): cx is the trunk's middle, base its foot; each has a small trunk solid. The names are the places'
// old tree sizes; each now stands for the pack tree nearest in height
const TREE_URL={'round-1':appleSproutUrl,'round-2':birchSmallUrl,'round-3':oakSmallUrl,'round-4':oakMediumUrl,'pine-2':pineSmallUrl,'pine-3':pineDarkSmallUrl,'pine-4':pineMediumUrl};

const treeImg={};
const treeOf=k=>treeImg[k]??=Object.assign(new Image(),{src:TREE_URL[k]});

/* ---------- the map versions ----------
   Everything that differs between the first house's maps, in one place. Both are complete: lists are in the order the map has always had
   (zones: the first match wins). v1 is today's map exactly (a house made before map versions). v2 is the smaller under-house: no built-in
   meeting room (WW 592), the floor x 80..528, y 64..320, an entrance of 3 tiles in the back wall (gap, px x), the TV corner, the stairs, the
   whisper room and the notice board moved in, and room for every game set inside (their places: packages/protocol/src/legacy.ts).
   Fields: ww/wh/fx1/fy1 the size and the floor's right and bottom edge, gap the entrance, pillars (tiles), tvx how far left of v1 the TV
   corner stands, dirtX the path's left edge, fo how far left of v1 the fence's gate is, boardX/stairsX/whisper where those pictures go,
   trees [kind, trunk x, foot y], solids [x, y, w, h] before the trees' and pillars' own and solidsAfter after them, spawn where the
   engine puts you until the house answers, whisperDoor/meetDoor the doors that shut while a room is locked. */
const yardLabel=[420,384,'ลานหน้าบ้าน'];
const MAPS={
 v1:{ww:944,wh:448,fx1:624,fy1:352,gap:null,meet:true,hammock:true,
  pillars:[[6,6],[16,6],[27,6],[37,6],[6,13],[16,13],[21,13],[27,13],[37,13],[6,20],[16,20],[27,20],[37,20]],
  tvx:0,dirtX:312,fo:0,boardX:288,stairsX:627,whisper:[525,257],spawn:{x:344,y:386},whisperDoor:[528,300,6,22],meetDoor:[732,224,4,44],under:[380,190,80,60],
  // trees in loose groups of mixed kind and size (not in rows): left side, the yard by the fence, in front of the fence, round the meeting room
  trees:[['pine-4',24,152],['round-2',60,178],['pine-3',20,240],['round-3',46,306],['pine-2',72,336],
   ['round-4',112,398],['pine-2',156,386],['round-1',186,398],['pine-3',212,446],['round-2',246,444],
   ['round-3',530,396],['pine-4',620,394],['round-3',560,446],['pine-2',594,440],
   ['round-4',704,398],['pine-3',748,382],['round-1',790,396],['pine-2',912,392],
   ['round-4',674,100],['pine-4',790,88],['round-4',876,94],['pine-2',922,82]],
  solids:[[FX0-4,0,624-FX0+8,64],[496,66,64,20],[276,208,56,14],[626,116,36,128],[0,402,302,14],[386,402,944-386,14]],
  // meeting room: back wall, walls (a door on the left), the long table and the cabinet; then the whisper room
  solidsAfter:[[MEET.x-4,0,MEET.w+8,MEET.y+52],[MEET.x-4,MEET.y+48,4,MEET.door[0]-MEET.y-48],[MEET.x-4,MEET.door[1],4,MEET.y+MEET.h-MEET.door[1]+4],[MEET.x+MEET.w,MEET.y,4,MEET.h+4],[MEET.x-4,MEET.y+MEET.h,MEET.w+8,4],[782,246,92,26],[740,170,16,6],[900,170,16,6],[742,306,31,22],[776,309,25,19],[870,300,23,24],[900,306,14,22],
   [526,258,68,9],[526,267,6,40],[526,320,6,34],[588,267,6,87],[526,345,68,9],[546,295,27,23]],
  zones:[
   {id:'whisper',name:'ห้องกระซิบ',r:[534,264,56,82],act:'whisper'},{id:'wdoor',name:'หน้าห้องกระซิบ',r:[506,294,22,34],act:'knock'},{id:'board',name:'บอร์ดใต้ถุน',r:[276,62,80,34],act:'board'},
   {id:'meet',name:'ห้องประชุม',r:[MEET.x,MEET.y+48,MEET.w,MEET.h-48],act:'meet'},
   {id:'tv',name:'มุมทีวี',r:[470,64,130,90],act:'tv',label:[480,90]},
   {id:'hammock',name:'เปลญวน',r:[262,196,92,44],act:'hammock',label:[280,194]},
   {id:'kitchen',name:'ครัวใต้ถุน',r:[96,228,160,96],act:null,label:[104,226]},
   {id:'stairs',name:'บันไดขึ้นบ้าน',r:[612,108,76,150],act:'stairs',label:[604,252]}],
  /* The game spots of the first house (pok deng, dummy, the OX lawn) are decor pieces now (the mat, the cot and the easel move), so they are not
     zones any more: nobody is "in" them and the map has no label or prompt there. The side panel and the games popup still list them (their
     tables and a picture of where they were first drawn), which is all these rectangles are for. */
  gameAreas:[
   {id:'pok',name:'วงป๊อกเด้ง',r:[118,100,134,104],act:'sit-pok'},
   {id:'dummy',name:'วงดัมมี่',r:[294,98,116,74],act:'sit-dummy'},
   {id:'checkers',name:'ลานโอเอ็กซ์',r:[300,266,84,56],act:'checkers'}],
  labels:[[480,90,'มุมทีวี'],[280,194,'เปลญวน'],[104,226,'ครัวใต้ถุน'],[604,252,'บันไดขึ้นบ้าน'],yardLabel,[MEET.x,MEET.y-8,'ห้องประชุม'],[532,256,'ห้องกระซิบ'],[290,24,'บอร์ดใต้ถุน']],
  // no hanging bulbs: at night the whole space under the house (and the meeting room) is lit evenly (the engine's night pass); only the TV's glow stays
  bulbs:[],
  lights:[{x:527,y:58,r:74,c:'130,230,200'}],
  prompts:{'tv':['มุมทีวี · แชร์จอขึ้นทีวีให้ทั้งบ้านดู','แชร์จอ'],'hammock':['นอนเล่นในเปลญวน','นอน'],'stairs':['บันไดขึ้นชั้นบน','ขึ้นบ้าน'],
   meet:['ห้องประชุม · แชร์จอ ไวท์บอร์ด สแตนด์อัป','เข้าประชุม'],
   whisper:['ห้องกระซิบ · ล็อกเพื่อให้คนนอกเคาะก่อนเข้า','ล็อกห้อง'],knock:['ห้องกระซิบ · ประตู','เคาะประตู'],board:['บอร์ดใต้ถุน · โน้ต ไวท์บอร์ด วาดทายคำ','เปิดบอร์ด']},
  seats:[[792,237,'down'],[815,237,'down'],[838,237,'down'],[861,237,'down'],[792,282,'up'],[815,282,'up'],[838,282,'up'],[861,282,'up']],
  spots:[{id:'meetboard',r:[813,117,30,23]},{id:'board',r:[276,40,80,56]}]},
 v2:{ww:592,wh:448,fx1:464,fy1:304,gap:[336,384],meet:false,hammock:false,
  pillars:[[13,7],[5,8],[13,12],[20,12]],
  tvx:-256,dirtX:244,fo:-68,boardX:168,stairsX:467,whisper:[395,70],spawn:{x:360,y:100},whisperDoor:[398,113,6,22],meetDoor:null,under:[340,80,44,60],
  trees:[['round-4',112,398],['pine-2',156,386],['round-1',186,398],['pine-3',212,446],['round-2',246,444],['round-3',530,396],['round-3',560,446]],
  // the back wall in two pieces either side of the entrance
  solids:[[FX0-4,0,336-FX0+4,64],[384,0,464+4-384,64],[496-256,66,64,20],[466,116,36,128],[0,402,234,14],[318,402,592-318,14]],
  solidsAfter:[[396,71,68,9],[396,80,6,40],[396,133,6,34],[458,80,6,87],[396,158,68,9],[416,108,27,23]],
  zones:[
   {id:'whisper',name:'ห้องกระซิบ',r:[404,77,56,82],act:'whisper'},{id:'wdoor',name:'หน้าห้องกระซิบ',r:[376,107,22,34],act:'knock'},{id:'board',name:'บอร์ดใต้ถุน',r:[156,62,80,34],act:'board'},
   {id:'tv',name:'มุมทีวี',r:[214,64,130,90],act:'tv',label:[224,90]},
   {id:'kitchen',name:'ครัวใต้ถุน',r:[84,72,120,70],act:null,label:[88,70]},
   {id:'stairs',name:'บันไดขึ้นบ้าน',r:[452,108,76,150],act:'stairs',label:[444,252]}],
  gameAreas:[
   {id:'pok',name:'วงป๊อกเด้ง',r:[84,156,86,84],act:'sit-pok'},
   {id:'dummy',name:'วงดัมมี่',r:[212,156,86,72],act:'sit-dummy'},
   {id:'checkers',name:'ลานโอเอ็กซ์',r:[84,252,80,46],act:'checkers'}],
  labels:[[224,90,'มุมทีวี'],[88,70,'ครัวใต้ถุน'],[444,252,'บันไดขึ้นบ้าน'],yardLabel,[402,69,'ห้องกระซิบ'],[170,24,'บอร์ดใต้ถุน']],
  bulbs:[],
  lights:[{x:271,y:58,r:74,c:'130,230,200'}],
  prompts:{'tv':['มุมทีวี · แชร์จอขึ้นทีวีให้ทั้งบ้านดู','แชร์จอ'],'stairs':['บันไดขึ้นชั้นบน','ขึ้นบ้าน'],
   whisper:['ห้องกระซิบ · ล็อกเพื่อให้คนนอกเคาะก่อนเข้า','ล็อกห้อง'],knock:['ห้องกระซิบ · ประตู','เคาะประตู'],board:['บอร์ดใต้ถุน · โน้ต ไวท์บอร์ด วาดทายคำ','เปิดบอร์ด']},
  seats:[],
  spots:[{id:'board',r:[156,40,80,56]}]},
};
/* The fused building (a house with a fused plan, packages/protocol/src/layout.ts FUSED_RECT): v2's floor, walls and furniture spots, and
   nothing around them: no lawn, yard, fence, trees, path or stairs, and so no front-yard label and no stairs zone. The back wall is the
   room block's south face's neighbour (its entrance, 2 tiles, is under the block's south door); the building has real walls left, right and
   below. The map's picture is only as big as the building. */
{
  const v=MAPS.v2;
  MAPS.v2f={...v,fused:true,ww:480,wh:320,spawn:{x:380,y:100},gap:[368,400],trees:[],
   // the back wall in two pieces either side of the entrance (rows 2 and 3), the left and right walls and the bottom wall, the TV cabinet
   solids:[[64,32,368-64,32],[400,32,480-400,32],[64,64,16,256],[464,64,16,256],[64,304,416,16],[496-256,66,64,20]],
   zones:v.zones.filter(z=>z.id!=='stairs'),
   // (the notice board's label stood on the lawn above the back wall; it hangs just under the wall now, where the block's south face is above it)
   labels:v.labels.filter(l=>l[2]!=='บันไดขึ้นบ้าน'&&l[2]!==yardLabel[2]).map(l=>l[2]==='บอร์ดใต้ถุน'?[l[0],84,l[2]]:l),
   prompts:Object.fromEntries(Object.entries(v.prompts).filter(([k])=>k!=='stairs'))};
}
/* Map v3 (a new house, ADR 0048): there is no first house at all, so nothing of the base is here: no floor, walls, TV corner, whisper room,
   board, kitchen, stairs, lawn, fence or trees, no zones and no solids. The static picture is a blank 16 px square (the plan's land and
   rooms are drawn by the engine, as for every plot). FX1 = FX0 makes the floor rectangle empty, so only a room's own floor takes furniture. */
MAPS.v3={ww:16,wh:16,fx1:FX0,fy1:FY0,gap:null,meet:false,hammock:false,base:false,pillars:[],tvx:0,dirtX:0,fo:0,boardX:0,stairsX:0,
 whisper:[0,0],spawn:{x:0,y:0},whisperDoor:[-100000,-100000,1,1],meetDoor:null,under:null,trees:[],solids:[],solidsAfter:[],zones:[],
 gameAreas:[],labels:[],bulbs:[],lights:[],prompts:{},seats:[],spots:[]};
const UNDER={id:'under',name:'ใต้ถุน',act:null},YARD={id:'yard',name:'ลานหน้าบ้าน',act:null};
// the lists everyone reads: filled (in place) from the current map by useMap
const SOLIDS=[],ZONES=[],GAME_AREAS=[],LABELS=[],BULBS=[],LIGHTS=[],PROMPTS={};
const fillList=(list,items)=>{list.length=0;list.push(...items)};
/** The things that stand in the map and sort with people (pillars, the TV corner, the meeting room's furniture, the stairs, the trees). */
function fillProps(){
  PROPS.length=0;
  for(const [tx,ty] of M.pillars)dualProp(ty*16+16,drawLz(HI.pillar,tx*16+2,ty*16+16),oldProp(PILLAR,tx*16,ty*16+16));
  if(M.base!==false)dualProp(86,lzTv,makeOldTv());
  if(M.meet)PROPS.push(...MEET_PROPS);
  if(!M.fused&&M.base!==false)dualProp(244,drawLz(HI.stairs,M.stairsX,244),oldProp(STAIRS,M.stairsX-1,244));
  for(const [k,cx,base] of M.trees){
    const im=treeOf(k);
    PROPS.push({y:base,draw(g){if(im.complete&&im.naturalWidth)g.drawImage(im,cx-(im.naturalWidth>>1),base-im.naturalHeight+1)}});
  }
}
/** The static map, drawn again (its size follows the current map; resizing the canvas clears it). */
function paintStatic(){STATIC.width=WW;STATIC.height=WH;STATIC.getContext('2d').drawImage(buildStatic(),0,0);meetPaint()}
/** Change just the cached picture. The map's geometry, props and collision lists stay in place. */
export function useTheme(theme){
  if(finish===FINISHES[theme])return false;
  finish=FINISHES[theme];paintStatic();return true;
}
const versionOf=(ver,fuse)=>{const v=MAPS[ver]?ver:'v1',fused=!!fuse&&v==='v2';return{v,fused,m:fused?MAPS.v2f:MAPS[v]}};
/** The places of a map version, whichever map is current: out in an area (ADR 0053) the page still names and lists those of the house. */
function placesOf(ver,fuse){
  const {fused,m}=versionOf(ver,fuse);
  return{fused,base:m.base!==false,meet:m.meet,hammock:m.hammock,zones:m.zones,gameAreas:m.gameAreas};
}
/** Make this map version the current one ('v1' for anything else): the first house's map of the house you are in. Safe to call again. */
function useMap(ver,fuse){
  const {v,fused,m}=versionOf(ver,fuse);
  if(MAP.ver===v&&MAP.fused===fused)return;
  M=m;
  WW=M.ww;WH=M.wh;FX1=M.fx1;FY1=M.fy1;TVX=M.tvx;
  Object.assign(MAP,{ver:v,fused,base:M.base!==false,meet:M.meet,hammock:M.hammock,gap:M.gap,under:M.under,spawn:M.spawn,whisperDoor:M.whisperDoor,meetDoor:M.meetDoor});
  fillList(SOLIDS,[...M.solids,...M.trees.map(([,cx,base])=>[cx-6,base-4,12,4]),...M.pillars.map(([tx,ty])=>[tx*16+1,ty*16+10,14,6]),...M.solidsAfter]);
  fillList(ZONES,M.zones);fillList(GAME_AREAS,M.gameAreas);fillList(LABELS,M.labels);fillList(BULBS,M.bulbs);fillList(LIGHTS,M.lights);
  fillList(MEET_SEATS,M.seats);fillList(SPOTS,M.spots);
  for(const k of Object.keys(PROMPTS))delete PROMPTS[k];
  Object.assign(PROMPTS,M.prompts);
  fillProps();
  paintStatic();
}
useMap('v1');
{ // once every picture is in, the static map is drawn again with the LimeZu floor, wall and wall things
  const again=()=>{if(HR||!houseReady())return;HR=true;paintStatic()};
  for(const im of [ROOMS_IMG,...Object.values(HI)])if(!hOk(im))im.addEventListener('load',again);
  again();
  // the pack's lawn does not wait for the rest of the house's pictures
  if(!loadedLawn())void lawnReady.then(ok=>{if(ok)paintStatic()});
}

/* ---------- sound ---------- */
/* the ringtone of a poke: its four notes never overlap, so each peaks at this gain times the master gain (.55) and stays far from clipping */
const RING_GAIN=.3;
/* The five sound levels (0 to 1) share one master scale: 100% is 15 times the old top level (.55 master x gain 2), so every
   sound can be made much louder, and a limiter before the speakers keeps the sum from clipping. The default of each is 50%. */
const MASTER_TOP=.55*2*15;
/* the buses: effects, private chat (alert), house chat, ring (call, poke, bell) and a game invitation */
const BUS_NAMES=['fx','alert','house','ring','invite'];
/* the sound library: the same id is the same sound in every row of the mixer (names live in lib/sounds.ts) */
const NOTE_LIB={
  ring_trill:()=>RING_NOTES('trill'),ring_strong:()=>RING_NOTES('strong'),ring_soft:()=>RING_NOTES('orig'),
  chime_strong:()=>CHIME_NOTES('strong'),chime_high:()=>CHIME_NOTES('high'),chime_soft:()=>CHIME_NOTES('orig'),
  pop:()=>[{f:700,d:.08,delay:0,gain:.2,slide:500,kind:'strong'}],
  knock:()=>[]};
const RING_NOTES=kind=>[[784,.16,0],[988,.16,.2],[784,.16,.6],[988,.22,.8]].map(([f,d,delay])=>({f,d,delay,gain:RING_GAIN,kind}));
const CHIME_NOTES=kind=>[[659,.14,0],[880,.14,.13],[1175,.3,.26]].map(([f,d,delay])=>({f,d,delay,gain:.2,kind}));
const SOUND_IDS=Object.keys(NOTE_LIB);
/* how a kind changes the waveform of a sine note */
const KIND={orig:t=>t,bright:t=>t==='sine'?'triangle':t,strong:t=>t==='sine'?'square':t,high:t=>t==='sine'?'square':t,trill:t=>t==='sine'?'square':t};
const SFX=(()=>{let ac=null,lim=null,buses={},on=true,ringT,ringE,ringEl=null,ringElId='',ringBus='ring',ringQ,duck=1,lvl={fx:.5,alert:.5,house:.5,ring:.5,invite:.5},pickOf={alert:'chime_strong',house:'pop',ring:'ring_trill',invite:'ring_strong'};
  function ctx(){if(!ac){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;ac=new AC();lim=ac.createDynamicsCompressor();lim.threshold.value=-6;lim.knee.value=6;lim.ratio.value=20;lim.attack.value=.002;lim.release.value=.15;lim.connect(ac.destination);for(const k of BUS_NAMES){const g=ac.createGain();g.gain.value=MASTER_TOP*lvl[k];g.connect(lim);buses[k]=g}}if(ac.state==='suspended')ac.resume();return ac}
  const dest=bus=>buses[bus&&BUS_NAMES.includes(bus)?bus:'fx'];
  /* only the effects switch silences a sound: the chat alerts, the ring and the invitation follow their own levels */
  const muted=bus=>!on&&(!bus||bus==='fx');
  const clamp01=v=>Math.max(0,Math.min(1,+v||0));
  const setLvl=(k,v)=>{lvl[k]=clamp01(v);if(buses[k])buses[k].gain.value=MASTER_TOP*lvl[k];if(k===ringBus)level()};
  /* the ringing row's level, lowered (`duck`) once a call has rung for a while */
  const level=()=>{if(buses[ringBus])buses[ringBus].gain.value=MASTER_TOP*lvl[ringBus]*duck;if(ringEl)ringEl.volume=lvl[ringBus]*duck};
  /* A ring sound as a sound file (one burst, 1.8 s, made here from the same notes as the real one and normalized loud):
     played by an audio element while the audio context is not running yet. */
  function ringWav(id){const sr=16000,len=Math.floor(sr*1.8),mix=new Float32Array(len),notes=NOTE_LIB[id]?NOTE_LIB[id]():[];
    for(const n of notes){const loudKind=n.kind==='high'||n.kind==='trill',F=loudKind?n.f*2:n.f,D=n.d*(n.kind==='trill'?2.2:loudKind?1.5:1),square=KIND[n.kind||'orig']('sine')==='square',s0=Math.floor(n.delay*sr),s1=Math.min(len,Math.floor((n.delay+D)*sr));
      for(let i=s0;i<s1;i++){const t=(i-s0)/sr,ph=2*Math.PI*(F*(n.kind==='trill'&&Math.floor(t/.045)%2?1.26:1)*t+(n.slide?n.slide*t*t/(2*n.d):0)),w=Math.sin(ph),x=square?(w>=0?1:-1)*.5:w,env=loudKind?(t<D*.7?1:Math.exp(-9*(t-D*.7)/D)):Math.exp(-4*t/n.d);mix[i]+=x*env*n.gain}}
    if(id==='knock')for(let i=0;i<Math.floor(sr*.035);i++)mix[i]+=(Math.random()*2-1)*(1-i/(sr*.035))*.55;
    let peak=0;for(let i=0;i<len;i++)peak=Math.max(peak,Math.abs(mix[i]));const norm=peak>0?.9/peak:0;
    const buf=new ArrayBuffer(44+len*2),v=new DataView(buf),w=(o,t)=>{for(let i=0;i<t.length;i++)v.setUint8(o+i,t.charCodeAt(i))};w(0,'RIFF');v.setUint32(4,36+len*2,true);w(8,'WAVEfmt ');v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);v.setUint32(24,sr,true);v.setUint32(28,sr*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);w(36,'data');v.setUint32(40,len*2,true);
    for(let i=0;i<len;i++)v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,mix[i]*norm))*32767),true);return new Blob([buf],{type:'audio/wav'})}
  function ringFile(){try{const id=pickOf[ringBus];if(!ringEl||ringElId!==id){if(ringEl)ringEl.pause();ringEl=new Audio(URL.createObjectURL(ringWav(id)));ringEl.loop=true;ringElId=id}ringEl.volume=lvl[ringBus]*duck;const p=ringEl.play();if(p&&p.catch)p.catch(()=>{})}catch{}}
  function ringFileStop(){try{if(ringEl){ringEl.pause();ringEl.currentTime=0}}catch{}}
  /* a bright, held note an octave up in the band the ear hears best; trill = a phone-style warble */
  function loud(bus,kind,f,d,gain,delay){const a=ac,t0=a.currentTime+delay,D=d*(kind==='trill'?2.2:1.5),F=f*2,g=a.createGain(),lp=a.createBiquadFilter();lp.type='lowpass';lp.frequency.value=F*3;g.gain.setValueAtTime(0,t0);g.gain.linearRampToValueAtTime(gain*.5,t0+.005);g.gain.setValueAtTime(gain*.5,t0+D*.7);g.gain.exponentialRampToValueAtTime(.0001,t0+D);const o=a.createOscillator();o.type='square';o.frequency.setValueAtTime(F,t0);if(kind==='trill')for(let x=0,i=0;x<D;x+=.045,i++)o.frequency.setValueAtTime(i%2?F*1.26:F,t0+x);o.connect(lp).connect(g).connect(dest(bus));o.start(t0);o.stop(t0+D+.03)}
  function tone(f,d,{type='square',gain=.12,slide=0,delay=0,bus,kind='orig'}={}){if(muted(bus))return;const a=ctx();if(!a)return;if((kind==='high'||kind==='trill')&&type==='sine'&&!slide)return loud(bus,kind,f,d,gain,delay);const t=a.currentTime+delay,o=a.createOscillator(),g=a.createGain(),ty=KIND[kind](type);o.type=ty;o.frequency.setValueAtTime(f,t);if(slide)o.frequency.linearRampToValueAtTime(Math.max(30,f+slide),t+d);const sq=ty==='square'&&type==='sine',gg=sq?gain*.45:ty==='triangle'&&type==='sine'?gain*.9:gain;g.gain.setValueAtTime(gg,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);let n=o.connect(g);if(sq){const lp=a.createBiquadFilter();lp.type='lowpass';lp.frequency.value=f*4;n=n.connect(lp)}n.connect(dest(bus));o.start(t);o.stop(t+d+.02)}
  function noise(d,{hp=800,lp=9000,gain=.3,delay=0,bus}={}){if(muted(bus))return;const a=ctx();if(!a)return;const t=a.currentTime+delay,len=Math.max(1,Math.floor(a.sampleRate*d)),b=a.createBuffer(1,len,a.sampleRate),ch=b.getChannelData(0);for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*(1-i/len);const s=a.createBufferSource();s.buffer=b;const h=a.createBiquadFilter();h.type='highpass';h.frequency.value=hp;const l=a.createBiquadFilter();l.type='lowpass';l.frequency.value=lp;const g=a.createGain();g.gain.value=gain;s.connect(h).connect(l).connect(g).connect(dest(bus));s.start(t)}
  function bp(d,{f=2000,q=1,gain=.3,delay=0,att=.004}={}){if(muted())return;const a=ctx();if(!a)return;const t=a.currentTime+delay,len=Math.max(1,Math.floor(a.sampleRate*(d+att))),b=a.createBuffer(1,len,a.sampleRate),ch=b.getChannelData(0);for(let i=0;i<len;i++)ch[i]=Math.random()*2-1;const s=a.createBufferSource();s.buffer=b;const fl=a.createBiquadFilter();fl.type='bandpass';fl.frequency.value=f;fl.Q.value=q;const g=a.createGain();g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(gain,t+att);g.gain.exponentialRampToValueAtTime(.0001,t+att+d);s.connect(fl).connect(g).connect(dest());s.start(t);s.stop(t+att+d+.02)}
  /* one sound of the library on a bus; `knock` is noise plus a thump, the rest are notes */
  function play(id,bus){const mk=NOTE_LIB[id];if(!mk)return;if(id==='knock'){noise(.035,{hp:300,lp:1800,gain:.55,bus});tone(190,.05,{type:'sine',gain:.16,bus});return}for(const n of mk())tone(n.f,n.d,{type:'sine',gain:n.gain,slide:n.slide||0,delay:n.delay,bus,kind:n.kind})}
  return{ctx,tone,
    /* the effects switch (on) silences the game and effect sounds only: the chat alerts and the ring follow their own levels */
    /* the levels (0 to 1, 50% by default) of the game and effect sounds, the chat alerts, the house chat, the ring (call, poke, bell) and the game invitation */
    get volume(){return lvl.fx},set volume(v){setLvl('fx',v)},
    get alertVolume(){return lvl.alert},set alertVolume(v){setLvl('alert',v)},
    get houseVolume(){return lvl.house},set houseVolume(v){setLvl('house',v)},
    get ringVolume(){return lvl.ring},set ringVolume(v){setLvl('ring',v)},
    get inviteVolume(){return lvl.invite},set inviteVolume(v){setLvl('invite',v)},
    /* the sound each row plays (an id of the library) */
    pick(bus){return pickOf[bus]},setPick(bus,id){if(bus in pickOf&&NOTE_LIB[id]){pickOf[bus]=id;if(ringT!==undefined&&bus===ringBus&&ringEl)ringFile()}},
    play,
    get on(){return on},set on(v){on=v},
    // table sounds, made from band-passed noise so they sound like paper and clay rather than a game console
    card(delay=0){bp(.15,{f:2600,q:.6,gain:.32,att:.035,delay});bp(.025,{f:1500,q:1.2,gain:.35,delay:delay+.13})},
    flip(delay=0){bp(.022,{f:4200,q:1.4,gain:.5,delay});bp(.07,{f:2300,q:.8,gain:.18,att:.01,delay:delay+.015})},
    chip(delay=0){const f=3600+Math.random()*900;bp(.016,{f,q:5,gain:.9,delay});bp(.012,{f:f*1.3,q:6,gain:.45,delay:delay+.028})},
    chips(){for(let i=0;i<7;i++)SFX.chip(i*.045+Math.random()*.04)},
    sweep(){bp(.32,{f:1400,q:.5,gain:.28,att:.08})},
    cut(){bp(.2,{f:2200,q:.5,gain:.25,att:.05});bp(.03,{f:1200,q:1,gain:.45,delay:1.38});bp(.025,{f:1600,q:1,gain:.3,delay:1.84})},
    riffle(){bp(.3,{f:1800,q:.5,gain:.2,att:.05});for(let i=0;i<40;i++)bp(.012,{f:3000+Math.random()*2500,q:2,gain:.5,delay:.6+i*.038+Math.random()*.01});bp(.03,{f:1300,q:1,gain:.45,delay:2.3});bp(.03,{f:1500,q:1,gain:.35,delay:2.5})},
    tap(delay=0){noise(.04,{hp:150,lp:900,gain:.8,delay});tone(120,.07,{type:'sine',slide:-30,gain:.18,delay})},
    win(){[523,659,784,1047].forEach((f,i)=>tone(f,.14,{delay:i*.08,gain:.1}))},lose(){tone(330,.18,{slide:-120,gain:.08});tone(247,.25,{slide:-80,gain:.08,delay:.16})},
    whoosh(){noise(.22,{hp:400,lp:2500,gain:.16})},splat(){noise(.16,{hp:80,lp:900,gain:.5});tone(200,.14,{type:'sine',slide:-140,gain:.18})},
    bonk(){noise(.07,{hp:200,lp:1600,gain:.6});tone(160,.1,{slide:-70,gain:.14})},
    /* fight mode: a blow landing. soft = fists and pillows, hard = bats, pans and blades, zap = shots, guard = a blow stopped */
    hit(kind){if(kind==='hard'){noise(.06,{hp:300,lp:2600,gain:.7});tone(130,.12,{slide:-60,gain:.2})}else if(kind==='zap'){noise(.05,{hp:1500,lp:5000,gain:.35});tone(620,.09,{type:'square',slide:-420,gain:.07})}else if(kind==='guard'){noise(.04,{hp:900,lp:2400,gain:.3});tone(300,.06,{type:'triangle',gain:.1})}else{noise(.05,{hp:150,lp:900,gain:.55});tone(190,.08,{type:'sine',slide:-80,gain:.16})}},pop(){tone(700,.08,{type:'sine',slide:500,gain:.12})},ting(){tone(1320,.12,{type:'sine',gain:.05,kind:'strong'});tone(1760,.08,{type:'sine',gain:.025,delay:.02,kind:'strong'})},knock(){noise(.035,{hp:300,lp:1800,gain:.55});tone(190,.05,{type:'sine',gain:.16})},ring(maxMs=12000,bus='ring',quietAfter=0){SFX.stopRing();ringBus=bus==='invite'?'invite':'ring';const burst=()=>{/* a context that is not running (no touch yet, or the tab was in the background) would hold the notes back and play them all at once later: ring from a file meanwhile, and try again at the next burst */const a=ctx();if(!a||a.state!=='running'){ringFile();return}ringFileStop();play(pickOf[ringBus],ringBus)};burst();document.body.dataset.ringing='1';ringT=setInterval(burst,1800);ringE=maxMs?setTimeout(()=>SFX.stopRing(),maxMs):undefined;if(quietAfter)ringQ=setTimeout(()=>{duck=.3;level()},quietAfter)},stopRing(only){if(only&&only!==ringBus)return;clearInterval(ringT);clearTimeout(ringE);clearTimeout(ringQ);ringT=ringE=ringQ=undefined;if(duck!==1){duck=1;level()}ringFileStop();delete document.body.dataset.ringing},get ringing(){return ringT!==undefined},chatPop(){play(pickOf.house,'house')},chatChime(){play(pickOf.alert,'alert')},chime(){tone(659,.14,{type:'sine',gain:.13,bus:'alert'});tone(880,.14,{type:'sine',gain:.13,bus:'alert',delay:.13});tone(1175,.3,{type:'sine',gain:.1,bus:'alert',delay:.26})}}})();
const Radio=(()=>{const N={A4:440,C5:523.25,D5:587.33,E5:659.25,G5:783.99,A5:880,C3:130.81,D3:146.83,E3:164.81,G2:98,G3:196,A2:110};
  const mel=['E5','G5','A5','G5','E5','D5','C5','D5','E5',0,'G5','E5','D5','C5','A4',0,'C5','D5','E5','G5','A5','G5','E5','D5','E5','G5','E5','D5','C5',0,'C5',0];
  const bass=['C3','G3','A2','E3','C3','G3','G2','D3'];let timer=null,i=0;
  function step(){const n=mel[i%mel.length];if(n)SFX.tone(N[n],.2,{type:'square',gain:.035});if(i%4===0)SFX.tone(N[bass[Math.floor(i/4)%bass.length]],.5,{type:'triangle',gain:.07});i++}
  return{toggle(){if(timer){clearInterval(timer);timer=null}else{i=0;step();timer=setInterval(step,230)}return !!timer}}})();
/* ---------- generated people ---------- */
function hashStr(s){let h=2166136261;s=String(s);for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return h>>>0}
function shade(hex,k){const n=parseInt(hex.slice(1),16);return '#'+[(n>>16)&255,(n>>8)&255,n&255].map(v=>clamp(Math.round(v*k),0,255).toString(16).padStart(2,'0')).join('')}
const PANTS=['#3A3F4C','#2F3A5C','#4B5A3A','#33384A'];
/** Register (or refresh) a person drawn from palette colours. Clears cached sprites when the look changes. */
function setPerson(pid,name,c){const prev=PEOPLE[pid];const p={name,skin:c.skin,hair:c.hair,hairStyle:c.style,shirt:c.shirt,shirt2:shade(c.shirt,.78),pants:PANTS[hashStr(pid)%4],pattern:c.pattern==='none'?undefined:c.pattern,bg:shade(c.shirt,.9)};
  const same=prev&&prev.skin===p.skin&&prev.hair===p.hair&&prev.hairStyle===p.hairStyle&&prev.shirt===p.shirt&&prev.pattern===p.pattern;
  PEOPLE[pid]=p;if(!same){for(const k of [...spriteCache.keys()])if(k.startsWith(pid+'|'))spriteCache.delete(k);delete porCache[pid]}return p}
/* one icon per decor-catalog category (the key is dc-<DecorCat>) */
Object.assign(STROKE,{
 'dc-boardgame':'<rect x="4" y="7" width="11" height="14" rx="2"/><path d="M9 3.5h8.5a2 2 0 0 1 2 2V17"/>',
 'dc-furniture':'<path d="M5 11V8a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v3M3.5 13a1.5 1.5 0 0 1 3 0v2h11v-2a1.5 1.5 0 0 1 3 0v4h-17zM6 20v-1M18 20v-1"/>',
 'dc-seat':'<path d="M7 3.5v9.5h11v-3M7 13l-1.5 7.5M18 13l1.5 7.5M7 8.5h6"/>',
 'dc-light':'<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.6 1 1.2 1 2.1h5c0-.9.3-1.5 1-2.1A6 6 0 0 0 12 3z"/>',
 'dc-plant':'<path d="M5 19c0-8 5-13 15-14 0 10-5 15-13 15M5 19c2-5 5-8 9-10"/>',
 'dc-rug':'<rect x="3.5" y="6.5" width="17" height="11" rx="2"/><path d="M7 10h10M7 14h10"/>',
 'dc-wall':'<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.8"/><path d="M21 16l-5-5-8 8"/>',
 'dc-deco':'<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
 'dc-bedroom':'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
 'dc-bath':'<path d="M3.5 12h17v2a5 5 0 0 1-5 5h-7a5 5 0 0 1-5-5zM6 12V6a2 2 0 0 1 4 0M7 19l-1 2M17 19l1 2"/>',
 'dc-kitchen':'<path d="M5 10h14v7a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3zM3 10h18M9 6c0-1.5 1-1.5 1-3M14 6c0-1.5 1-1.5 1-3"/>',
 'dc-office':'<rect x="3.5" y="7.5" width="17" height="12" rx="2.5"/><path d="M9 7.5v-2h6v2M3.5 13h17"/>',
 'dc-school':'<path d="M12 6c-2-1.5-5-2-8-1.5v13c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5v-13c-3-.5-6 0-8 1.5zM12 6v13"/>',
 'dc-music':'<path d="M9 18V5l10-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
 'dc-sport':'<path d="M6.5 7v10M17.5 7v10M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
 'dc-art':'<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.5 0 2-1 1.5-2s0-2 1.5-2h2a3 3 0 0 0 3-3c0-5-3.5-10-8-10z"/><circle cx="8" cy="11" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/>',
 'dc-festival':'<path d="M4 20L9 7l8 8z"/><path d="M14 4c1 1 1 2 0 3M19 9c1 0 2 0 3-1"/>',
 'dc-shop':'<path d="M5 8h14l-1 12H6zM9 8V6.5a3 3 0 0 1 6 0V8"/>',
 'dc-medical':'<rect x="3.5" y="3.5" width="17" height="17" rx="3"/><path d="M12 8v8M8 12h8"/>',
 'dc-studio':'<rect x="3" y="6" width="13" height="12" rx="3"/><path d="M16 10.5l5-3v9l-5-3"/>',
 'dc-museum':'<path d="M3.5 9L12 4l8.5 5zM6 10v7M10 10v7M14 10v7M18 10v7M3.5 20.5h17"/>',
 'dc-toy':'<rect x="3" y="8" width="18" height="10" rx="4"/><path d="M8 11v4M6 13h4M15.5 12h.01M18 14h.01"/>',
 'dc-jail':'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 4v16M15 4v16"/>',
 'dc-farm':'<path d="M3.5 20.5V10L12 4l8.5 6v10.5zM9 20.5v-6h6v6M9 14.5l6 6M15 14.5l-6 6"/>',
 'dc-crop':'<path d="M12 21V8M12 8c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4zM12 8c2.5 0 4-1.5 4-4-2.5 0-4 1.5-4 4zM12 14c-2.5 0-4-1.5-4-4 2.5 0 4 1.5 4 4zM12 14c2.5 0 4-1.5 4-4-2.5 0-4 1.5-4 4z"/>',
 'dc-craft':'<path d="M14 4l6 6-2.5 2.5-6-6zM12 9l-8.5 8.5a1.8 1.8 0 0 0 2.5 2.5L14.5 11.5"/>',
 'dc-vehicle':'<path d="M5 16.5H3.5V12l2-5h13l2 5v4.5H19M5 12h14M9 16.5h6"/><circle cx="7" cy="16.5" r="2"/><circle cx="17" cy="16.5" r="2"/>',
'dc-pet':'<circle cx="6.5" cy="11" r="1.8"/><circle cx="10" cy="6.5" r="1.8"/><circle cx="15" cy="6.5" r="1.8"/><circle cx="18" cy="11" r="1.8"/><path d="M12.5 12c-3 0-5.5 3-5.5 5.5 0 1.8 1.5 2.5 3 2.2 1-.2 1.6-.5 2.5-.5s1.6.3 2.5.5c1.5.3 3-.4 3-2.2 0-2.5-2.5-5.5-5.5-5.5z"/>',
'dc-city':'<path d="M4 20V9h6v11M10 20V4h6v16M16 20v-8h4v8M3 20h18M12.5 8h1M12.5 12h1"/>',
'dc-camp':'<path d="M3 19.5L12 5l9 14.5zM12 5v14.5M9 19.5l3-5 3 5"/>',
'dc-beach':'<path d="M12 21V9M4 9a8 8 0 0 1 16 0zM3 21h18"/>',
'dc-grave':'<path d="M7 20V9a5 5 0 0 1 10 0v11zM12 8v6M9.5 10.5h5M4 20h16"/>',
'dc-station':'<rect x="6" y="4" width="12" height="12" rx="3"/><path d="M6 11h12M9 20l2-4M15 20l-2-4M9.5 13.5h.01M14.5 13.5h.01"/>',
'dc-military':'<path d="M12 3l2.5 5.5 6 .8-4.4 4.1 1.1 6-5.2-2.9-5.2 2.9 1.1-6L3.5 9.3l6-.8z"/>',
'dc-building':'<path d="M3.5 20.5V11L12 4l8.5 7v9.5zM9.5 20.5v-6h5v6M12 9.5h.01"/>',
'dc-garden':'<path d="M12 21v-9M12 12c-3 0-5-2-5-5 3 0 5 2 5 5zM12 12c3 0 5-2 5-5-3 0-5 2-5 5zM6 21h12"/>',
'dc-animal':'<circle cx="6.5" cy="11" r="1.8"/><circle cx="10" cy="6.5" r="1.8"/><circle cx="15" cy="6.5" r="1.8"/><circle cx="18" cy="11" r="1.8"/><path d="M12.5 12c-3 0-5.5 3-5.5 5.5 0 1.8 1.5 2.5 3 2.2 1-.2 1.6-.5 2.5-.5s1.6.3 2.5.5c1.5.3 3-.4 3-2.2 0-2.5-2.5-5.5-5.5-5.5z"/>',
 'dc-fence':'<path d="M4 20V8l2-2 2 2v12M10 20V8l2-2 2 2v12M16 20V8l2-2 2 2v12M3 12h18M3 16h18"/>',
});
export {INK,STROKE,BM,svgRows,icon,SV,SUIT_SVG,mk,rectFn,grass,disc,outline,sprite2,mulberry32,PEOPLE,sprite,spriteAnim,setPersonLz,lzReady,lzKey,lzFull,lzTrim,onLz,porSrc,portrait,DOG,setPerson,shade,hashStr,
  TV,TVX,tvKey,tvPic,WW,WH,FX0,FY0,FX1,FY1,MAP,useMap,placesOf,STATIC,PROPS,SOLIDS,ZONES,GAME_AREAS,UNDER,YARD,LABELS,BULBS,LIGHTS,PROMPTS,SFX,SOUND_IDS,Radio,MEET_SEATS,MEET_EXIT,SPOTS};
