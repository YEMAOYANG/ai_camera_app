const reviewPictures={"A": "__IMG:one-cat__", "B": "__IMG:two-cats__", "C": "__IMG:one-doctor__", "D": "__IMG:two-doctors__", "F": "__IMG:one-hand__", "G": "__IMG:two-hands__", "H": "__IMG:one-book__", "I": "__IMG:two-books__"};
const reviewLevels=[{"map": ["#########", "#S.A.B.E#", "#.......#", "#########"], "route": ["A", "B"], "step": 0.3, "listenOnly": true, "hints": ["重听当前口令。", "看亮图，沿通道慢慢开。"]}, {"map": ["#########", "#S.C...E#", "#..#.#..#", "#..D....#", "#########"], "route": ["C", "D"], "step": 0.27, "listenOnly": true, "hints": ["听清一个还是一组。", "目标亮了，绕开深色墙。"]}, {"map": ["###########", "#S.F.+.H.E#", "#..#...#..#", "#G...I....#", "###########"], "route": ["G", "F", "I", "H"], "step": 0.24, "listenOnly": true, "patrols": [{"y": 3, "from": 6, "to": 9, "speed": 0.65}], "hints": ["先听完整口令，再出发。", "放慢，必要时用泡泡打通浅色墙。"]}];
const reviewCues=[{"goal": "route-one-cat", "steps": ["route-one-cat", "route-two-cats", "route-exit"], "hint": "route-hint", "hint2": "route-help", "praise": "route-praise"}, {"goal": "route-one-doctor", "steps": ["route-one-doctor", "route-two-doctors", "route-exit"], "hint": "route-hint", "hint2": "route-help", "praise": "route-praise"}, {"goal": "route-two-hands", "steps": ["route-two-hands", "route-one-hand", "route-two-books", "route-one-book", "route-exit"], "hint": "route-hint", "hint2": "route-help", "praise": "route-praise"}];

K.ready({title:'沿着口令开车找图',sub:'听完整句子，沿路拜访图片，最后到小旗。'});
const reviewOptions=K.gameTemplates.bubbleMaze({
 voiceLead:true,stepVoiceLead:true,levels:reviewLevels,cues:reviewCues,
 art:{backdrop:'__IMG:park-story__',frames:['__IMG:bubble-cart__','__IMG:bubble-cart-pop__'],icons:reviewPictures,sticker:'__IMG:park-sticker__'},
 doneText:'本关图片按口令找齐，小车到达出口。'
});
reviewOptions.onState=(_game,state)=>{if(state.pause===false)for(const node of K.$$('.teach-hl'))node.classList.remove('teach-hl');};
const reviewGame=K.game(reviewOptions);

function installReviewFigures(game, icons, listChoices, earnedToken) {
  const doc=game.canvas.ownerDocument;
  const gallery=doc.getElementById('review-picture-pair');
  const earned=doc.getElementById('review-earned');
  const earnedImage=doc.getElementById('review-earned-image');
  const links=doc.getElementById('review-picture-links');
  const figures=new Map(), lines=new Map();
  for(const [token,src] of Object.entries(icons)) {
    const figure=doc.createElement('figure'),img=doc.createElement('img');
    img.src=src;img.alt='可选图 '+token;figure.append(img);
    figure.dataset.token=token;figure.hidden=true;gallery.append(figure);figures.set(token,figure);
    const line=doc.createElementNS('http://www.w3.org/2000/svg','line');
    links.append(line);lines.set(token,line);
  }
  game.follow(gallery,frame=>{
    const world=frame.data.w,board=frame.canvas.getBoundingClientRect();
    const visible=world && frame.state!=='ready' && !doc.querySelector('#gcard:not(.gone)');
    const choices=visible?listChoices(frame):[];
    gallery.hidden=!choices.length;links.style.display=gallery.hidden?'none':'block';earned.hidden=true;
    for(const [token,fig] of figures)fig.hidden=!choices.some(row=>row.token===token);
    for(const [token,line] of lines)line.style.display=choices.some(row=>row.token===token)?'':'none';
    if(!choices.length)return null;
    const scale=board.width/1280;
    const fieldTop=board.top+112*scale;
    const height=Math.min(72,Math.max(38,fieldTop-7));
    const box={x:board.left+2,y:Math.max(3,fieldTop-height-4),w:board.width-4,h:height};
    gallery.style.gridTemplateColumns='repeat('+choices.length+',minmax(0,1fr))';
    gallery.style.left=box.x+'px';gallery.style.top=box.y+'px';gallery.style.width=box.w+'px';gallery.style.height=box.h+'px';
    links.setAttribute('viewBox','0 0 '+innerWidth+' '+innerHeight);
    choices.forEach((row,index)=>{
      const line=lines.get(row.token);
      for(const [name,value] of Object.entries({x1:box.x+box.w*(index+.5)/choices.length,y1:box.y+box.h,x2:board.left+row.x*scale,y2:board.top+row.y*scale}))line.setAttribute(name,String(value));
    });
    const token=earnedToken(frame),index=choices.findIndex(row=>row.token===token);
    if(index>=0 && icons[token]) {
      const width=(box.w-4*(choices.length-1))/choices.length;
      Object.assign(earned.style,{left:(box.x+index*(width+4))+'px',top:box.y+'px',width:width+'px',height:box.h+'px'});
      if(earnedImage.getAttribute('src')!==icons[token])earnedImage.src=icons[token];
      earned.dataset.token=token;earned.hidden=false;
    }
    return box;
  });
  doc.body.append(gallery,links,earned);
}

if(typeof document!=='undefined')installReviewFigures(reviewGame,reviewPictures,frame=>{
 const l=frame.data.level,w=frame.data.w,s=67;
 return l.route.map(token=>{
  const y=l.map.findIndex(row=>row.includes(token)),x=l.map[y].indexOf(token);
  return {token,x:w.ox+(x+.5)*s,y:w.oy+(y+.5)*s};
 });
},frame=>{const w=frame.data.w;return w.i>0?frame.data.level.route[Math.min(w.i-1,frame.data.level.route.length-1)]:null;});
