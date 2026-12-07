function identifyOrdinalActionButton(id,icon){
 const button=K.$('.arc-key[data-arc-input="action"]');
 if(!button)return null;
 button.id=id;
 if(icon)button.innerHTML=icon;
 return button;
}
function ordinalNativeLayout(width,height,board,utilities,inputs){
 if(width>800||board.width>=400||!utilities.length||!inputs.length)return null;
 const left=Math.max(4,...utilities.map(r=>r.left+r.width))+6;
 const right=Math.min(width-4,...inputs.map(r=>r.left))-6;
 const rowHeight=Math.min(42,board.top-4,height-board.top-board.height-4);
 if(right-left<220||rowHeight<28)return null;
 const sideWidth=Math.min(52,board.left-left-6);
 return {top:{left,top:2,width:right-left,height:rowHeight},
  bottom:{left,top:height-rowHeight-2,width:right-left,height:rowHeight},
  side:sideWidth>=44?{left,top:board.top+(board.height-52)/2,width:sideWidth,height:52}:null};
}
let lastNativeLayout=null;
function readOrdinalNativeLayout(){
 if(typeof document==='undefined'||typeof innerWidth==='undefined')return null;
 const board=K.stage().getBoundingClientRect();
 const rects=selector=>Array.from(document.querySelectorAll(selector)).map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
 const layout=ordinalNativeLayout(innerWidth,innerHeight,board,rects('.arc-music,.arc-voice'),rects('.arc-key[data-arc-input]'));
 if(layout)lastNativeLayout={width:innerWidth,height:innerHeight,layout};
 else if(!lastNativeLayout||lastNativeLayout.width!==innerWidth||lastNativeLayout.height!==innerHeight||board.width>=400)lastNativeLayout=null;
 return lastNativeLayout?.layout||null;
}
function placeOrdinalView(node,box){
 if(typeof document==='undefined'||!node)return;
 const key=box?JSON.stringify(box):'stage';
 if(node.dataset.nativeBox===key)return;
 if(box){
  if(node.parentElement!==document.body)document.body.appendChild(node);
  node.classList.add('native-ordinal-view');
  Object.assign(node.style,{position:'fixed',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px'});
 }else{
  if(node.parentElement!==K.stage())K.stage().appendChild(node);
  node.classList.remove('native-ordinal-view');
  for(const property of ['position','left','top','width','height'])node.style.removeProperty(property);
 }
 node.dataset.nativeBox=key;
}

const DELIVERY_ART={A:'__IMG:drum-detail__',B:'__IMG:trumpet-detail__',C:'__IMG:piano-detail__',D:'__IMG:harp-detail__',rabbit:'__IMG:rabbit-detail__',fox:'__IMG:fox-detail__',panda:'__IMG:panda-detail__',frog:'__IMG:frog-detail__'};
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
const cargo=K.$('#delivery-cargo'),direction=K.$('#delivery-origin'),tickets=K.$('#ticket-row'),recipients=K.$('#recipient-row');
for(const node of [cargo,direction,tickets,recipients])K.stage().appendChild(node);
for(const [node,ids]of [[tickets,['A','B','C','D']],[recipients,['rabbit','fox','panda','frog']]]){
 node.innerHTML=ids.map(id=>'<span class="station-window" data-station="'+id+'"><img id="'+(node===tickets?'ticket-picture-':'recipient-picture-')+id+'" src="'+DELIVERY_ART[id]+'" alt="'+({A:'大鼓门票',B:'小号门票',C:'钢琴门票',D:'竖琴门票',rabbit:'小兔',fox:'小狐狸',panda:'熊猫',frog:'青蛙'}[id])+'"></span>').join('');
}
const images=new Map(Object.entries(DELIVERY_ART).map(([key,url])=>{const im=new Image();im.src=url;return[key,im];}));
const activity=K.gameTemplates.listenDelivery({art:{backdrop:'__IMG:sound-gallery-room__',sticker:'__IMG:trumpet__',frames:['__IMG:cart-idle__','__IMG:cart-parcel__','__IMG:traffic-van__'],icons:DELIVERY_ART},levels:DELIVERY_LEVELS,cues:DELIVERY_CUES,voiceLead:true,stepVoiceLead:true,doneText:'门票按位置送到了'});
async function bootMuseumDelivery(){
 await Promise.all(Array.from(images.values()).map(im=>im.decode()));
 const originalDraw=activity.draw;
 activity.draw=function(g,c){
  originalDraw(g,c);
  const w=g.data.w,l=g.data.level,playing=['play','between'].includes(g.state),layout=readOrdinalNativeLayout();
  placeOrdinalView(tickets,layout?.bottom);placeOrdinalView(recipients,layout?.top);placeOrdinalView(cargo,layout?.side);
  tickets.hidden=!playing;recipients.hidden=!playing||!layout;
  direction.hidden=!playing;
  const carried=playing&&w?w.carried:null;
  cargo.hidden=carried===null;
  if(carried!==null){const im=cargo.querySelector('img'),src=DELIVERY_ART[carried];if(im.getAttribute('src')!==src)im.src=src;im.alt='实际货格中的门票';}
  cargo.dataset.carried=carried||'';cargo.dataset.progress=String(g.data.progress||0);
  if(!playing||!w)return;
  const order=l.orders[w.order],target=w.help&&order?(w.carried===null?order[0]:order[1]):null;
  for(const [node,stations]of [[tickets,w.goods],[recipients,w.recipients]])for(const item of Array.from(node.children)){
   const id=item.dataset.station;item.dataset.target=String(id===target);
   if(item.style&&item.style.order!==String(stations.get(id)))item.style.order=String(stations.get(id));
  }
  for(const [row,stations]of [[4,w.goods],[0,w.recipients]]){
   for(const [id,col]of stations){
    const im=images.get(id),x=253+(col+.5)*86,y=row===0?177:524;
    c.save();c.fillStyle=id===target?'#ffcf66':'#fff7e8';K.draw.rr(c,x-59,y-55,118,110,11);c.fill();
    const k=Math.min(108/im.naturalWidth,100/im.naturalHeight);c.drawImage(im,x-im.naturalWidth*k/2,y-im.naturalHeight*k/2,im.naturalWidth*k,im.naturalHeight*k);c.restore();
   }
  }
  const right=g.level===1&&w.order===0&&w.carried===null||g.level===2&&w.order===0&&w.carried===null||g.level===0&&w.carried!==null||g.level===1&&w.order===1&&w.carried!==null||g.level===2&&w.order===1&&w.carried!==null;
  const currentRow=layout&&(w.carried===null?layout.bottom:layout.top);
  placeOrdinalView(direction,currentRow?{...currentRow,height:7}:null);
  direction.innerHTML='<svg viewBox="0 0 730 48" aria-hidden="true"><path d="'+(right?'M700 24H30L60 5M30 24L60 43':'M30 24H700L670 5M700 24L670 43')+'" fill="none" stroke="#198d8b" stroke-width="8"/></svg>';
 };
 K.game(activity);
 identifyOrdinalActionButton('delivery-action',"<svg viewBox=\"0 0 48 48\" aria-hidden=\"true\" focusable=\"false\"><path d=\"M5 13L24 4L43 13V36L24 45L5 36Z\" fill=\"#f7d18b\" stroke=\"#fff8e8\" stroke-width=\"3\" stroke-linejoin=\"round\"/><path d=\"M5 13L24 22L43 13M24 22V45M14 9L33 18V28\" fill=\"none\" stroke=\"#75452d\" stroke-width=\"3\" stroke-linejoin=\"round\"/></svg>");
}
bootMuseumDelivery().catch(error=>{K.errs.push(String(error));K.say('图片还没准备好，请重新打开这一页。');});
