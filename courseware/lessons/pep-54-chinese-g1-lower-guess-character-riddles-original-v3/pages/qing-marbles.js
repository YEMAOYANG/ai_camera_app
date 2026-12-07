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


function marble(world, level) {
    const used = world.targets.filter(target => target.used);
    if (!world.i || !world.locked?.used || used.length !== world.i) return null;
    const left = level.queue[world.i - 1];
    const right = world.locked.value;
    const result = level.forms[left]?.[right];
    return result ? {left, right, result} : null;
  }


const marbleLevels = [
  {speed: 422, drift: 0, queue:['讠','忄'],
    forms:{'讠':{'青-request':'请'},'忄':{'青-feeling':'情'}},
    values:['可','青-request','青-feeling','月'], xs:[320,640,815,960]},
  {speed: 460, drift: 7, queue:['日','氵'],
    forms:{'日':{'青-sun':'晴'},'氵':{'青-water':'清'}},
    values:['青-water','月','青-sun','可'], xs:[315,490,665,930]},
  {speed: 498, drift: 14, queue:['亻','氵','日'],
    forms:{'亻':{'木':'休'},'氵':{'可':'河'},'日':{'月':'明'}},
    values:['青','木','可','月'], xs:[315,500,700,945]},
].map(({speed,drift,queue,forms,values,xs}) => ({
  speed,drift,queue,forms,targetWidth:148,targetHeight:126,
  targets:values.map((value,i)=>({value,x:xs[i]})),
  // Shared matching rule receives actual moving target value and launch part.
  // Distinct context clues can carry the same right-hand character.
  matches:(left,right)=>Boolean(forms[left]?.[right]),
  hints:['听清这一次是什么事。','先看弹珠口，再调整瞄准方向。'],
}));
const marbleConfig = {
  title:'让偏旁碰到正确的部件', sub:'听具体情形，找到有对应图线索的右半。',
  art:{backdrop:'__IMG:marbles-backdrop__',sticker:'__IMG:stage-sticker__',icons:{
    '青-request':'__IMG:marble-request__','青-feeling':'__IMG:marble-feeling__',
    '青-sun':'__IMG:marble-sun__','青-water':'__IMG:marble-water__',
    '青':'__IMG:qing-diagram__','木':'__IMG:wood-diagram__',
    '可':'__IMG:ke-diagram__','月':'__IMG:moon-diagram__',
  }},
  levels:marbleLevels, voiceLead:true, stepVoiceLead:true,
  cues:marbleLevels.map((_,i)=>({goal:'goal-'+(i+1),hint:'hint',hint2:'help',praise:'praise',
    steps:[['request','feeling'],['sun','water'],['rest','river','bright']][i]})),
};
function marbleRail(world, level) {
  const result=marble(world,level);
  const gallery={
    '青-request':{image:'__IMG:context-request-photo__',alt:'同学伸手询问拿红书的伙伴'},
    '青-feeling':{image:'__IMG:context-feeling-photo__',alt:'同学扶着坐在椅上的伤心伙伴的肩膀'},
    '青-sun':{image:'__IMG:context-sun-photo__',alt:'云后露出太阳'},
    '青-water':{image:'__IMG:context-water-photo__',alt:'看得见水底的石子'},
  };
  const cards=world.targets.map(target=>{
    const base=target.value.split('-')[0];
    const context=gallery[target.value];
    const x=target.x+Math.sin(world.time*2.4+target.x*.019)*level.drift;
    return {...context,label:base,
      earned:target.used,point:{x,y:229},
      anchor:!target.used&&level.matches(level.queue[world.i],target.value)?'game-target':null};
  });
  const status=result ? result.left+'＋'+result.right.split('-')[0]+'→'+result.result :
    (level.queue[world.i]?'弹珠 '+level.queue[world.i]:'');
  return {cards,status};
}
if (typeof module !== 'undefined') module.exports = {marbleLevels, marbleConfig, marble, marbleRail, railLayout:RiddleRail.layout};
if (typeof K !== 'undefined') {
  K.ready({title:marbleConfig.title,sub:marbleConfig.sub});
  const marbleActivity=K.gameTemplates.magnetMarbles(marbleConfig);
  const game=K.game(marbleActivity);
  RiddleRail.install(game,marbleActivity,['game-target'],marbleRail);
}
