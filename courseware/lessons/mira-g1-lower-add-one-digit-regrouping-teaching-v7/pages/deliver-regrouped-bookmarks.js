K.startPictureFallback=()=>{
  const image=K.el('img','pic');
  image.alt='三十八张书签添上五张';
  image.src='__IMG:depot-ready__';
  image.style.objectFit='contain';
  return image;
};
K.ready({title:'把书签送到总数柜',sub:'先合散件，再数整套和余张。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
const crate={
  '38-5':'__IMG:crate-38-5__',
  '47-6':'__IMG:crate-47-6__',
  '63-7':'__IMG:crate-63-7__',
  '35-8':'__IMG:crate-35-8__',
  '9-45':'__IMG:crate-9-45__',
  '7-58':'__IMG:crate-7-58__',
  '76-6':'__IMG:crate-76-6__',
  '84-7':'__IMG:crate-84-7__',
  '26-9':'__IMG:crate-26-9__',
};
const order={
  '38-5':'__IMG:order-38-5__',
  '47-6':'__IMG:order-47-6__',
  '63-7':'__IMG:order-63-7__',
  '35-8':'__IMG:order-35-8__',
  '9-45':'__IMG:order-9-45__',
  '7-58':'__IMG:order-7-58__',
  '76-6':'__IMG:order-76-6__',
  '84-7':'__IMG:order-84-7__',
  '26-9':'__IMG:order-26-9__',
};
const packed={
  '38-5':'__IMG:packed-38-5__',
  '47-6':'__IMG:packed-47-6__',
  '63-7':'__IMG:packed-63-7__',
  '35-8':'__IMG:packed-35-8__',
  '9-45':'__IMG:packed-9-45__',
  '7-58':'__IMG:packed-7-58__',
  '76-6':'__IMG:packed-76-6__',
  '84-7':'__IMG:packed-84-7__',
  '26-9':'__IMG:packed-26-9__',
};
const docks={
  35:'__IMG:dock-35__',43:'__IMG:dock-43__',53:'__IMG:dock-53__',54:'__IMG:dock-54__',
  65:'__IMG:dock-65__',70:'__IMG:dock-70__',82:'__IMG:dock-82__',91:'__IMG:dock-91__',
};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();
    image.src=src;
    return [key,image];
  }));
}
const views=pictures(order),results=pictures(packed);
const parkedPreview=new WeakMap();
const orderBox={x:24,y:166,w:226,h:130};
const resultBox={x:1027,y:365,w:226,h:130};
const hints=['看一看，刚装的新套算进去了吗？','原套和新套各数一次，再数外面的余张。'];
const cue={hint:'docks-hint',hint2:'docks-help',praise:'docks-praise'};
const item=(x,y,a,b)=>({x,y,token:a+'-'+b,group:'dock-'+(a+b)});
const dock=(x,y,total)=>({x,y,group:'dock-'+total,sample:'dock-'+total});
const dockIcons=Object.fromEntries(Object.entries(docks).map(([total,src])=>['dock-'+total,src]));
const options=K.gameTemplates.sortingDepot({
  art:{backdrop:'__IMG:bookmark-workroom__',frames:['__IMG:bookmark-cart__','__IMG:bookmark-cart-push__'],
    sticker:'__IMG:bookmark-parcel-award__',icons:{...crate,...dockIcons}},voiceLead:true,
  cues:[{...cue,goal:'docks-two'},{...cue,goal:'docks-three'},{...cue,goal:'docks-four'}],
  levels:[
    {map:['########','#......#','#.S....#','#......#','#......#','########'],step:.34,hints,
      items:[item(3,2,38,5),item(5,3,47,6)],docks:[dock(3,4,43),dock(4,2,53)]},
    {map:['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],step:.29,hints,
      items:[item(4,2,63,7),item(4,4,35,8),item(3,3,9,45)],docks:[dock(6,2,70),dock(7,4,43),dock(6,3,54)]},
    {map:['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],step:.25,hints,
      items:[item(4,3,7,58),item(7,4,76,6),item(4,2,84,7),item(4,5,26,9)],
      docks:[dock(7,3,65),dock(8,4,82),dock(8,2,91),dock(7,5,35)]},
  ],
  doneText:'每箱书签都按实际总数送到了。',
});
function picture(context,image,box){
  if(image?.complete&&image.naturalWidth)context.drawImage(image,box.x,box.y,box.w,box.h);
}
options.drawTop=(game,context)=>{
  const {w,level}=game.data;
  if(!w)return;
  const {p,items}=w.state;
  const cols=level.map[0].length;
  const distance=i=>Math.abs(items[i]%cols-p%cols)+Math.abs(Math.floor(items[i]/cols)-Math.floor(p/cols));
  const nearest=items.flatMap((cell,i)=>cell>=0?[i]:[]).sort((a,b)=>distance(a)-distance(b))[0];
  // During the teacher's first delivery, keep its original order beside the result.
  const orderIndex=game.autoLoop?0:nearest;
  if(orderIndex!==undefined)picture(context,views[level.items[orderIndex].token],orderBox);
  const last=items.findIndex((cell,i)=>cell<0&&w.old.items[i]>=0);
  if(last>=0)parkedPreview.set(w,last);
  const completed=parkedPreview.get(w);
  if(completed!==undefined){
    if(items[completed]<0)picture(context,results[level.items[completed].token],resultBox);
    else parkedPreview.delete(w);
  }
  bookmarkDepotForeground(game,orderIndex,parkedPreview.get(w));
};
const game=K.game(options);
game.follow('#depot-order',()=>orderBox);
game.follow('#first-total-dock',()=>({x:565,y:421,w:72,h:72}));
game.follow('#depot-result',()=>resultBox);
K.$('[data-arc-input=down]').id='push-bookmark-crate';
const setState=K.onState;
K.onState=(state,content)=>{
  const result=setState(state,content);
  if(state.pause===false||state.demo===false){
    for(const element of K.$$('.teach-hl'))element.classList.remove('teach-hl');
  }
  return result;
};

function bookmarkDepotNode(selector){
  const node=K.$(selector),body=node?.ownerDocument?.body;
  if(!body)return null;
  // These are physical CSS pixels in the game iframe, outside the scaled canvas.
  if(node.parentElement!==body)body.appendChild(node);
  node.classList.add('bookmark-foreground');
  return node;
}
function bookmarkDepotLabel(value,x,y,size=14){return `<text x="${x}" y="${y}" text-anchor="middle" font-family="sans-serif" font-size="${size}" font-weight="700" fill="#183f3d">${value}</text>`;}
function bookmarkDepotUnit(x,y,color){return `<path data-bookmark="1" d="M${x} ${y}h7v10l-3.5-2-3.5 2z" fill="${color}" stroke="#183f3d" stroke-width=".6"/>`;}
function bookmarkDepotUnits(n,x,y,color,cols=5){return `<g data-units="${n}">`+Array.from({length:n},(_,i)=>bookmarkDepotUnit(x+i%cols*8,y+Math.floor(i/cols)*12,color)).join('')+'</g>';}
function bookmarkDepotTen(x,y,color){return `<g data-ten="1"><rect x="${x}" y="${y}" width="20" height="16" rx="4" fill="#fff7df" stroke="${color}" stroke-width="1.5"/>`+Array.from({length:10},(_,i)=>`<path d="M${x+2+i*1.7} ${y+2}v3" stroke="${color}" stroke-width="1"/>`).join('')+bookmarkDepotLabel(10,x+10,y+14,12)+'</g>';}
function bookmarkDepotTens(n,x,y,color){return `<g data-tens="${n}">`+Array.from({length:n},(_,i)=>bookmarkDepotTen(x+i%4*22,y+Math.floor(i/4)*18,color)).join('')+'</g>';}
function bookmarkDepotModel(token){
  const [a,b]=token.split('-').map(Number),whole=Math.max(a,b),added=Math.min(a,b),old=whole%10;
  return {a,b,tens:Math.floor(whole/10),old,added,left:(old+added)%10,total:a+b};
}
function bookmarkDepotSvg(width,height,content){return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${content}</svg>`;}
function bookmarkDepotOrderSvg(token,width){
  const m=bookmarkDepotModel(token),rows=Math.ceil(m.tens/4),unitY=24+rows*18;
  return {height:unitY+24,markup:bookmarkDepotSvg(width,unitY+24,
    bookmarkDepotLabel(m.a+' + '+m.b,width/2,16,15)+
    bookmarkDepotTens(m.tens,6,23,'#2d7180')+
    `<path d="M${width/2} ${unitY-1}v25" stroke="#d5bd85"/>`+
    bookmarkDepotUnits(m.old,6,unitY,'#2d7180')+bookmarkDepotUnits(m.added,width/2+5,unitY,'#c37b32'))};
}
function bookmarkDepotProofSvg(token,width){
  const m=bookmarkDepotModel(token),rows=Math.ceil(m.tens/4),newY=6+rows*18,height=newY+40;
  return {height,markup:bookmarkDepotSvg(width,height,
    `<g data-part="original-tens">${bookmarkDepotTens(m.tens,6,6,'#2d7180')}</g>`+
    `<path d="M4 ${newY-3}H${width-4}M${width/2} ${newY}v17" stroke="#d5bd85"/>`+
    `<g data-part="new-ten">${bookmarkDepotTen(10,newY,'#c37b32')}</g>`+
    `<g data-part="remaining-ones">${m.left?bookmarkDepotUnits(m.left,width/2+5,newY,'#c37b32',5):bookmarkDepotLabel(0,width*3/4,newY+14,14)}</g>`+
    bookmarkDepotLabel(m.total,width/2,height-4,17))};
}
function bookmarkDepotSetPanel(node,diagram,box,visible){
  node.hidden=!visible;
  if(!visible)return;
  if(node._bookmarkMarkup!==diagram.markup){node.innerHTML=diagram.markup;node._bookmarkMarkup=diagram.markup;}
  Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:diagram.height+'px'});
}
function bookmarkDepotForeground(game,orderIndex,completed){
  const source=bookmarkDepotNode('#depot-order-foreground'),proof=bookmarkDepotNode('#depot-proof-foreground'),docks=bookmarkDepotNode('#depot-docks-foreground');
  if(!source||!proof||!docks)return;
  const target=bookmarkDepotNode('#first-total-dock-foreground');
  if(target){target.hidden=true;target.style.background='transparent';target.style.boxShadow='none';}
  const {w,level}=game.data,visible=!!w&&['play','between'].includes(game.state);
  if(!visible){source.hidden=proof.hidden=docks.hidden=true;return;}
  const win=source.ownerDocument.defaultView,canvas=game.canvas.getBoundingClientRect(),scale=canvas.width/1280;
  const controls=[...source.ownerDocument.querySelectorAll('.arc-controls button')].filter(b=>b.offsetWidth)
    .map(b=>b.getBoundingClientRect()).filter(b=>b.top<180&&b.bottom>8);
  const x=Math.max(8,...controls.filter(b=>b.x+b.width/2<win.innerWidth/2).map(b=>b.right+6));
  const width=Math.min(100,canvas.left+(w.ox-12)*scale-x-6);
  const chosen=orderIndex===undefined?completed:orderIndex;
  const diagram=chosen===undefined?null:bookmarkDepotOrderSvg(level.items[chosen].token,width);
  bookmarkDepotSetPanel(source,diagram,{x,y:6,w:width},diagram!==null);
  const result=completed===undefined?null:bookmarkDepotProofSvg(level.items[completed].token,width);
  bookmarkDepotSetPanel(proof,result,{x,y:(diagram?.height??0)+12,w:width},result!==null);
  const boardRight=canvas.left+(w.ox+level.map[0].length*w.s+12)*scale;
  const right=Math.min(win.innerWidth-8,...controls.filter(b=>b.x+b.width/2>=win.innerWidth/2).map(b=>b.left-6));
  const labelX=boardRight+7,labelWidth=Math.min(58,right-labelX),labelY=i=>10+i*32;
  const markup=level.docks.map((dock,i)=>{
    const cx=canvas.left+(w.ox+(dock.x+.5)*w.s)*scale,cy=canvas.top+(w.oy+(dock.y+.5)*w.s)*scale;
    const total=Number(dock.group.slice(5)),y=labelY(i);
    if(target&&chosen!==undefined&&dock.group===level.items[chosen].group){
      target.hidden=false;target.ariaLabel='总数柜'+total;
      Object.assign(target.style,{left:labelX+'px',top:y+'px',width:labelWidth+'px',height:'24px'});
    }
    return `<path d="M${cx} ${cy}L${labelX-3} ${y+12}" fill="none" stroke="#fff8db" stroke-width="3"/><path d="M${cx} ${cy}L${labelX-3} ${y+12}" fill="none" stroke="#286956" stroke-width="1"/><circle cx="${cx}" cy="${cy}" r="2" fill="#b85337"/><g id="total-dock-${total}" data-total="${total}"><rect x="${labelX}" y="${y}" width="${labelWidth}" height="24" rx="7" fill="#fff5dc" stroke="#286956"/>${bookmarkDepotLabel(total,labelX+labelWidth/2,y+18,18)}</g>`;
  }).join('');
  bookmarkDepotSetPanel(docks,{height:win.innerHeight,markup:bookmarkDepotSvg(win.innerWidth,win.innerHeight,markup)},{x:0,y:0,w:win.innerWidth},true);
  docks.style.background='transparent';docks.style.boxShadow='none';
}

