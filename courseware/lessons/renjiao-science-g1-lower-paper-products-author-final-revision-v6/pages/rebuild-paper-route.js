const layouts = [
  {map:['#########','#....E..#','#.......#','#...A...#','#SB.....#','#########'],
    route:['A','B'],step:.29},
  {map:['##########','#....D..E#','#..##.##.#','#..C.+...#','#.#...#..#','#S...B...#','##########'],
    route:['B','C','D'],step:.24},
  {map:['###########','#.....D..E#','#..##.##..#','#..B..C...#','#.#..+..#.#','#S...A....#','###########'],
    route:['A','B','C','D'],step:.19},
];
const cues = {A:'route-scrap',B:'route-pulp',C:'route-mesh',D:'route-dry'};
const hints = ['先看看已经到了哪一步，再听听下一步。','湿纸浆要先抄到网上，再等纸干。'];
const title = '旧纸走过纸工坊';
K.ready({title,sub:'看小图，按做纸的顺序到站。'});
const paperRoute = K.gameTemplates.bubbleMaze({
  title,doneText:'从废纸碎片到晒干的新纸，工序走齐了。',voiceLead:true,stepVoiceLead:true,
  art:{
    backdrop:'__IMG:paper-workshop-maze__',sticker:'__IMG:paper-made-badge__',
    frames:['__IMG:paper-scout-idle__','__IMG:paper-scout-bubble__'],
    icons:{A:'__IMG:paper-scraps__',B:'__IMG:paper-pulp__',C:'__IMG:paper-on-mesh__',D:'__IMG:paper-dry__'},
  },
  levels:layouts.map(l=>({...l,hints})),
  cues:layouts.map(l=>({
    goal:cues[l.route[0]],steps:[...l.route.map(step=>cues[step]),'route-exit'],
    hint:'route-hint',hint2:'route-help',praise:'route-praise',
  })),
});
function paperRoutePresentation(g,cueLocked=false,focus='target') {
  const d=g?.data,route=d?.level?.route??[],count=d?.w?.i??0;
  const goal=route[count]??null;
  const earned=count>0?route[Math.min(count,route.length)-1]??null:null;
  const held=Boolean(g?.auto&&(g.paused||g.state==='between'));
  return {goal,earned,hero:(held&&focus==='target')||Boolean(earned&&(held||cueLocked))};
}
function paperRoutePaint(c,image,rect) {
  if(!image?.complete||!image.naturalWidth)return;
  const scale=Math.min(rect.w/image.naturalWidth,rect.h/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  c.fillStyle='#FFF8E8';c.fillRect(rect.x,rect.y,rect.w,rect.h);
  c.drawImage(image,rect.x+(rect.w-w)/2,rect.y+(rect.h-h)/2,w,h);
}
let paperRouteFocus='target',paperRouteImages;
const routeSetup=paperRoute.setup,routeDrawTop=paperRoute.drawTop,routeState=paperRoute.onState;
paperRoute.setup=g=>{
  routeSetup?.(g);
  paperRouteImages=new Map(Object.entries({A:'__IMG:paper-scraps-detail__',B:'__IMG:paper-pulp-detail__',
    C:'__IMG:paper-on-mesh-detail__',D:'__IMG:paper-dry-detail__'}).map(([key,url])=>{
      const image=new Image();image.src=url;return [key,image];}));
  const highlight=K.highlight;
  K.highlight=selector=>{paperRouteFocus=selector==='#paper-next-preview'?'target':'arena';highlight(selector);};
};
paperRoute.onState=(g,state)=>{
  routeState?.(g,state);
  if(state.demo===true)paperRouteFocus='target';
  if(state.pause===false||state.demo===false)paperRouteFocus='arena';
};
paperRoute.drawTop=(g,c)=>{
  routeDrawTop?.(g,c);
  const buttons=Array.from(document.querySelectorAll('.arc-pad button'));
  const view=paperRoutePresentation(g,buttons.length>0&&buttons.every(b=>b.disabled),paperRouteFocus);
  const image=key=>paperRouteImages?.get(key);
  if(view.hero){
    paperRoutePaint(c,image(view.goal),{x:310,y:10,w:660,h:300});
    paperRoutePaint(c,image(view.earned),{x:310,y:360,w:660,h:340});
  }else{
    // These two panels stay outside even the widest authored maze map.
    paperRoutePaint(c,image(view.goal),{x:8,y:210,w:250,h:300});
    paperRoutePaint(c,image(view.earned),{x:1022,y:210,w:250,h:300});
  }
};
const maze = K.game(paperRoute);
maze.follow('#paper-next-preview', g => !g?{x:605,y:18,w:70,h:58}:
  paperRoutePresentation(g,false,paperRouteFocus).hero?{x:310,y:10,w:660,h:300}:
    {x:8,y:210,w:250,h:300});
