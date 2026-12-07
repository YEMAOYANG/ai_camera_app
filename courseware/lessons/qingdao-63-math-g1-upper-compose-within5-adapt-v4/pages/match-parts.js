K.ready({title:'给落块找另一部分',sub:'两部分合起来，要和整组一样多。'});
const partHints=['先数落块，再分别数下面各个底座。','用整组对应已有的一部分，再找缺少的一部分。'];
const partLevels=[
  {total:4,bottom:[null,1,null,2,null,null],pieces:[2,3],interval:2.4},
  {total:4,bottom:[null,3,null,1,null,null],pieces:[1,3],interval:2.2},
  {total:3,bottom:[null,1,null,2,null,null],pieces:[1,2],interval:2.1},
  {total:2,bottom:[null,1,null,1,null,null],pieces:[1,1],interval:2},
].map(level=>({...level,hints:partHints}));
const partCue={hint:'parts-hint',hint2:'parts-help',praise:'parts-praise'};
const partOptions=K.gameTemplates.fallingTiles({
  art:{backdrop:'__IMG:label-station__',icons:{'1':'__IMG:quantity-1__','2':'__IMG:quantity-2__','3':'__IMG:quantity-3__','4':'__IMG:quantity-4__'}},
  voiceLead:true,cues:['parts-four-equal','parts-four-change','parts-three','parts-two'].map(goal=>({...partCue,goal})),
  levels:partLevels,doneText:'两部分都和整组对上了！',
});
function partUnits(count,x,y,color='#8d392b',radius=6,step=19){
  return Array.from({length:count},(_,i)=>`<circle cx="${x+(i%2)*step}" cy="${y+Math.floor(i/2)*step}" r="${radius}" fill="${color}" stroke="#234942" stroke-width="1"/>`).join('');
}
function partSvg(width,height,content){return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}">${content}</svg>`;}
function partPublicState(game,previous){
  const {w,level,progress=0}=game.data||{};
  if(!w||!level)return null;
  const candidates=[];
  w.board.forEach((row,y)=>row.forEach((value,x)=>{if(value!==null)candidates.push({value,x,y});}));
  const same=previous?.world===w;
  let result=same?previous.result:null;
  // A successful transition removes an actual board cell. Keep both observed
  // parts; arithmetic alone cannot invent an earned result.
  if(same&&progress===previous.progress+1&&w.i===previous.index+1){
    const removed=previous.candidates.filter(old=>!candidates.some(now=>now.x===old.x&&now.y===old.y&&now.value===old.value));
    if(removed.length===1)result={incoming:previous.incoming,base:removed[0].value};
  }
  const showingResult=!!result&&(game.state==='between'||w.delay>0);
  return {total:level.total,incoming:showingResult?result.incoming:level.pieces[w.i]??null,
    candidates,result,showingResult,history:{world:w,candidates,progress,index:w.i,incoming:level.pieces[w.i]??null,result}};
}
function partBaseSvg(candidates){
  return partSvg(100,94,candidates.map((value,i)=>{
    const compact=candidates.length>2,columns=compact?3:2,cell=compact?32:48,x=3+i%columns*cell,y=5+Math.floor(i/columns)*43;
    return `<rect x="${x}" y="${y}" width="${compact?30:42}" height="${compact?41:77}" rx="6" fill="#dceee5" stroke="#286352"/>`+
      (compact?partUnits(value.value,x+8,y+12,'#286352',5,14):partUnits(value.value,x+12,y+24,'#286352',6.5));
  }).join(''));
}
function partResultSvg(result,total){
  const group=(n,x,color)=>Array.from({length:n},(_,i)=>`<circle cx="${x}" cy="${15+i*17}" r="6" fill="${color}" stroke="#234942" stroke-width="1"/>`).join('');
  return partSvg(50,113,`<rect x="2" y="3" width="21" height="55" rx="5" fill="#ffe2a6"/><rect x="27" y="3" width="21" height="55" rx="5" fill="#dceee5"/>`+
    group(result.incoming,12,'#8d392b')+group(result.base,38,'#286352')+
    '<path d="M12 61 25 71 38 61" fill="none" stroke="#234942" stroke-width="2"/>'+
    partUnits(total,15,84,'#234942',6));
}
function partPlace(node,markup,box,visible){
  if(node.parentElement!==document.body)document.body.append(node);
  node.hidden=!visible;if(!visible)return;
  if(node._picture!==markup){node.innerHTML=markup;node._picture=markup;}
  Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
}
let partHistory=null;
function partForeground(game){
  if(typeof document==='undefined')return;
  const view=partPublicState(game,partHistory);partHistory=view?.history||null;
  const visible=!!view&&['play','between'].includes(game.state)&&
    ['#ready','#finish','#gcard'].every(id=>!K.$(id)||K.$(id).classList.contains('gone'));
  const board=game.canvas.getBoundingClientRect(),scale=board.width/1280,small=innerWidth<=700;
  const width=small?100:220*scale,left=small?60:board.left+20*scale,right=small?innerWidth-162:board.right-240*scale;
  const top=small?6:board.top+65*scale,factor=small?1:2.2*scale;
  const whole=partSvg(100,58,`<text x="50" y="22" text-anchor="middle" font-size="20" font-weight="700" fill="#234942">${view?.total||''}</text>`+
    Array.from({length:view?.total||0},(_,i)=>`<circle cx="${20+i*19}" cy="40" r="6" fill="#234942"/>`).join(''));
  const incoming=partSvg(100,70,view?.incoming===null?'':partUnits(view?.incoming||0,40,23,'#8d392b',8));
  partPlace(K.$('#whole-plan'),whole,{x:right,y:top,w:width,h:58*factor},visible);
  partPlace(K.$('#incoming-part'),incoming,{x:left,y:top,w:width,h:70*factor},visible);
  partPlace(K.$('#bottom-parts'),partBaseSvg(view?.candidates||[]),{x:left,y:top+78*factor,w:width,h:94*factor},visible);
  partPlace(K.$('#matched-parts'),view?.result?partResultSvg(view.result,view.total):'',{x:right,y:top+64*factor,w:width/2,h:113*factor},visible&&!!view?.result);
}
const partDraw=partOptions.draw;
partOptions.draw=(game,context)=>{partDraw(game,context);partForeground(game);};
partOptions.onState=(_game,state)=>{if(state.pause===false)for(const node of K.$$('.teach-hl'))node.classList.remove('teach-hl');};
K.game(partOptions);
