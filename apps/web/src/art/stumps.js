// ตอไม้กลางป่า: the stump, burrow and fruit pictures, drawn in code (nothing here comes from a picture file).
// Ported from the approved mock-up (round 14). Plain JS on purpose, like art.js: it is drawing commands; the typed
// API is in stumps.d.ts. Everything is deterministic from its arguments.
/* eslint-disable */
const mkRnd=()=>(s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296))(7);
const R=(g,x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(Math.round(x),Math.round(y),w,h)};
function grass(g,W,H){
  const rnd=mkRnd();
  R(g,0,0,W,H,'#5fa84a');
  for(let i=0;i<260;i++){const x=rnd()*W|0,y=rnd()*H|0;R(g,x,y,1,2,rnd()<.5?'#4f9a3f':'#74bb5a');R(g,x+1,y+1,1,1,'#3f8433')}
  for(let i=0;i<14;i++){const x=rnd()*W|0,y=rnd()*H|0;R(g,x,y,2,1,'#e9d36a');R(g,x,y-1,1,1,'#fff')}
}
// a tree stump in our own pixel art, LimeZu-like: dark outline, bark with vertical grooves lit from the left, a flat cut top with
// growth rings and a pale sapwood edge, roots that flare into the grass, a little moss. (cx, base) is the middle of its foot.
function stump(g,cx,base,rx,H,flare,seed,hollow){
  const r=(s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296))(seed);
  const ry=Math.round(rx*.5),topY=base-H,W=(rx+flare+3)*2+2,HH=H+ry*2+8;
  const ox=cx-(W>>1),oy=topY-ry-2;
  const c=document.createElement('canvas');c.width=W;c.height=HH;const o=c.getContext('2d');
  const cells=new Map();const put=(x,y,col)=>cells.set(x+','+y,col);
  const X=x=>x-ox,Y=y=>y-oy;
  // ground shadow: a solid soft ellipse under the trunk (a dithered checkerboard here showed as stray dark dashes
  // beside the stump), drawn on the scene first
  for(let y=-ry;y<=ry+2;y++)for(let x=-(rx+flare+2);x<=rx+flare+2;x++){
    const d=x*x/((rx+flare+3)*(rx+flare+3))+y*y/((ry+2)*(ry+2));
    if(d<1){g.fillStyle=d<.6?'rgba(25,45,20,.28)':'rgba(25,45,20,.16)';g.fillRect(cx+x,base-1+y+1,1,1)}
  }
  // smooth, rounded trunk: a cylinder shaded from the left, long flowing grooves that follow the flare of the base, a wide
  // buttress that runs into a few thick rounded roots, and a thin bark lip under the cut edge
  const BARK=['#3a2111','#5e3519','#7f4c26','#9c6330','#b97b3c','#d2954f'];
  const grooves=[-.66,-.34,-.02,.3,.62].map(v=>[v,r()*6]);
  const Bay=(x,y)=>BAY[y&3][x&3]/16-.5;
  const FL=0;
  const shadeAt=(t,k,x,y,boost)=>{
    // cylinder light from the left, darker toward the right and toward the ground
    let v=2.7-t*1.7-k*.5+boost+Bay(x,y)*.18;
    return Math.max(1,Math.min(5,Math.round(v)))};
  for(let y=topY;y<=base+ry;y++){
    const k=(y-topY)/Math.max(1,base-topY),kk=Math.min(1,k),hw=rx+FL*Math.pow(kk,2.8);
    for(let x=-Math.ceil(hw);x<=Math.ceil(hw);x++){
      const t=x/hw;if(Math.abs(t)>1)continue;
      const bottom=base+ry*Math.sqrt(Math.max(0,1-t*t));
      if(y>bottom)continue;
      let sh=shadeAt(t,kk,x,y,0);
      // flowing grooves: a thin dark line with a light edge to its left, wandering a little as it goes down
      for(const [gv,ph] of grooves){
        const gt=gv+.04*Math.sin(kk*5+ph)+.03*kk*gv;
        const dd=(t-gt)*hw;
        if(Math.abs(dd)<.7&&kk>.08)sh=Math.max(1,sh-2);
        else if(dd<-.7&&dd>-1.7&&kk>.08)sh=Math.min(5,sh+1);
      }
      if(y-topY<2)sh=Math.max(sh,4);                // the lip of the bark catches light under the cut edge
      put(x,y,BARK[sh]);
    }
  }
  // root flares: 4-5 short triangles, wide at the trunk and tapering to a point, spreading low like a star (two to the sides, two or
  // three toward the front), shaded like the trunk (light on the left, dark on the right) with a groove down the middle
  {
    const sc=rx/18,tri=(A,B,T,tone,edge)=>{
      const [ax,ay]=A,[bx,by]=B,[tx,ty]=T;
      const minx=Math.floor(Math.min(ax,bx,tx)),maxx=Math.ceil(Math.max(ax,bx,tx)),miny=Math.floor(Math.min(ay,by,ty)),maxy=Math.ceil(Math.max(ay,by,ty));
      const mx=(ax+bx)/2,my=(ay+by)/2,len=Math.hypot(tx-mx,ty-my)||1,ux=(tx-mx)/len,uy=(ty-my)/len;
      const half=Math.hypot(bx-ax,by-ay)/2||1,px_=-uy,py_=ux;
      for(let y=miny;y<=maxy;y++)for(let x=minx;x<=maxx;x++){
        const dx=x+.5-mx,dy=y+.5-my,u=(dx*ux+dy*uy)/len,v=(dx*px_+dy*py_)/(half*Math.max(.001,1-u));
        if(u<-.02||u>1||Math.abs(v)>1)continue;
        let k=tone-v*1.1-u*.5+Bay(x,y)*.2;
        if(Math.abs(v)<.16&&u>.12&&u<.85)k-=1.6;            // a groove down the middle
        else if(v<-.16&&v>-.42&&u>.12&&u<.85)k+=.6;
        put(x,y,BARK[Math.max(1,Math.min(5,Math.round(k)))]);
      }
      if(edge)for(let t=0;t<=1;t+=.07)put(Math.round(ax+(bx-ax)*t),Math.round(ay+(by-ay)*t),BARK[0]);
    };
    const f3=[-.6,0,.6],fr=(rx<12||hollow)?[-.72,.72]:f3;
    // sides
    tri([-rx+1,base-Math.round(8*sc)],[-rx+2,base+1],[-rx-Math.round(12*sc),base+Math.round(5*sc)],3.8,false);
    tri([rx-1,base-Math.round(8*sc)],[rx-2,base+1],[rx+Math.round(12*sc),base+Math.round(5*sc)],2.2,false);
    // front
    fr.forEach(f=>{
      const x=Math.round(f*rx),y=base+Math.round(ry*Math.sqrt(1-f*f)),w=Math.round((f===0?5:7)*Math.max(.7,sc)),l=Math.round((f===0?5:6)*Math.max(.7,sc));
      tri([x-w,y-Math.round(6*sc)],[x+w,y-Math.round(6*sc)],[x+Math.round(f*7),y+l],f<0?3.4:f>0?2.4:2.9,false);
    });
  }
  // the cut top, like a real cut stump: warm orange heartwood, redder toward a small dark pith, thin darker growth rings nested evenly
  // (a tiny wobble only), a pale yellow sapwood band near the edge, a thin dark red-brown bark rim, and one thin radial crack
  const px0=0,py0=0,ph=r()*6;
  const lerp=(c1,c2,t)=>{const h=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));const A=h(c1),B=h(c2);return '#'+A.map((v,i)=>Math.round(v+(B[i]-v)*t).toString(16).padStart(2,'0')).join('')};
  for(let y=-ry;y<=ry;y++)for(let x=-rx;x<=rx;x++){
    const d0=Math.sqrt((x/rx)**2+(y/ry)**2);if(d0>1)continue;
    const an=Math.atan2(y/ry,x/rx);
    const d=d0*(1+.025*Math.sin(3*an+ph));
    let col;
    if(d0>.92)col='#7a2e1c';                       // bark rim
    else if(d>.76)col=(d>.84&&d<.88)?'#e3c071':'#f3d78c';               // pale yellow sapwood
    else{
      const q=d*6.2,ring=Math.floor(q),fr=q-ring;
      const band=lerp('#b8512c','#e08846',Math.min(1,ring/3.2));       // each ring a flat band, redder in the middle
      col=fr<.42?lerp(band,'#8c3720',.5):band;                          // the thin darker line of the ring
    }
    if(d<.08)col='#5a2414';                         // pith
    put(x,topY+y,col);
  }
  for(let t=.06;t<.5;t+=.03){const x=Math.round(-t*rx*.7),y=Math.round(t*ry*.75);if(x*x/(rx*rx)+y*y/(ry*ry)<.8)put(x,topY+y,'#4e1f10')}
  let archInfo=null;
  if(hollow){ // a burrow: a pointed-arch opening at the foot of the front face, bark folding inward around its edge, dark inside
    const aw=Math.round(rx*.56),ah=Math.round((H+ry)*.78),gy=base+ry-1;
    archInfo={x:cx,y:gy,aw,ah};
    const inside=(x,h,w,hh)=>{const v=h/hh;return v>=0&&v<1&&Math.abs(x)<=w*Math.pow(1-v,.55)};
    for(let h=0;h<=ah+2;h++)for(let x=-aw-2;x<=aw+2;x++){
      const y=gy-h,key=x+','+y;if(!cells.has(key))continue;
      if(inside(x,h,aw+1.8,ah+1.8)&&!inside(x,h,aw+.6,ah+.6))put(x,y,BARK[0]);       // the dark crevice around the fold
      else if(inside(x,h,aw+.6,ah+.6)&&!inside(x,h,aw-.9,ah-.9))put(x,y,x<0?BARK[5]:BARK[4]); // the lighter rim of folded bark
      else if(inside(x,h,aw-.9,ah-.9))put(x,y,h<2?'#3a2414':h<ah*.45?'#1c0f07':'#0c0603'); // dark inside, a little ground at the foot
    }
  }
  // the lip of bark under the cut edge on the front
  for(let x=-rx;x<=rx;x++){const t=x/rx,y=Math.round(ry*Math.sqrt(1-t*t));put(x,topY+y,'#7a2e1c')}
  // outline around the whole shape (not into the inner edges)
  const out=new Map();
  cells.forEach((col,k)=>{const [x,y]=k.split(',').map(Number);for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const kk=(x+dx)+','+(y+dy);if(!cells.has(kk))out.set(kk,'#2e1c10')}});
  out.forEach((col,k)=>cells.set(k,col));
  cells.forEach((col,k)=>{const [x,y]=k.split(',').map(Number);o.fillStyle=col;o.fillRect(X(cx+x),Y(y),1,1)});
  g.drawImage(c,ox,oy);
  return {top:{x:cx,y:topY,rx:rx-3,ry:ry-1},arch:archInfo};
}
// fruit: small shaded spheres in LimeZu-like ramps (dark blue-grey outline, 4-5 tones, soft top-left light, a bounce light
// bottom-right, a little ordered dithering between tones). Each fruit is rendered once into a 12x12 canvas.
const BAY=[[0,8,2,10],[12,4,14,6],[3,11,1,9],[15,7,13,5]];
function shadeSphere(px,cx,cy,rx,ry,ramp,opt={}){
  const L=[-.5,-.62,.6],ln=Math.hypot(...L);
  for(let y=Math.floor(cy-ry)-1;y<=Math.ceil(cy+ry)+1;y++)for(let x=Math.floor(cx-rx)-1;x<=Math.ceil(cx+rx)+1;x++){
    const nx=(x+.5-cx)/rx,ny=(y+.5-cy)/ry,d=nx*nx+ny*ny;if(d>1)continue;
    const nz=Math.sqrt(1-d);let lit=(nx*L[0]+ny*L[1]+nz*L[2])/ln;
    lit=Math.min(1,.2+Math.max(0,lit)*.75+.2*Math.max(0,nx*.5+ny*.7));
    const v=lit*(ramp.length-1)+(BAY[y&3][x&3]/16-.5)*.55-(opt.rim&&d>opt.rim?1.2:0);
    let i=Math.max(0,Math.min(ramp.length-1,Math.round(v)));
    if(opt.tex)i=Math.max(0,Math.min(ramp.length-1,i+opt.tex(x,y,nx,ny)));
    px(x,y,ramp[i],{lit,nx,ny});
  }
}
function makeSprite(S,draw,outline){
  const W=S+2,c=document.createElement('canvas');c.width=W;c.height=W;const g=c.getContext('2d');
  const put=(x,y,col)=>{g.fillStyle=col;g.fillRect(x+1,y+1,1,1)};
  draw(put,S);
  const d=g.getImageData(0,0,W,W),o=g.createImageData(W,W);o.data.set(d.data);
  const a=(x,y)=>x<0||y<0||x>=W||y>=W?0:d.data[(y*W+x)*4+3];
  const h=outline.slice(1).match(/../g).map(v=>parseInt(v,16));
  for(let y=0;y<W;y++)for(let x=0;x<W;x++)if(!a(x,y)&&(a(x+1,y)||a(x-1,y)||a(x,y+1)||a(x,y-1))){o.data.set([...h,255],(y*W+x)*4)}
  g.putImageData(o,0,0);return c;
}
const RAMP={
 red:['#5b1a2e','#8e2038','#c0303f','#e4504a','#f58a73'],
 plum:['#2f2548','#54467f','#6a5a9a','#7f72ab','#a59fbf'],
 nut:['#7a4e1e','#a8702a','#d09438','#eab858','#f8dc8c'],
 cap:['#5a3f20','#7e5a2c','#9c7238','#bd9650'],
 gold:['#7a4a0e','#c07a14','#e9a020','#f6c732','#fff3b0'],
 apple:['#5a1018','#8c1c24','#c02a2c','#e04838','#f27a58'],
 leaf:['#1b5f3a','#1f7f43','#239733','#56ad3c','#8ebb46']
};
function leaf(px,x,y,dir){[[0,0,1],[1,0,2],[2,0,3],[1,1,2],[2,1,3],[3,1,4]].forEach(([dx,dy,t])=>px(x+dx*dir,y+dy,RAMP.leaf[t],{}))}
const FRUIT=[
 // apple: round and two-lobed with a dimple on top, short brown stem, one green leaf, red with a yellow-orange blush and a highlight
 (S)=>makeSprite(S,(px)=>{
   shadeSphere(px,4.4,7,3.5,4.1,RAMP.apple,{rim:.9});shadeSphere(px,7.8,7,3.5,4.1,RAMP.apple,{rim:.9});shadeSphere(px,6.1,8.6,3.9,3.2,RAMP.apple,{rim:.92});
   [[3,4],[4,4],[8,4],[9,5],[2,5]].forEach(([x,y],i)=>px(x,y,i<3?'#f0a548':'#f08a4c',{}));   // blush on the shoulders
   px(3,6,'#ffe1d2',{});px(3,7,'#ffc8b4',{});px(4,5,'#ffd2c0',{});
   px(5,3,'#6a1018',{});px(6,3,'#7a1418',{});px(6,2,'#5e3a1a',{});px(6,1,'#5e3a1a',{});px(7,0,'#5e3a1a',{});
   [[8,1,2],[9,1,3],[10,1,4],[9,2,3],[10,2,3],[8,2,2]].forEach(([x,y,t])=>px(x,y,RAMP.leaf[t],{}));
 },'#4a1520'),
 // acorn: a scaly cap (staggered scales) on a shaded nut, a tiny stem
 (S)=>makeSprite(S,(px)=>{
   shadeSphere(px,6,8,3.9,4,RAMP.nut,{rim:.9});
   shadeSphere(px,6,4,4.6,2.6,RAMP.cap,{tex:(x,y)=>((x+(y&1)*2)%4===0?-1:0)});
   px(5,0,'#4a3018',{});px(6,0,'#4a3018',{});px(6,1,'#4a3018',{});
   [3,4,5,6,7,8,9].forEach(x=>px(x,6,RAMP.cap[0],{}));
   px(3,8,'#fbe3a0',{});px(3,9,'#f7d58c',{});px(4,8,'#f7d58c',{});
 },'#3c2a1c'),
 // plum: deep purple with a pale bloom on the lit side, a seam, leaf and stem
 (S)=>makeSprite(S,(px)=>{
   shadeSphere(px,6,7,4.8,4.4,RAMP.plum,{tex:(x,y,nx)=>(Math.abs(nx-.15)<.09&&y>3?-1:0)});
   [[3,5],[4,4],[4,5],[5,4],[3,6],[5,5]].forEach(([x,y],i)=>px(x,y,i%2?'#c9c3dc':'#b3aacf',{}));
   px(4,4,'#ece6f7',{});
   px(6,2,'#4a3018',{});px(6,1,'#4a3018',{});leaf(px,7,1,1);
 },'#2a2140'),
 // golden pine cone (side view): a teardrop wider at the bottom, big pointed scales in staggered rows, each with a bright top edge and a
 // dark shadow under it, clearly separated
 (S)=>makeSprite(S,(px)=>{
   const W=[3,5,7,8,9,10,11,11,12,12,12,11,10,8,6],cxm=S/2;
   const C={h:'#fff2a6',H:'#ffd23c',G:'#f0ae1e',g:'#c47e12',d:'#6a3f0c',D:'#4a2a08'};
   W.slice(0,S).forEach((w,j)=>{
     const y=1+j,x0=Math.round(cxm-w/2);
     for(let i=0;i<w;i++){
       const gx=x0+i,r=Math.floor((j+1)/3),ly=(j+1)%3,off=(r%2)*2+(r>>1),lx=(((gx-off)%5)+5)%5;
       const P=[['g','H','H','H','g'],['d','G','G','G','g'],['G','d','D','d','G']];
       let c=P[ly][lx];
       if(c==='H'&&lx===1&&gx<cxm)c='h';               // a bright tip on the lit side
       if(gx>cxm+2&&(c==='G'||c==='H'))c=c==='H'?'G':'g'; // darker toward the right
       px(gx,y,C[c],{});
     }
   });
   px(Math.floor(cxm)-1,0,'#7a5016',{});px(Math.floor(cxm),0,'#7a5016',{});
 },'#4a2c0a')
];
const SPR=[];
function sprite(g,k,x,y){const S=k===3?15:12,key=k+'|'+S;if(!SPR[key])SPR[key]=FRUIT[k](S);g.drawImage(SPR[key],x-(k===3?2:0),y-(k===3?4:0))}
// slots of a growing pile on a stump top: back row first, so the front rows overlap them a little (offsets from the top's middle)
const SLOTS=[[0,0],[-6,1],[6,1],[-3,-3],[3,-3],[-9,-2],[9,-2],[0,3],[-5,4],[5,4]];
const ORDER=[0,1,2,3,4,5,6,7,8,9];
function pile(g,top,mixIn,seed){
  const r=(s=>()=>((s=(s*1664525+1013904223)>>>0)/4294967296))(seed);
  const mix=typeof mixIn==='number'?[0,1,2,3].map(k=>Math.floor(mixIn/4)+(k<mixIn%4?1:0)):mixIn;
  const n=mix.reduce((p,q)=>p+q,0),show=Math.min(n,9);
  // the drawn sample is proportional to the real mix (largest remainder, every type present at least once while there is room)
  const q=mix.map(m=>m*show/n),cnt=q.map(Math.floor);
  mix.forEach((m,k)=>{if(m>0&&cnt[k]===0&&cnt.reduce((p,x)=>p+x,0)<show)cnt[k]=1});
  let left=show-cnt.reduce((p,x)=>p+x,0);
  q.map((v,k)=>[v-Math.floor(v),k]).sort((x,y)=>y[0]-x[0]).forEach(([_,k])=>{if(left>0&&mix[k]>cnt[k]){cnt[k]++;left--}});
  const ks=[];[0,1,2].forEach(k=>{for(let i=0;i<cnt[k];i++)ks.push(k)});
  for(let i=ks.length-1;i>0;i--){const j=r()*(i+1)|0;[ks[i],ks[j]]=[ks[j],ks[i]]}   // shuffled, then the golden cones in the front row
  for(let i=0;i<cnt[3];i++)ks.push(3);
  const L={1:[[0,3]],2:[[-5,3],[5,3]]};
  const full=[[-8,3],[0,3],[8,3],[-4,-1],[4,-1],[-8,-3],[8,-3],[0,-6],[-4,-7]];
  const pick=(L[show]||full.slice(0,show)).slice().sort((a,b)=>a[1]-b[1]||a[0]-b[0]);
  pick.forEach(([dx,dy],i)=>{sprite(g,ks[i],top.x+dx-7,top.y+dy-10)});
}
// the count badge ×N in a 3x5 pixel font
const DIG={'0':'111101101101111','1':'010110010010111','2':'111001111100111','3':'111001111001111','4':'101101111001001','5':'111100111001111','6':'111100111101111','7':'111001001001001','8':'111101111101111','9':'111101111001111','x':'101101010101101'};
function badge(g,x,y,n){const t='x'+n,w=t.length*4+3;
  R(g,x-1,y-1,w+2,9,'#3b2a1a');R(g,x,y,w,7,'#fff0b8');
  for(let k=0;k<t.length;k++){const f=DIG[t[k]];for(let i=0;i<15;i++)if(f[i]==='1')R(g,x+2+k*4+i%3,y+1+((i/3)|0),1,1,'#3b2a1a')}}
// burrow stages (the same for every burrow): 0 empty, 1 = 1-4 a small pile, 2 = 5-15 full, 3 = 16-25 full + a clear spill in front,
// 4 = 26+ a big overflow heap spilling wide in front. Drawn per stage, never per fruit.
const stageOf=n=>n<=0?0:n<=4?1:n<=15?2:n<=25?3:4;
const IN1=[[-3,0],[2,0],[0,-3],[-2,-6]];
const IN2=[[-5,0],[0,0],[5,0],[-2,-3],[3,-3],[-5,-6],[0,-6],[5,-6],[-2,-9],[3,-9],[0,-12]];
const OUT3=[[-9,6],[7,6],[-1,10]];
const OUT4=[[-11,5],[-4,4],[4,5],[11,5],[-14,9],[-8,9],[-1,8],[6,9],[13,9],[-10,13],[-3,12],[4,13],[10,13],[0,16]];
function burrow(g,cx,base,n,seed,mine){
  const {arch}=stump(g,cx,base,10,11,2,seed,true);
  const gy=arch.y,st=stageOf(n);
  const small=(k,x,y,dim)=>{const S=k===3?15:12,key=k+'|'+S;if(!SPR[key])SPR[key]=FRUIT[k](S);const w=Math.round(SPR[key].width*.52);g.globalAlpha=dim?.84:1;g.drawImage(SPR[key],x-(w>>1),y-w,w,w);g.globalAlpha=1};
  const ty=i=>(seed+i*3)%4;
  const inside=st===1?IN1:st>=2?IN2:[];
  inside.slice().sort((a,b)=>a[1]-b[1]).forEach(([dx,dy],i)=>small(ty(i),cx+dx*1.1,gy+dy+1,true));
  const out=st===3?OUT3:st===4?OUT4:[];
  out.slice().sort((a,b)=>a[1]-b[1]).forEach(([dx,dy],i)=>{R(g,cx+dx-3,gy+dy,7,2,'rgba(25,45,20,.28)');small(ty(i+5),cx+dx,gy+dy+1,false)});
  if(mine&&n>0)badge(g,cx+(st===4?16:13),base-2,n);   // only my own burrow shows its exact count
}
const icon=(g,k,x,y,w)=>{const S=k===3?15:12,key=k+'|'+S;if(!SPR[key])SPR[key]=FRUIT[k](S);g.drawImage(SPR[key],x,y,w,w)};

/** The ground: a grass field of W x H art pixels. */
export const drawGround=grass;
/** One stump (cx = middle, base = ground line); returns where its top is. */
export const drawStump=(g,cx,base,seed)=>stump(g,cx,base,15,12,3,seed);
/** The fruit on a stump top: a sample in proportion to mix (counts per kind), cones in front. */
export const drawPile=pile;
/** A burrow stump with its stage piles (n = items; mine = also draws the count badge). */
export const drawBurrow=burrow;
/** The 14x14-ish canvas of one kind of fruit (0 apple, 1 acorn, 2 plum, 3 golden cone). */
export const fruitCanvas=k=>{const S=k===3?15:12,key=k+'|'+S;if(!SPR[key])SPR[key]=FRUIT[k](S);return SPR[key]};
export const burrowStage=stageOf;

/** The picture of the game in the games popup: a small forest, grass, two stumps with fruit piles and a burrow, scaled crisp to w x h. */
export const drawForestCard=(g,w,h)=>{
  const W=120,H=68,c=document.createElement('canvas');c.width=W;c.height=H;
  const p=c.getContext('2d');
  grass(p,W,H);
  const a=stump(p,36,40,15,12,3,11);pile(p,a.top,[3,2,1,1],5);
  const b=stump(p,82,46,15,12,3,18);pile(p,b.top,[1,2,3,0],6);
  burrow(p,60,62,9,3,false);
  g.imageSmoothingEnabled=false;
  g.drawImage(c,0,0,W,H,0,0,w,h);
};
