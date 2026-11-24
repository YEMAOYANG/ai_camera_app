const config={
 title:'把问同一个量的图卡送到一起',sub:'先看问号所在的范围，再用方向键推到同类图示托盘。',doneText:'这些图卡已经按所求的量分好了。',voiceLead:true,
 art:{frames:['__IMG:library-cart__'],sticker:'__IMG:library-reward__',icons:{
  'sort-whole-1':'__IMG:sort-whole-1__','sort-gap-1':'__IMG:sort-gap-1__',
  'sort-part-2':'__IMG:sort-part-2__','sort-whole-2':'__IMG:sort-whole-2__','sort-gap-2':'__IMG:sort-gap-2__',
  'sort-part-3a':'__IMG:sort-part-3a__','sort-part-3b':'__IMG:sort-part-3b__','sort-whole-3':'__IMG:sort-whole-3__','sort-gap-3':'__IMG:sort-gap-3__',
  'dock-whole':'__IMG:dock-whole__','dock-part':'__IMG:dock-part__','dock-gap':'__IMG:dock-gap__'}},
 levels:[
  {map:['########','#......#','#.S....#','#......#','########'],items:[{x:3,y:2,token:'sort-whole-2',group:'whole'},{x:3,y:3,token:'sort-gap-1',group:'gap'}],docks:[{x:5,y:2,sample:'dock-whole',group:'whole'},{x:5,y:3,sample:'dock-gap',group:'gap'}],step:.31},
  {map:['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],items:[{x:4,y:2,token:'sort-whole-2',group:'whole'},{x:3,y:3,token:'sort-part-2',group:'part'},{x:4,y:4,token:'sort-gap-2',group:'gap'}],docks:[{x:6,y:2,sample:'dock-whole',group:'whole'},{x:6,y:3,sample:'dock-part',group:'part'},{x:7,y:4,sample:'dock-gap',group:'gap'}],step:.27},
  {map:['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],items:[{x:4,y:3,token:'sort-part-3a',group:'part'},{x:5,y:2,token:'sort-gap-3',group:'gap'},{x:7,y:4,token:'sort-whole-3',group:'whole'},{x:4,y:5,token:'sort-part-3b',group:'part'}],docks:[{x:8,y:2,sample:'dock-part',group:'part'},{x:5,y:1,sample:'dock-gap',group:'gap'},{x:8,y:4,sample:'dock-whole',group:'whole'},{x:7,y:5,sample:'dock-part',group:'part'}],step:.23}
 ].map(l=>({...l,hints:['先指出问号在整段、一个部分还是差段。','退到图卡后面，给推行留出一格路。']})),
 cues:[{goal:'sort-first',hint:'sort-hint',hint2:'sort-help',praise:'sort-praise'},{goal:'sort-next',hint:'sort-hint',hint2:'sort-help',praise:'sort-praise'},{goal:'sort-last',hint:'sort-hint',hint2:'sort-help',praise:'sort-praise'}]
};
K.ready({title:config.title,sub:config.sub});
K.stage().append(K.$('#relationship-card'),K.$('#relationship-dock'));
const activity=K.gameTemplates.sortingDepot(config);
mountRelationViews(activity,projectSortRelations,config.art.icons,['relationship-card','relationship-dock']);
K.game(activity);
const originalState=K.onState;
if(typeof originalState==='function')K.onState=function(state,content){
 if(state&&state.demo!==undefined){
  config.levels[0].items[0].token=state.demo?'sort-whole-1':'sort-whole-2';
  config.cues[0].goal=state.demo?'sort-teacher':'sort-first';
 }
 return originalState(state,content);
};
function projectSortRelations(g,previous){
 const {w,level,progress=0}=g.data||{};
 if(!w?.state||!level)return {panels:[],history:null};
 const {items,p}=w.state,cols=level.map[0].length;
 const cell=q=>({x:q%cols,y:Math.floor(q/cols)});
 const distance=q=>{const a=cell(q),b=cell(p);return Math.abs(a.x-b.x)+Math.abs(a.y-b.y);};
 const box=q=>{const a=cell(q);return {x:w.ox+(a.x+.05)*w.s,y:w.oy+(a.y+.05)*w.s,w:w.s*.9,h:w.s*.9};};
 const same=previous?.world===w;let accepted=null;
 if(same&&progress>previous.progress){const i=items.findIndex((q,i)=>q<0&&previous.items[i]>=0);if(i>=0)accepted={index:i,position:-1-items[i]};}
 if(!accepted&&same&&previous.accepted&&progress===previous.progress&&p===previous.p&&items.every((q,i)=>q===previous.items[i]))accepted=previous.accepted;
 const item=accepted??items.map((position,index)=>({position,index})).filter(v=>v.position>=0).sort((a,b)=>distance(a.position)-distance(b.position)||a.index-b.index)[0];
 const docks=level.docks.map(d=>({...d,position:d.y*cols+d.x}));
 const dock=accepted?docks.find(d=>d.position===accepted.position):docks.sort((a,b)=>distance(a.position)-distance(b.position)||a.position-b.position)[0];
 const panels=[];
 if(item)panels.push({token:level.items[item.index].token,label:accepted?'已入盘的关系图':'当前附近的关系图',accepted:!!accepted,rect:box(item.position)});
 if(dock)panels.push({token:dock.sample,label:accepted?'已使用的关系托盘':'当前附近的关系托盘',accepted:!!accepted,rect:box(dock.position)});
 return {panels,history:{world:w,items:items.slice(),p,progress,accepted}};
}

function mountRelationViews(activity, project, icons, anchors) {
  if (typeof document === 'undefined' || !document.body) return;
  const style=document.createElement('style');
  style.textContent='.relation-view{position:fixed;width:100px;height:84px;box-sizing:border-box;padding:4px;margin:0;border:2px solid #476b59;border-radius:8px;background:#fff4dc;z-index:6;pointer-events:none;display:grid;grid-template-rows:58px 14px;justify-items:center}.relation-view img{width:88px;height:58px;object-fit:contain}.relation-view figcaption{font:700 10px/14px sans-serif;white-space:nowrap;color:#244b43}.relation-view[data-accepted="true"]{border-color:#278765;background:#e8f2de}.relation-view[hidden]{display:none!important}';
  document.head.append(style);
  const panels=[0,1].map(i=>{
    const node=document.createElement('figure'),image=document.createElement('img'),label=document.createElement('figcaption');
    node.className='relation-view';node.id='relation-view-'+i;node.hidden=true;image.alt='';node.append(image,label);document.body.append(node);
    return {node,image,label};
  });
  const anchored=anchors.map(id=>{const node=document.getElementById(id);return {node,parent:node?.parentElement,style:node?.getAttribute('style')};});
  let history=null,signature=null;
  const originalDraw=activity.draw,originalState=activity.onState;
  activity.onState=function(g,state){
    originalState?.call(this,g,state);
    if(state.demo===false){history=null;signature=null;}
    if(state.demo===false||state.pause===false)document.querySelectorAll('.teach-hl').forEach(n=>n.classList.remove('teach-hl'));
  };
  activity.draw=function(g,c){
    originalDraw.call(this,g,c);
    const board=K.stage().getBoundingClientRect(),scale=board.width/1280;
    const utilities=[...document.querySelectorAll('.arc-music,.arc-voice')].map(n=>n.getBoundingClientRect()).filter(b=>b.width>0&&b.height>0);
    const left=utilities.length?Math.max(...utilities.map(b=>b.right))+4:58;
    const overlay=['#ready','#finish','#gcard'].some(id=>{const n=document.querySelector(id);return n&&!n.classList.contains('gone');});
    const visible=innerWidth<=800&&innerHeight>=188&&scale>0&&left+100<=innerWidth&&!overlay&&['play','between'].includes(g.state);
    let targetPoint=null;
    const teachingTarget=document.getElementById('game-target');
    if(g.auto&&teachingTarget?.classList.contains('teach-hl')){
      const b=teachingTarget.getBoundingClientRect();targetPoint={x:(b.left+b.width/2-board.left)/scale,y:(b.top+b.height/2-board.top)/scale};
    }
    const view=project(g,history,targetPoint);history=view.history;
    const current=JSON.stringify([visible,left,view.panels.map(p=>[p.token,p.accepted,p.label])]);
    if(current!==signature){
      signature=current;
      panels.forEach((panel,i)=>{
        const p=view.panels[i],src=p&&icons[p.token];panel.node.hidden=!visible||!src;
        panel.node.style.left=left+'px';panel.node.style.top=(4+i*96)+'px';
        if(!p||!src)return;
        if(panel.image.dataset.token!==p.token){panel.image.dataset.token=p.token;panel.image.src=src;}
        panel.image.alt=p.label;panel.label.textContent=p.label;panel.node.dataset.accepted=String(p.accepted===true);
      });
    }
    anchored.forEach((anchor,i)=>{
      if(!anchor.node)return;
      if(visible&&!panels[i].node.hidden){
        if(anchor.node.parentElement!==document.body)document.body.append(anchor.node);
        const b=panels[i].node.getBoundingClientRect();
        Object.assign(anchor.node.style,{position:'fixed',left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px',transform:'none'});
      }else if(anchor.node.parentElement===document.body&&anchor.parent){
        anchor.parent.append(anchor.node);
        if(anchor.style===null)anchor.node.removeAttribute('style');else anchor.node.setAttribute('style',anchor.style);
      }
    });
    if(visible)for(const p of view.panels){
      if(!p.rect)continue;c.save();c.strokeStyle='#2b6c83';c.lineWidth=2/scale;c.strokeRect(p.rect.x,p.rect.y,p.rect.w,p.rect.h);c.restore();
    }
    const route=document.querySelector('.arc-route');
    if(route&&visible)route.style.left=Math.max(22,(left+106-board.left)/scale)+'px';
  };
}

if(typeof module!=='undefined')module.exports={config,projectSortRelations};

