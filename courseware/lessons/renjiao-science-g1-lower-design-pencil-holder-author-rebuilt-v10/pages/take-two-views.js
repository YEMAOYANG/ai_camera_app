
// Read-only enlargements of pictures that this game already makes public.
function pencilCompactSpace(board, utilityRight, width, height) {
  if (!(width >= 420 && height >= 182 && board.width / 1280 < .36)) return null;
  const sideWidth=Math.min(58,board.left-utilityRight-4), headHeight=Math.min(40,board.top-4);
  if(sideWidth<30||headHeight<24)return null;
  return {side:{left:utilityRight,top:4,width:sideWidth,height:height-8},
    head:{left:board.left,top:2,width:board.width,height:headHeight}};
}
function pencilPictureRows(box,count) {
  const gap=3,height=(box.height-gap*(count-1))/count;
  return Array.from({length:count},(_,i)=>({left:box.left,top:box.top+i*(height+gap),width:box.width,height}));
}
function pencilPictureColumns(box,count) {
  const gap=3,width=(box.width-gap*(count-1))/count;
  return Array.from({length:count},(_,i)=>({left:box.left+i*(width+gap),top:box.top,width,height:box.height}));
}
function pencilUtilityRight(board) {
  const boxes=[...document.querySelectorAll('.arc-music,.arc-voice')].map(el=>el.getBoundingClientRect())
    .filter(r=>r.width>0&&r.height>0&&r.right<board.left);
  return boxes.length?Math.max(...boxes.map(r=>r.right))+4:62;
}
function pencilPicturesActive() {
  return ['ready','finish','gcard'].every(id=>{const node=document.getElementById(id);return !node||node.classList.contains('gone');});
}
function pencilPicture(id,alt) {
  const image=document.createElement('img');image.id=id;image.alt=alt;image.hidden=true;
  image.setAttribute('data-semantic-diagram','public-science-picture');
  Object.assign(image.style,{position:'fixed',boxSizing:'border-box',pointerEvents:'none',zIndex:'6',
    objectFit:'contain',padding:'2px',background:'#fff9e9',border:'1px solid #6b7656',borderRadius:'4px'});
  document.body.append(image);return image;
}
function pencilShowPicture(image,box,url,active,docked=false) {
  const visible=!!(active&&box&&url);
  const key=visible?[box.left,box.top,box.width,box.height,url,!!docked].join('|'):'hidden';
  if(image.__pencilPictureKey===key)return;image.__pencilPictureKey=key;
  image.hidden=!visible;if(image.hidden)return;
  if(image.getAttribute('src')!==url)image.setAttribute('src',url);
  Object.assign(image.style,{left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',
    borderColor:docked?'#3f8059':'#6b7656'});
  image.dataset.docked=String(docked);
}
function pencilMoveAnchor(id) {
  const marker=document.getElementById(id),parent=marker.parentElement,style=marker.getAttribute('style');
  return picture=>{
    if(picture&&!picture.hidden){
      const box=picture.getBoundingClientRect();if(marker.parentElement!==document.body)document.body.append(marker);
      Object.assign(marker.style,{position:'fixed',pointerEvents:'none',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
    }else if(marker.parentElement!==parent){
      parent.append(marker);if(style===null)marker.removeAttribute('style');else marker.setAttribute('style',style);
    }
  };
}

// Capture only the view images actually painted by the existing v1 renderer.
// No shots answer, time formula, automatic input or game state is read or set.
function pencilCollectPhotoPaint(draw,game,context,known) {
  const original=context.drawImage,seen={live:null,goal:null,saved:[]};
  const identity={a:1,b:0,c:0,d:1,e:0,f:0},base=context.getTransform?.()||identity;
  context.drawImage=function(image,...args){
    const url=image?.currentSrc||image?.src;
    if(known.has(url)){
      const rect=args.slice(-4);
      if(rect.length===4&&rect.every(Number.isFinite)){
        // The approved sprite renderer translates before drawImage. Undo only
        // the frame's starting transform to locate its actual painted center.
        const m=context.getTransform?.()||identity,x=rect[0]+rect[2]/2,y=rect[1]+rect[3]/2;
        const dx=m.a*x+m.c*y+m.e-base.e,dy=m.b*x+m.d*y+m.f-base.f;
        const determinant=base.a*base.d-base.b*base.c;
        const middle=(-base.b*dx+base.a*dy)/determinant;
        if(middle<200)seen.goal=url;
        else if(middle>500)seen.saved.push(url);
        else seen.live=url;
      }
    }
    return original.call(this,image,...args);
  };
  try{draw(game,context);}finally{context.drawImage=original;}
  return seen;
}
function pencilInstallPhotoPictures(options) {
  if(typeof document==='undefined')return;
  const urls=['__IMG:trial-1-top__','__IMG:trial-1-side__','__IMG:trial-2-top__',
    '__IMG:trial-2-side__','__IMG:trial-3-top__','__IMG:trial-3-side__'];
  const known=new Set(urls.map(url=>new URL(url,location.href).href));
  const goal=pencilPicture('pencil-photo-goal','当前要求的观察角度');
  const live=pencilPicture('pencil-photo-live','画面此刻显示的角度');
  const saved=pencilPicture('pencil-photo-saved','已经拍到的照片');
  const goalAnchor=pencilMoveAnchor('game-goal'),targetAnchor=pencilMoveAnchor('game-target');
  const draw=options.draw,prior=options.drawTop;let painted={live:null,goal:null,saved:[]};
  options.draw=(game,context)=>{painted={live:null,goal:null,saved:[]};painted=pencilCollectPhotoPaint(draw,game,context,known);};
  options.drawTop=(game,context)=>{
    prior?.(game,context);
    const board=K.stage().getBoundingClientRect(),space=pencilCompactSpace(board,pencilUtilityRight(board),innerWidth,innerHeight);
    const active=!!space&&pencilPicturesActive();
    const goalBox=space?{...space.head,left:space.head.left+(space.head.width-92)/2,width:92}:null;
    const liveBox=space?{...space.side,height:66}:null;
    const savedBox=space?{...space.side,top:innerHeight-70,height:66}:null;
    pencilShowPicture(goal,goalBox,painted.goal,active);
    pencilShowPicture(live,liveBox,painted.live,active);
    pencilShowPicture(saved,savedBox,painted.saved.at(-1),active);
    goalAnchor(!goal.hidden?goal:null);targetAnchor(!live.hidden?live:null);
  };
}

const levels = [
  {trial:1, rate:.58, range:103, aperture:149, shots:[1,0]},
  {trial:2, rate:.74, range:150, aperture:125, shots:[0,1]},
  {trial:3, rate:.89, range:182, aperture:111, shots:[1,0]},
];
const image = (view,trial) => 'trial-'+trial+'-'+view;
const hints = ['比一比小图。它是从上方看，还是从侧面看？', '把同一幅画面放进虚线框，再按快门。'];
const title = '给同一次试用拍两张';
K.ready({title, sub:'对上小图的角度，再按快门。'});
const options = K.gameTemplates.shutterScout({
  title, doneText:'三次装笔，都拍到了两种角度。', voiceLead:true, stepVoiceLead:true,
  art:{
    backdrop:'__IMG:photo-workbench__', sticker:'__IMG:camera-badge__',
    icons:{
      'trial-1-top':'__IMG:trial-1-top__', 'trial-1-side':'__IMG:trial-1-side__',
      'trial-2-top':'__IMG:trial-2-top__', 'trial-2-side':'__IMG:trial-2-side__',
      'trial-3-top':'__IMG:trial-3-top__', 'trial-3-side':'__IMG:trial-3-side__',
    },
  },
  levels:levels.map(({trial,...level})=>({...level,hints,photoViews:{top:image('top',trial),side:image('side',trial)}})),
  cues:levels.map(({trial,shots})=>({
    goal:'photo-load-'+trial, hint:'photo-hint', hint2:'photo-help', praise:'photo-praise',
    steps:shots.map(shot=>shot?'photo-top':'photo-side'),
  })),
  observation:{
    sceneId:'scene-take-two-views',
    trials:{'same-load-views':{top:levels.map(l=>image('top',l.trial)),side:levels.map(l=>image('side',l.trial))}},
  },
});
pencilInstallPhotoPictures(options);
K.game(options);
K.$('button[data-arc-input="action"]').id = 'pencil-shutter';
