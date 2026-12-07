/* Local presentation only. Every picture and earned record comes from the
 * current template world; the template still owns inputs, physics and score. */
const CottonPresentation = (() => {
  const destination = p => p < 0 ? -1 - p : p;
  const center = (x, y, w, h) => ({x: x-w/2, y: y-h/2, w, h});
  const intersects = (a,b,pad=0) => a.x < b.x+b.w+pad && a.x+a.w > b.x-pad && a.y < b.y+b.h+pad && a.y+a.h > b.y-pad;
  function controlPresence(el,win) {
    let painted=true,displayed=true;
    for(let node=el;node;node=node.parentElement){
      const style=win.getComputedStyle(node);
      if(node.hidden||style.display==='none'||['hidden','collapse'].includes(style.visibility))displayed=false;
      if(Number(style.opacity)===0)painted=false;
    }
    // An opacity-zero button can still receive/intercept a real pointer.
    // Its hit area remains reserved even though it contributes no pixels.
    return {painted:displayed&&painted,hitbox:displayed&&win.getComputedStyle(el).pointerEvents!=='none'};
  }
  function visibleControls(doc,win) {
    return [...doc.querySelectorAll('button')].filter(el=>{
      const presence=controlPresence(el,win);if(!presence.painted&&!presence.hitbox)return false;
      const r=el.getBoundingClientRect();
      return r.width>0&&r.height>0&&r.right>0&&r.bottom>0&&r.left<win.innerWidth&&r.top<win.innerHeight;
    }).map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};});
  }
  function hudLayout(left,top) {
    const scale=Math.min(160/48,(left-14)/48,(top-4)/40);
    if(!(scale>0))throw new Error('Original game HUD has no clear lane');
    return {score:{x:6,y:2,w:48*scale,h:26*scale},route:{x:6,y:2+28*scale,w:48*scale,h:12*scale},scale};
  }
  function placeHud(nodes,doc,left,top) {
    const boxes=hudLayout(left,top);
    for(const [kind,node] of Object.entries(nodes))if(node){
      if(node.parentNode!==doc.body)doc.body.append(node);
      const b=boxes[kind];Object.assign(node.style,{position:'fixed',left:b.x+'px',top:b.y+'px',right:'auto',width:b.w+'px',height:b.h+'px',boxSizing:'border-box',padding:'0',borderWidth:'1px',borderRadius:'5px',fontSize:12*boxes.scale+'px',lineHeight:12*boxes.scale+'px',textAlign:'center',whiteSpace:'normal',pointerEvents:'none',zIndex:'4',gap:2*boxes.scale+'px'});
      if(kind==='route')for(const marker of node.children)Object.assign(marker.style,{width:12*boxes.scale+'px',height:12*boxes.scale+'px',flex:'0 0 '+12*boxes.scale+'px',fontSize:8*boxes.scale+'px',borderWidth:'1px',boxSizing:'border-box'});
    }
    return boxes;
  }
  function model(kind,w,l,t) {
    if (!w || !l) return null;
    if (kind === 'sort') {
      const cols=l.map[0].length;
      const point=p=>({x:w.ox+(destination(p)%cols+.5)*w.s,y:w.oy+(Math.floor(destination(p)/cols)+.5)*w.s});
      const slide=1-Math.max(0,1-(t-w.slideStart)/.15)**3;
      const moving=(a,b)=>{const x=point(a),y=point(b);return {x:x.x+(y.x-x.x)*slide,y:x.y+(y.y-x.y)*slide};};
      const player=moving(w.old.p,w.state.p),scale=w.s/68;
      const candidates=l.items.map((item,i)=>({id:'item-'+i,key:item.token,at:moving(w.old.items[i],w.state.items[i]),earned:w.state.items[i]<0}));
      const docks=l.docks.map((dock,i)=>{const pos=dock.y*cols+dock.x;return {id:'dock-'+i,key:dock.sample,at:point(pos),earned:w.state.items.includes(-1-pos)};});
      return {candidates,docks,earned:candidates.filter(x=>x.earned),player:center(player.x,player.y,59*scale+8,57*scale+8)};
    }
    return {
      candidates:l.platforms.filter(p=>p[3]!=='start').map((p,i)=>({id:'platform-'+i,key:p[3],at:{x:p[0]+p[2]/2,y:p[1]+21},earned:l.route.slice(0,w.i).includes(p[3])})),
      docks:[],earned:l.route.slice(0,w.i).map((key,i)=>({id:'earned-'+i,key})),
      player:center(w.x,w.y-44,102,102)
    };
  }
  function layout(width,height,controls,count,dockCount) {
    // Leave real button paint (not only their 44px hit boxes) unobscured.
    // Keep the original HUD gutter even while teacher-demo controls are hidden.
    const left=controls.filter(b=>b.x<width/3).reduce((x,b)=>Math.max(x,b.x+b.w+8),62);
    const right=controls.filter(b=>b.x>width*.6).reduce((x,b)=>Math.min(x,b.x-6),width-6);
    const side=48, start=left+side+2, available=right-start;
    const row=(n,y,bottom=false)=>{
      if(!n)return [];
      const gap=n>=5?0:4, size=Math.min(60,(available-gap*(n-1))/n);
      if(size<44)throw new Error('Cotton pictures have no clear 44px lane');
      const x=start+(available-n*size-gap*(n-1))/2;
      return Array.from({length:n},(_,i)=>({x:x+i*(size+gap),y:bottom?height-6-size:y,w:size,h:size}));
    };
    const result={top:row(count,4),bottom:row(dockCount,0,true),player:{x:left,y:Math.round(height*.4),w:side,h:side},record:{x:left,y:height-side-6,w:side,h:side},goal:{x:left,y:8,w:side,h:side}};
    for(const box of [...result.top,...result.bottom,result.player,result.record,result.goal]){
      if(box.x<0||box.y<0||box.x+box.w>width||box.y+box.h>height||controls.some(c=>intersects(box,c,4)))throw new Error('Cotton presentation overlaps a control or viewport');
    }
    return result;
  }
  function install(g,activity,config,kind) {
    if(!g?.canvas?.ownerDocument || typeof g.follow!=='function')return;
    const doc=g.canvas.ownerDocument,win=doc.defaultView;
    const hud={score:doc.querySelector('#cv > .arc-score'),route:doc.querySelector('#cv > .arc-route')};
    const root=doc.createElement('div');root.dataset.cottonPresentation=kind;
    Object.assign(root.style,{position:'fixed',inset:'0',pointerEvents:'none',zIndex:'4'});doc.body.append(root);
    const wire=doc.createElement('canvas');Object.assign(wire.style,{position:'fixed',inset:'0',pointerEvents:'none'});root.append(wire);
    const nodes=new Map(),images=new Map(),anchors=new Map();let loadError=null,painted=null;
    const urls=Object.values(config.art.icons),ready=Promise.all(urls.map(url=>new Promise((resolve,reject)=>{
      const image=new win.Image();images.set(url,image);image.onload=()=>{if(image.decode)image.decode().then(resolve,reject);else resolve();};image.onerror=()=>reject(new Error('Cotton registered picture did not load'));image.src=url;
    }))).catch(error=>{loadError=error;});let decoded=false;ready.then(()=>{if(!loadError)decoded=true;});
    function node(id,url) {
      let el=nodes.get(id);if(el)return el;
      el=doc.createElement(url?'img':'canvas');el.dataset.cottonFigure=id;
      Object.assign(el.style,{position:'fixed',objectFit:'contain',boxSizing:'border-box',background:'#fff6e5',border:'2px solid #49634e',borderRadius:'7px',pointerEvents:'none'});
      if(url){el.src=url;el.alt='';}else{el.width=96;el.height=96;}
      root.append(el);nodes.set(id,el);return el;
    }
    function place(el,box){Object.assign(el.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});el.hidden=false;}
    const ids=kind==='sort'?['cotton-first-card','cotton-first-dock','game-player']:['cotton-hop-listen','cotton-first-platform','game-player'];
    for(const id of ids){const anchor=doc.getElementById(id);if(!anchor)throw new Error('Cotton teaching target missing: '+id);
      g.follow(anchor,()=>painted?.anchors[id]||{x:0,y:0,w:0,h:0});doc.body.append(anchor);Object.assign(anchor.style,{position:'fixed',zIndex:'5',pointerEvents:'none'});anchors.set(id,anchor);
    }
    const previousUpdate=activity.update,previousTop=activity.drawTop;
    activity.update=function(...args){if(loadError)throw loadError;if(decoded)return previousUpdate?.apply(this,args);};
    activity.drawTop=function(game,ctx){
      previousTop?.call(this,game,ctx);if(loadError)throw loadError;
      const w=game.data?.w,l=game.data?.level,card=doc.getElementById('gcard');
      const cardVisible=card&&!card.classList.contains('gone')&&win.getComputedStyle(card).display!=='none';
      const visible=decoded&&w&&l&&['play','between'].includes(game.state)&&!cardVisible;
      root.hidden=!visible;if(!visible){painted=null;for(const a of anchors.values())a.hidden=true;return;}
      const controls=visibleControls(doc,win);
      const m=model(kind,w,l,game.t),boxes=layout(win.innerWidth,win.innerHeight,controls,m.candidates.length,m.docks.length);
      const firstLeftControl=controls.filter(b=>b.x<win.innerWidth/3).reduce((y,b)=>Math.min(y,b.y),win.innerHeight);
      placeHud(hud,doc,boxes.player.x,firstLeftControl);
      const board=game.canvas.getBoundingClientRect(),project=p=>({x:board.x+p.x*board.width/1280,y:board.y+p.y*board.height/720});
      wire.width=win.innerWidth;wire.height=win.innerHeight;const line=wire.getContext('2d');line.strokeStyle='#49634e';line.globalAlpha=.65;line.lineWidth=1;
      const active=new Set();
      function figure(item,box){const el=node(item.id,config.art.icons[item.key]);active.add(item.id);place(el,box);el.dataset.earned=String(!!item.earned);el.style.borderColor=item.earned?'#1f7853':'#49634e';
        if(item.at){const p=project(item.at);line.beginPath();line.moveTo(box.x+box.w/2,box.y+box.h/2);line.lineTo(p.x,p.y);line.stroke();}
      }
      m.candidates.forEach((item,i)=>figure(item,boxes.top[i]));m.docks.forEach((item,i)=>figure(item,boxes.bottom[i]));
      const last=m.earned.at(-1);if(last)figure({...last,id:'actual-earned',at:undefined},boxes.record);
      const actor=node('actual-player');active.add('actual-player');place(actor,boxes.player);
      const crop=m.player,scaleX=game.canvas.width/1280,scaleY=game.canvas.height/720;
      const sx=Math.max(0,Math.min(1280-crop.w,crop.x))*scaleX,sy=Math.max(0,Math.min(720-crop.h,crop.y))*scaleY,sw=crop.w*scaleX,sh=crop.h*scaleY;
      const a=actor.getContext('2d');a.clearRect(0,0,96,96);a.drawImage(game.canvas,sx,sy,sw,sh,0,0,96,96);
      const at=project({x:crop.x+crop.w/2,y:crop.y+crop.h/2});line.beginPath();line.moveTo(boxes.player.x+24,boxes.player.y+24);line.lineTo(at.x,at.y);line.stroke();
      if(kind==='hop'){figure({id:'goal-scroll',key:'scroll'},boxes.goal);}
      for(const [id,el] of nodes)if(!active.has(id))el.hidden=true;
      const target={};target['game-player']=boxes.player;
      if(kind==='sort'){target['cotton-first-card']=boxes.top[0];target['cotton-first-dock']=boxes.bottom[0];}
      else{target['cotton-hop-listen']=boxes.goal;target['cotton-first-platform']=boxes.top[m.candidates.findIndex(p=>p.key==='A')]||boxes.top[0];}
      // drawTop precedes the framework's result ACK. Target boxes and actual
      // earned pixels therefore exist in the same rendered result frame.
      painted={anchors:target,level:game.level,progress:game.data.progress};
      for(const [id,anchor] of anchors){anchor.hidden=false;const box=target[id];Object.assign(anchor.style,{left:(box.x+6)+'px',top:(box.y+6)+'px',width:(box.w-12)+'px',height:(box.h-12)+'px'});}
    };
  }
  return {model,layout,intersects,controlPresence,visibleControls,hudLayout,placeHud,install};
})();
if(typeof module!=='undefined')module.exports=CottonPresentation;

const config = {
  title: '帮纸偶找到故事里的位置',
  sub: '听角色，找布景，从纸偶牌后面推过去。',
  doneText: '故事纸偶都到了合适的布景。',
  voiceLead: true,
  art: {
    backdrop: '__IMG:sort-backdrop__',
    sticker: '__IMG:cotton-sticker__',
    frames: ['__IMG:cotton-cart__', '__IMG:cotton-cart-move__'],
    icons: {
      swallow: '__IMG:puppet-swallow__', woodpecker: '__IMG:puppet-woodpecker__',
      frog: '__IMG:puppet-frog__', ladybug: '__IMG:puppet-ladybug__',
      sky: '__IMG:dock-sky__', trunk: '__IMG:dock-trunk__',
      paddy: '__IMG:dock-paddy__', leaf: '__IMG:dock-leaf__'
    }
  },
  levels: [
    {
      map: ['########','#......#','#.S....#','#......#','########'],
      items: [{x:3,y:2,token:'swallow',group:'sky'},{x:3,y:3,token:'woodpecker',group:'trunk'}],
      docks: [{x:5,y:2,sample:'sky',group:'sky'},{x:5,y:3,sample:'trunk',group:'trunk'}],
      step: .30
    },
    {
      map: ['#########','#.......#','#..#....#','#.S.....#','#.......#','#########'],
      items: [{x:4,y:2,token:'swallow',group:'sky'},{x:4,y:4,token:'frog',group:'paddy'},
        {x:3,y:3,token:'woodpecker',group:'trunk'}],
      docks: [{x:6,y:2,sample:'sky',group:'sky'},{x:6,y:3,sample:'trunk',group:'trunk'},
        {x:7,y:4,sample:'paddy',group:'paddy'}],
      step: .25
    },
    {
      map: ['##########','#........#','#..#.....#','#.S......#','#....#...#','#........#','##########'],
      items: [{x:4,y:3,token:'swallow',group:'sky'},{x:7,y:4,token:'frog',group:'paddy'},
        {x:5,y:2,token:'woodpecker',group:'trunk'},{x:4,y:5,token:'ladybug',group:'leaf'}],
      docks: [{x:8,y:4,sample:'paddy',group:'paddy'},{x:5,y:1,sample:'trunk',group:'trunk'},
        {x:8,y:2,sample:'sky',group:'sky'},{x:7,y:5,sample:'leaf',group:'leaf'}],
      step: .21
    }
  ].map(level => ({
    ...level, hints: ['先想想它在故事里去哪里。', '绕到纸偶牌后面，再往亮起的位置推。']
  })),
  cues: ['stage-sort-first','stage-sort-next','stage-sort-last'].map(goal => ({
    goal, hint:'stage-sort-hint', hint2:'stage-sort-help', praise:'stage-sort-praise'
  }))
};

K.ready({title:config.title,sub:config.sub});
K.stage().append(K.$('#cotton-first-card'),K.$('#cotton-first-dock'));
const activity=K.gameTemplates.sortingDepot(config);
activity.onState=(_,state)=>{
  if(state.demo===false) K.$$('.teach-hl').forEach(anchor=>anchor.classList.remove('teach-hl'));
};
const cottonGame=K.game(activity);
CottonPresentation.install(cottonGame,activity,config,'sort');
