function meetingOverlaysClear(root) {
  return ['ready','finish','gcard'].every(id=>{const n=root.getElementById(id);return !n||n.classList.contains('gone');});
}
function meetingInsetBoxes(board,width,height,utilityRight,count) {
  const scale=board.width/1280;
  if(scale<.36){
    const side=Math.min(62,board.left-utilityRight-8),cell=Math.min(62,(height-14-(count-1)*4)/count);
    if(side<42||cell<40)return null;
    return {side:{left:utilityRight+4,top:(height-count*cell-(count-1)*4)/2,width:side,height:count*cell+(count-1)*4},cell,
      docks:{left:board.left,top:1,width:board.width,height:Math.max(24,Math.min(34,board.top-3))}};
  }
  return null;
}
function meetingWorldBox(board,x,y,width,height) {
  const scale=board.width/1280;return {left:board.left+x*scale,top:board.top+y*scale,width:width*scale,height:height*scale};
}
function meetingImageSlot(parent,icons) {
  const slot=document.createElement('figure');slot.className='meeting-public-slot';
  for(const [key,url] of Object.entries(icons)){const im=document.createElement('img');im.src=url;im.dataset.token=key;im.alt='';im.hidden=true;slot.append(im);}
  parent.append(slot);return slot;
}
function meetingShow(slot,key) {
  slot.dataset.shown=key??'';slot.hidden=key==null;
  for(const im of slot.querySelectorAll('img'))im.hidden=im.dataset.token!==String(key);
}
function meetingPlace(node,box) {for(const key of ['left','top','width','height'])node.style[key]=box[key]+'px';}
function meetingAnchor(anchor,node) {
  if(!node||node.hidden){anchor.hidden=true;return;}
  const box=node.getBoundingClientRect();anchor.hidden=box.width<=0||box.height<=0;
  if(!anchor.hidden)meetingPlace(anchor,box);
}
function meetingHopPublic(world,level,progress) {
  if(!world||!level)return [];
  const visible=level.platforms.filter(p=>p[3]!=='start');
  const chosen=[];
  if(progress>0&&world.checkpoint?.[3]!=='start')chosen.push(world.checkpoint);
  for(const platform of [...visible].sort((a,b)=>Math.abs(a[0]+a[2]/2-world.x)-Math.abs(b[0]+b[2]/2-world.x)))
    if(!chosen.some(p=>p[3]===platform[3])&&chosen.length<3)chosen.push(platform);
  return chosen.sort((a,b)=>a[0]-b[0]);
}
function meetingHopColor(token) {
  return {A:'#315f94',B:'#a65d32',C:'#5a7936',D:'#98536f',E:'#79539a',F:'#287e81',G:'#87682e',H:'#614e3c',I:'#556785'}[token]??'#6d8f70';
}
const config = {
  title: '跳上下一张故事牌',
  sub: '听这一幕的线索，跑跳到该去的故事台。',
  doneText: '故事画面按先后排好了。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:hop-backdrop__',
    sticker: '__IMG:meeting-sticker__',
    frames: ['__IMG:bear-ready__','__IMG:bear-run__','__IMG:bear-jump__'],
    icons: {
      scroll:'__IMG:story-scroll__', A:'__IMG:hop-tiger-icon__', B:'__IMG:hop-first-icon__',
      C:'__IMG:hop-fox-icon__', D:'__IMG:hop-day-icon__', E:'__IMG:hop-wolf-icon__',
      F:'__IMG:hop-eight-icon__', G:'__IMG:hop-deer-icon__', H:'__IMG:hop-plaza-icon__', I:'__IMG:hop-final-icon__'
    }
  },
  levels: [
    {
      speed: 282, route: ['A','B','C'],
      platforms: [[146,486,112,'start'],[44,484,82,'E'],[315,487,112,'A'],
        [497,473,106,'B'],[679,490,110,'C'],[855,499,89,'I']],
      hints: ['想想谁先把通知任务交了出去。','落在亮起来的台上。']
    },
    {
      speed: 296, route: ['C','D','E'],
      platforms: [[104,501,125,'start'],[285,472,106,'C'],[467,488,104,'D'],
        [644,463,103,'E'],[815,509,90,'G'],[972,457,90,'I']],
      hints: ['想想狐狸问完后，先补了什么。','接亮起来的这一幕。']
    },
    {
      speed: 314, route: ['F','G','H','I'],
      platforms: [[89,507,124,'start'],[272,468,99,'F'],[451,496,99,'G'],
        [627,454,98,'H'],[817,491,101,'I'],[1002,447,93,'D']],
      hints: ['再听一遍下一幕的线索。','可以从台边往亮起来的台跳。']
    }
  ].map(level => ({...level, prompt:'scroll'})),
  cues: [
    ['hop-tiger','hop-first','hop-fox'],
    ['hop-fox','hop-day','hop-wolf'],
    ['hop-eight','hop-deer','hop-plaza','hop-final']
  ].map(steps => ({steps,goal:steps[0],hint:'hop-hint',hint2:'hop-help',praise:'hop-praise'}))
};

K.ready({title:config.title,sub:config.sub});
K.stage().append(K.$('#meeting-hop-listen'),K.$('#meeting-first-platform'));
const activity=K.gameTemplates.platformHop(config);
const meetingBaseSetup=activity.setup;
activity.setup=game=>{
  meetingBaseSetup?.(game);
const meetingPanel=document.createElement('div');meetingPanel.className='meeting-public-panel';meetingPanel.hidden=true;
meetingPanel.id='meeting-hop-public';meetingPanel.setAttribute('aria-hidden','true');document.body.append(meetingPanel);
const meetingSlots=Array.from({length:3},()=>meetingImageSlot(meetingPanel,config.art.icons));
const meetingListen=K.$('#meeting-hop-listen'),meetingFirst=K.$('#meeting-first-platform');
for(const anchor of [meetingListen,meetingFirst]){anchor.classList.add('meeting-teacher-anchor');document.body.append(anchor);}
activity.drawTop=(game,context)=>{
  const board=K.stage().getBoundingClientRect();
  const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(n=>n.getBoundingClientRect()).filter(r=>r.right<board.left&&r.width>0);
  const boxes=meetingInsetBoxes(board,innerWidth,innerHeight,utilities.length?Math.max(...utilities.map(r=>r.right)):58,3);
  const active=!!boxes&&!!game.data?.w&&meetingOverlaysClear(document);
  meetingPanel.hidden=!active;
  if(!active){
    meetingListen.hidden=meetingFirst.hidden=true;
    if(game.data?.w&&meetingOverlaysClear(document)&&board.width/1280>=.36){
      meetingAnchor(meetingListen,document.querySelector('.arc-voice'));
      const first=game.level===0?game.data.level.platforms.find(p=>p[3]==='A'):null;
      if(first){meetingPlace(meetingFirst,meetingWorldBox(board,first[0],first[1],first[2],53));meetingFirst.hidden=false;}
    }
    return;
  }
  meetingPlace(meetingPanel,boxes.side);meetingPanel.style.flexDirection=boxes.horizontal?'row':'column';
  const cards=meetingHopPublic(game.data.w,game.data.level,game.data.progress);
  meetingSlots.forEach((slot,index)=>{
    const card=cards[index];meetingShow(slot,card?.[3]);
    slot.style.width=(boxes.horizontal?180*board.width/1280:boxes.side.width)+'px';slot.style.height=boxes.cell+'px';
    slot.dataset.parked=String(game.data.progress>0&&card===game.data.w.checkpoint);
    const color=slot.dataset.parked==='true'?'#bd572c':meetingHopColor(card?.[3]);slot.style.borderColor=color;
    if(card){context.save();context.lineWidth=8;context.strokeStyle=color;context.strokeRect(card[0]+3,card[1]+3,card[2]-6,53);context.restore();}
  });
  meetingAnchor(meetingListen,document.querySelector('.arc-voice'));
  meetingAnchor(meetingFirst,game.level===0?meetingSlots.find(slot=>slot.dataset.shown==='A'):null);
};
};
activity.onState=(_,state)=>{
  if(state.demo===false) document.querySelectorAll('.teach-hl').forEach(anchor=>anchor.classList.remove('teach-hl'));
};
K.game(activity);
