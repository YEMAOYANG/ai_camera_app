// No order answer is used by these enlargements. They show a station only
// while the car is actually beside it, and a parcel only after real pickup.
function rwDeliveryPublic(game) {
  const world=game.data?.w;
  if(!world)return {nearby:null,carried:null,delivered:null};
  const nearby=world.row===4?[...world.goods].find(([,col])=>col===world.col)?.[0]
    :world.row===0?[...world.recipients].find(([,col])=>col===world.col)?.[0]:null;
  const completed=[...(world.delivered??[])].at(-1);
  return {nearby:nearby??null,carried:world.carried??null,
    delivered:completed?{recipient:completed[0],parcel:completed[1]}:null};
}
function rwOverlaysClear(root) {
  return ['ready','finish','gcard'].every(id=>{
    const node=root.getElementById(id);return !node||node.classList.contains('gone');
  });
}
function rwDeliveryBoxes(board,width,height,utilityRight,playerParcel=false) {
  if(board.width/1280<.36){
    const side=Math.min(60,board.left-utilityRight-7),head=Math.min(38,board.top-4),right=width-board.right-8;
    if(side<32||head<22||right<40)return null;
    // Player controls occupy the right rail. Keep both actual public views in
    // the left rail after pickup; teacher auto still uses the spoken right box.
    if(playerParcel){
      const cargoHeight=Math.min(148,Math.floor((height-11)*.58));
      return {job:{left:board.left,top:2,width:board.width,height:head},
        nearby:{left:utilityRight+3,top:7+cargoHeight,width:side,height:height-11-cargoHeight},
        carried:{left:utilityRight+3,top:3,width:side,height:cargoHeight}};
    }
    return {job:{left:board.left,top:2,width:board.width,height:head},
      nearby:{left:utilityRight+3,top:3,width:side,height:height-7},
      carried:{left:board.right+4,top:3,width:Math.min(94,right),height:Math.min(148,height-8)}};
  }
  const scale=board.width/1280;
  return {job:{left:board.left+540*scale,top:board.top+44*scale,width:200*scale,height:65*scale},
    nearby:{left:board.left+28*scale,top:board.top+150*scale,width:188*scale,height:300*scale},
    carried:{left:board.left+1060*scale,top:board.top+150*scale,width:180*scale,height:350*scale}};
}
const rwDeliveryLevels=[
  {pickup:[['p31',4],['p32',1],['p41',7]],drop:[['n31',6],['n32',2],['n41',0]],orders:[['p31','n31']],step:.36,lanes:[{row:2,speed:.65,spacing:6,phase:2}]},
  {pickup:[['p8',4],['p80',7],['p88',1]],drop:[['n8',0],['n80',4],['n88',8]],orders:[['p80','n80']],step:.29,lanes:[{row:1,speed:.8,spacing:5.8,phase:1.8},{row:3,speed:-.8,spacing:5.8,phase:3.8}]},
  {pickup:[['p47',1],['p74',7],['p44',4]],drop:[['n47',7],['n74',1],['n44',4]],orders:[['p47','n47'],['p74','n74']],step:.25,lanes:[{row:1,speed:.95,spacing:5.5,phase:1.6},{row:2,speed:-.8,spacing:5.5,phase:3.8},{row:3,speed:.75,spacing:5.5,phase:.8}]},
].map(level=>({...level,hints:['先重听当前号码，再看看车旁的珠图或号箱。','看亮起的图，按十位、个位重新核对。']}));
const rwDeliveryPictures={
  p31:'__IMG:counter-31__',p32:'__IMG:counter-32__',p41:'__IMG:counter-41__',p8:'__IMG:counter-8__',p80:'__IMG:counter-80__',p88:'__IMG:counter-88__',p47:'__IMG:counter-47__',p74:'__IMG:counter-74__',p44:'__IMG:counter-44__',
  n31:'__IMG:number-31__',n32:'__IMG:number-32__',n41:'__IMG:number-41__',n8:'__IMG:number-8__',n80:'__IMG:number-80__',n88:'__IMG:number-88__',n47:'__IMG:number-47__',n74:'__IMG:number-74__',n44:'__IMG:number-44__'};
const title='听号码开车送信';
K.ready({title,sub:'先听号码，取珠图，再把信开到相同的号箱。'});
const options=K.gameTemplates.listenDelivery({title,doneText:'听到的号码、珠图和号箱对应了。',voiceLead:true,stepVoiceLead:true,
  art:{backdrop:'__IMG:delivery-street__',sticker:'__IMG:postal-rosette__',frames:['__IMG:carrier-stand__','__IMG:carrier-lift__','__IMG:passing-cart__'],icons:rwDeliveryPictures},
  levels:rwDeliveryLevels,cues:[
    {goal:'delivery-31-pick',steps:['delivery-31-pick','delivery-31-box'],hint:'delivery-hint',hint2:'delivery-help',praise:'delivery-praise'},
    {goal:'delivery-80-pick',steps:['delivery-80-pick','delivery-80-box'],hint:'delivery-hint',hint2:'delivery-help',praise:'delivery-praise'},
    {goal:'delivery-47-pick',steps:['delivery-47-pick','delivery-47-box','delivery-74-pick','delivery-74-box'],hint:'delivery-hint',hint2:'delivery-help',praise:'delivery-praise'}]});
const rwJob=document.getElementById('delivery-job'),rwNearby=document.getElementById('delivery-nearby'),rwCarried=document.getElementById('delivery-carried');
document.body.append(rwJob,rwNearby,rwCarried);
const rwParcel=rwCarried.querySelector('.rw-carried-quantity'),rwVehicle=rwCarried.querySelector('.rw-carried-car'),rwPriorTop=options.drawTop;
options.drawTop=(game,context)=>{
  rwPriorTop?.(game,context);
  const board=K.stage().getBoundingClientRect();
  const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(node=>node.getBoundingClientRect()).filter(r=>r.width>0&&r.right<board.left);
  const right=utilities.length?Math.max(...utilities.map(r=>r.right)):58;
  const model=rwDeliveryPublic(game),parcel=model.carried??model.delivered?.parcel;
  const boxes=rwDeliveryBoxes(board,innerWidth,innerHeight,right,!!parcel&&!game.auto);
  const active=!!boxes&&!!game.data?.w&&rwOverlaysClear(document);
  if(model.nearby&&rwNearby.getAttribute('src')!==rwDeliveryPictures[model.nearby])rwNearby.src=rwDeliveryPictures[model.nearby];
  if(parcel&&rwParcel.getAttribute('src')!==rwDeliveryPictures[parcel])rwParcel.src=rwDeliveryPictures[parcel];
  const vehicle=model.carried?'__IMG:carrier-stand__':model.delivered?rwDeliveryPictures[model.delivered.recipient]:null;
  if(vehicle&&rwVehicle.getAttribute('src')!==vehicle)rwVehicle.src=vehicle;
  rwJob.hidden=!active;rwNearby.hidden=!active||!model.nearby||!rwNearby.complete||!rwNearby.naturalWidth;
  rwCarried.hidden=!active||!parcel||![rwParcel,rwVehicle].every(image=>image.complete&&image.naturalWidth>0);
  if(!active)return;
  for(const [node,box] of [[rwJob,boxes.job],[rwNearby,boxes.nearby],[rwCarried,boxes.carried]])Object.assign(node.style,Object.fromEntries(Object.entries(box).map(([key,value])=>[key,value+'px'])));
  rwVehicle.alt=model.carried?'正在载信的小车':'实际收到信的号箱';
  rwCarried.setAttribute('aria-label',model.carried?'小车实际拿到的信':'实际送到号箱的信');
};
K.game(options);
K.$('button[data-arc-input="action"]').id='delivery-action';
