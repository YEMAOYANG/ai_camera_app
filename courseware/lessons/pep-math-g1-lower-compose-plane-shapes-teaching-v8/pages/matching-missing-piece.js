K.ready({title:'弹珠送纸片补图',sub:'看待发纸片，瞄准同样的虚线空位。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:bench-square-borders__';},{once:true});

const hints=['先别急着发射。看手里的纸片，再去比虚线空位。','一条条比纸片和空位的边。长短和朝向都对，再发射。'];
const common={hint:'marble-hint',hint2:'marble-help',praise:'marble-praise'};
const pairs=[
  ['p-narrow','g-narrow'],['p-wide','g-wide'],['p-diag','g-diag'],['p-small','g-small'],
  ['p-slant','g-slant'],['p-equi','g-equi'],['p-peaked','g-peaked'],
];
const art={
    backdrop:'__IMG:paper-table__',sticker:'__IMG:petal-sticker__',
    icons:{
      'p-narrow':'__IMG:piece-narrow__','g-narrow':'__IMG:gap-narrow__',
      'p-wide':'__IMG:piece-wide__','g-wide':'__IMG:gap-wide__',
      'p-diag':'__IMG:piece-diag__','g-diag':'__IMG:gap-diag__',
      'p-small':'__IMG:piece-small__','g-small':'__IMG:gap-small__',
      'p-slant':'__IMG:piece-slant__','g-slant':'__IMG:gap-slant__',
      'p-equi':'__IMG:piece-equi__','g-equi':'__IMG:gap-equi__',
      'p-peaked':'__IMG:piece-peaked__','g-peaked':'__IMG:gap-peaked__',
    },
};
const options=K.gameTemplates.magnetMarbles({
  art,
  voiceLead:true,
  stepVoiceLead:true,
  cues:[
    {...common,goal:'width-one',steps:['width-one','width-two']},
    {...common,goal:'half-large',steps:['half-large','half-small']},
    {...common,goal:'peak',steps:['peak','slope','center']},
  ],
  doneText:'每个缺口都补出了完整的图形！',
  levels:[
    {targets:[{x:430,value:'g-narrow'},{x:846,value:'g-wide'}],queue:['p-narrow','p-wide'],
      targetWidth:188,targetHeight:128,speed:500,drift:8,pairs,hints},
    {targets:[{x:407,value:'g-small'},{x:852,value:'g-diag'}],queue:['p-diag','p-small'],
      targetWidth:170,targetHeight:128,speed:478,drift:17,pairs,hints},
    {targets:[{x:387,value:'g-slant'},{x:640,value:'g-equi'},{x:890,value:'g-peaked'}],
      queue:['p-peaked','p-slant','p-equi'],targetWidth:156,targetHeight:126,speed:455,drift:27,pairs,hints},
  ],
});

function loadPictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const picture=new Image();
    picture.src=src;
    return [key,picture];
  }));
}
const largePieces=loadPictures({
  'p-narrow':'__IMG:piece-narrow__','p-wide':'__IMG:piece-wide__','p-diag':'__IMG:piece-diag__',
  'p-small':'__IMG:piece-small__','p-slant':'__IMG:piece-slant__','p-equi':'__IMG:piece-equi__',
  'p-peaked':'__IMG:piece-peaked__',
});
const completed=loadPictures({
  'p-narrow':'__IMG:filled-narrow__','p-wide':'__IMG:filled-wide__','p-diag':'__IMG:filled-diag__',
  'p-small':'__IMG:filled-small__','p-slant':'__IMG:filled-slant__','p-equi':'__IMG:filled-equi__',
  'p-peaked':'__IMG:filled-peaked__',
});
const gaps=loadPictures(Object.fromEntries(Object.entries(art.icons).filter(([key])=>key.startsWith('g-'))));

// Bounds of the actual colored shapes and outlines in the registered 220×177
// art. Every item on a level shares a single display scale, including the
// unfired piece and the shape left behind by a successful shot.
const crops={
  narrow:[[66,65,88,47],[21,10,90,90],[22,11,88,88]],
  wide:[[36,65,148,47],[21,10,149,90],[22,11,147,88]],
  diag:[[66,44,88,89],[21,10,90,90],[22,11,88,88]],
  small:[[77,56,66,65],[21,10,67,67],[22,11,65,65]],
  peaked:[[66,44,88,89],[21,10,174,90],[22,11,172,88]],
  slant:[[23,50,174,77],[21,10,176,77],[22,11,174,75]],
  equi:[[66,50,88,77],[22,11,172,150],[22,11,172,149]],
};
const paintable=picture=>picture?.complete&&picture.naturalWidth>0;
let detail;
const setup=options.setup;
options.setup=function(game){
  setup.call(this,game);
  const piece=K.$('#marble-piece-view');
  const targets=['left','middle','right'].map(side=>K.$('#marble-'+side+'-gap'));
  const row=K.$('#marble-target-row');
  document.body.append(piece,...targets,row);
  detail={piece,targets,row,key:null};
};

function boundsAboveTargets(board, targetHeight){
  const top=5;
  const targetTop=board.top+(229-targetHeight/2)*board.height/720;
  const height=Math.min(84,Math.floor(targetTop-top-8));
  let left=8,right=innerWidth-8;
  const middle=innerWidth/2;
  for(const control of document.querySelectorAll('button')){
    const rect=control.getBoundingClientRect();
    if(!rect.width||rect.top>=top+height||rect.bottom<=top||getComputedStyle(control).visibility==='hidden')continue;
    if(rect.right<=middle)left=Math.max(left,Math.ceil(rect.right)+8);
    else if(rect.left>=middle)right=Math.min(right,Math.floor(rect.left)-8);
    else return null;
  }
  if(height<23||right-left<104)return null;
  const width=Math.min(540,right-left);
  return {left:Math.round((left+right-width)/2),top,width,height};
}

function placeCard(node,left,top,width,height,picture,crop,scale){
  node.hidden=false;
  Object.assign(node.style,{left:left+'px',top:top+'px',width:width+'px',height:height+'px'});
  node.dataset.miraGeometryScale=String(scale);
  const pixels=window.devicePixelRatio||1;
  node.width=Math.ceil(width*pixels);
  node.height=Math.ceil(height*pixels);
  if(!picture)return;
  const [x,y,w,h]=crop;
  const dw=w*scale,dh=h*scale;
  const canvas=node.getContext('2d');
  canvas.setTransform(pixels,0,0,pixels,0,0);
  canvas.drawImage(picture,x,y,w,h,(width-dw)/2,(height-dh)/2,dw,dh);
}

function drawComparison(game){
  if(!detail)return;
  const {piece,targets,row}=detail;
  const {level,w:world,progress}=game.data;
  if(!world||!['play','between'].includes(game.state)){
    for(const node of [piece,...targets,row])node.hidden=true;
    detail.key=null;
    return;
  }
  const board=K.$('#gm').getBoundingClientRect();
  const held=game.auto&&game.state==='between'?null:level.queue[progress];
  const key=[game.level,game.state,progress,held,innerWidth,innerHeight,board.left,board.top,board.width,
    board.height,window.devicePixelRatio].join(':');
  if(detail.key===key)return;
  const rows=[...world.targets].sort((a,b)=>a.x-b.x);
  const cardFor=rows.length===2?[targets[0],targets[2]]:targets;
  const artFor=rows.map(target=>{
    const key=target.value.slice(2);
    const matched=target.used?level.pairs.find(([,gap])=>gap===target.value)?.[0]:null;
    return {picture:matched?completed[matched]:gaps[target.value],crop:crops[key][matched?2:1]};
  });
  if((held&&!paintable(largePieces[held]))||artFor.some(item=>!paintable(item.picture)))return;
  const box=boundsAboveTargets(board,level.targetHeight);
  if(!box){
    for(const node of [piece,...targets,row])node.hidden=true;
    detail.key=null;
    return;
  }
  detail.key=key;
  const gap=7;
  const width=Math.floor((box.width-gap*rows.length)/(rows.length+1))-2;
  const fullSet=[...level.queue.map(id=>crops[id.slice(2)][0]),
    ...rows.flatMap(target=>crops[target.value.slice(2)].slice(1))];
  const scale=Math.min((width-7)/Math.max(...fullSet.map(crop=>crop[2])),
    (box.height-7)/Math.max(...fullSet.map(crop=>crop[3])));
  placeCard(piece,box.left,box.top,width,box.height,held?largePieces[held]:null,held?crops[held.slice(2)][0]:null,scale);
  targets[1].hidden=rows.length!==3;
  const pitch=width+gap+2;
  for(let i=0;i<rows.length;i++){
    const item=artFor[i];
    placeCard(cardFor[i],box.left+(i+1)*pitch,box.top,width,box.height,item.picture,item.crop,scale);
    cardFor[i].dataset.marbleValue=rows[i].value;
    cardFor[i].dataset.marbleFilled=String(rows[i].used);
  }
  row.hidden=false;
  Object.assign(row.style,{left:box.left+pitch+'px',top:box.top+'px',width:(rows.length*pitch-gap)+'px',height:box.height+2+'px'});
}

function showPicture(context,picture,left,height){
  if(!picture?.complete||!picture.naturalWidth)return;
  context.fillStyle='#31574a';
  K.draw.rr(context,left,422,156,128,14);
  context.fill();
  const width=height*220/177;
  context.drawImage(picture,left+(156-width)/2,422+(128-height)/2,width,height);
}
options.drawTop=(game,context)=>{
  const {level,progress}=game.data;
  if(!level)return;
  const height=level.targetHeight-16;
  if(!game.auto||game.state==='play')showPicture(context,largePieces[level.queue[progress]],65,height);
  if(progress)showPicture(context,completed[level.queue[progress-1]],1082,height);
  drawComparison(game);
};
K.game(options);
K.$('[data-arc-input=left]').id='marble-aim-left';
K.$('[data-arc-input=action]').id='marble-launch';
const setTeacherState=K.onState;
K.onState=(state,content)=>{
  setTeacherState(state,content);
  if(state.pause===false||state.demo===false){
    for(const anchor of K.$$('.teach-hl'))anchor.classList.remove('teach-hl');
  }
};
