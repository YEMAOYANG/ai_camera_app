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
  return {places,icons,levels,views,subject,config:{title:'给同一处拍两张',sub:'对准需要的角度再拍；两张都拍到才有一对。',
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
K.game(campusPhotoOptions);
