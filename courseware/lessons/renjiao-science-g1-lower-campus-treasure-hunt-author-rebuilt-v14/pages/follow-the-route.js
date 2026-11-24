// Independent lesson data and presentation. The approved v1 mechanic retains
// collision, ordered-token checks, input and autopilot without modification.
const CampusRouteV9 = (() => {
  const levels = [
    {map:['########','#..B..E#','#......#','#S+A...#','########'],route:['A','B'],step:.28,
      hints:['先看当前地标，再核对方向。','北在上，东在右；浅色纸障可喷泡泡移开。']},
    {map:['########','#C...D.#','#..#...#','#S....E#','########'],route:['C','D'],step:.25,
      hints:['换关先找起点。','先向北到花盆，再向东到长椅。']},
    {map:['#########','#H...G..#','#..#....#','#S.F....#','#......E#','#########'],route:['F','G','H'],step:.22,
      hints:['一次核对一个地标。','看当前图卡，不要先撞到后面的地标。']},
  ];
  const art = {backdrop:'__IMG:maze-background__',sticker:'__IMG:treasure-tin__',
    frames:['__IMG:scout-idle__','__IMG:scout-move__'],icons:{
      A:'__IMG:blue-bucket__',B:'__IMG:wind-chime__',C:'__IMG:pot-plant__',
      D:'__IMG:ochre-bench__',F:'__IMG:wood-palette__',G:'__IMG:plum-drum__',H:'__IMG:blue-book__',
      E:'__IMG:treasure-tin__',compass:'__IMG:maze-compass__'}};
  const cues = [
    {goal:'route-1-goal',steps:['route-1-step1','route-1-step2','route-1-step3'],hint:'route-1-hint',hint2:'route-1-hint2',praise:'route-1-praise'},
    {goal:'route-2-goal',hint:'route-2-hint',hint2:'route-2-hint2',praise:'route-2-praise'},
    {goal:'route-3-goal',hint:'route-3-hint',hint2:'route-3-hint2',praise:'route-3-praise'},
  ];
  const position=(level,key)=>{
    const y=level.map.findIndex(row=>row.includes(key));
    return y<0?null:{x:level.map[y].indexOf(key),y};
  };
  const visited=(world,level)=>level.route.slice(0,Math.min(world.i,level.route.length));
  const board=level=>{
    const cell=Math.min(92,690/level.map[0].length,440/level.map.length);
    return {cell,x:206+(690-level.map[0].length*cell)/2,y:116+(440-level.map.length*cell)/2};
  };
  const point=(world,level,x,y)=>{const b=board(level);return {x:b.x+(x+.5)*b.cell,y:b.y+(y+.5)*b.cell,w:b.cell,h:b.cell};};
  const publicLayout=(width,height,level)=>{
    const columns=level.map[0].length-2,rows=level.map.length-2;
    const cell=Math.min((width-12)/columns,(height-70)/rows);
    return {cell,left:(width-columns*cell)/2,top:66+(height-70-rows*cell)/2,columns,rows};
  };
  // The compact view reports the accepted grid position, including the paused
  // first-result frame. Interpolation may still be mid-step when the pilot stops.
  const publicPlayer=world=>({x:world.x,y:world.y});
  const publicHeader=(world,level,width,teacherFirst)=>{
    const goal=teacherFirst?level.route[0]:level.route[world.i]??'E';
    const records=visited(world,level),left=166,available=width-left-2;
    return {goal,goalBox:{x:68,y:3,w:94,h:55},recordBox:{x:left,y:3,w:available,h:55},
      records:records.map((key,i)=>({key,x:left+i*available/Math.max(2,records.length)+1,
        y:3,w:available/Math.max(2,records.length)-2,h:55}))};
  };
  return {levels,art,position,visited,board,point,publicLayout,publicPlayer,publicHeader,
    config:{title:'纸图小车寻宝',sub:'听清地标顺序，按方向走；纸障可用泡泡移开。',levels,art,cues,voiceLead:true,stepVoiceLead:true,doneText:'回看实际走到的地标，再向家人说明路线。'}};
})();
const campusRoutePictures=new Map();
let campusRouteDecoded=false,campusRouteDecodeError=null;
for(const url of [...CampusRouteV9.art.frames,...Object.values(CampusRouteV9.art.icons)]){
  if(campusRoutePictures.has(url))continue;
  const image=new Image();image.src=url;campusRoutePictures.set(url,image);
}
Promise.all([...campusRoutePictures.values()].map(image=>image.decode())).then(()=>{
  campusRouteDecoded=true;
}).catch(error=>{campusRouteDecodeError=error;});
function routePicture(c,url,x,y,width,height){
  const image=campusRoutePictures.get(url);
  if(!campusRouteDecoded||!image?.complete||!image.naturalWidth)throw new Error('Campus route picture is not decoded');
  const scale=Math.min(width/image.naturalWidth,height/image.naturalHeight);
  c.drawImage(image,x-image.naturalWidth*scale/2,y-image.naturalHeight*scale/2,image.naturalWidth*scale,image.naturalHeight*scale);
}
K.hud({icon:'',title:'纸图小车寻宝',levels:3});K.owl();
K.ready({title:'纸图小车寻宝',sub:'先听清楚，按地标顺序走。'});
const campusRouteOptions=K.gameTemplates.bubbleMaze(CampusRouteV9.config);
const campusRouteSetup=campusRouteOptions.setup,campusRouteUpdate=campusRouteOptions.update,campusRouteDraw=campusRouteOptions.draw;
campusRouteOptions.setup=g=>{
  campusRouteSetup(g);
  if(typeof document!=='undefined')for(const id of ['route-compass','route-goal','route-result']){
    const node=document.getElementById(id);if(node)K.stage().append(node);
  }
  g.follow('#route-east-control',()=>{const b=K.$('.arc-controls button[data-arc-input="right"]');return b?K.pos(b):null;});
  g.follow('#route-bubble-control',()=>{const b=K.$('.arc-controls button[data-arc-input="action"]');return b?K.pos(b):null;});
  // Rebind teacher geometry to the lesson's larger map, without changing rules.
  g.follow('#game-player',()=>{if(!g.data.w)return null;const p=CampusRouteV9.point(g.data.w,g.data.level,g.data.w.vx,g.data.w.vy);return {x:p.x-p.w/2,y:p.y-p.h/2,w:p.w,h:p.h};});
  g.follow('#game-target',()=>{if(!g.data.w)return null;const w=g.data.w,l=g.data.level,p=CampusRouteV9.position(l,l.route[w.i]??'E');if(!p)return null;const q=CampusRouteV9.point(w,l,p.x,p.y);return {x:q.x-q.w/2,y:q.y-q.h/2,w:q.w,h:q.h};});
};
campusRouteOptions.update=(g,dt)=>{
  if(campusRouteDecodeError)throw campusRouteDecodeError;
  if(!campusRouteDecoded)return;
  campusRouteUpdate(g,dt);
};
campusRouteOptions.draw=(g,c)=>{
  campusRouteDraw(g,c);
  if(!campusRouteDecoded||!g.data.w)return;
  const w=g.data.w,l=g.data.level,b=CampusRouteV9.board(l),a=CampusRouteV9.art;
  c.fillStyle='#f9f0d5';c.fillRect(20,84,1240,510);
  routePicture(c,a.icons.compass,112,170,156,156);
  for(let y=0;y<w.map.length;y++)for(let x=0;x<w.map[y].length;x++){
    const v=w.map[y][x],p=CampusRouteV9.point(w,l,x,y);
    c.fillStyle=v==='#'?'#48634f':v==='+'?'#dfaf6c':'#f4dfb1';
    c.fillRect(p.x-b.cell/2+2,p.y-b.cell/2+2,b.cell-4,b.cell-4);
    if(v==='+'||v==='#')continue;
    if(a.icons[v])routePicture(c,a.icons[v],p.x,p.y,b.cell*.86,b.cell*.86);
  }
  const p=CampusRouteV9.point(w,l,w.vx,w.vy);
  c.save();c.translate(p.x,p.y);c.rotate({right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[w.dir]);
  routePicture(c,a.frames[w.pew>.15?1:0],0,0,b.cell*.84,b.cell*.84);c.restore();
  for(const shot of w.shots){
    const at=CampusRouteV9.point(w,l,shot.x+shot.dx*shot.t*16,shot.y+shot.dy*shot.t*16);
    c.beginPath();c.arc(at.x,at.y,b.cell*.2,0,2*Math.PI);c.lineWidth=4;c.strokeStyle='#fffdf5';c.stroke();
  }
  // Geometry is computed; all meaningful landmarks remain registered pictures.
  const current=l.route[w.i]??'E';
  c.fillStyle='#e5edce';c.fillRect(942,90,296,210);
  routePicture(c,a.icons[current],1090,198,250,174);
  const actual=CampusRouteV9.visited(w,l);
  c.fillStyle='#e6d1a9';c.fillRect(942,330,296,240);
  actual.forEach((key,i)=>routePicture(c,a.icons[key],990+i*95,450,86,172));
};
// A second, responsive projection of the SAME public world. It occupies only
// the observed free space between the actual control rails, never a 448px guess.
function mountCampusRoutePublicSurface(options){
  if(typeof document==='undefined')return;
  const canvas=document.createElement('canvas');canvas.id='route-public-board';
  canvas.setAttribute('aria-label','实际路线、方向标和已到地标');
  Object.assign(canvas.style,{position:'fixed',zIndex:'6',pointerEvents:'none'});canvas.hidden=true;document.body.append(canvas);
  const anchors=new Map();let lastRegion=null;
  const remember=node=>{
    if(!anchors.has(node))anchors.set(node,{parent:node.parentNode,css:node.getAttribute('style')});
    return anchors.get(node);
  };
  const locate=(id,box)=>{
    const node=document.getElementById(id);if(!node)return;remember(node);
    if(node.parentNode!==document.body)document.body.append(node);
    Object.assign(node.style,{position:'fixed',left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px',transform:'none'});
  };
  const restore=()=>{
    canvas.hidden=true;
    for(const [node,saved]of anchors){saved.parent.append(node);if(saved.css===null)node.removeAttribute('style');else node.setAttribute('style',saved.css);}
    anchors.clear();
  };
  function region(){
    const rail=document.querySelector('.arc-controls[data-mira-student-activity-rails]');
    if(!rail||innerWidth>800||innerHeight<188)return null;
    const utilities=[...rail.querySelectorAll('.arc-music,.arc-voice')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    const inputs=[...rail.querySelectorAll('[data-arc-input]')].map(n=>n.getBoundingClientRect()).filter(r=>r.width>0&&r.height>0);
    if(utilities.length&&inputs.length){
      const left=Math.max(...utilities.map(r=>r.right))+4,right=Math.min(...inputs.map(r=>r.left))-8;
      if(right-left>=180)lastRegion={x:left,y:4,w:right-left,h:innerHeight-8,vw:innerWidth,vh:innerHeight};
    }
    return lastRegion?.vw===innerWidth&&lastRegion?.vh===innerHeight?lastRegion:null;
  }
  const draw=options.draw;
  options.draw=(game,context)=>{
    draw(game,context);
    const r=region(),w=game.data.w,l=game.data.level;
    const ready=document.querySelector('#ready'),overlay=ready&&!ready.classList.contains('gone');
    if(!r||!w||!campusRouteDecoded||overlay||!['play','between','done'].includes(game.state)){restore();return;}
    const scale=Math.min(devicePixelRatio||1,2),bw=Math.round(r.w*scale),bh=Math.round(r.h*scale);
    if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}
    Object.assign(canvas.style,{left:r.x+'px',top:r.y+'px',width:r.w+'px',height:r.h+'px'});canvas.hidden=false;
    const c=canvas.getContext('2d');c.setTransform(scale,0,0,scale,0,0);c.clearRect(0,0,r.w,r.h);
    c.fillStyle='#fff4dc';c.fillRect(0,0,r.w,r.h);
    routePicture(c,CampusRouteV9.art.icons.compass,31,31,60,60);
    locate('route-compass',{x:r.x+1,y:r.y+1,w:60,h:60});
    const header=CampusRouteV9.publicHeader(w,l,r.w,game.auto&&game.autoLoop&&game.level===0);
    const goal=header.goalBox,record=header.recordBox;
    c.fillStyle='#f0e1bb';c.fillRect(goal.x,goal.y,goal.w,goal.h);
    c.strokeStyle='#ad4930';c.lineWidth=3;c.strokeRect(goal.x+1,goal.y+1,goal.w-2,goal.h-2);
    routePicture(c,CampusRouteV9.art.icons[header.goal],goal.x+goal.w/2,30,goal.w-5,48);
    // An empty record really is empty. Only accepted visits add a new picture.
    c.fillStyle='#e8e2c4';c.fillRect(record.x,record.y,record.w,record.h);
    for(const item of header.records){
      c.fillStyle='#d8efcf';c.fillRect(item.x,item.y,item.w,item.h);
      routePicture(c,CampusRouteV9.art.icons[item.key],item.x+item.w/2,30,item.w-3,48);
    }
    locate('route-goal',{x:r.x+goal.x,y:r.y+goal.y,w:goal.w,h:goal.h});
    locate('route-result',{x:r.x+record.x,y:r.y+record.y,w:record.w,h:record.h});
    const b=CampusRouteV9.publicLayout(r.w,r.h,l);
    const point=(x,y)=>({x:b.left+(x-.5)*b.cell,y:b.top+(y-.5)*b.cell});
    c.save();c.beginPath();c.rect(b.left-2,b.top-2,b.columns*b.cell+4,b.rows*b.cell+4);c.clip();
    c.fillStyle='#345a45';c.fillRect(b.left-2,b.top-2,b.columns*b.cell+4,b.rows*b.cell+4);
    for(let y=1;y<w.map.length-1;y++)for(let x=1;x<w.map[y].length-1;x++){
      const value=w.map[y][x],p=point(x,y);
      c.fillStyle=value==='#'?'#48634f':value==='+'?'#dfaf6c':'#f4dfb1';c.fillRect(p.x-b.cell/2+1,p.y-b.cell/2+1,b.cell-2,b.cell-2);
      if(CampusRouteV9.art.icons[value])routePicture(c,CampusRouteV9.art.icons[value],p.x,p.y,b.cell*.9,b.cell*.9);
      if(value==='+'){c.strokeStyle='#a47235';c.lineWidth=2;c.strokeRect(p.x-b.cell*.24,p.y-b.cell*.3,b.cell*.48,b.cell*.6);}
    }
    const accepted=CampusRouteV9.publicPlayer(w),p=point(accepted.x,accepted.y);c.save();c.translate(p.x,p.y);c.rotate({right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[w.dir]);
    routePicture(c,CampusRouteV9.art.frames[w.pew>.15?1:0],0,0,b.cell*.86,b.cell*.86);c.restore();
    for(const shot of w.shots){const at=point(shot.x+shot.dx*shot.t*16,shot.y+shot.dy*shot.t*16);c.beginPath();c.arc(at.x,at.y,b.cell*.16,0,2*Math.PI);c.strokeStyle='#fffdf5';c.lineWidth=2;c.stroke();}
    // Preserve the approved engine's genuine success particles in this view.
    for(const part of game.parts??[]){
      const at=point((part.x-w.ox)/67-.5,(part.y-w.oy)/67-.5);
      c.globalAlpha=Math.max(0,Math.min(1,part.life/(part.max*.5)));c.fillStyle=part.color;
      c.beginPath();c.arc(at.x,at.y,Math.max(1,part.size*b.cell/67),0,2*Math.PI);c.fill();
    }
    c.globalAlpha=1;c.restore();
    locate('game-player',{x:r.x+p.x-b.cell/2,y:r.y+p.y-b.cell/2,w:b.cell,h:b.cell});
    const target=CampusRouteV9.position(l,l.route[w.i]??'E');
    if(target){const q=point(target.x,target.y);locate('game-target',{x:r.x+q.x-b.cell/2,y:r.y+q.y-b.cell/2,w:b.cell,h:b.cell});}
  };
}
mountCampusRoutePublicSurface(campusRouteOptions);
K.game(campusRouteOptions);
