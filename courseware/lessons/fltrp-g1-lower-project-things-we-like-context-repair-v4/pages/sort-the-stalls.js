const config = {
  title: '把图卡推到同类展台',
  sub: '用方向键推卡。看托盘画的是什么，把图卡放进同一类。',
  doneText: '四种喜好的图卡都送到展台了。',
  voiceLead: true,
  art: {
    backdrop: '__IMG:sort-backdrop__',
    sticker: '__IMG:project-sticker__',
    frames: ['__IMG:sort-cart__', '__IMG:sort-cart-push__'],
    icons: {
      rabbits: '__IMG:sort-rabbits__',
      football: '__IMG:sort-football__',
      robot: '__IMG:sort-robot__',
      yellow: '__IMG:sort-yellow__',
      ducks: '__IMG:sort-ducks__',
      skating: '__IMG:sort-skating__',
      blocks: '__IMG:sort-blocks__',
      purple: '__IMG:sort-purple__',
      animals: '__IMG:dock-animals__',
      sports: '__IMG:dock-sports__',
      toys: '__IMG:dock-toys__',
      colours: '__IMG:dock-colours__'
    }
  },
  levels: [
    {
      map: ['########', '#......#', '#.S....#', '#......#', '########'],
      items: [{x: 3, y: 2, token: 'rabbits', group: 'animals'}, {x: 3, y: 3, token: 'football', group: 'sports'}],
      docks: [{x: 5, y: 2, sample: 'animals', group: 'animals'}, {x: 5, y: 3, sample: 'sports', group: 'sports'}],
      step: .31
    },
    {
      map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
      items: [
        {x: 4, y: 2, token: 'robot', group: 'toys'},
        {x: 3, y: 3, token: 'yellow', group: 'colours'},
        {x: 4, y: 4, token: 'ducks', group: 'animals'}
      ],
      docks: [
        {x: 6, y: 2, sample: 'toys', group: 'toys'},
        {x: 6, y: 3, sample: 'colours', group: 'colours'},
        {x: 7, y: 4, sample: 'animals', group: 'animals'}
      ],
      step: .26
    },
    {
      map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
      items: [
        {x: 4, y: 3, token: 'skating', group: 'sports'},
        {x: 5, y: 2, token: 'blocks', group: 'toys'},
        {x: 7, y: 4, token: 'purple', group: 'colours'},
        {x: 4, y: 5, token: 'rabbits', group: 'animals'}
      ],
      docks: [
        {x: 8, y: 2, sample: 'sports', group: 'sports'},
        {x: 5, y: 1, sample: 'toys', group: 'toys'},
        {x: 8, y: 4, sample: 'colours', group: 'colours'},
        {x: 7, y: 5, sample: 'animals', group: 'animals'}
      ],
      step: .22
    }
  ].map(level => ({...level, hints: ['想想图上的东西是哪一类。', '退一步，向发亮的同类展台推。']})),
  cues: ['sort-first', 'sort-next', 'sort-last'].map(goal =>
    ({goal, hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise'}))
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#first-sort-card'), K.$('#first-sort-dock'));
const activity = K.gameTemplates.sortingDepot(config);
activity.onState = (_, state) => {
  if (state.demo === false) K.$$('.teach-hl', K.stage()).forEach(anchor => anchor.classList.remove('teach-hl'));
};
mountThingsPictureViews(activity, projectSortPictures, config.art.icons, 'sort');
K.game(activity);

function projectSortPictures(game, previous, hint={}) {
  const {level,w,progress=0}=game.data||{};
  if(!level||!w?.state||!Array.isArray(w.state.items))return {panels:[],history:null};
  const cols=level.map[0].length,items=w.state.items,p=w.state.p;
  const cell=position=>({x:position%cols,y:Math.floor(position/cols)});
  const center=position=>{const a=cell(position);return {x:w.ox+(a.x+.5)*w.s,y:w.oy+(a.y+.5)*w.s};};
  const rect=position=>{const a=center(position);return {x:a.x-w.s*.45,y:a.y-w.s*.45,width:w.s*.9,height:w.s*.9};};
  const at=cell(p),distance=position=>{const a=cell(position);return Math.abs(a.x-at.x)+Math.abs(a.y-at.y);};
  const same=previous?.world===w;
  let accepted=null;
  if(same&&progress>previous.progress){const index=items.findIndex((position,i)=>position<0&&previous.items[i]>=0);if(index>=0)accepted={index,position:-1-items[index]};}
  if(!accepted&&same&&previous.accepted&&progress===previous.progress&&p===previous.p&&items.every((value,i)=>value===previous.items[i]))accepted=previous.accepted;
  const candidates=items.map((position,index)=>({position,index})).filter(item=>item.position>=0);
  const itemDistance=item=>hint.cardPoint?Math.hypot(center(item.position).x-hint.cardPoint.x,center(item.position).y-hint.cardPoint.y):distance(item.position);
  const selected=accepted??candidates.sort((a,b)=>itemDistance(a)-itemDistance(b)||a.index-b.index)[0];
  const docks=level.docks.map(dock=>({...dock,position:dock.y*cols+dock.x}));
  const dockDistance=dock=>hint.dockPoint?Math.hypot(center(dock.position).x-hint.dockPoint.x,center(dock.position).y-hint.dockPoint.y):distance(dock.position);
  const earnedHelp=!accepted&&w.help===true&&(game.data.failures||0)>=2;
  const unresolved=items.findIndex(position=>position>=0);
  const helpGroup=earnedHelp?(w.wrongGroup??level.items[unresolved]?.group):null;
  const choices=earnedHelp?docks.filter(dock=>dock.group===helpGroup):docks;
  const dock=accepted?docks.find(dock=>dock.position===accepted.position):choices.sort((a,b)=>dockDistance(a)-dockDistance(b)||a.position-b.position)[0];
  const panels=[];
  if(selected)panels.push({token:level.items[selected.index].token,label:accepted?'刚入盘的图卡':'附近的图卡',rect:rect(selected.position),accepted:!!accepted});
  if(dock)panels.push({token:dock.sample,label:accepted?'刚使用的托盘':earnedHelp?'亮起的同类托盘':'附近的托盘',rect:rect(dock.position),accepted:!!accepted,hint:earnedHelp});
  return {panels,history:{world:w,progress,p,items:items.slice(),accepted}};
}

// A second view of visible game objects. It never chooses a matching answer.
function mountThingsPictureViews(activity, project, icons, kind) {
  if (typeof document === 'undefined' || !document.body || typeof activity.draw !== 'function') return;
  const style = document.createElement('style');
  style.textContent = '.things-picture-panel{position:fixed;box-sizing:border-box;width:100px;height:84px;margin:0;padding:4px;border:2px solid #486b59;border-radius:8px;background:#fff2d2;z-index:6;pointer-events:none;display:grid;grid-template-rows:58px 14px;justify-items:center}' +
    '.things-picture-panel img{display:block;width:88px;height:58px;object-fit:contain}' +
    '.things-picture-panel figcaption{font:700 10px/14px sans-serif;color:#244d41;white-space:nowrap}' +
    '.things-picture-panel[data-accepted="true"]{border-color:#318267}' +
    '.things-picture-panel[data-hint="true"]{background:#ffe59a;border-color:#d99012;box-shadow:0 0 0 2px #ffd45c}' +
    '.things-picture-panel[hidden]{display:none!important}';
  document.head.append(style);
  const panels = [0, 1].map(index => {
    const node = document.createElement('figure');node.id='things-'+kind+'-picture-'+index;node.className='things-picture-panel';node.hidden=true;
    const image=document.createElement('img');image.id=node.id+'-image';image.alt='';
    const caption=document.createElement('figcaption');node.append(image,caption);document.body.append(node);
    return {node,image,caption};
  });
  const ids=kind==='sort'?['first-sort-card','first-sort-dock']:['first-survey-card','first-survey-box'];
  const anchors=ids.map(id=>{
    const node=document.getElementById(id);const box=node?.style;
    return {node,parent:node?.parentElement,css:node?.getAttribute('style'),point:box?{x:parseFloat(box.left)+parseFloat(box.width)/2,y:parseFloat(box.top)+parseFloat(box.height)/2}:null};
  });
  let history=null,lastLeft=null,routeNode=null,routeStyle=null;
  const draw=activity.draw,onState=activity.onState;
  activity.onState=function(game,state){onState?.call(this,game,state);if(state.demo===false||state.pause===false)document.querySelectorAll('.teach-hl').forEach(node=>node.classList.remove('teach-hl'));};
  activity.draw=function(game,context){
    draw.call(this,game,context);
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(node=>node.getBoundingClientRect()).filter(box=>box.width>0&&box.height>0);
    if(utilities.length)lastLeft=Math.max(...utilities.map(box=>box.right))+4;
    const left=lastLeft??58;
    const active=innerWidth<=800&&innerHeight>=188&&scale>0&&left>=0&&left+100<=innerWidth;
    const hint={};
    anchors.forEach((anchor,index)=>{if(game.auto&&anchor.node?.classList.contains('teach-hl'))hint[index===0?'cardPoint':'dockPoint']=anchor.point;});
    const view=project(game,history,hint);history=view.history;
    const overlay=['#ready','#finish','#gcard'].some(selector=>{const node=document.querySelector(selector);return node&&!node.classList.contains('gone');});
    const visible=active&&!overlay&&['play','between'].includes(game.state);
    panels.forEach((panel,index)=>{
      const current=view.panels[index],url=current&&icons[current.token];panel.node.hidden=!visible||!current||!url;
      panel.node.style.left=left+'px';panel.node.style.top=(4+index*96)+'px';
      if(!current||!url)return;
      if(panel.image.dataset.token!==current.token){panel.image.dataset.token=current.token;panel.image.src=url;}
      panel.image.alt=current.label;panel.node.dataset.accepted=String(current.accepted===true);panel.node.dataset.hint=String(current.hint===true);panel.caption.textContent=current.label;
    });
    for(const panel of visible?view.panels:[]){if(!panel.rect)continue;const box=panel.rect;context.save();context.lineWidth=2/scale;context.strokeStyle='#276b84';context.strokeRect(box.x,box.y,box.width,box.height);context.restore();}
    anchors.forEach((anchor,index)=>{
      const panel=panels[index];if(!anchor.node)return;
      if(visible&&!panel.node.hidden){
        if(anchor.node.parentElement!==document.body)document.body.append(anchor.node);
        const box=panel.node.getBoundingClientRect();Object.assign(anchor.node.style,{position:'fixed',left:box.left+'px',top:box.top+'px',width:box.width+'px',height:box.height+'px',transform:'none'});
      }else if(anchor.node.parentElement===document.body&&anchor.parent){anchor.parent.append(anchor.node);if(anchor.css===null)anchor.node.removeAttribute('style');else anchor.node.setAttribute('style',anchor.css);}
    });
    // Keep the existing level markers visible beside the enlarged pictures.
    const route=document.querySelector('.arc-route');
    if(route&&route!==routeNode){routeNode=route;routeStyle=route.getAttribute('style');}
    if(route){if(visible)route.style.left=Math.max(22,(left+106-board.left)/scale)+'px';else if(routeStyle===null)route.removeAttribute('style');else route.setAttribute('style',routeStyle);}
  };
}
