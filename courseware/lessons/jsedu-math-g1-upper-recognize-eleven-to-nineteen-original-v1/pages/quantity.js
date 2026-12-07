const layout = (values, queue, drift=0) => ({
  queue, targets:values.map((value,i)=>({value,x:[400,640,880][i]})),
  matches:(spoken,shown)=>spoken===shown, listenOnly:true, speed:480, drift,
  targetWidth:200, targetHeight:126
});
const levels = [layout([12,14,16],[14,12]), layout([15,18,17],[17,15],6), layout([13,19,16],[19,16,13],10)];
const playerLevel = levels[0];
const teacherLevel = layout([16,13,15],[13,16]);
const icons = {
  11:'__IMG:quantity-11__',
  12:'__IMG:quantity-12__',
  13:'__IMG:quantity-13__',
  14:'__IMG:quantity-14__',
  15:'__IMG:quantity-15__',
  16:'__IMG:quantity-16__',
  17:'__IMG:quantity-17__',
  18:'__IMG:quantity-18__',
  19:'__IMG:quantity-19__'
};
const cues = levels.map(({queue})=>({
  goal:`heard-${queue[0]}`,steps:queue.map(n=>`heard-${n}`),hint:'hint',hint2:'retry',praise:'praise'
}));
const config = {levels,art:{icons,backdrop:'__IMG:market__',sticker:'__IMG:token-award__'},cues,voiceLead:true,stepVoiceLead:true};
K.ready({title:'听数找一个十和几个一',img:config.art.backdrop});
const game=K.gameTemplates.magnetMarbles(config);
const drawBoard=game.draw;
const rail=document.querySelector('#readable-targets');
document.body.append(rail);
rail.style.cssText='position:fixed;z-index:6;pointer-events:none;height:42px;gap:4px;justify-content:space-around;align-items:center;background:#fff3d9;border:1px solid #183b39;border-radius:5px;box-sizing:border-box';
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const box=g.canvas.getBoundingClientRect(), world=g.data.w;
  const visible=world&&box.top>=44&&['play','between'].includes(g.state);
  rail.style.display=visible?'flex':'none';
  if(!visible)return;
  Object.assign(rail.style,{left:box.left+'px',top:box.top-44+'px',width:box.width+'px'});
  const key=world.targets.map(t=>t.used?'used':t.value).join('|');
  if(rail.dataset.targets===key)return;
  rail.dataset.targets=key;
  rail.replaceChildren(...world.targets.map(t=>{
    const image=new Image(64,39);
    image.alt='';
    image.src=t.used?'__IMG:token-award__':icons[t.value];
    image.style.objectFit='contain';
    return image;
  }));
};
K.game(game);
const prepare=K.onState;
K.onState=state=>{
  if(state.demo===true)levels[0]=teacherLevel;
  if(state.demo===false)levels[0]=playerLevel;
  prepare(state);
};
