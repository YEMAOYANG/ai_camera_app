// The teacher demonstrates swimming/yes. The child receives a different,
// recorded first order after the same level-one handoff.
const surveyFirstOrders = {teacher:['swimming','yes'],child:['kites','no']};
function setSurveyFirstOrder(teacher) {
  const [item,answer]=surveyFirstOrders[teacher?'teacher':'child'];
  config.levels[0].orders=[[item,answer]];
  config.cues[0]={...config.cues[0],goal:'survey-'+item,steps:['survey-'+item,'reply-'+answer]};
}
const config = {
  title: '把采访图送进合适的票箱',
  sub: '听问句找图；听完回答，再送到喜欢或不喜欢的票箱。',
  doneText: '你按采访里的回答送好了图。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:survey-backdrop__',
    sticker: '__IMG:project-sticker__',
    frames: ['__IMG:survey-cart__', '__IMG:survey-cart-load__'],
    icons: {
      swimming: '__IMG:survey-swimming__',
      kites: '__IMG:survey-kites__',
      tigers: '__IMG:survey-tigers__',
      green: '__IMG:survey-green__',
      yes: '__IMG:survey-box-yes__',
      no: '__IMG:survey-box-no__'
    }
  },
  levels: [
    {
      pickup: [['swimming', 2], ['kites', 4]],
      drop: [['yes', 3], ['no', 6]],
      orders: [surveyFirstOrders.child],
      lanes: [{row: 2, speed: .83, spacing: 5.8, phase: .8}],
      step: .34
    },
    {
      pickup: [['kites', 2], ['tigers', 6], ['swimming', 8]],
      drop: [['no', 1], ['yes', 5]],
      orders: [['kites', 'no'], ['tigers', 'yes']],
      lanes: [{row: 1, speed: -.99, spacing: 5.2, phase: 1.2}, {row: 3, speed: 1.06, spacing: 5.6, phase: .6}],
      step: .30
    },
    {
      pickup: [['green', 1], ['tigers', 3], ['kites', 6], ['swimming', 8]],
      drop: [['yes', 2], ['no', 6]],
      orders: [['green', 'yes'], ['swimming', 'yes'], ['kites', 'no']],
      lanes: [
        {row: 1, speed: -1.12, spacing: 5.1, phase: .8},
        {row: 2, speed: .84, spacing: 5.6, phase: .8},
        {row: 3, speed: 1.13, spacing: 5.2, phase: 1.7}
      ],
      step: .27
    }
  ].map(level => ({...level, hints: ['重听这一步，想想是哪张图或哪个票箱。', '看看发亮的站点，路空一些再走。']}))
};
config.cues = config.levels.map(level => {
  const steps = level.orders.flatMap(([item, answer]) => ['survey-' + item, 'reply-' + answer]);
  return {steps, goal: steps[0], hint: 'survey-hint', hint2: 'survey-help', praise: 'survey-praise'};
});

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#first-survey-card'), K.$('#first-survey-box'));
const activity = K.gameTemplates.listenDelivery(config);
activity.onState = (_, state) => {
  if (state.demo === false) K.$$('.teach-hl', K.stage()).forEach(anchor => anchor.classList.remove('teach-hl'));
};
mountThingsPictureViews(activity, projectSurveyPictures, config.art.icons, 'survey');
K.game(activity);
const dispatchSurveyState=K.onState;
if(typeof dispatchSurveyState==='function')K.onState=function(state,content){
  if(state&&state.demo!==undefined)setSurveyFirstOrder(state.demo===true);
  return dispatchSurveyState(state,content);
};

function projectSurveyPictures(game, previous, hint={}) {
  const {w,progress=0}=game.data||{};
  if(!w?.goods||!w.recipients||!w.delivered)return {panels:[],history:null};
  const at=(col,row)=>({x:253+(col+.5)*86,y:149+(row+.5)*86});
  const rect=(col,row)=>{const p=at(col,row);return {x:p.x-38,y:p.y-39,width:76,height:78};};
  const nearest=(stations,row,point)=>[...stations.entries()].map(([token,col])=>({token,col,row})).sort((a,b)=>{
    const distance=v=>point?Math.hypot(at(v.col,row).x-point.x,at(v.col,row).y-point.y):Math.abs(v.col-w.col)+Math.abs(row-w.row);
    return distance(a)-distance(b)||a.col-b.col;
  })[0];
  const same=previous?.world===w;let accepted=null;
  if(same&&progress>previous.progress){
    if(previous.carried===null&&w.carried!==null)accepted={kind:'pickup',token:w.carried};
    if(previous.carried!==null&&w.carried===null&&w.order>previous.order){const delivered=[...w.recipients.entries()].find(([token,col])=>col===w.col&&w.row===0&&w.delivered.get(token)===previous.carried);if(delivered)accepted={kind:'delivery',token:previous.carried,recipient:delivered[0],col:delivered[1]};}
  }
  if(!accepted&&same&&previous.accepted&&progress===previous.progress&&w.col===previous.col&&w.row===previous.row&&w.carried===previous.carried&&w.order===previous.order)accepted=previous.accepted;
  const nearby=nearest(w.goods,4,hint.cardPoint),dock=accepted?.kind==='delivery'?{token:accepted.recipient,col:accepted.col,row:0}:nearest(w.recipients,0,hint.dockPoint);
  const carried=w.carried!==null?w.carried:accepted?.kind==='delivery'?accepted.token:null;
  const panels=[];
  if(carried!==null)panels.push({token:carried,label:accepted?.kind==='delivery'?'刚送出的图卡':'车上的图卡',rect:{x:1105.5,y:242.5,width:69,height:69},accepted:!!accepted});
  else if(nearby)panels.push({token:nearby.token,label:'附近的图卡',rect:rect(nearby.col,4),accepted:false});
  if(dock)panels.push({token:dock.token,label:accepted?.kind==='delivery'?'刚使用的票箱':'附近的票箱',rect:rect(dock.col,0),accepted:accepted?.kind==='delivery'});
  return {panels,history:{world:w,progress,col:w.col,row:w.row,carried:w.carried,order:w.order,accepted}};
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
