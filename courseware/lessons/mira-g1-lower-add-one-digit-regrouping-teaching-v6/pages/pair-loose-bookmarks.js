K.startPictureFallback=()=>{
  const image=K.el('img','pic');
  image.alt='五张和六张书签合成十一张';
  image.src='__IMG:tiles-ready__';
  image.style.objectFit='contain';
  return image;
};
K.ready({title:'给落下的散书签找搭档',sub:'先数两堆散书签，合到目标数量再落下。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
const icons={
  'old-5':'__IMG:tile-old-5__','old-7':'__IMG:tile-old-7__','old-8':'__IMG:tile-old-8__','old-9':'__IMG:tile-old-9__',
  'new-3':'__IMG:tile-new-3__','new-4':'__IMG:tile-new-4__','new-5':'__IMG:tile-new-5__',
  'new-6':'__IMG:tile-new-6__','new-7':'__IMG:tile-new-7__','new-8':'__IMG:tile-new-8__','new-9':'__IMG:tile-new-9__',
};
const proofSources={
  '5-6':'__IMG:tile-proof-5-6__','8-3':'__IMG:tile-proof-8-3__','7-6':'__IMG:tile-proof-7-6__','9-4':'__IMG:tile-proof-9-4__',
  '8-5':'__IMG:tile-proof-8-5__','9-7':'__IMG:tile-proof-9-7__','8-8':'__IMG:tile-proof-8-8__','7-9':'__IMG:tile-proof-7-9__',
};
const proof=Object.fromEntries(Object.entries(proofSources).map(([key,src])=>{
  const image=new Image();
  image.src=src;
  return [key,image];
}));
const resultBox={x:1010,y:402,w:239,h:110};
const count=token=>Number(token.split('-')[1]);
const hints=['看清落下的一堆，再数旁边的旧散张。','两堆合到目标数量，才挨着落下。'];
const cue={hint:'tiles-hint',hint2:'tiles-help',praise:'tiles-praise'};
function level(bottom,pieces,total,interval){
  return {
    bottom:bottom.map(n=>n===null?null:'old-'+n),pieces:pieces.map(n=>'new-'+n),
    total,interval,hints,
    matches:(next,old)=>next.startsWith('new-')&&old.startsWith('old-')&&count(next)+count(old)===total,
  };
}
const options=K.gameTemplates.fallingTiles({
  art:{backdrop:'__IMG:bookmark-worktable__',sticker:'__IMG:bookmark-award__',icons},voiceLead:true,
  cues:[{...cue,goal:'tiles-eleven',praise:'tiles-eleven-praise'},
    {...cue,goal:'tiles-thirteen'},{...cue,goal:'tiles-sixteen'}],
  levels:[
    level([5,null,8,null,7,null],[6,3],11,2.4),
    level([null,7,null,9,null,8],[6,4,5],13,2.08),
    level([9,null,8,null,7,null],[7,8,9],16,1.78),
  ],
  doneText:'配好的散件每次换出一套，余张也留好了。',
});
options.drawTop=(game,context)=>{
  const {level,progress}=game.data;
  bookmarkTileForeground(game);
  if(!level||!progress)return;
  const added=count(level.pieces[progress-1]);
  const image=proof[(level.total-added)+'-'+added];
  if(image?.complete&&image.naturalWidth)context.drawImage(image,resultBox.x,resultBox.y,resultBox.w,resultBox.h);
};
const game=K.game(options);
game.follow('#first-old-loose',()=>({x:430,y:526,w:70,h:70}));
game.follow('#loose-target-total',()=>({x:906,y:166,w:168,h:140}));
game.follow('#tile-result',()=>resultBox);
K.$('[data-arc-input=action]').id='drop-bookmark-tile';
const setState=K.onState;
K.onState=(state,content)=>{
  const result=setState(state,content);
  if(state.pause===false||state.demo===false){
    for(const element of K.$$('.teach-hl'))element.classList.remove('teach-hl');
  }
  return result;
};

function bookmarkForegroundNode(selector){
  const node=K.$(selector),body=node?.ownerDocument?.body;
  if(!body)return null;
  if(node.parentElement!==body)body.appendChild(node);
  node.classList.add('bookmark-foreground');
  return node;
}
function bookmarkLabel(value,x,y,size=14){return `<text x="${x}" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="700" fill="#183f3d">${value}</text>`;}
function bookmarkUnit(x,y,color){return `<path data-bookmark="1" d="M${x} ${y}h7v10l-3.5-2-3.5 2z" fill="${color}" stroke="#183f3d" stroke-width=".6"/>`;}
function bookmarkUnits(n,x,y,color,cols=5){return `<g data-units="${n}">`+Array.from({length:n},(_,i)=>bookmarkUnit(x+i%cols*8,y+Math.floor(i/cols)*12,color)).join('')+'</g>';}
function bookmarkTen(x,y,color){return `<g data-ten="1"><rect x="${x}" y="${y}" width="20" height="16" rx="4" fill="#fff7df" stroke="${color}" stroke-width="1.5"/>`+Array.from({length:10},(_,i)=>`<path d="M${x+2+i*1.7} ${y+2}v3" stroke="${color}" stroke-width="1"/>`).join('')+bookmarkLabel(10,x+10,y+14,12)+'</g>';}
function bookmarkSvg(width,height,content){return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;}
function bookmarkSetPanel(node,markup,box,visible){
  node.hidden=!visible;
  if(!visible)return;
  if(node._bookmarkMarkup!==markup){node.innerHTML=markup;node._bookmarkMarkup=markup;}
  Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
}
function bookmarkRegions(game,leftLogical,rightLogical){
  const node=bookmarkForegroundNode('#loose-target-foreground');
  if(!node)return null;
  const win=node.ownerDocument.defaultView,canvas=game.canvas.getBoundingClientRect(),scale=canvas.width/1280;
  const controls=[...node.ownerDocument.querySelectorAll('.arc-controls button')].filter(b=>b.offsetWidth)
    .map(b=>b.getBoundingClientRect()).filter(b=>b.top<180&&b.bottom>8);
  const left=Math.max(8,...controls.filter(b=>b.x+b.width/2<win.innerWidth/2).map(b=>b.right+6));
  const right=Math.min(win.innerWidth-8,...controls.filter(b=>b.x+b.width/2>=win.innerWidth/2).map(b=>b.left-6));
  const boardLeft=canvas.left+leftLogical*scale,boardRight=canvas.left+rightLogical*scale;
  return {left:{x:left,w:Math.max(0,Math.min(112,boardLeft-left-6))},right:{x:boardRight+6,w:Math.max(0,Math.min(100,right-boardRight-6))}};
}
function bookmarkTileInputSvg(total,added,old,width){
  const incoming=bookmarkUnits(added,width/2-19,8,'#c37b32',5)+bookmarkLabel(added,width/2,48,16);
  const candidates=old.map((n,i)=>{
    const x=4+i*(width-8)/3;
    return bookmarkUnits(n,x+2,67,'#2d7180',3)+bookmarkLabel(n,x+(width-8)/6,118,16);
  }).join('');
  return bookmarkSvg(width,126,incoming+`<path d="M${width/2} 52v7m-4-4 4 4 4-4" fill="none" stroke="#c37b32" stroke-width="2"/>`+candidates);
}
function bookmarkTileProofSvg(total,old,width){
  const left=total-10,cell=8.4,start=(width-cell*5)/2;
  const grid=Array.from({length:10},(_,i)=>`<rect x="${start+i%5*cell}" y="${7+Math.floor(i/5)*12}" width="8" height="11" rx="1" fill="#fff9e9" stroke="#2d7180"/>`+bookmarkUnit(start+i%5*cell+.5,7+Math.floor(i/5)*12,i<old?'#2d7180':'#c37b32')).join('');
  return bookmarkSvg(width,116,grid+`<path d="M${width/2} 36v12m-5-5 5 5 5-5" fill="none" stroke="#c37b32" stroke-width="2"/>`+
    bookmarkTen(4,57,'#c37b32')+bookmarkUnits(left,32,57,'#c37b32',3)+bookmarkLabel(total+' = 10 + '+left,width/2,108,13));
}
function bookmarkTileForeground(game){
  const source=bookmarkForegroundNode('#loose-input-foreground'),proofNode=bookmarkForegroundNode('#loose-proof-foreground');
  if(!source||!proofNode)return;
  const goal=bookmarkForegroundNode('#loose-target-foreground'),regions=bookmarkRegions(game,417,863),{level,w,progress}=game.data;
  const visible=!!w&&['play','between'].includes(game.state);
  if(!visible){for(const node of [goal,source,proofNode])node.hidden=true;return;}
  const current=game.autoLoop?0:Math.min(w.i,level.pieces.length-1),added=count(level.pieces[current]);
  const old=(game.autoLoop?level.bottom:w.board[6]).filter(v=>typeof v==='string'&&v.startsWith('old-')).map(count);
  bookmarkSetPanel(source,bookmarkTileInputSvg(level.total,added,old,regions.left.w),{...regions.left,y:8,h:126},true);
  bookmarkSetPanel(goal,bookmarkSvg(regions.right.w,28,bookmarkLabel(level.total,regions.right.w/2,22,20)),{...regions.right,y:8,h:28},true);
  const previous=progress?count(level.pieces[progress-1]):0;
  bookmarkSetPanel(proofNode,bookmarkTileProofSvg(level.total,level.total-previous,regions.right.w),{...regions.right,y:42,h:116},progress>0);
}

