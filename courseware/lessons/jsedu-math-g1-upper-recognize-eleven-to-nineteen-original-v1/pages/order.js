const layout=(start,values,route,speed)=>({
  route,speed,prompt:null,startLabel:`base-${start}`,
  platforms:[[72,477,128,'start'],...values.map((n,i)=>[265+i*191,477,127,n])]
});
const levels=[layout(14,[15,16,17,18],[15,16,17],278),layout(16,[17,18,19],[17,18,19],294),
  layout(15,[16,17,18,19],[16,17,18,19],308)];
const playerLevel=levels[0];
const teacherLevel=layout(11,[12,13,14,15],[12,13,14],278);
const icons = {
  11:'__IMG:digit-11__',
  12:'__IMG:digit-12__',
  13:'__IMG:digit-13__',
  14:'__IMG:digit-14__',
  15:'__IMG:digit-15__',
  16:'__IMG:digit-16__',
  17:'__IMG:digit-17__',
  18:'__IMG:digit-18__',
  19:'__IMG:digit-19__'
};
for (const [n,image] of Object.entries(icons)) icons[`base-${n}`]=image;
const cues=[14,16,15].map(n=>({goal:`base-${n}`,hint:'hint',hint2:'retry',praise:'praise'}));
const config={levels,art:{icons,backdrop:'__IMG:trail__',frames:['__IMG:traveler__','__IMG:traveler__','__IMG:traveler__'],sticker:'__IMG:token-award__'},cues,voiceLead:true};
K.ready({title:'向右跳，接着数',img:config.art.backdrop});
const game=K.gameTemplates.platformHop(config);
const drawBoard=game.draw;
const rail=document.querySelector('#readable-order');
document.body.append(rail);
rail.style.cssText='position:fixed;z-index:6;pointer-events:none;height:37px;gap:4px;justify-content:space-around;align-items:center;background:#fff3d9;border:1px solid #183b39;border-radius:5px;box-sizing:border-box';
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const box=g.canvas.getBoundingClientRect(), level=g.data.level;
  const visible=level&&box.top>=39&&['play','between'].includes(g.state);
  rail.style.display=visible?'flex':'none';
  if(!visible)return;
  Object.assign(rail.style,{left:box.left+'px',top:box.top-39+'px',width:box.width+'px'});
  const entries=level.platforms.map(p=>p[3]==='start'?level.startLabel:p[3]);
  const key=entries.join('|');
  if(rail.dataset.targets===key)return;
  rail.dataset.targets=key;
  rail.replaceChildren(...entries.map(n=>{
    const image=new Image(36,31);image.alt='';image.src=icons[n];image.style.objectFit='contain';return image;
  }));
};
K.game(game);
const prepare=K.onState;
K.onState=state=>{
  if(state.demo===true)levels[0]=teacherLevel;
  if(state.demo===false)levels[0]=playerLevel;
  prepare(state);
};
