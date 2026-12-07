K.ready({title:'五粒种子分双篮',sub:'接住整串，送进空位够用的篮子。'});
const splitFiveLevels=[
  {capacity:[1,4],batches:[[1,0],[4,2]],seconds:5.8,catchRadius:146},
  {capacity:[2,3],batches:[[2,0],[3,2]],seconds:5.5,catchRadius:142},
  {capacity:[3,2],batches:[[3,2],[2,0]],seconds:5.2,catchRadius:138},
  {capacity:[4,1],batches:[[4,0],[1,2]],seconds:5,catchRadius:134},
].map(level=>({...level,hints:['把小车开到整串的正下方。','数整串和空圈，空位不够就换篮。']}));
const seedCue={hint:'seed-hint',hint2:'seed-help',praise:'seed-praise'};
const splitOptions=K.gameTemplates.orchardCatch({
  art:{backdrop:'__IMG:seed-workbench__'},voiceLead:true,
  cues:['seed-one-four','seed-two-three','seed-three-two','seed-four-one'].map(goal=>({...seedCue,goal})),
  levels:splitFiveLevels,doneText:'五粒种子的四种分装都试过了！',
});
function splitCircle(x,y,color,r=6){return `<circle cx="${x}" cy="${y}" r="${r}" fill="${color}" stroke="#234942" stroke-width="1"/>`;}
function splitRow(left,right,width=100){
  const units=Array.from({length:left},(_,i)=>splitCircle(12+i*15,20,'#a64d2f')).join('')+
    Array.from({length:right},(_,i)=>splitCircle(88-(right-1-i)*15,20,'#286352')).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} 40">${units}<path d="M${12+(left-.5)*15} 8v24" stroke="#9f956e" stroke-width="1"/></svg>`;
}
function splitBasketSvg(capacity,fill,side){
  let drawing='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 166">';
  drawing+='<text x="50" y="24" text-anchor="middle" font-size="21" font-weight="700" fill="#234942">5</text>';
  drawing+=Array.from({length:5},(_,i)=>splitCircle(14+i*18,39,'#8d392b',6)).join('');
  for(let b=0;b<2;b++){
    const color=b?'#286352':'#a64d2f',base=b*50;
    drawing+=`<rect x="${4+base}" y="64" width="42" height="90" rx="9" fill="${b?'#dceee5':'#ffe2a6'}" stroke="${color}" stroke-width="${side===b?3:1}"/>`;
    for(let i=0;i<capacity[b];i++){
      const row=Math.floor(i/2),inRow=Math.min(2,capacity[b]-row*2),x=base+25+(i%2-(inRow-1)/2)*18;
      const y=capacity[b]<=2?109:98+row*22;
      drawing+=`<circle cx="${x}" cy="${y}" r="8" fill="${i<fill[b]?color:'#fff8ea'}" stroke="${color}" stroke-width="1.5"/>`;
    }
  }
  return drawing+'</svg>';
}
function splitBunchSvg(quantity,side){
  const circles=Array.from({length:quantity},(_,i)=>splitCircle(37+(i%2)*25,17+Math.floor(i/2)*26,'#8d392b',9)).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 62">${circles}<path d="M28 57h44" fill="none" stroke="${side?'#286352':'#a64d2f'}" stroke-width="3"/></svg>`;
}
function splitPublicState(game){
  const {w,level}=game.data||{};
  if(!w||!level)return null;
  return {capacity:level.capacity.slice(),fill:w.fill.slice(),side:w.side,
    quantity:w.index<level.batches.length?level.batches[w.index][0]:null,
    completed:w.index===level.batches.length};
}
function splitForeground(game,showExamples){
  if(typeof document==='undefined')return;
  const nodes=['basket-plan','ordered-splits','falling-bunch'].map(id=>document.getElementById(id));
  const state=splitPublicState(game),visible=!!state&&['play','between'].includes(game.state)&&
    ['#ready','#finish','#gcard'].every(id=>!K.$(id)||K.$(id).classList.contains('gone'));
  const board=game.canvas.getBoundingClientRect(),scale=board.width/1280;
  const small=innerWidth<=700;
  const left=small?60:board.left+18*scale,right=small?innerWidth-162:board.right-218*scale;
  const width=small?100:200*scale;
  for(const [i,node] of nodes.entries()){
    if(node.parentElement!==document.body)document.body.append(node);
    const x=i===0?left:i===1&&small?(innerWidth-width)/2:right;
    Object.assign(node.style,{left:x+'px',top:(small?8:board.top+83*scale)+'px',width:width+'px',height:(i===1?160:i===0?166:62)*(small?1:2*scale)+'px'});
    node.hidden=!visible||(i===1?!showExamples:i===2?showExamples||state.quantity===null:false);
  }
  if(!visible)return;
  const basket=splitBasketSvg(state.capacity,state.fill,state.side);
  if(nodes[0]._picture!==basket){nodes[0].innerHTML=basket;nodes[0]._picture=basket;}
  if(!nodes[1]._drawn){
    for(let i=0;i<4;i++)nodes[1].children[i].innerHTML=splitRow(i+1,4-i);
    nodes[1]._drawn=true;
  }
  if(state.quantity!==null){const bunch=splitBunchSvg(state.quantity,state.side);if(nodes[2]._picture!==bunch){nodes[2].innerHTML=bunch;nodes[2]._picture=bunch;}}
}
let splitShowExamples=true;
const splitDraw=splitOptions.draw;
splitOptions.draw=(game,context)=>{splitDraw(game,context);splitForeground(game,splitShowExamples);};
splitOptions.onState=(_game,state)=>{
  if(state.demo===true&&state.pause===true)splitShowExamples=true;
  if(state.pause===false||state.demo===false)splitShowExamples=false;
  if(state.pause===false)for(const node of K.$$('.teach-hl'))node.classList.remove('teach-hl');
};
K.game(splitOptions);
