const levels=[
  {capacity:[2,3],batches:[[3,1],[2,2]],seconds:6.3,catchRadius:136},
  {capacity:[1,3],batches:[[1,0],[3,2]],seconds:5.6,catchRadius:123,wind:54},
  {capacity:[3,2],batches:[[2,2],[2,0],[1,1]],seconds:4.9,catchRadius:105,wind:83}
];
const teacherLevel={capacity:[3,2],batches:[[3,0],[2,2]],seconds:6.3,catchRadius:136};
const learnerLevel=levels[0];
const config={
 levels,
 art:{backdrop:'__IMG:orchard-background__',frames:['__IMG:fruit-cart__'],
      icons:{fruit:'__IMG:single-fruit__'},sticker:'__IMG:single-fruit__'},
 cues:Array.from({length:3},()=>({hint:'hint',hint2:'help',praise:'praise'}))
};
K.ready({title:'接住果串，凑齐两篮',img:config.art.backdrop});
const game=K.gameTemplates.orchardCatch(config);
const drawBoard=game.draw;
const rail=document.querySelector('#harvest-guide');
document.body.append(rail);
rail.style.cssText='position:fixed;z-index:6;pointer-events:none;box-sizing:border-box;height:32px;background:#fff4da;border:1px solid #183938;border-radius:5px;display:none;align-items:center;justify-content:space-evenly';
function slots(capacity,filled,color,selected){
  const row=document.createElement('span');
  row.style.cssText='min-width:37px;height:24px;align-items:center;justify-content:center;display:flex;gap:3px;padding:3px;border:1px solid #183938;border-radius:4px;box-sizing:border-box';
  if(selected)row.style.borderWidth='2px';
  for(let i=0;i<capacity;i++){
    const dot=document.createElement('i');
    dot.style.cssText='width:9px;height:9px;flex:none;box-sizing:border-box;border:1px solid #183938;border-radius:50%;background:'+(i<filled?color:'#fff4da');
    row.append(dot);
  }
  return row;
}
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const board=g.canvas.getBoundingClientRect(),world=g.data.w,level=g.data.level;
  const visible=world&&board.top>=34&&['play','between'].includes(g.state);
  rail.hidden=!visible;
  rail.style.display=visible?'flex':'none';
  if(!visible)return;
  Object.assign(rail.style,{top:board.top-34+'px',left:board.left+'px',width:board.width+'px'});
  const qty=level.batches[world.index]?.[0]||0;
  const key=[world.side,qty,...world.fill,...level.capacity].join('|');
  if(rail.dataset.signature===key)return;
  rail.dataset.signature=key;
  rail.replaceChildren(slots(level.capacity[0],world.fill[0],'#2b727c',world.side===0),
    slots(qty,qty,'#b64d30',false),slots(level.capacity[1],world.fill[1],'#2b727c',world.side===1));
};
K.game(game);
const prepare=K.onState;
K.onState=state=>{
  if(state.demo===true)levels[0]=teacherLevel;
  if(state.demo===false)levels[0]=learnerLevel;
  prepare(state);
};
