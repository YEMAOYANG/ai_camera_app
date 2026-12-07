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
function meetingDepotPublic(world,level) {
  if(!world||!level)return {items:[],docks:[]};
  const columns=level.map[0].length,p=world.state.p;
  const distance=pos=>Math.abs(pos%columns-p%columns)+Math.abs(Math.floor(pos/columns)-Math.floor(p/columns));
  const rows=world.state.items.map((position,index)=>({position,index,token:level.items[index].token,parked:position<0}));
  const parked=rows.filter(row=>row.parked);
  const visible=rows.filter(row=>!row.parked).sort((a,b)=>distance(a.position)-distance(b.position));
  const items=[...(parked.length?[parked.at(-1)]:[]),...visible].slice(0,2);
  const next=world.state.items.findIndex(position=>position>=0);
  const hintGroup=world.help?(world.wrongGroup??level.items[next]?.group):null;
  const docks=level.docks.map(dock=>({...dock,parked:world.state.items.includes(-1-(dock.y*columns+dock.x)),
    help:hintGroup!==null&&dock.group===hintGroup}));
  return {items,docks};
}
const config = {
  title: '把通知推到合适的托盘',
  sub: '看空了哪一格，从卡片后面把它推过去。',
  doneText: '每张通知都放到合适的托盘了。',
  voiceLead: true,
  art: {
    backdrop: '__IMG:sort-backdrop__',
    sticker: '__IMG:meeting-sticker__',
    frames: ['__IMG:notice-cart__','__IMG:notice-cart-up__'],
    icons: {
      'missing-day':'__IMG:missing-day-card__','missing-time':'__IMG:missing-time-card__',
      'missing-place':'__IMG:missing-place-card__','complete':'__IMG:complete-card__',
      day:'__IMG:dock-date__',time:'__IMG:dock-time__',place:'__IMG:dock-place__',full:'__IMG:dock-full__'
    }
  },
  levels: [
    {
      map: ['########','#......#','#.S....#','#......#','########'],
      items: [{x:3,y:2,token:'missing-day',group:'day'},{x:3,y:3,token:'missing-time',group:'time'}],
      docks: [{x:5,y:2,sample:'day',group:'day'},{x:5,y:3,sample:'time',group:'time'}],
      step: .30, hints: ['日历和钟表，哪一格空着？','去发亮的托盘再试。']
    },
    {
      map: ['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],
      items: [{x:4,y:2,token:'missing-day',group:'day'},{x:4,y:4,token:'missing-place',group:'place'},
        {x:3,y:3,token:'complete',group:'full'}],
      docks: [{x:6,y:2,sample:'day',group:'day'},{x:6,y:3,sample:'full',group:'full'},{x:7,y:4,sample:'place',group:'place'}],
      step: .25, hints: ['日期、地点，还是三格都齐？','看发亮的托盘，绕到卡后面再推。']
    },
    {
      map: ['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],
      items: [{x:4,y:3,token:'missing-day',group:'day'},{x:7,y:4,token:'missing-place',group:'place'},
        {x:5,y:2,token:'missing-time',group:'time'},{x:4,y:5,token:'complete',group:'full'}],
      docks: [{x:8,y:4,sample:'place',group:'place'},{x:5,y:1,sample:'time',group:'time'},
        {x:8,y:2,sample:'day',group:'day'},{x:7,y:5,sample:'full',group:'full'}],
      step: .21, hints: ['看清空格，再选方向。','可以撤一步，再把卡推去亮着的位置。']
    }
  ],
  cues: ['sort-goal-one','sort-goal-two','sort-goal-three']
    .map(goal => ({goal,hint:'sort-hint',hint2:'sort-help',praise:'sort-praise'}))
};

K.ready({title:config.title,sub:config.sub});
K.stage().append(K.$('#meeting-first-card'),K.$('#meeting-first-dock'));
const activity=K.gameTemplates.sortingDepot(config);
const meetingBaseSetup=activity.setup;
activity.setup=game=>{
  meetingBaseSetup?.(game);
const meetingPanel=document.createElement('div');meetingPanel.className='meeting-public-panel';meetingPanel.hidden=true;
meetingPanel.id='meeting-depot-public';meetingPanel.setAttribute('aria-hidden','true');document.body.append(meetingPanel);
const meetingDocks=document.createElement('div');meetingDocks.className='meeting-public-docks';meetingDocks.hidden=true;
meetingDocks.id='meeting-docks-public';meetingDocks.setAttribute('aria-hidden','true');document.body.append(meetingDocks);
const meetingSlots=Array.from({length:2},()=>meetingImageSlot(meetingPanel,config.art.icons));
const meetingDockSlots=Array.from({length:4},()=>meetingImageSlot(meetingDocks,config.art.icons));
const meetingCard=K.$('#meeting-first-card'),meetingDock=K.$('#meeting-first-dock');
for(const anchor of [meetingCard,meetingDock]){anchor.classList.add('meeting-teacher-anchor');document.body.append(anchor);}
activity.drawTop=game=>{
  const board=K.stage().getBoundingClientRect();
  const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(n=>n.getBoundingClientRect()).filter(r=>r.right<board.left&&r.width>0);
  const boxes=meetingInsetBoxes(board,innerWidth,innerHeight,utilities.length?Math.max(...utilities.map(r=>r.right)):58,2);
  const active=!!boxes&&!!game.data?.w&&meetingOverlaysClear(document);
  meetingPanel.hidden=meetingDocks.hidden=!active;
  if(!active){
    meetingCard.hidden=meetingDock.hidden=true;
    if(game.data?.w&&meetingOverlaysClear(document)&&board.width/1280>=.36&&game.level===0){
      const world=game.data.w,level=game.data.level,columns=level.map[0].length;
      const point=(x,y)=>meetingWorldBox(board,world.ox+(x+.05)*world.s,world.oy+(y+.05)*world.s,world.s*.9,world.s*.9);
      const raw=world.state.items[0],position=raw<0?-1-raw:raw,dock=level.docks[0];
      meetingPlace(meetingCard,point(position%columns,Math.floor(position/columns)));meetingCard.hidden=false;
      meetingPlace(meetingDock,point(dock.x,dock.y));meetingDock.hidden=false;
    }
    return;
  }
  meetingPlace(meetingPanel,boxes.side);meetingPanel.style.flexDirection=boxes.horizontal?'row':'column';meetingPlace(meetingDocks,boxes.docks);
  const view=meetingDepotPublic(game.data.w,game.data.level);
  meetingSlots.forEach((slot,index)=>{
    const item=view.items[index];meetingShow(slot,item?.token);slot.dataset.parked=String(!!item?.parked);slot.dataset.item=String(item?.index??'');
    slot.style.width=(boxes.horizontal?180*board.width/1280:boxes.side.width)+'px';slot.style.height=boxes.cell+'px';
  });
  meetingDockSlots.forEach((slot,index)=>{
    const dock=view.docks[index];meetingShow(slot,dock?.sample);slot.dataset.parked=String(!!dock?.parked);slot.dataset.help=String(!!dock?.help);
    slot.style.width=((boxes.docks.width-4*(view.docks.length-1))/view.docks.length)+'px';slot.style.height=boxes.docks.height+'px';
  });
  meetingAnchor(meetingCard,game.level===0?meetingSlots.find(slot=>slot.dataset.item==='0'):null);
  meetingAnchor(meetingDock,game.level===0?meetingDockSlots[0]:null);
};
};
activity.onState=(_,state)=>{
  if(state.demo===false) document.querySelectorAll('.teach-hl').forEach(anchor=>anchor.classList.remove('teach-hl'));
};
K.game(activity);
