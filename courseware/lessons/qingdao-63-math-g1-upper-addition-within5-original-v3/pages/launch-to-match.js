const comparisons = [
  {fixed:3, start:[2,1], cards:[2,1,3], xs:[412,640,867], speed:437},
  {fixed:4, start:[1,2], cards:[3,1,2], xs:[412,640,867], speed:452},
  {fixed:5, start:[1,2,3], cards:[3,4,2,1], xs:[350,546,737,932], speed:468},
];
const levels=comparisons.map(({fixed,start,cards,xs,speed})=>({
  targets:cards.map((value,i)=>({value,x:xs[i]})),
  queue:start,total:fixed,speed,drift:0,targetWidth:166,targetHeight:124,
  hints:['比较两排，先找上面空几个。','数靶上的点，够补齐而且不多放才对。'],
}));
const config={
  title:'补到两边一样多',sub:'逐个比两排，发射到能把上排补齐的数量。',
  art:{
    backdrop:'__IMG:workshop-game-backdrop__',
    sticker:'__IMG:pair-game-sticker__',
    icons:{
      1:'__IMG:count-token-1__',2:'__IMG:count-token-2__',
      3:'__IMG:count-token-3__',4:'__IMG:count-token-4__',
    },
  },
  levels,voiceLead:true,stepVoiceLead:true,
  cues:levels.map(level=>({goal:'fill-goal',steps:level.queue.map(()=>'fill-goal'),hint:'fill-hint',hint2:'fill-help',praise:'fill-praise'})),
};
function comparisonState(data) {
  const {w,level,progress} = data;
  if (!w || !level) return null;
  const hit=w.i>0 && w.i===progress && w.locked?.used && w.delay>0;
  if (hit) {
    return {fixed:level.total,start:level.queue[w.i-1],added:w.locked.value};
  }
  if (w.i<level.queue.length) return {fixed:level.total,start:level.queue[w.i],added:0};
  if (w.i>0 && w.i===progress && w.locked?.used)
    return {fixed:level.total,start:level.queue[w.i-1],added:w.locked.value};
  return null;
}
function marbleReading(data) {
  const fig=comparisonState(data);
  if(!fig) return null;
  return {...fig,targets:data.w.targets.map(target=>({value:target.value,used:target.used}))};
}
if(typeof module!=='undefined') module.exports={config,comparisonState,marbleReading};
if(typeof K!=='undefined'){
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.magnetMarbles(config);
  const game=K.game(activity);
  const reading=document.querySelector('.addition-readout');
  const [top,bottom]=reading.children;
  let last='';
  function pairing(fig) {
    const cells=[];
    for(let column=0;column<fig.fixed;column++) {
      const point=column<fig.start?'initial-dot':column<fig.start+fig.added?'added-dot':'open-dot';
      cells.push('<span class="pair-column"><i class="'+point+'"></i><i class="reference-dot"></i></span>');
    }
    return cells.join('');
  }
  activity.drawTop=(state)=>{
    const view=marbleReading(state.data??{});
    const card=document.getElementById('gcard');
    reading.hidden=!view || !['play','between'].includes(state.state)
      || !!(card && !card.classList.contains('gone') && getComputedStyle(card).display!=='none');
    if(reading.hidden) return;
    const box=game.canvas.getBoundingClientRect();
    const width=Math.min(box.width,314);
    const centered=box.left+(box.width-width)/2;
    const side=box.left+box.width*.049;
    const sideWidth=Math.floor(box.width*.25);
    const sideTop=box.top+box.height*.32;
    const candidates=[
      [{x:centered,y:box.top-32,w:width},{x:centered,y:box.bottom+2,w:width}],
      [{x:side,y:sideTop,w:sideWidth},{x:side,y:sideTop+33,w:sideWidth}],
    ];
    const controls=[...document.querySelectorAll('.arc-controls button,[data-mira-student-activity-card-action]')]
      .filter(button=>getComputedStyle(button).visibility==='visible')
      .map(button=>button.getBoundingClientRect());
    const free=({x,y,w})=>w>=132 && x>=0 && x+w<=window.innerWidth && y>=0 && y+30<=window.innerHeight
      && controls.every(rect=>!rect.width || !rect.height || x+w<=rect.left || x>=rect.right
        || y+30<=rect.top || y>=rect.bottom);
    const rectangles=candidates.find(pair=>pair.every(free));
    if(!rectangles){reading.hidden=true;return;}
    for(const [item,rectangle] of [[top,rectangles[0]],[bottom,rectangles[1]]]){
      item.style.cssText='left:'+rectangle.x+'px;top:'+rectangle.y+'px;width:'+rectangle.w+'px';
    }
    const snapshot=JSON.stringify(view);
    if(snapshot===last) return;
    last=snapshot;
    top.innerHTML='<span class="pair-columns">'+pairing(view)+'</span>'
      +(view.added?'<b>'+view.start+' + '+view.added+' = '+view.fixed+'</b>':'<b>对一对</b>');
    bottom.innerHTML=view.targets.map(target=>{
      let dots='';
      for(let i=0;i<target.value;i++) dots+='<i class="read-dot"></i>';
      return '<span class="read-candidate'+(target.used?' used':'')+'" aria-label="'
        +(target.used?'已用':'')+target.value+'点">'+dots+'</span>';
    }).join('');
  };
}
