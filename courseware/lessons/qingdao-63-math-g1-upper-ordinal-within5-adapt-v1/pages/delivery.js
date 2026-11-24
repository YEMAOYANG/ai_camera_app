const DELIVERY_ART={A:'__IMG:drum__',B:'__IMG:trumpet__',C:'__IMG:piano__',D:'__IMG:harp__',rabbit:'__IMG:rabbit__',fox:'__IMG:fox__',panda:'__IMG:panda__',frog:'__IMG:frog__'};
const DELIVERY_LEVELS=[
 {pickup:[['A',1],['B',3],['C',5],['D',7]],drop:[['fox',1],['rabbit',3],['panda',5],['frog',7]],orders:[['B','panda']],lanes:[{row:2,speed:.7,spacing:6,phase:1}],step:.36},
 {pickup:[['C',1],['A',3],['B',5],['D',7]],drop:[['rabbit',1],['frog',3],['fox',5],['panda',7]],orders:[['D','fox'],['B','rabbit']],lanes:[{row:2,speed:.88,spacing:5.6,phase:1.5}],step:.32},
 {pickup:[['D',1],['C',3],['A',5],['B',7]],drop:[['panda',1],['fox',3],['frog',5],['rabbit',7]],orders:[['C','rabbit'],['D','fox']],lanes:[{row:1,speed:-.8,spacing:5.8,phase:1},{row:3,speed:.9,spacing:5.6,phase:2}],step:.30}
];
const DELIVERY_CUES=[
 {goal:'d11',steps:['d11','d12'],hint:'hint',hint2:'hint2',praise:'praise'},
 {goal:'d21',steps:['d21','d22','d23','d24'],hint:'hint',hint2:'hint2',praise:'praise'},
 {goal:'d31',steps:['d31','d32','d33','d34'],hint:'hint',hint2:'hint2',praise:'praise'}
];
K.ready({title:'门票送给第几位',sub:'先听从哪边数，再开车拿票、过车道送票。'});
const cargo=K.$('#delivery-cargo'),direction=K.$('#delivery-origin'),tickets=K.$('#ticket-row');
for(const node of [cargo,direction,tickets])K.stage().appendChild(node);
const images=new Map(Object.entries(DELIVERY_ART).map(([key,url])=>{const im=new Image();im.src=url;return[key,im];}));
const activity=K.gameTemplates.listenDelivery({art:{backdrop:'__IMG:sound-gallery-room__',sticker:'__IMG:trumpet__',frames:['__IMG:cart-idle__','__IMG:cart-parcel__','__IMG:traffic-van__'],icons:DELIVERY_ART},levels:DELIVERY_LEVELS,cues:DELIVERY_CUES,voiceLead:true,stepVoiceLead:true,doneText:'门票按位置送到了'});
async function bootMuseumDelivery(){
 await Promise.all(Array.from(images.values()).map(im=>im.decode()));
 const originalDraw=activity.draw;
 activity.draw=function(g,c){
  originalDraw(g,c);
  const w=g.data.w,l=g.data.level,playing=g.state==='play';
  tickets.hidden=direction.hidden=!playing;
  const carried=playing&&w?w.carried:null;
  cargo.hidden=carried===null;
  if(carried!==null){const im=cargo.querySelector('img'),src=DELIVERY_ART[carried];if(im.getAttribute('src')!==src)im.src=src;im.alt='实际货格中的门票';}
  cargo.dataset.carried=carried||'';cargo.dataset.progress=String(g.data.progress||0);
  if(!playing||!w)return;
  const order=l.orders[w.order],target=w.help&&order?(w.carried===null?order[0]:order[1]):null;
  for(const [row,stations]of [[4,w.goods],[0,w.recipients]]){
   for(const [id,col]of stations){
    const im=images.get(id),x=253+(col+.5)*86,y=row===0?177:524;
    c.save();c.fillStyle=id===target?'#ffcf66':'#fff7e8';K.draw.rr(c,x-59,y-55,118,110,11);c.fill();
    const k=Math.min(108/im.naturalWidth,100/im.naturalHeight);c.drawImage(im,x-im.naturalWidth*k/2,y-im.naturalHeight*k/2,im.naturalWidth*k,im.naturalHeight*k);c.restore();
   }
  }
  const right=g.level===1&&w.order===0&&w.carried===null||g.level===2&&w.order===0&&w.carried===null||g.level===0&&w.carried!==null||g.level===1&&w.order===1&&w.carried!==null||g.level===2&&w.order===1&&w.carried!==null;
  direction.innerHTML='<svg viewBox="0 0 730 48" aria-hidden="true"><path d="'+(right?'M700 24H30L60 5M30 24L60 43':'M30 24H700L670 5M700 24L670 43')+'" fill="none" stroke="#198d8b" stroke-width="8"/></svg>';
 };
 K.game(activity);
}
bootMuseumDelivery().catch(error=>{K.errs.push(String(error));K.say('图片还没准备好，请重新打开这一页。');});
