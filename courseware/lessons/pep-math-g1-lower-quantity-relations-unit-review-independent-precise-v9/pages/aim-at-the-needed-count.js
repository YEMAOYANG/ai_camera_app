const relationAnswers={'teacher-14-minus-6':8,'child-11-plus-4':15,'smaller-24-minus-7':17,'total-24-plus-17':41,'west-35-minus-9':26,'north-26-plus-7':33};
const config={
 title:'看清问的量，再瞄准数量靶',sub:'听关系，指出问号，再用左右箭头调方向，按发射弹珠。',doneText:'你把所求的量与数量靶配好了。',voiceLead:true,stepVoiceLead:true,
 art:{frames:['__IMG:library-marble__'],sticker:'__IMG:library-reward__',icons:{
  'teacher-14-minus-6':'__IMG:teacher-14-minus-6__','child-11-plus-4':'__IMG:child-11-plus-4__','smaller-24-minus-7':'__IMG:smaller-24-minus-7__','total-24-plus-17':'__IMG:total-24-plus-17__','west-35-minus-9':'__IMG:west-35-minus-9__','north-26-plus-7':'__IMG:north-26-plus-7__',
  8:'__IMG:count-8__',15:'__IMG:count-15__',19:'__IMG:count-19__',17:'__IMG:count-17__',41:'__IMG:count-41__',31:'__IMG:count-31__',26:'__IMG:count-26__',33:'__IMG:count-33__',42:'__IMG:count-42__'}},
 levels:[
  {targets:[{x:400,value:8},{x:640,value:15},{x:880,value:19}],queue:['child-11-plus-4'],speed:390,drift:3},
  {targets:[{x:400,value:41},{x:640,value:31},{x:880,value:17}],queue:['smaller-24-minus-7','total-24-plus-17'],speed:450,drift:10},
  {targets:[{x:400,value:33},{x:640,value:26},{x:880,value:42}],queue:['west-35-minus-9','north-26-plus-7'],speed:510,drift:17}
 ].map(l=>({...l,targetWidth:192,targetHeight:128,matches:(q,n)=>relationAnswers[q]===n,hints:['先看问号要哪个量，再沿关系选加减。','瞄准你算出的数量，调好方向后再发射。']})),
 cues:[{goal:'marble-first',steps:['marble-first'],hint:'marble-hint',hint2:'marble-help',praise:'marble-praise'},{goal:'marble-smaller',steps:['marble-smaller','marble-total'],hint:'marble-hint',hint2:'marble-help',praise:'marble-praise'},{goal:'marble-west',steps:['marble-west','marble-north'],hint:'marble-hint',hint2:'marble-help',praise:'marble-praise'}]
};
K.ready({title:config.title,sub:config.sub});
K.stage().append(K.$('#relationship-question'),K.$('#relationship-target'));
const activity=K.gameTemplates.magnetMarbles(config);
mountRelationViews(activity,projectMarbleRelations,config.art.icons,['relationship-question','relationship-target']);
K.game(activity);
const originalState=K.onState;
if(typeof originalState==='function')K.onState=function(state,content){
 if(state&&state.demo!==undefined){
  const cue=state.demo?'marble-teacher':'marble-first';
  config.levels[0].queue=[state.demo?'teacher-14-minus-6':'child-11-plus-4'];
  config.cues[0]={...config.cues[0],goal:cue,steps:[cue]};
 }
 return originalState(state,content);
};
function projectMarbleRelations(g,previous,targetPoint){
 const {w,level,progress=0}=g.data||{};
 if(!w||!level)return {panels:[],history:null};
 const same=previous?.world===w;
 const center=t=>t.x+Math.sin(w.time*2.4+t.x*.019)*level.drift;
 const impact=w.air?w.x+w.vx*Math.max(0,(229-w.y)/w.vy):640+Math.tan(w.angle)*(534-229);
 let accepted=null;
 if(same&&w.i>previous.i&&w.locked?.used)accepted={problem:level.queue[previous.i],target:w.locked};
 if(!accepted&&same&&previous.accepted&&w.i===previous.i&&(g.state==='between'||w.delay>0))accepted=previous.accepted;
 const target=accepted?.target??w.targets.filter(t=>!t.used).sort((a,b)=>Math.abs(center(a)-(targetPoint?.x??impact))-Math.abs(center(b)-(targetPoint?.x??impact)))[0];
 const question=accepted?.problem??level.queue[w.i];
 const panels=[];
 if(question)panels.push({token:question,label:accepted?'已完成的关系题':'这一题所问的量',accepted:!!accepted});
 if(target)panels.push({token:String(target.value),label:accepted?'实际命中的数量':'当前指向的数量靶',accepted:!!accepted,rect:{x:center(target)-level.targetWidth/2,y:229-level.targetHeight/2,w:level.targetWidth,h:level.targetHeight}});
 return {panels,history:{world:w,i:w.i,progress,accepted}};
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

if(typeof module!=='undefined')module.exports={config,relationAnswers,projectMarbleRelations};

