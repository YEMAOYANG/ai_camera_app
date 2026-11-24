// Independent presentation around the approved shutterScout v1 mechanic.
// A displayed record comes from world.photos, never from the expected answer.
const CampusPhotoV9=(()=>{
  const places=['reading','music','studio'];
  const icons={
    'reading-top':'__IMG:checkpoint-top-reading__','reading-front':'__IMG:checkpoint-front-reading__',
    'music-top':'__IMG:checkpoint-top-music__','music-front':'__IMG:checkpoint-front-music__',
    'studio-top':'__IMG:checkpoint-top-studio__','studio-front':'__IMG:checkpoint-front-studio__',
  };
  const levels=places.map((place,i)=>({rate:.55+i*.12,range:100+i*20,aperture:150-i*12,shots:[1,0],
    photoViews:{top:place+'-top',side:place+'-front'},hints:['先看需要的角度，再对准取景框。','两张照片都要是当前地点，门牌与旁边的东西一起核对。']}));
  const views=world=>world.photos.map(photo=>photo.view);
  const subject=(world,level)=>{const t=world.t*level.rate,phase=.5+.5*Math.cos(t*3.12+.54);return {x:640+Math.sin(t)*level.range,y:338+Math.sin(t*1.47+.2)*90,state:Number(phase>=.54)};};
  const publicProjection=(world,level,width,height)=>{
    const s=subject(world,level),tol=level.aperture*(world.help?1.35:1);
    const left=Math.min(world.x-tol,s.x-90),right=Math.max(world.x+tol,s.x+90);
    const top=Math.min(world.y-tol*.71,s.y-77),bottom=Math.max(world.y+tol*.71,s.y+77);
    const scale=Math.min((width-12)/(right-left),(height-72)/(bottom-top));
    return {scale,x:(width-(right-left)*scale)/2-left*scale,
      y:66+(height-72-(bottom-top)*scale)/2-top*scale,subject:s,tol};
  };
  return {places,icons,levels,views,subject,publicProjection,config:{title:'给同一处拍两张',sub:'对准需要的角度再拍；两张都拍到才有一对。',
    art:{backdrop:'__IMG:camera-background__',sticker:'__IMG:campus-camera__',icons},levels,
    observation:{sceneId:'scene-check-the-place',trials:{paired:{top:places.map(p=>p+'-top'),side:places.map(p=>p+'-front')}}},
    voiceLead:true,stepVoiceLead:true,
    cues:places.map((_,i)=>({goal:'photo-'+(i+1)+'-goal',steps:['photo-'+(i+1)+'-top','photo-'+(i+1)+'-front'],hint:'photo-'+(i+1)+'-hint',hint2:'photo-'+(i+1)+'-hint2',praise:'photo-'+(i+1)+'-praise'})),
    doneText:'这里记录的是本局模拟照片，实地观察和口头说明仍待家人观察。'}};
})();
const campusPhotoPictures=new Map();let campusPhotoDecoded=false,campusPhotoDecodeError=null;
for(const [key,url]of Object.entries(CampusPhotoV9.icons)){
  const image=new Image();image.src=url;campusPhotoPictures.set(key,image);
}
Promise.all([...campusPhotoPictures.values()].map(image=>image.decode())).then(()=>{campusPhotoDecoded=true;}).catch(error=>{campusPhotoDecodeError=error;});
function campusPhotoPaint(c,key,x,y,width,height){
  const image=campusPhotoPictures.get(key);
  if(!campusPhotoDecoded||!image?.complete||!image.naturalWidth)throw new Error('Campus observation picture is not decoded');
  const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);
  c.drawImage(image,x-image.naturalWidth*scale/2,y-image.naturalHeight*scale/2,image.naturalWidth*scale,image.naturalHeight*scale);
}
K.hud({icon:'',title:'给同一处拍两张',levels:3});K.owl();
K.ready({title:'给同一处拍两张',sub:'看角度，对准画面，再按快门。'});
const campusPhotoOptions=K.gameTemplates.shutterScout(CampusPhotoV9.config);
const campusPhotoSetup=campusPhotoOptions.setup,campusPhotoUpdate=campusPhotoOptions.update,campusPhotoDraw=campusPhotoOptions.draw;
campusPhotoOptions.setup=g=>{
  campusPhotoSetup(g);
  if(typeof document!=='undefined')for(const id of ['photo-goal','photo-results']){
    const node=document.getElementById(id);if(node)K.stage().append(node);
  }
  g.follow('#photo-move-controls',()=>{
    const buttons=K.$$('.arc-controls button[data-arc-input]').filter(b=>b.dataset.arcInput!=='action');
    if(buttons.length!==4)return null;
    const r=buttons.map(b=>K.pos(b)),x=Math.min(...r.map(b=>b.x)),y=Math.min(...r.map(b=>b.y));
    return {x,y,w:Math.max(...r.map(b=>b.x+b.w))-x,h:Math.max(...r.map(b=>b.y+b.h))-y};
  });
  g.follow('#photo-shutter-control',()=>{const b=K.$('.arc-controls button[data-arc-input="action"]');return b?K.pos(b):null;});
};
campusPhotoOptions.update=(g,dt)=>{
  if(campusPhotoDecodeError)throw campusPhotoDecodeError;
  if(!campusPhotoDecoded)return;
  campusPhotoUpdate(g,dt);
};
campusPhotoOptions.draw=(g,c)=>{
  campusPhotoDraw(g,c);
  if(!campusPhotoDecoded||!g.data.w)return;
  const w=g.data.w,l=g.data.level,needed=l.shots[w.photos.length];
  // Cover the tiny default thumbnails, retaining the original live camera view.
  c.fillStyle='#f7ebd0';c.fillRect(587,88,106,78);c.fillRect(464,518,310,90);
  c.fillStyle='#e5edce';c.fillRect(28,100,325,222);
  if(needed!==undefined)campusPhotoPaint(c,l.photoViews[needed===1?'top':'side'],190,211,310,204);
  c.fillStyle='#e6d1a9';c.fillRect(922,100,324,460);
  CampusPhotoV9.views(w).forEach((view,i)=>campusPhotoPaint(c,view,1084,214+i*222,310,204));
};
function mountCampusPhotoPublicSurface(options){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');canvas.id='photo-public-view';
  canvas.setAttribute('aria-label','当前公开画面、取景框和本局实际照片');
  Object.assign(canvas.style,{position:'fixed',zIndex:'6',pointerEvents:'none'});canvas.hidden=true;document.body.append(canvas);
  let lastRegion=null;const anchors=new Map();
  const locate=(id,box)=>{
    const node=document.getElementById(id);if(!node)return;
    if(!anchors.has(node))anchors.set(node,{parent:node.parentNode,css:node.getAttribute('style')});
    if(node.parentNode!==document.body)document.body.append(node);
    Object.assign(node.style,{position:'fixed',left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px',transform:'none'});
  };
  const restore=()=>{
    canvas.hidden=true;
    for(const [node,saved]of anchors){saved.parent.append(node);if(saved.css===null)node.removeAttribute('style');else node.setAttribute('style',saved.css);}
    anchors.clear();
  };
  function region(){
    const rail=document.querySelector('.arc-controls[data-mira-student-activity-rails]');
    if(!rail||innerWidth>800||innerHeight<188)return null;
    const utilities=[...rail.querySelectorAll('.arc-music,.arc-voice')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    const inputs=[...rail.querySelectorAll('[data-arc-input]')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    if(utilities.length&&inputs.length){
      const left=Math.max(...utilities.map(r=>r.right))+4,right=Math.min(...inputs.map(r=>r.left))-8;
      if(right-left>=180)lastRegion={x:left,y:4,w:right-left,h:innerHeight-8,vw:innerWidth,vh:innerHeight};
    }
    return lastRegion?.vw===innerWidth&&lastRegion?.vh===innerHeight?lastRegion:null;
  }
  const draw=options.draw;
  options.draw=(game,context)=>{
    draw(game,context);
    const r=region(),w=game.data.w,l=game.data.level,ready=document.querySelector('#ready');
    if(!r||!w||!campusPhotoDecoded||ready&&!ready.classList.contains('gone')||!['play','between','done'].includes(game.state)){restore();return;}
    const ratio=Math.min(devicePixelRatio||1,2),bw=Math.round(r.w*ratio),bh=Math.round(r.h*ratio);
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    Object.assign(canvas.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'});canvas.hidden=false;
    const c=canvas.getContext('2d');c.setTransform(ratio,0,0,ratio,0,0);c.clearRect(0,0,r.w,r.h);c.fillStyle='#fff4dc';c.fillRect(0,0,r.w,r.h);
    const slot=r.w/3,needed=game.auto&&game.autoLoop&&game.level===0?l.shots[0]:l.shots[w.photos.length];
    c.fillStyle='#e8e2c4';c.fillRect(2,2,slot-4,58);
    if(needed!==undefined)campusPhotoPaint(c,l.photoViews[needed===1?'top':'side'],slot/2,31,slot-4,54);
    CampusPhotoV9.views(w).forEach((view,i)=>{
      c.fillStyle='#d9efcf';c.fillRect((i+1)*slot+2,2,slot-4,58);
      campusPhotoPaint(c,view,(i+1.5)*slot,31,slot-4,54);
    });
    locate('photo-goal',{x:r.x+2,y:r.y+2,w:slot-4,h:58});
    locate('photo-results',{x:r.x+slot+2,y:r.y+2,w:r.w-slot-4,h:58});
    const projection=CampusPhotoV9.publicProjection(w,l,r.w,r.h),s=projection.subject;
    const point=(x,y)=>({x:projection.x+x*projection.scale,y:projection.y+y*projection.scale});
    const actual=point(s.x,s.y),player=point(w.x,w.y),scale=projection.scale;
    c.save();c.beginPath();c.rect(0,64,r.w,r.h-64);c.clip();
    const actualView=l.photoViews[s.state===1?'top':'side'];
    c.fillStyle='#fffdf6';c.fillRect(actual.x-90*scale,actual.y-77*scale,180*scale,154*scale);
    campusPhotoPaint(c,actualView,actual.x,actual.y,174*scale,148*scale);
    const locked=Math.abs(w.x-s.x)<projection.tol&&Math.abs(w.y-s.y)<projection.tol*.71;
    c.setLineDash([7,4]);c.strokeStyle=locked?'#3d7b49':'#375d73';c.lineWidth=2;
    c.strokeRect(player.x-projection.tol*scale,player.y-projection.tol*.71*scale,projection.tol*2*scale,projection.tol*1.42*scale);c.setLineDash([]);
    for(const part of game.parts??[]){
      const at=point(part.x,part.y);c.globalAlpha=Math.max(0,Math.min(1,part.life/(part.max*.5)));c.fillStyle=part.color;
      c.beginPath();c.arc(at.x,at.y,Math.max(1,part.size*scale),0,2*Math.PI);c.fill();
    }
    c.globalAlpha=1;c.restore();
    locate('game-player',{x:r.x+player.x-projection.tol*scale,y:r.y+player.y-projection.tol*.71*scale,w:projection.tol*2*scale,h:projection.tol*1.42*scale});
    locate('game-target',{x:r.x+actual.x-90*scale,y:r.y+actual.y-77*scale,w:180*scale,h:154*scale});
    canvas.dataset.actualRecordedViews=CampusPhotoV9.views(w).join(',');
  };
}
mountCampusPhotoPublicSurface(campusPhotoOptions);
K.game(campusPhotoOptions);
