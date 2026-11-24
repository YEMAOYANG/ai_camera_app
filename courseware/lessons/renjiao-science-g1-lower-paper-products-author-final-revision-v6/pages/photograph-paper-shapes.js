const rounds = [
  {paper:'kraft',rate:.58,range:106,aperture:149,shots:[1,0]},
  {paper:'news',rate:.78,range:166,aperture:120,shots:[0,1,0]},
  {paper:'print',rate:1.02,range:216,aperture:104,shots:[1,0,1,0]},
];
const view = (direction,paper) => 'paper-'+direction+'-'+paper;
const title = '给同一张纸拍两个角度';
const hints = ['把整张纸放进虚线框。','再等等，让纸转到小图里的方向。'];
K.ready({title,sub:'看小图的角度，再对准取景。'});
const camera = K.gameTemplates.shutterScout({
  title,doneText:'三张纸揉过后的两种样子都拍到了。',voiceLead:true,stepVoiceLead:true,
  art:{
    backdrop:'__IMG:paper-camera-table__',sticker:'__IMG:paper-observer-camera__',
    icons:{
      'paper-top-kraft':'__IMG:paper-top-kraft__','paper-side-kraft':'__IMG:paper-side-kraft__',
      'paper-top-news':'__IMG:paper-top-news__','paper-side-news':'__IMG:paper-side-news__',
      'paper-top-print':'__IMG:paper-top-print__','paper-side-print':'__IMG:paper-side-print__',
    },
  },
  levels:rounds.map(({paper,...level})=>({...level,hints,photoViews:{top:view('top',paper),side:view('side',paper)}})),
  cues:rounds.map(({shots})=>({
    goal:'paper-photo-goal',hint:'paper-photo-hint',hint2:'paper-photo-help',praise:'paper-photo-praise',
    steps:shots.map(shot=>shot?'paper-photo-top':'paper-photo-side'),
  })),
  observation:{
    sceneId:'scene-photograph-paper-shapes',
    trials:{'same-paper-two-views':{top:rounds.map(r=>view('top',r.paper)),side:rounds.map(r=>view('side',r.paper))}},
  },
});
// Presentation reads actual captured views; it never writes the camera world.
function paperPhotoPresentation(g, cueLocked=false, focus='target') {
  const d=g?.data, level=d?.level, photos=d?.w?.photos??[];
  const shot=level?.shots?.[photos.length];
  const goal=shot===undefined?null:level?.photoViews?.[shot===1?'top':'side'];
  const earned=photos.length?photos[photos.length-1].view:null;
  const held=Boolean(g?.auto&&(g.paused||g.state==='between'));
  return {goal,earned,hero:earned&&(held||cueLocked)?'earned':held&&focus==='target'?'goal':null};
}
function paperPhotoPaint(c,image,rect) {
  if(!image?.complete||!image.naturalWidth)return;
  const scale=Math.min(rect.w/image.naturalWidth,rect.h/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  c.fillStyle='#FFF8E8';c.fillRect(rect.x,rect.y,rect.w,rect.h);
  c.drawImage(image,rect.x+(rect.w-w)/2,rect.y+(rect.h-h)/2,w,h);
}
function paperPhotoSafeRect(g,rect) {
  const board=g?.canvas?.getBoundingClientRect();
  if(!board?.width||!board.height)return rect;
  let bottom=720;
  for(const button of document.querySelectorAll('.arc-controls button')){
    const box=button.getBoundingClientRect();
    if(box.width>0&&box.height>0&&box.left<board.right&&box.right>board.left
      &&box.top<board.bottom&&box.bottom>board.top)
      bottom=Math.min(bottom,(box.top-board.top)*720/board.height-12);
  }
  return {...rect,h:Math.max(0,Math.min(rect.h,bottom-rect.y))};
}
let paperPhotoFocus='target',paperPhotoImages;
const photoSetup=camera.setup,photoDrawTop=camera.drawTop,photoState=camera.onState;
camera.setup=g=>{
  photoSetup?.(g);
  paperPhotoImages=new Map(Object.entries({
    'paper-top-kraft':'__IMG:paper-top-kraft-detail__','paper-side-kraft':'__IMG:paper-side-kraft-detail__',
    'paper-top-news':'__IMG:paper-top-news-detail__','paper-side-news':'__IMG:paper-side-news-detail__',
    'paper-top-print':'__IMG:paper-top-print-detail__','paper-side-print':'__IMG:paper-side-print-detail__',
  }).map(([key,url])=>{const image=new Image();image.src=url;return [key,image];}));
  g.follow('#game-goal',()=>paperPhotoSafeRect(g,paperPhotoPresentation(g,false,paperPhotoFocus).hero==='goal'
    ?{x:120,y:100,w:1040,h:600}:{x:30,y:10,w:430,h:200}));
  const highlight=K.highlight;
  K.highlight=selector=>{paperPhotoFocus=selector==='#game-goal'?'target':'arena';highlight(selector);};
};
camera.onState=(g,state)=>{
  photoState?.(g,state);
  if(state.demo===true)paperPhotoFocus='target';
  if(state.pause===false||state.demo===false)paperPhotoFocus='arena';
};
camera.drawTop=(g,c)=>{
  photoDrawTop?.(g,c);
  const buttons=Array.from(document.querySelectorAll('.arc-pad button'));
  const view=paperPhotoPresentation(g,buttons.length>0&&buttons.every(b=>b.disabled),paperPhotoFocus);
  const image=key=>paperPhotoImages?.get(key);
  if(view.hero==='goal')paperPhotoPaint(c,image(view.goal),paperPhotoSafeRect(g,{x:120,y:100,w:1040,h:600}));
  else if(view.hero==='earned')paperPhotoPaint(c,image(view.earned),paperPhotoSafeRect(g,{x:180,y:210,w:920,h:500}));
  else {
    paperPhotoPaint(c,image(view.goal),{x:30,y:10,w:430,h:200});
    paperPhotoPaint(c,image(view.earned),{x:420,y:508,w:440,h:202});
  }
};
K.game({...camera, bubbleAt: () => ({x:640,y:36})});
