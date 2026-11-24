const pictures = {
  "chair-under-b": "__IMG:bubble-one-basketball-under-chair__",
  "chair-on-b": "__IMG:bubble-one-basketball-on-chair__",
  "chair-under-f": "__IMG:bubble-one-football-under-chair__",
  "desk-under-f1": "__IMG:bubble-one-football-under-desk__",
  "desk-under-f2": "__IMG:bubble-two-footballs-under-desk__",
  "desk-on-f2": "__IMG:bubble-two-footballs-on-desk__",
  "desk-under-b2": "__IMG:bubble-two-basketballs-under-desk__",
  "desk-on-b2": "__IMG:bubble-two-basketballs-on-desk__",
  "desk-on-p3": "__IMG:bubble-three-ping-pong-on-desk__",
  "box-p3": "__IMG:bubble-three-ping-pong-in-box__",
  "box-p5": "__IMG:bubble-five-ping-pong-in-box__",
};

const retry = ["再听一遍，先找球。", "看清被照亮的那张图。"];
const levels = [
  {
    rounds: [
      {target: "chair-under-b", cards: ["chair-under-b", "chair-on-b"]},
      {target: "chair-on-b", cards: ["chair-under-b", "chair-on-b"]},
    ],
    drift: 5, pace: 0.52, tolerance: 62, hints: retry,
  },
  {
    rounds: [
      {target: "box-p3", cards: ["desk-on-p3", "box-p3", "box-p5"]},
      {target: "desk-under-b2", cards: ["desk-under-f2", "desk-on-b2", "desk-under-b2"]},
      {target: "chair-under-f", cards: ["chair-under-f", "chair-under-b", "desk-under-f1"]},
    ],
    drift: 14, pace: 0.74, tolerance: 58, hints: retry,
  },
  {
    rounds: [
      {target: "desk-on-p3", cards: ["box-p5", "box-p3", "desk-on-p3"]},
      {target: "desk-under-f1", cards: ["desk-under-f2", "desk-under-f1", "chair-under-f"]},
      {target: "box-p5", cards: ["box-p5", "desk-on-p3", "box-p3"]},
      {target: "desk-on-f2", cards: ["desk-on-b2", "desk-on-f2", "desk-under-f2"]},
    ],
    drift: 23, pace: 0.91, tolerance: 54, hints: retry,
  },
];
const bubbleCues = [
  {goal: "hear-below-chair", steps: ["hear-below-chair", "hear-on-chair"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
  {goal: "hear-three-in-box", steps: ["hear-three-in-box", "hear-two-below-desk", "hear-foot-below-chair"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
  {goal: "hear-three-on-desk", steps: ["hear-three-on-desk", "hear-one-below-desk", "hear-five-in-box", "hear-two-on-desk"], hint: "hear-again", hint2: "hear-compare", praise: "hear-win"},
];

K.ready({title: "听清楚，吹泡泡", sub: "听口令，开船到对应图片下，再吹泡泡。"});
const bubble = K.gameTemplates.wordBubbles({
  voiceLead: true,
  stepVoiceLead: true,
  levels,
  cues: bubbleCues,
  art: {
    backdrop: "__IMG:equipment-corner__",
    frames: ["__IMG:boat__", "__IMG:boat__"],
    sticker: "__IMG:star__",
    icons: pictures,
  },
  doneText: "泡泡都碰到了符合口令的图。",
});
bubble.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$(".teach-hl")) anchor.classList.remove("teach-hl");
  }
};
const bubbleGame = K.game(bubble);

// Read-only, unscaled views of every current choice and an actually earned picture.
// The approved template remains the only owner of movement, collisions and awards.
function mountFootballFigures(game, icons, currentChoices, earnedToken) {
  const doc = game.canvas.ownerDocument;
  const gallery = doc.createElement('div'); gallery.id = 'football-public-choices';
  gallery.className = 'football-figure'; gallery.hidden = true;
  const earned = doc.createElement('figure'); earned.id = 'football-earned-view';
  earned.className = 'football-figure football-earned'; earned.hidden = true;
  const earnedImage = doc.createElement('img'); earnedImage.alt = '实际完成后留下的图'; earned.append(earnedImage);
  const links = doc.createElementNS('http://www.w3.org/2000/svg','svg');
  links.id = 'football-public-links'; links.setAttribute('aria-hidden','true');
  const hud = doc.createElement('div'); hud.id = 'football-public-hud'; hud.hidden = true;
  const badges = ['.arc-route','.arc-score'].map(selector=>doc.querySelector(selector)).filter(Boolean)
    .map(node=>({node,parent:node.parentNode,next:node.nextSibling}));
  let signature = '';
  function restoreBadges() {
    badges.forEach(({node,parent,next})=>{if(node.parentNode!==parent)parent.insertBefore(node,next?.parentNode===parent?next:null);});
    hud.hidden = true;
  }
  function updateImage(image, token) {
    const src = token == null ? null : icons[token];
    image.hidden = !src;
    if(src && image.getAttribute('src') !== src)image.src = src;
    image.dataset.token = token ?? '';
  }
  game.follow(gallery, frame=>{
    const board = frame.canvas.getBoundingClientRect();
    const compact = board.width < 600 && innerWidth < 900;
    const world = frame.data.w;
    const cardOpen = !!doc.querySelector('#gcard:not(.gone)');
    const active = compact && world && frame.state !== 'ready';
    const choices = active ? currentChoices(frame) : [];
    gallery.hidden = !active || cardOpen || choices.length === 0;
    links.style.display = gallery.hidden ? 'none' : 'block';
    earned.hidden = !active || !earnedToken(frame);
    if(!active) { restoreBadges(); return null; }
    badges.forEach(({node})=>{if(node.parentNode!==hud)hud.append(node);});
    hud.hidden = false;
    Object.assign(hud.style,{left:board.left+'px',top:Math.min(innerHeight-25,board.bottom+5)+'px',width:board.width+'px'});
    const scale = board.width / 1280;
    const fieldTop = board.top + 132 * scale;
    const height = Math.min(64,Math.max(38,fieldTop-7));
    const box = {x:board.left+3,y:Math.max(3,fieldTop-height-4),w:board.width-6,h:height};
    const nextSignature = choices.map(item=>item.token).join('|');
    if(nextSignature!==signature) {
      gallery.replaceChildren(); links.replaceChildren(); signature=nextSignature;
      choices.forEach((item,index)=>{
        const figure=doc.createElement('figure'); figure.id='football-choice-'+index;
        const image=doc.createElement('img'); image.alt='当前可选图 '+(index+1); updateImage(image,item.token);
        figure.append(image); gallery.append(figure);
        links.append(doc.createElementNS('http://www.w3.org/2000/svg','line'));
      });
    }
    gallery.style.gridTemplateColumns='repeat('+Math.max(1,choices.length)+',minmax(0,1fr))';
    links.setAttribute('viewBox','0 0 '+innerWidth+' '+innerHeight);
    [...links.children].forEach((line,index)=>{
      const item=choices[index]; if(!item)return;
      const values={x1:box.x+box.w*(index+.5)/choices.length,y1:box.y+box.h,
        x2:board.left+item.x*scale,y2:board.top+item.y*scale};
      for(const [key,value] of Object.entries(values))line.setAttribute(key,String(value));
    });
    const leftButtons=[...doc.querySelectorAll('[data-mira-student-activity-rails] button')]
      .map(node=>node.getBoundingClientRect()).filter(rect=>rect.width>0 && rect.right<=board.left);
    const left=Math.max(2,...leftButtons.map(rect=>rect.right))+4;
    const width=Math.max(0,Math.min(60,board.left-left-4));
    earned.hidden=earned.hidden || width<40;
    Object.assign(earned.style,{left:left+'px',top:Math.max(3,innerHeight-61)+'px',width:width+'px',height:'54px'});
    updateImage(earnedImage,earnedToken(frame));
    return box;
  });
  // g.follow installs under #cv; these physical-pixel views must live outside its scale.
  doc.body.append(gallery,links,earned,hud);
}

mountFootballFigures(bubbleGame,pictures,frame=>{
  const world=frame.data.w, level=frame.data.level, round=level.rounds[world.round];
  if(!round)return [];
  const gap=round.cards.length===2?310:238;
  return round.cards.map((token,index)=>({token,
    x:640+(index-(round.cards.length-1)/2)*gap+Math.sin(world.t*level.pace+index*1.48+world.round*.9)*level.drift,y:250}));
},frame=>frame.data.w?.caught?.token ?? null);
