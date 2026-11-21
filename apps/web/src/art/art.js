// Pixel art drawn in code — no image, sprite or sound files. Original artwork made for ตั้งวง
// (ported from the v3 prototype in docs/design/mockups/tangwong-ui.html). Plain JS on purpose: it is
// asset data written as drawing commands; the typed API lives in art.d.ts.
/* eslint-disable */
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
 minus:'<path d="M5 12h14"/>',
 close:'<path d="M6 6l12 12M18 6L6 18"/>',
 search:'<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
 invite:'<circle cx="9" cy="8" r="4"/><path d="M3 20a6 6 0 0 1 12 0M19 8v6M16 11h6"/>',
 friends:'<circle cx="9" cy="8" r="4"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0M16 4.2a4 4 0 0 1 0 7.6M21.5 20a6.5 6.5 0 0 0-3.5-5.8"/>',
 compass:'<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
 gear:'<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M2.5 12h3M18.5 12h3M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
 help:'<circle cx="12" cy="12" r="9"/><path d="M9.5 9.2a2.6 2.6 0 1 1 3.6 2.4c-.7.3-1.1.9-1.1 1.6v.5M12 17h.01"/>',
 play:'<path d="M8 5l11 7-11 7z" fill="currentColor"/>',
 pause:'<path d="M9 5v14M15 5v14" stroke-width="3"/>',
 sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M2.5 12h2M19.5 12h2M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
 moon:'<path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
 target:'<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
 pin:'<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
 lock:'<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
 shield:'<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
 speaker:'<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4.5 4.5 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
 list:'<path d="M9 6h12M9 12h12M9 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
 menu:'<path d="M4 6h16M4 12h16M4 18h16"/>',
 back:'<path d="M19 12H5M11 6l-6 6 6 6"/>',
 send:'<path d="M21 3L10 14M21 3l-7 18-4-7-7-4z"/>',
 phone:'<path d="M5 3.5h3.5l2 5-2.5 1.6a11 11 0 0 0 5 5l1.6-2.5 5 2V18a2.5 2.5 0 0 1-2.5 2.5A16.5 16.5 0 0 1 2.5 6 2.5 2.5 0 0 1 5 3.5z"/>',
 clip:'<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8-8a3.3 3.3 0 0 1 4.7 4.7l-8 8a1.7 1.7 0 0 1-2.4-2.4l7.3-7.3"/>',
 hand:'<path d="M7 12.5V6.5a1.5 1.5 0 0 1 3 0V11M10 11V4.5a1.5 1.5 0 0 1 3 0V11M13 11V5.5a1.5 1.5 0 0 1 3 0V12M16 12V8.5a1.5 1.5 0 0 1 3 0V14a7 7 0 0 1-7 7h-.5a7 7 0 0 1-5.6-2.8L3.6 15a1.6 1.6 0 0 1 2.5-2L7 14"/>',
 folder:'<path d="M3 6.5A1.5 1.5 0 0 1 4.5 5h4.2l2 2.5h8.8A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z"/>',
 minimize:'<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>',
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
 note:'<path d="M4 4h16v11l-5 5H4z"/><path d="M15 20v-5h5"/>',
 pen:'<path d="M4 20l1-5L16 4l4 4L9 19z"/><path d="M14 6l4 4"/>',
 eraser:'<path d="M8 20h12M5 15l9-9 5 5-8 8H8z"/>',
 trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
 door:'<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h10"/>',
 flag:'<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
 coffee:'<path d="M4 9h12v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M16 10h2a2.5 2.5 0 0 1 0 5h-2M8 3v3M12 3v3"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
 live:'<path d="M5 12.5a10 10 0 0 1 14 0M8 15.5a5.5 5.5 0 0 1 8 0M12 19h.01"/>',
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
  const key=pid+'|'+dir+'|'+frame+'|'+(sit?1:0);let c=spriteCache.get(key);if(c)return c;
  const base=mk(18,25),g=base.getContext('2d');g.translate(1,1);
  if(dir==='right'){g.translate(16,0);g.scale(-1,1);drawPerson(rectFn(g),PEOPLE[pid],'left',frame,sit)}
  else drawPerson(rectFn(g),PEOPLE[pid],dir,frame,sit);
  c=outline(base);spriteCache.set(key,c);return c;
}
const DOGFACE=sprite2(16,13,R=>{R(1,0,3,6,'#7A5230');R(12,0,3,6,'#7A5230');R(3,1,10,9,'#F4EEE2');R(4,3,4,4,'#9A6A40');R(5,4,1,2,INK);R(10,4,1,2,INK);R(7,7,2,2,INK);R(8,9,1,1,'#E77D8A');R(4,10,8,3,'#F4EEE2')},INK);
const porCache={};
function porSrc(pid){if(porCache[pid])return porCache[pid];let c;if(pid==='dang'){c=DOGFACE}else{c=mk(18,15);c.getContext('2d').drawImage(sprite(pid,'down',0,false),0,0,18,15,0,0,18,15)}porCache[pid]=c;return c}
function portrait(pid){const s=porSrc(pid),c=mk(s.width,s.height);c.getContext('2d').drawImage(s,0,0);c.style.setProperty('--pbg',PEOPLE[pid].bg);c.setAttribute('aria-hidden','true');return c}
/* ---------- props ---------- */
const DOG=[0,1].map(f=>sprite2(22,12,R=>{const b='#F4EEE2',p='#7A5230';R(0,5,3,2,b);R(3,3-f,13,7+f,b);R(6,3-f,4,3,p);R(11,6,3,3,p);R(15,3,6,7,b);R(17,2,3,3,p);R(18,6,2,1,INK);R(20,7,1,1,INK);R(5,9,3,2,b);R(12,9,3,2,b)},INK));
const FAN=[0,1].map(f=>sprite2(14,24,(R,g)=>{disc(g,7,20,4,'#8C929A');disc(g,7,19,3,'#A9AFB7');R(6,10,2,10,'#B9BEC4');disc(g,7,6,6,'#3F6FB5');disc(g,7,6,5,'#DCE6F2');
  if(f===0){R(6,1,2,11,'#7E9CC9');R(1,5,11,2,'#7E9CC9')}else{for(let i=-3;i<=3;i++){R(6+i,5+i,2,2,'#7E9CC9');R(6+i,5-i,2,2,'#7E9CC9')}}R(6,5,2,2,INK)},INK));
const PILLAR=sprite2(16,30,R=>{R(3,0,10,26,'#9C6B42');R(3,0,2,26,'#B88458');R(11,0,2,26,'#7A5232');for(let y=5;y<24;y+=7)R(5,y,5,1,'#8A5C38');R(3,0,10,3,'rgba(0,0,0,.2)');R(1,23,14,7,'#CFCFC8');R(1,23,14,2,'#E2E2DC');R(1,29,14,1,'#A8A8A0')});
const TVCAB=sprite2(64,48,R=>{for(let i=0;i<5;i++){R(30-i,6-i,1,1,'#9A9AA2');R(34+i,6-i,1,1,'#9A9AA2')}R(25,1,1,1,'#C9C9D0');R(39,1,1,1,'#C9C9D0');
  R(12,26,40,2,'#F2EEE4');R(16,6,32,22,'#3A3A44');R(16,6,32,2,'#55555F');R(18,8,26,17,'#26262C');R(19,9,24,15,'#1E2A22');R(44,9,3,14,'#2A2A30');R(45,11,1,1,'#C9C9C9');R(45,15,1,1,'#C9C9C9');
  R(0,28,64,20,'#7A4E2B');R(0,28,64,2,'#9A6A3E');R(4,33,26,11,'#6A4224');R(34,33,26,11,'#6A4224');R(16,38,2,2,'#E7C46A');R(46,38,2,2,'#E7C46A');R(0,46,64,2,'#5A3820')});
const CABINET=sprite2(32,42,R=>{R(0,0,32,36,'#9B6A3E');R(0,0,32,3,'#B07A48');R(3,5,12,27,'#CFD3C8');R(17,5,12,27,'#CFD3C8');
  for(let y=6;y<32;y+=2)for(let x=4;x<15;x+=2){R(x,y,1,1,'#A9AEA2');R(x+14,y,1,1,'#A9AEA2')}R(14,16,2,4,'#6E4A2A');R(16,16,2,4,'#6E4A2A');
  R(2,36,3,4,'#6E4A2A');R(27,36,3,4,'#6E4A2A');R(0,39,7,3,'#D9E6EE');R(1,39,5,1,'#7FB3D5');R(25,39,7,3,'#D9E6EE');R(26,39,5,1,'#7FB3D5')});
const JAR=sprite2(24,26,(R,g)=>{disc(g,12,15,10,'#6B3A22');disc(g,12,15,9,'#7E4529');disc(g,8,11,3,'#9A5A36');for(let x=4;x<21;x+=3){R(x,15+((x/3)%2?1:-1),2,1,'#D9A94B')}R(6,19,12,1,'#5A2E1A');disc(g,12,5,6,'#5A2E1A');disc(g,12,4,5,'#A9AFB5');R(9,3,6,1,'#C9CED3');R(14,1,6,3,'#D9D9DF');R(19,2,3,1,'#B9B9C0')});
const MOTO=sprite2(18,42,(R,g)=>{R(6,0,6,8,'#222');R(7,1,4,6,'#444');R(0,8,18,2,'#3A3A40');R(0,8,2,2,'#111');R(16,8,2,2,'#111');R(7,10,4,2,'#F2E3B0');R(4,12,10,20,'#C8372D');R(4,12,10,2,'#E0574A');R(5,18,8,12,'#2A2A2A');disc(g,9,22,4,'#F2F2EC');R(6,22,7,2,'#2D4BA0');R(5,32,8,3,'#C8372D');R(6,34,6,8,'#222');R(7,35,4,6,'#444')});
const STAIRS=sprite2(36,128,R=>{R(0,0,4,128,'#5E3A1F');R(32,0,4,128,'#5E3A1F');for(let y=0;y<128;y+=10){R(4,y,28,8,'#8E5C34');R(4,y,28,2,'#A06A3C');R(4,y+8,28,2,'#4E301A')}R(4,0,28,14,'rgba(0,0,0,.35)');R(0,0,36,4,'rgba(0,0,0,.3)')});
const BANANA=sprite2(30,40,R=>{R(13,18,4,22,'#7E9A3E');R(13,18,1,22,'#93B24C');R(15,24,1,16,'#6A8434');
  const leaf=(x,y,dx,dy,n,c)=>{for(let i=0;i<n;i++)R(x+i*dx,y+i*dy,3,3,c)};
  leaf(13,17,-1,-1,11,'#3F8A34');leaf(15,17,1,-1,11,'#4FA040');leaf(14,15,0,-1,14,'#3F8A34');leaf(12,19,-1,0,12,'#4FA040');leaf(16,19,1,0,11,'#3F8A34');leaf(12,21,-1,1,6,'#5BAF4A');
  R(17,22,4,6,'#C9C24A');R(18,23,2,4,'#DCD45E')});
const MEETTABLE=sprite2(96,30,(R,g)=>{R(0,4,96,22,'#7A4E2B');R(0,4,96,2,'#9A6A3E');R(0,24,96,4,'#5E3A1F');R(2,28,4,2,'#4A2E18');R(90,28,4,2,'#4A2E18');
  R(6,8,16,10,'#B9BEC4');R(7,9,14,7,'#2A3550');R(8,10,12,5,'#4A79C9');R(5,18,18,2,'#8C929A');
  R(70,9,16,10,'#B9BEC4');R(71,10,14,7,'#2A3550');R(72,11,12,5,'#3DAA6A');R(69,19,18,2,'#8C929A');
  R(36,10,10,13,'#F5F1E8');R(38,12,6,1,'#9A9A9A');R(38,14,5,1,'#9A9A9A');R(38,16,6,1,'#9A9A9A');R(48,8,9,12,'#FFE58A');
  disc(g,30,20,2,'#F2F2EC');R(30,19,1,1,'#7A4E2B');disc(g,62,10,2,'#F2F2EC');R(62,9,1,1,'#7A4E2B')});
const MANGO=sprite2(56,60,(R,g)=>{R(25,36,7,24,'#6E4A2A');R(25,36,2,24,'#86603A');disc(g,28,22,21,'#2E6E2E');disc(g,18,18,11,'#3C8A38');disc(g,38,20,11,'#3C8A38');disc(g,28,12,10,'#4DA046');disc(g,22,28,8,'#357F33');
  [[14,24],[36,14],[30,30],[42,26],[20,12]].forEach(([x,y])=>{R(x,y,2,3,'#E2B53A');R(x,y,1,1,'#F2D06A')})});

function drawMat(g,x,y,w,h){const R=rectFn(g);R(x,y,w,h,'#D9B862');
  for(let yy=0;yy<h;yy+=2)for(let xx=((yy/2)%2)*2;xx<w;xx+=4)R(x+xx,y+yy,2,2,'#CDA950');
  const band=by=>{for(let xx=0;xx<w;xx+=2){R(x+xx,y+by,2,2,(xx/2)%2?'#B5452F':'#3E7D4F');R(x+xx,y+by+2,2,1,(xx/2)%2?'#3E7D4F':'#B5452F')}};
  band(Math.round(h*.16));band(Math.round(h*.8)-3);
  R(x,y,w,1,'#A5843A');R(x,y+h-1,w,1,'#A5843A');R(x,y,1,h,'#A5843A');R(x+w-1,y,1,h,'#A5843A');R(x+1,y+h,w-1,2,'rgba(0,0,0,.2)')}
function miniCard(R,x,y,red,back){if(back){R(x,y,5,7,'#B33A2C');R(x+1,y+1,3,5,'#D9705E');return}R(x,y,5,7,'#F5F1E8');R(x,y+6,5,1,'#D3CBBB');R(x+2,y+3,1,1,red?'#C8372D':INK);R(x+1,y+1,1,1,red?'#C8372D':INK)}
function slipper(R,x,y){R(x,y,3,6,'#F2F2EC');R(x,y+1,1,1,'#2F64C8');R(x+2,y+1,1,1,'#2F64C8');R(x+1,y+2,1,1,'#2F64C8')}
/* ---------- world map ---------- */
const TV={on:false,cv:null};
const WW=944,WH=448,FX0=80,FY0=64,FX1=624,FY1=352;
const PILLARS=[[6,6],[16,6],[27,6],[37,6],[6,13],[16,13],[21,13],[27,13],[37,13],[6,20],[16,20],[27,20],[37,20]];
function buildStatic(){
  const c=mk(WW,WH),g=c.getContext('2d'),R=rectFn(g),rnd=mulberry32(11);
  R(0,0,WW,WH,'#86C25E');
  for(let i=0;i<1500;i++){R(rnd()*WW|0,rnd()*WH|0,1,2,rnd()<.55?'#78B352':'#9AD271')}
  for(let i=0;i<70;i++){R(rnd()*WW|0,rnd()*WH|0,1,1,['#F4E3A1','#F2A7B6','#FFFFFF'][rnd()*3|0])}
  R(312,FY1,64,WH-FY1,'#C9A36C');for(let i=0;i<140;i++)R(312+rnd()*64|0,FY1+rnd()*(WH-FY1)|0,1,1,rnd()<.5?'#B48C57':'#D8B47E');
  g.fillStyle='rgba(30,60,30,.22)';g.fillRect(FX0-8,FY0-4,FX1-FX0+16,FY1-FY0+12);
  R(FX0,FY0,FX1-FX0,FY1-FY0,'#E3D8C4');
  for(let i=0;i<2800;i++)R(FX0+rnd()*(FX1-FX0)|0,FY0+rnd()*(FY1-FY0)|0,1,1,rnd()<.5?'#D7CBB3':'#EDE4D3');
  for(let x=FX0+48;x<FX1;x+=48)R(x,FY0,1,FY1-FY0,'#D2C5AC');
  for(let y=FY0+48;y<FY1;y+=48)R(FX0,y,FX1-FX0,1,'#D2C5AC');
  for(let k=0;k<8;k++){let x=FX0+rnd()*(FX1-FX0)|0,y=FY0+rnd()*(FY1-FY0)|0;for(let s=0;s<14;s++){R(x,y,1,1,'#CBBCA0');x+=rnd()<.7?1:0;y+=rnd()<.5?1:0}}
  // back wall
  R(FX0-4,18,FX1-FX0+8,6,'#7A5234');R(FX0,24,FX1-FX0,40,'#B5845A');
  for(let x=FX0;x<FX1;x+=8){R(x,24,1,40,'#93673F');R(x+1,24,1,40,'#C59670')}
  R(FX0,24,FX1-FX0,2,'rgba(0,0,0,.25)');R(FX0,60,FX1-FX0,4,'#8A5E3B');R(FX0,FY0,FX1-FX0,5,'rgba(0,0,0,.16)');
  R(112,30,14,18,'#F5F1E8');R(112,30,14,5,'#C8372D');for(let i=0;i<4;i++)for(let j=0;j<3;j++)R(114+i*3,38+j*3,2,1,'#9A9A9A');
  disc(g,150,38,7,'#3A2414');disc(g,150,38,6,'#EDE6D6');R(150,34,1,4,INK);R(150,38,3,1,INK);
  R(222,46,30,3,'#5C391D');R(226,36,22,10,'#C8372D');R(228,38,8,6,'#3A2A2A');R(240,38,6,2,'#F2E3B0');R(240,42,6,1,'#F2E3B0');R(246,28,1,8,'#9A9A9A');
  R(290,30,30,16,'#3A2414');for(let i=0;i<7;i++)R(292+i*4,30,2,16,'#8B5C35');
  disc(g,384,42,12,'#A9853F');disc(g,384,42,11,'#C9A35E');disc(g,384,42,8,'#D8B46E');for(let i=0;i<10;i++)R(378+((i*5)%12),36+((i*7)%12),1,1,'#B48C4A');
  R(441,26,2,22,'#7A5A30');for(let i=0;i<7;i++)R(436+i*2,48,1,14-Math.abs(3-i),'#B7975A');
  // mat A (pok deng)
  drawMat(g,128,112,112,80);
  disc(g,184,153,15,'#5E3A1F');disc(g,184,151,15,'#8E5C34');disc(g,184,151,13,'#A06A3C');R(176,140,8,1,'#B57B4A');
  miniCard(R,177,145,true);miniCard(R,184,147,false);miniCard(R,190,153,false,true);miniCard(R,175,153,false,true);
  R(170,151,3,3,'#E7B12F');R(171,150,3,3,'#FFE08A');R(196,145,3,3,'#E7B12F');R(197,144,3,3,'#FFE08A');
  R(176,122,16,8,'#C8372D');R(178,124,12,4,'#D9564A');R(144,146,8,14,'#2D4BA0');R(146,148,4,10,'#4462B8');R(216,146,8,14,'#2D4BA0');R(218,148,4,10,'#4462B8');R(176,172,16,8,'#C8372D');R(178,174,12,4,'#D9564A');
  [[150,196],[154,196],[200,197],[204,197],[226,195],[230,195]].forEach(([x,y])=>slipper(R,x,y));
  R(114,114,12,12,'#C8372D');R(114,114,12,3,'#F2F2EC');R(117,112,6,1,'#9A9A9A');
  // cot (dummy)
  R(306,152,94,4,'rgba(0,0,0,.25)');R(304,112,96,40,'#9C8740');
  for(let y=114;y<150;y+=3)R(306,y,92,2,(y%2)?'#D6C274':'#C8B364');
  for(let x=318;x<398;x+=20)for(let y=114;y<150;y+=3)R(x,y,1,2,'#A8934A');
  R(304,150,3,4,'#6E5E2A');R(397,150,3,4,'#6E5E2A');
  [[312,134],[318,134],[324,134]].forEach(([x,y])=>miniCard(R,x,y,true));
  [[340,134],[346,134],[352,134]].forEach(([x,y],i)=>miniCard(R,x,y,i===1));
  [[312,143],[318,143],[324,143],[330,143]].forEach(([x,y])=>miniCard(R,x,y,false));
  for(let i=0;i<6;i++)miniCard(R,362+i*4,140,i%2===0);miniCard(R,388,134,false,true);
  // TV corner linoleum + stools
  for(let y=0;y<56;y+=8)for(let x=0;x<104;x+=8){R(480+x,88+y,8,8,((x+y)/8)%2?'#C7D5E8':'#E7EDF5');R(483+x,91+y,2,2,'#7E97C4')}
  R(480,144,104,2,'rgba(0,0,0,.15)');
  [[500,122,'#D64541'],[528,126,'#3D7CC9'],[556,120,'#D64541']].forEach(([x,y,c])=>{disc(g,x,y+2,6,'rgba(0,0,0,.25)');disc(g,x,y,6,c);disc(g,x,y,4,'rgba(255,255,255,.25)');R(x-1,y-1,2,2,'rgba(0,0,0,.3)')});
  // kitchen
  R(214,292,30,16,'#8E5C34');R(214,292,30,2,'#A06A3C');R(214,308,30,2,'rgba(0,0,0,.25)');disc(g,222,299,4,'#C9A35E');R(219,294,6,2,'#B48C4A');disc(g,234,300,3,'#F2F2EC');disc(g,234,300,2,'#E8D9B5');
  disc(g,196,278,8,'rgba(0,0,0,.25)');disc(g,196,276,7,'#B8653A');disc(g,196,276,5,'#8E4A28');disc(g,196,274,6,'#3A3A40');disc(g,196,273,5,'#55555E');R(193,270,3,1,'#7A7A84');
  // hammock
  R(272,216,8,1,'#8A7A5A');R(328,216,8,1,'#8A7A5A');R(282,225,46,3,'rgba(0,0,0,.18)');
  const hc=['#C8372D','#E7B12F','#2F9D57','#2D4BA0'];for(let i=0;i<48;i++){const sag=Math.round(2*Math.sin(Math.PI*i/48));R(280+i,209+sag,1,12,hc[(i>>2)%4])}
  // checkers
  disc(g,314,296,5,'rgba(0,0,0,.25)');disc(g,314,294,5,'#3D7CC9');disc(g,358,296,5,'rgba(0,0,0,.25)');disc(g,358,294,5,'#D64541');
  R(320,282,32,22,'#8E5C34');R(320,282,32,2,'#A06A3C');R(320,304,32,2,'rgba(0,0,0,.25)');
  for(let i=0;i<5;i++)for(let j=0;j<4;j++)R(326+i*4,285+j*4,4,4,(i+j)%2?'#2A2A2A':'#E8E0CC');
  [[327,286,'#C8372D'],[335,290,'#C8372D'],[339,294,'#F2F2EC'],[331,298,'#F2F2EC']].forEach(([x,y,c])=>R(x,y,2,2,c));
  // yard
  R(14,316,2,24,'#6E4E2A');R(68,316,2,24,'#6E4E2A');R(15,318,54,1,'#DDDDDD');
  R(20,319,8,10,'#2D4BA0');R(32,319,10,8,'#E7B12F');R(46,319,7,12,'#C8372D');R(46,322,7,1,'#F2F2EC');R(46,326,7,1,'#F2F2EC');R(56,319,8,9,'#F2F2EC');
  R(0,406,304,2,'#A08A4A');R(0,412,304,2,'#A08A4A');R(384,406,WW-384,2,'#A08A4A');R(384,412,WW-384,2,'#A08A4A');
  for(let x=2;x<WW;x+=10){if(x>296&&x<386)continue;R(x,402,3,14,'#B89E58');R(x,402,3,1,'#D2B96E')}
  R(300,398,6,18,'#7A5A30');R(382,398,6,18,'#7A5A30');
  [[292,382],[396,382],[262,388],[428,388]].forEach(([x,y])=>{disc(g,x,y,7,'#3F8A3A');disc(g,x-2,y-2,4,'#55A64C');for(let k=0;k<6;k++)R(x-5+((k*7)%11),y-4+((k*5)%9),1,1,'#D9402F')});
  // whisper room (bamboo screens) + bulletin board on the wall
  const screen=(x,y,w,h)=>{R(x,y,w,h,'#C9AE6A');for(let i=0;i<w;i+=3)R(x+i,y,1,h,'#A88E4C');for(let j=0;j<h;j+=6)R(x,y+j,w,1,'#B39A57');R(x,y,w,1,'#E0C886')};
  for(let i=0;i<56;i+=8)for(let j=0;j<80;j+=8)R(534+i,266+j,8,8,((i+j)/8)%2?'#D2C6AD':'#DDD3BE');
  screen(528,258,66,6);screen(528,262,6,38);screen(528,322,6,26);screen(588,262,6,86);screen(528,344,66,6);R(527,298,8,2,'#7A5A30');R(527,322,8,2,'#7A5A30');
  disc(g,562,304,9,'rgba(0,0,0,.2)');disc(g,562,302,9,'#8E5C34');disc(g,562,301,8,'#A06A3C');R(552,316,20,6,'#C8372D');R(552,282,20,6,'#2D4BA0');R(560,298,4,4,'#F2E3B0');
  R(288,26,56,32,'#6E4A2A');R(290,28,52,28,'#C89B62');for(let i=0;i<30;i++)R(291+((i*17)%50),29+((i*11)%26),1,1,'#B58650');
  [[293,31,'#FFE58A'],[306,33,'#FFC2CF'],[320,30,'#BFE3FF'],[331,34,'#C9F2C7'],[298,44,'#FFC2CF'],[314,45,'#FFE58A']].forEach(([x,y,c])=>{R(x,y,10,9,c);R(x+4,y,2,2,'#D2452F')});
  drawMeetingRoom(g,R,rnd);
  return c;
}
/* meeting room (ห้องประชุม): a teak room beside the house with a long table, eight chairs and a whiteboard */
const MEET={x:736,y:96,w:184,h:232,door:[224,268]};
const MEET_SEATS=[[788,196,'down'],[812,196,'down'],[836,196,'down'],[860,196,'down'],[788,240,'up'],[812,240,'up'],[836,240,'up'],[860,240,'up']];
const MEET_EXIT=[722,248];
/* things on the map that open something when clicked */
const SPOTS=[{id:'meetboard',r:[766,102,108,36]}];
function drawMeetingRoom(g,R,rnd){
  const {x,y,w,h}=MEET,fy=y+48,[d0,d1]=MEET.door;
  // stepping stones from the yard to the door, slippers left outside
  [[676,318],[690,300],[702,282],[712,264]].forEach(([sx,sy])=>{disc(g,sx,sy+1,5,'rgba(0,0,0,.18)');disc(g,sx,sy,5,'#B9B4A6');disc(g,sx-1,sy-1,3,'#CFCAB9')});
  slipper(R,718,230);slipper(R,722,231);slipper(R,716,262);slipper(R,720,263);
  g.fillStyle='rgba(30,60,30,.22)';g.fillRect(x-6,y+2,w+12,h+8);
  // floor: polished teak boards
  R(x,fy,w,h-48,'#C8955E');
  for(let yy=fy;yy<y+h;yy+=6){R(x,yy,w,1,'#B07C47');const off=(yy/6%2)*23;for(let xx=x+off;xx<x+w;xx+=46)R(xx,yy,1,6,'#B07C47')}
  for(let i=0;i<220;i++)R(x+rnd()*w|0,fy+rnd()*(h-48)|0,1,1,rnd()<.5?'#BD8952':'#D3A16A');
  // rug under the table
  R(764,182,120,74,'#3E6B8A');R(766,184,116,70,'#4C7E9E');for(let i=0;i<116;i+=4)R(766+i,184,2,2,'#E7B12F');for(let i=0;i<116;i+=4)R(766+i,252,2,2,'#E7B12F');
  // back wall with a whiteboard and a clock
  R(x-4,y-6,w+8,6,'#7A5234');R(x,y,w,48,'#B5845A');for(let xx=x;xx<x+w;xx+=8){R(xx,y,1,48,'#93673F');R(xx+1,y,1,48,'#C59670')}
  R(x,y,w,2,'rgba(0,0,0,.25)');R(x,fy-4,w,4,'#8A5E3B');R(x,fy,w,5,'rgba(0,0,0,.16)');
  R(766,102,108,36,'#8C929A');R(768,104,104,30,'#F7F8FA');R(768,134,104,3,'#B9BEC4');R(790,135,8,2,'#2D4BA0');R(802,135,8,2,'#E5484D');
  for(let i=0;i<5;i++)R(774,110+i*5,3,2,'#2D4BA0'),R(779,110+i*5,18-((i*7)%9),1,'#7E8AA8');
  [[808,126,6],[816,120,12],[824,116,16],[832,122,10]].forEach(([bx,by,bh])=>R(bx,by,6,bh,bx===824?'#2DB563':'#4A4FE0'));R(806,132,32,1,'#3A3F5C');
  [[846,108,'#FFE58A'],[858,110,'#FFC2CF'],[846,120,'#BFE3FF'],[858,122,'#C9F2C7']].forEach(([nx,ny,c])=>R(nx,ny,10,9,c));
  disc(g,900,118,7,'#3A2414');disc(g,900,118,6,'#EDE6D6');R(900,114,1,4,INK);R(900,118,3,1,INK);
  // walls: right and front, and the left wall with its door
  const wall=(wx,wy,ww,wh)=>{R(wx,wy,ww,wh,'#8E5C34');R(wx,wy,ww,1,'#A97446');R(wx,wy+wh-1,ww,1,'#5E3A1F')};
  wall(x-4,fy,4,d0-fy);wall(x-4,d1,4,y+h-d1);wall(x+w,y,4,h);wall(x-4,y+h,w+8,4);
  R(x-6,d0-2,6,2,'#5E3A1F');R(x-6,d1,6,2,'#5E3A1F');R(x-4,d0,4,d1-d0,'#D6A96E');
  // chairs (people sit on them; the table is a prop so it can cover legs)
  for(const [cx,cy,dir] of MEET_SEATS){if(dir==='down'){R(cx-6,cy-12,12,3,'#5E3A1F');R(cx-6,cy-9,12,8,'#2F4B6E');R(cx-5,cy-8,10,6,'#3E5F86')}else{R(cx-6,cy-6,12,8,'#2F4B6E');R(cx-5,cy-5,10,6,'#3E5F86');R(cx-6,cy+2,12,3,'#5E3A1F')}}
  // a potted plant and a side cabinet with a projector
  disc(g,904,302,6,'rgba(0,0,0,.2)');R(898,292,12,10,'#B5452F');R(898,292,12,2,'#D9564A');disc(g,904,284,7,'#2F7D3A');disc(g,901,281,4,'#44A04E');disc(g,908,286,4,'#3C8A38');
  R(746,156,26,14,'#8E5C34');R(746,156,26,2,'#A97446');R(750,150,14,7,'#3A3F5C');R(751,151,4,4,'#9CC7F2');
}
const STATIC=buildStatic();
const PROPS=[];
function addProp(cv,x,base,extra){PROPS.push({y:base,draw(g,t){const c=typeof cv==='function'?cv(t):cv;g.drawImage(c,x-1,base-c.height+1);if(extra)extra(g,t)}})}
PILLARS.forEach(([tx,ty])=>addProp(PILLAR,tx*16,ty*16+16));
let tvT=0;
addProp(TVCAB,496,86,(g,t)=>{const R=rectFn(g),x=515,y=47;if(TV.on&&TV.cv){g.imageSmoothingEnabled=true;g.drawImage(TV.cv,x,y,24,15);g.imageSmoothingEnabled=false;R(x,y+((t/70|0)%15),24,1,'rgba(255,255,255,.14)');return}R(x,y,24,15,'#2F7D46');for(let i=0;i<4;i++)R(x+i*6,y,3,15,'#358A4E');R(x+12,y,1,15,'#E8F0E8');R(x,y,24,1,'#E8F0E8');R(x,y+14,24,1,'#E8F0E8');
  const k=t/900;for(let i=0;i<4;i++){R(x+3+((i*5+Math.sin(k+i)*3+30)%9)|0,y+2+i*3,1,2,'#E04848');R(x+13+((i*4+Math.cos(k*1.2+i)*3+30)%8)|0,y+3+i*3,1,2,'#3E6FE0')}
  R(x+10+Math.round(Math.sin(k*1.7)*7),y+7+Math.round(Math.cos(k*1.3)*4),1,1,'#FFFFFF');R(x,y+((t/70|0)%15),24,1,'rgba(255,255,255,.14)')});
addProp(MEETTABLE,776,226);
addProp(CABINET,104,272);addProp(JAR,148,274);addProp(MOTO,488,318);addProp(STAIRS,626,244);
addProp(BANANA,14,140);addProp(BANANA,36,214);addProp(BANANA,10,284);addProp(MANGO,646,100);
addProp(t=>FAN[Math.floor(t/45)%2],238,132);addProp(t=>FAN[Math.floor(t/45)%2],566,104);
PROPS.push({y:280,draw(g,t){for(let i=0;i<3;i++){const p=((t/900)+i/3)%1;g.globalAlpha=1-p;g.fillStyle='#F4F4F4';g.fillRect(194+Math.round(Math.sin(p*6+i)*2),270-Math.round(p*16),2,2)}g.globalAlpha=1}});
const SOLIDS=[[FX0-4,0,FX1-FX0+8,64],[170,141,28,22],[304,112,96,40],[496,66,64,20],[104,258,32,14],[148,262,24,12],[188,268,16,12],[214,292,30,16],[276,208,56,14],[320,282,32,22],[488,282,18,36],[626,116,36,128],[0,402,302,14],[386,402,WW-386,14],
  [26,136,8,4],[48,210,8,4],[22,280,8,4],[670,96,9,4],...PILLARS.map(([tx,ty])=>[tx*16+1,ty*16+10,14,6])];
const ZONES=[
 {id:'pok',name:'วงป๊อกเด้ง',r:[118,100,134,104],act:'sit-pok',label:[128,103]},
 {id:'dummy',name:'วงดัมมี่',r:[294,98,116,74],act:'sit-dummy',label:[304,101]},
 {id:'tv',name:'มุมทีวี',r:[470,64,130,90],act:'tv',label:[480,90]},
 {id:'hammock',name:'เปลญวน',r:[262,196,92,44],act:'hammock',label:[280,194]},
 {id:'checkers',name:'ลานหมากฮอส',r:[300,266,84,56],act:'checkers',label:[314,268]},
 {id:'kitchen',name:'ครัวใต้ถุน',r:[96,228,160,96],act:null,label:[104,226]},
 {id:'stairs',name:'บันไดขึ้นบ้าน',r:[612,108,76,150],act:'stairs',label:[604,252]},
];
const UNDER={id:'under',name:'ใต้ถุน',act:null},YARD={id:'yard',name:'ลานหน้าบ้าน',act:null};
const LABELS=[...ZONES.map(z=>[z.label[0],z.label[1],z.name]),[420,384,'ลานหน้าบ้าน']];
const BULBS=[[184,140],[352,128],[176,262],[306,206],[338,286]];
const LIGHTS=[{x:184,y:150,r:100,c:'255,196,120',f:1},{x:352,y:134,r:88,c:'255,196,120',f:1},{x:527,y:58,r:74,c:'130,230,200'},{x:176,y:270,r:86,c:'255,196,120',f:1},{x:306,y:216,r:60,c:'255,196,120'},{x:338,y:294,r:64,c:'255,196,120'},{x:196,y:276,r:30,c:'255,130,60',f:1}];
const PROMPTS={'sit-pok':['นั่งวงป๊อกเด้ง · ว่าง 3 ที่','นั่ง'],'sit-dummy':['วงดัมมี่ · แคร่ไม้ไผ่ 2–4 คน','นั่ง'],'tv':['มุมทีวี · แชร์จอขึ้นทีวีให้ทั้งบ้านดู','แชร์จอ'],'hammock':['นอนเล่นในเปลญวน','นอน'],'checkers':['ลานหมากฮอส · กระดานว่าง','ตั้งกระดาน'],'stairs':['บันไดขึ้นชั้นบน','ขึ้นบ้าน']};

ZONES.unshift({id:'meet',name:'ห้องประชุม',r:[MEET.x,MEET.y+48,MEET.w,MEET.h-48],act:'meet'});
LABELS.push([MEET.x,MEET.y-8,'ห้องประชุม']);
// meeting room: back wall, walls (a door on the left), the long table and the cabinet
SOLIDS.push([MEET.x-4,0,MEET.w+8,MEET.y+52],[MEET.x-4,MEET.y+48,4,MEET.door[0]-MEET.y-48],[MEET.x-4,MEET.door[1],4,MEET.y+MEET.h-MEET.door[1]+4],[MEET.x+MEET.w,MEET.y,4,MEET.h+4],[MEET.x-4,MEET.y+MEET.h,MEET.w+8,4],[776,200,96,24],[746,158,26,12],[898,292,12,10]);
BULBS.push([824,182]);LIGHTS.push({x:824,y:206,r:104,c:'255,214,150'},{x:780,y:150,r:40,c:'150,200,255'});
PROMPTS.meet=['ห้องประชุม · คุยกันเฉพาะคนในห้อง แชร์จอ ไวท์บอร์ด สแตนด์อัป','เข้าประชุม'];
ZONES.unshift({id:'whisper',name:'ห้องกระซิบ',r:[534,264,56,82],act:'whisper'},{id:'wdoor',name:'หน้าห้องกระซิบ',r:[506,294,22,34],act:'knock'},{id:'board',name:'บอร์ดใต้ถุน',r:[276,62,80,34],act:'board'});
LABELS.push([532,256,'ห้องกระซิบ'],[290,24,'บอร์ดใต้ถุน']);
SOLIDS.push([528,258,66,6],[528,262,6,38],[528,322,6,26],[588,262,6,86],[528,344,66,6],[553,295,18,14]);
Object.assign(PROMPTS,{whisper:['ห้องกระซิบ · คนข้างนอกไม่ได้ยิน','ล็อกห้อง'],knock:['ห้องกระซิบ · ประตู','เคาะประตู'],board:['บอร์ดใต้ถุน · โน้ต ไวท์บอร์ด วาดทายคำ','เปิดบอร์ด']});
/* ---------- sound ---------- */
const SFX=(()=>{let ac=null,out=null,on=true;
  function ctx(){if(!ac){const AC=window.AudioContext||window.webkitAudioContext;if(!AC)return null;ac=new AC();out=ac.createGain();out.gain.value=.55;out.connect(ac.destination)}if(ac.state==='suspended')ac.resume();return ac}
  function tone(f,d,{type='square',gain=.12,slide=0,delay=0}={}){if(!on)return;const a=ctx();if(!a)return;const t=a.currentTime+delay,o=a.createOscillator(),g=a.createGain();o.type=type;o.frequency.setValueAtTime(f,t);if(slide)o.frequency.linearRampToValueAtTime(Math.max(30,f+slide),t+d);g.gain.setValueAtTime(gain,t);g.gain.exponentialRampToValueAtTime(.0001,t+d);o.connect(g).connect(out);o.start(t);o.stop(t+d+.02)}
  function noise(d,{hp=800,lp=9000,gain=.3,delay=0}={}){if(!on)return;const a=ctx();if(!a)return;const t=a.currentTime+delay,len=Math.max(1,Math.floor(a.sampleRate*d)),b=a.createBuffer(1,len,a.sampleRate),ch=b.getChannelData(0);for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*(1-i/len);const s=a.createBufferSource();s.buffer=b;const h=a.createBiquadFilter();h.type='highpass';h.frequency.value=hp;const l=a.createBiquadFilter();l.type='lowpass';l.frequency.value=lp;const g=a.createGain();g.gain.value=gain;s.connect(h).connect(l).connect(g).connect(out);s.start(t)}
  return{ctx,tone,get on(){return on},set on(v){on=v},
    card(){noise(.05,{hp:1800,gain:.35})},flip(){noise(.03,{hp:2500,gain:.25});noise(.04,{hp:1500,gain:.2,delay:.05})},
    chip(){tone(2300+Math.random()*400,.07,{type:'triangle',gain:.09});tone(3400,.05,{type:'sine',gain:.05,delay:.025})},
    win(){[523,659,784,1047].forEach((f,i)=>tone(f,.14,{delay:i*.08,gain:.1}))},lose(){tone(330,.18,{slide:-120,gain:.08});tone(247,.25,{slide:-80,gain:.08,delay:.16})},
    whoosh(){noise(.22,{hp:400,lp:2500,gain:.16})},splat(){noise(.16,{hp:80,lp:900,gain:.5});tone(200,.14,{type:'sine',slide:-140,gain:.18})},
    bonk(){noise(.07,{hp:200,lp:1600,gain:.6});tone(160,.1,{slide:-70,gain:.14})},pop(){tone(700,.08,{type:'sine',slide:500,gain:.12})},knock(){noise(.035,{hp:300,lp:1800,gain:.55});tone(190,.05,{type:'sine',gain:.16})}}})();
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
export {INK,STROKE,BM,svgRows,icon,SV,SUIT_SVG,mk,rectFn,disc,outline,sprite2,mulberry32,PEOPLE,sprite,porSrc,portrait,DOG,setPerson,shade,hashStr,
  TV,WW,WH,FX0,FY0,FX1,FY1,STATIC,PROPS,SOLIDS,ZONES,UNDER,YARD,LABELS,BULBS,LIGHTS,PROMPTS,SFX,Radio,MEET_SEATS,MEET_EXIT,SPOTS};