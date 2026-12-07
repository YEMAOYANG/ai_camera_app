const levels = [
  {total:3, bottom:[1,null,null,2,null,null], pieces:[1,2], interval:1.35},
  {total:4, bottom:[3,null,null,2,null,null], pieces:[2,1], interval:1.20},
  {total:5, bottom:[3,null,null,4,null,null], pieces:[1,2], interval:1.05},
];
const config = {
  title:'落块配出指定总数',
  sub:'把下落点块落到能配成目标数的底块旁边。',
  art:{
    backdrop:'__IMG:workshop-game-backdrop__',
    sticker:'__IMG:pair-game-sticker__',
    icons:{
      1:'__IMG:count-token-1__',2:'__IMG:count-token-2__',
      3:'__IMG:count-token-3__',4:'__IMG:count-token-4__',
    },
  },
  levels:levels.map(level=>({...level,hints:['看这关要合到几。','先数落块，再数想配的底块。']})),
  voiceLead:true,
  cues:levels.map(()=>({goal:'pair-goal',hint:'pair-hint',hint2:'pair-help',praise:'pair-praise'})),
};
function landedPair(data) {
  const {w,level,progress} = data;
  if (!w?.i || w.i !== progress) return null;
  const first = level.pieces[w.i-1];
  return {first,second:level.total-first,total:level.total};
}
function tileReading(data) {
  const {w,level}=data;
  if(!w?.board || !level) return null;
  return {bottom:w.board.at(-1), column:w.x, total:level.total,
    active:w.delay<=0 && w.i<level.pieces.length ? level.pieces[w.i] : null,
    pair:landedPair(data)};
}
if(typeof module!=='undefined') module.exports={config,landedPair,tileReading};
if(typeof K!=='undefined') {
  K.ready({title:config.title,sub:config.sub});
  const activity=K.gameTemplates.fallingTiles(config);
  const game=K.game(activity);
  game.follow('#game-goal',()=>({x:906,y:165,w:168,h:140}));
  const reading=document.querySelector('.addition-readout');
  const [top,bottom]=reading.children;
  let last='';
  function dots(number) {
    let result='';
    for(let i=0;i<(number??0);i++) result+='<i class="read-dot"></i>';
    return result;
  }
  activity.drawTop=(state)=>{
    const row=tileReading(state.data??{});
    const card=document.getElementById('gcard');
    reading.hidden=!row || !['play','between'].includes(state.state)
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
    const snapshot=JSON.stringify(row);
    if(snapshot===last) return;
    last=snapshot;
    const {pair,total,active,column}=row;
    top.innerHTML=(active===null?'':'<span>落块</span><span class="read-dots">'+dots(active)+'</span>')
      +(pair?'<b>'+pair.first+' + '+pair.second+' = '+pair.total+'</b>':'')
      +'<b>目标 '+total+'</b>';
    bottom.innerHTML=row.bottom.map((value,i)=>'<span class="read-tile'+(column===i?' current':'')
      +'" aria-label="'+(value===null?'空格':value+'点')+'">'+dots(value)+'</span>').join('');
  };
}
