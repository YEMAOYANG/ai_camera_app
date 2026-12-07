const levels = [
  {bottom: [3,null,null,null,2,null], pieces: [2,3],total:5,interval:2.2},
  {bottom: [2,null,null,1,null,2], pieces: [1,2,1],total:3,interval:1.7},
  {bottom: [3,null,3,null,2,null], pieces: [2,2,3],total:5,interval:1.24}
];
const config = {
  levels,
  art: {backdrop: '__IMG:tile-background__', sticker: '__IMG:single-fruit__',
    icons:{1:'__IMG:dots-1__',2:'__IMG:dots-2__',3:'__IMG:dots-3__',4:'__IMG:dots-4__',5:'__IMG:dots-5__'}},
  cues: Array.from({length:3},()=>({hint:'hint',hint2:'help',praise:'praise'}))
};
const teacherLevel={bottom:[2,null,null,null,1,null],pieces:[1,2],total:3,interval:2.2};
const learnerLevel=levels[0];
K.ready({title:'落下点块，拼成指定总数',img:config.art.backdrop});
const game=K.gameTemplates.fallingTiles(config);
const drawBoard=game.draw;
const rail=document.querySelector('#tile-guide');
document.body.append(rail);
rail.style.cssText='position:fixed;z-index:6;pointer-events:none;box-sizing:border-box;height:32px;background:#fff4da;border:1px solid #183938;border-radius:5px;display:none;justify-content:center;align-items:center;gap:4px';
function counters(value, accent) {
  const box=document.createElement('span');
  box.style.cssText='width:40px;height:24px;display:flex;align-items:center;justify-content:center;gap:1px;border:1px solid #183938;border-radius:4px;box-sizing:border-box';
  if (accent) box.style.borderWidth='2px';
  for(let i=0;i<value;i++){
    const dot=document.createElement('i');
    dot.style.cssText='width:6px;height:6px;flex:none;border-radius:50%;background:#2b727c';
    box.append(dot);
  }
  return box;
}
game.draw=(g,ctx)=>{
  drawBoard(g,ctx);
  const board=g.canvas.getBoundingClientRect(),world=g.data.w,level=g.data.level;
  const visible=world&&board.top>=34&&['play','between'].includes(g.state);
  rail.hidden=!visible;
  rail.style.display=visible?'flex':'none';
  if(!visible)return;
  Object.assign(rail.style,{top:board.top-34+'px',left:board.left+'px',width:board.width+'px'});
  const lower=world.board.at(-1).filter(v=>v!==null);
  const falling=level.pieces[world.i];
  const data=[level.total,falling,...lower];
  const signature=data.join('|');
  if(rail.dataset.signature===signature)return;
  rail.dataset.signature=signature;
  rail.replaceChildren(...data.map((v,i)=>counters(v||0,i===0)));
};
K.game(game);
const prepare=K.onState;
K.onState=state=>{
  if(state.demo===true)levels[0]=teacherLevel;
  if(state.demo===false)levels[0]=learnerLevel;
  prepare(state);
};
