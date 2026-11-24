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
  return {levels,art,position,visited,board,point,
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
K.game(campusRouteOptions);
