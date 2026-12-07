/* Teaching pictures follow the existing game state and never receive input. */
const RiddleRail = (() => {
  const conflict = (a,b) => a.x < b.x+b.w+2 && a.x+a.w+2 > b.x
    && a.y < b.y+b.h+2 && a.y+a.h+2 > b.y;
  function available(rect,width,height,buttons) {
    return rect.x>=0 && rect.y>=0 && rect.x+rect.w<=width
      && rect.y+rect.h<=height && !buttons.some(button=>conflict(rect,button));
  }
  function buttonBoxes(doc) {
    return [...doc.querySelectorAll('button')].flatMap(el=>{
      const style=doc.defaultView.getComputedStyle(el), b=el.getBoundingClientRect();
      if(!b.width||!b.height||el.closest('[hidden]')||style.visibility==='hidden'||style.pointerEvents==='none') return [];
      return [{x:b.x,y:b.y,w:b.width,h:b.height}];
    });
  }
  function layout(board,width,height,controls,big) {
    const cardWidth=70;
    const heights=big.map(image=>image?55:28);
    const total=heights.reduce((sum,value)=>sum+value,0)+3*(heights.length-1);
    const y=Math.max(2,Math.round((height-total)/2));
    const starts=[Math.round(board.x-56),Math.round(board.x+7),Math.round(width*.16)];
    const safe=box=>available(box,width,height,controls);
    const boardRight=Math.floor(board.x+board.width);
    for(const x of starts) {
      if(!safe({x,y,w:cardWidth,h:total})) continue;
      const statusX=Math.max(x+cardWidth+4,Math.round(board.x+(board.width-245)/2));
      const statusW=Math.min(245,boardRight-statusX);
      if(statusW<146)continue;
      const tops=[board.y+board.height+1,board.y-34,board.y+board.height-35];
      const result=tops.map(top=>({x:statusX,y:Math.round(top),w:statusW,h:32})).find(safe);
      if(!result)continue;
      let at=y;
      const cards=heights.map(h=>{const box={x,y:at,w:cardWidth,h};at+=h+3;return box;});
      return {cards,result};
    }

    // A narrower student pane can put the two smaller part cards side by
    // side above the two full-size context photos and use the whole bottom lane.
    const x=starts[0], slotTop=3, photoTop=34;
    let photoRow=0,partColumn=0;
    const hasPhotos=big.some(Boolean);
    const cards=big.map(image=>{
      if(image)return {x,y:photoTop+58*(photoRow++),w:cardWidth,h:55};
      const part=partColumn++;
      return {x:x+48*(part%2),y:slotTop+(hasPhotos?0:34*Math.floor(part/2)),w:44,h:28};
    });
    const result={x,y:height-34,w:Math.min(245,boardRight-x),h:32};
    if(result.w<146||!safe(result)||cards.some(box=>!safe(box)||conflict(box,result))
        ||cards.some((box,i)=>cards.slice(i+1).some(other=>conflict(box,other))))return null;
    return {cards,result};
  }
  function place(node,box) {
    Object.assign(node.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
  }
  function prepare(doc,id,zIndex) {
    const el=doc.createElement('div'); el.id=id;
    Object.assign(el.style,{position:'fixed',pointerEvents:'none',boxSizing:'border-box',zIndex});
    doc.body.append(el); return el;
  }
  function targetAnchors(doc, game, desired, current) {
    for(const id of desired) {
      const el=doc.getElementById(id);
      if(!el)throw new Error('missing authored rail target '+id);
      game.follow(el,()=>current()?.[id]);
      doc.body.append(el);
      Object.assign(el.style,{position:'fixed',pointerEvents:'none',zIndex:'6'});
    }
  }
  function install(game, activity, ids, describe) {
    const doc=game.canvas?.ownerDocument;
    if(!doc)return;
    const root=prepare(doc,'riddle-visual-rail', '4');
    root.style.inset='0';
    root.dataset.semanticDiagram='current-hanzi-state';
    const wire=doc.createElement('canvas');
    wire.setAttribute('aria-hidden','true');
    Object.assign(wire.style,{position:'fixed',inset:'0',pointerEvents:'none'});
    root.append(wire);
    const cards=[];
    const status=prepare(doc,'riddle-result-rail','4');
    root.append(status); status.dataset.semanticDiagram='current-placed-parts';
    Object.assign(status.style,{background:'#fff6e4',border:'2px solid #42684f',borderRadius:'5px',
      color:'#1e452f',textAlign:'center',font:'bold 24px / 28px PingFang SC, sans-serif'});
    let anchors=null;
    targetAnchors(doc,game,ids,()=>anchors);
    function getCard(index) {
      if(cards[index])return cards[index];
      const box=prepare(doc,'riddle-semantic-card-'+index,'4');
      Object.assign(box.style,{overflow:'hidden',background:'#fff6e4',border:'2px solid #48684d',borderRadius:'5px'});
      const art=doc.createElement('img');
      art.id='riddle-context-photo-'+index;
      Object.assign(art.style,{position:'absolute',top:0,left:0,width:'100%',height:'100%',objectFit:'cover'});
      const glyph=doc.createElement('span');
      Object.assign(glyph.style,{position:'absolute',bottom:0,right:0,background:'#fff6e4',color:'#203f32',
        padding:'0 2px',font:'bold 18px / 19px PingFang SC, sans-serif'});
      glyph.setAttribute('aria-hidden','true');
      box.append(art,glyph); root.append(box);
      cards[index]={box,art,glyph};
      return cards[index];
    }

    const priorTop=activity.drawTop;
    activity.drawTop=function(current,ctx) {
      priorTop?.call(this,current,ctx);
      const win=doc.defaultView, layer=doc.getElementById('gcard');
      const visible=current.data?.w && ['play','between'].includes(current.state)
        && (!layer || layer.classList.contains('gone') || win.getComputedStyle(layer).display==='none');
      root.hidden=!visible;
      if(!visible){anchors=null;return;}
      const data=describe(current.data.w,current.data.level);
      const b=game.canvas.getBoundingClientRect();
      const box=layout(b,win.innerWidth,win.innerHeight,buttonBoxes(doc),data.cards.map(card=>Boolean(card.image)));
      if(!box) {
        root.hidden=true; anchors=null;
        return;
      }
      if(wire.width!==win.innerWidth)wire.width=win.innerWidth;
      if(wire.height!==win.innerHeight)wire.height=win.innerHeight;
      const paint=wire.getContext('2d');
      paint.clearRect(0,0,wire.width,wire.height);
      paint.strokeStyle='#3f623c'; paint.lineWidth=1.15;
      anchors={};
      for (const [index,item] of data.cards.entries()) {
        const card=getCard(index), rect=box.cards[index];
        card.box.hidden=false;
        card.box.style.borderColor=item.earned?'#226c45':'#48684d';
        if(item.image && card.art.getAttribute('src')!==item.image)card.art.src=item.image;
        card.art.hidden=!item.image;
        card.art.alt=item.alt??'';
        card.glyph.textContent=item.label??'';
        card.glyph.hidden=!item.label;
        if(item.anchor)anchors[item.anchor]=rect;
        place(card.box,rect);
        if(item.point) {
          paint.beginPath(); paint.moveTo(rect.x+rect.w,rect.y+rect.h/2);
          paint.lineTo(b.x+item.point.x*b.width/1280,b.y+item.point.y*b.height/720); paint.stroke();
        }
      }
      for(const card of cards.slice(data.cards.length))card.box.hidden=true;
      status.hidden=!data.status;
      status.textContent=data.status??'';
      place(status,box.result);
    };
  }
  return {layout,install};
})();


function depot(world, level) {
    const width = level.map[0].length;
    return level.items.map((item, index) => {
      const position = world.state.items[index];
      const dock = position < 0 && level.docks.find(cell =>
        width * cell.y + cell.x === -position - 1);
      return {part: item.token, placed: dock?.group === item.group};
    });
  }


const depotMaps = [
  ['########', '#......#', '#.S....#', '#......#', '#......#', '########'],
  ['########', '#......#', '#.S....#', '#...#..#', '#......#', '########'],
  ['#########', '#.......#', '#.S.....#', '#.......#', '#...#...#', '#.......#', '#########'],
];
const depotLevels = [
  {parts: ['禾', '火'], clues: ['rain-seedling', 'quenched-fire'], result: '秋',
    cards: [[3, 2], [3, 3]], slots: [[4, 2], [6, 3]]},
  {parts: ['亻', '木'], clues: ['rest-person', 'rest-tree'], result: '休',
    cards: [[3, 2], [3, 4]], slots: [[5, 2], [6, 4]]},
  {parts: ['日', '月'], clues: ['sun-diagram', 'moon-diagram'], result: '明',
    cards: [[3, 2], [3, 5]], slots: [[6, 2], [7, 5]]},
].map(({parts, clues, result, cards, slots}, index) => {
  const side = ['left', 'right'];
  return {map: depotMaps[index], result, step: 0.24 + 0.025 * index,
    items: cards.map(([x,y], i) => ({x,y,token:parts[i],group:side[i]})),
    docks: slots.map(([x,y], i) => ({x,y,sample:clues[i],group:side[i]})),
    hints: ['先看看这张卡和空格旁的图。', '从卡另一边推向合适的图。']};
});
const depotConfig = {
  title:'按线索送部件', sub:'看图找左右位置，从卡片另一侧推。',
  art: {backdrop:'__IMG:depot-backdrop__', sticker:'__IMG:stage-sticker__',
    frames:['__IMG:riddle-cart__'], icons:{
      'rain-seedling':'__IMG:rain-seedling__', 'quenched-fire':'__IMG:quenched-fire__',
      'rest-person':'__IMG:rest-person__', 'rest-tree':'__IMG:rest-tree__',
      'sun-diagram':'__IMG:sun-diagram__', 'moon-diagram':'__IMG:moon-diagram__',
    }},
  levels:depotLevels, voiceLead:true,
  cues:depotLevels.map((_, i) => ({goal:'goal-'+(i+1),hint:'hint',hint2:'help',praise:'praise'})),
};
function depotRail(world, level) {
  const rows=depot(world,level);
  const width=level.map[0].length;
  const point=(x,y)=>({x:world.ox+(x+.5)*world.s,y:world.oy+(y+.5)*world.s});
  const docks=level.docks.map((dock,index)=>({
    image:depotConfig.art.icons[dock.sample], earned:rows[index].placed,
    alt:({'rain-seedling':'雨落在细长的禾苗上','quenched-fire':'水倒在火上','rest-person':'孩子靠在树旁','rest-tree':'一棵树','sun-diagram':'太阳的字形图','moon-diagram':'月亮的字形图'})[dock.sample],
    anchor:index===0?'depot-left-slot':null, point:point(dock.x,dock.y),
  }));
  const next=rows.findIndex(row=>!row.placed);
  const parts=rows.map((row,index)=>{
    const cell=world.state.items[index];
    const position=cell<0?-1-cell:cell;
    return {label:row.part,earned:row.placed,anchor:index===next?'game-target':null,
      point:point(position%width,Math.floor(position/width))};
  });
  const status=rows.every(row=>row.placed)?rows.map(row=>row.part).join('＋')+'→'+level.result:
    '左 '+(rows[0].placed?rows[0].part:'□')+'　右 '+(rows[1].placed?rows[1].part:'□');
  return {cards:[...docks,...parts],status};
}
if (typeof module !== 'undefined') module.exports = {depotLevels, depotConfig, depot, depotRail, railLayout:RiddleRail.layout};
if (typeof K !== 'undefined') {
  K.ready({title:depotConfig.title,sub:depotConfig.sub});
  const depotActivity=K.gameTemplates.sortingDepot(depotConfig);
  const game=K.game(depotActivity);
  RiddleRail.install(game,depotActivity,['depot-left-slot','game-target'],depotRail);
}
