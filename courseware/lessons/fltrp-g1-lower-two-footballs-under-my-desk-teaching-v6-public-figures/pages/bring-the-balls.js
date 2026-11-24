const signs = {
  "foot-1": "__IMG:load-football-1__",
  "foot-2": "__IMG:load-football-2__",
  "foot-3": "__IMG:load-football-3__",
  "basket-1": "__IMG:load-basketball-1__",
  "basket-2": "__IMG:load-basketball-2__",
  "basket-3": "__IMG:load-basketball-3__",
  "ping-2": "__IMG:load-ping-pong-2__",
  "ping-3": "__IMG:load-ping-pong-3__",
  "ping-4": "__IMG:load-ping-pong-4__",
  "desk-top": "__IMG:at-top__",
  "under-desk": "__IMG:at-bottom__",
  "box-in": "__IMG:inside-box__",
  "under-chair": "__IMG:below-chair__",
};
const help = ["先停在原地，再听这一步。", "找发亮的图标，然后按包裹键。"];
const levels = [
  {
    pickup: [["basket-1", 2], ["foot-2", 4], ["basket-2", 6]],
    drop: [["under-desk", 4], ["desk-top", 7]],
    orders: [["basket-2", "under-desk"]],
    lanes: [{row: 2, speed: 0.72, spacing: 5.7, phase: 1.3}],
    step: 0.35, hints: help,
  },
  {
    pickup: [["ping-3", 1], ["foot-2", 3], ["foot-3", 5], ["ping-2", 7]],
    drop: [["under-chair", 2], ["desk-top", 4], ["box-in", 6]],
    orders: [["ping-3", "box-in"], ["foot-3", "under-chair"]],
    lanes: [{row: 1, speed: 0.88, spacing: 5.1, phase: 1.6}, {row: 3, speed: -1.14, spacing: 4.9, phase: 2.2}],
    step: 0.3, hints: help,
  },
  {
    pickup: [["basket-3", 2], ["foot-1", 4], ["ping-4", 6], ["foot-2", 8]],
    drop: [["desk-top", 0], ["under-desk", 4], ["under-chair", 6], ["box-in", 8]],
    orders: [["basket-3", "desk-top"], ["foot-1", "under-desk"], ["ping-4", "box-in"]],
    lanes: [{row: 1, speed: 1.2, spacing: 4.9, phase: 2.2}, {row: 2, speed: -1.35, spacing: 4.6, phase: 0.4}, {row: 3, speed: 1.47, spacing: 4.9, phase: 1.5}],
    step: 0.26, hints: help,
  },
];
const orderCues = [
  {goal: "take-two-baskets", steps: ["take-two-baskets", "place-desk-under"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
  {goal: "take-three-pings", steps: ["take-three-pings", "place-box-in", "take-three-foots", "place-chair-under"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
  {goal: "take-three-baskets", steps: ["take-three-baskets", "place-desk-top", "take-a-foot", "place-one-desk-under", "take-four-pings", "place-box-in"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
];

K.ready({title: "听口令，开车送球", sub: "开到取球或放球的图标上，再按包裹键。"});
const deliveryOptions = K.gameTemplates.listenDelivery({
  voiceLead: true,
  stepVoiceLead: true,
  levels,
  cues: orderCues,
  art: {
    backdrop: "__IMG:equipment-corner__",
    frames: ["__IMG:cart__", "__IMG:cart__", "__IMG:boat__"],
    sticker: "__IMG:star__",
    icons: signs,
  },
  doneText: "每一单都送到了口令指定的位置。",
});

const pictures = {};
for (const [key, url] of Object.entries(signs)) {
  const image = new Image();
  image.src = url;
  pictures[key] = image;
}

function drawSign(context, key, x, y, width, height) {
  context.fillStyle = "#fff1d0";
  K.draw.rr(context, x, y, width, height, 13);
  context.fill();
  const picture = pictures[key];
  if (!picture.naturalWidth) return;
  const scale = Math.min((width - 10) / picture.naturalWidth, (height - 10) / picture.naturalHeight);
  const w = picture.naturalWidth * scale;
  const h = picture.naturalHeight * scale;
  context.drawImage(picture, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

// The side panels let a child inspect the same pickup and destination pictures at small sizes.
const drawBoard = deliveryOptions.draw;
deliveryOptions.draw = (game, context) => {
  drawBoard(game, context);
  const level = game.data.level;
  if (!level) return;
};
deliveryOptions.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$(".teach-hl")) anchor.classList.remove("teach-hl");
  }
};
const delivery = K.game(deliveryOptions);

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

mountFootballFigures(delivery,signs,frame=>{
  const world=frame.data.w, pickup=world.carried===null;
  return [...(pickup?world.goods:world.recipients)].map(([token,col])=>({token,
    x:253+(col+.5)*86,y:149+((pickup?4:0)+.5)*86}));
},frame=>[...(frame.data.w?.delivered?.values() ?? [])].at(-1) ?? null);
const loadView = K.$('#ball-load-view');
const carriedImage = loadView.ownerDocument.createElement('img');
carriedImage.alt = '车上实际拿到的球'; loadView.append(carriedImage);
loadView.classList.add('football-load');
delivery.follow(loadView,frame=>{
  const board=frame.canvas.getBoundingClientRect(), scale=board.width/1280;
  const compact=board.width<600 && innerWidth<900;
  const token=frame.data.w?.carried ?? null;
  const src=token===null?null:signs[token];
  const active=compact && frame.state!=='ready' && !!frame.data.w && !loadView.ownerDocument.querySelector('#gcard:not(.gone)');
  carriedImage.hidden=!active || !src;
  if(src && carriedImage.getAttribute('src')!==src)carriedImage.src=src;
  carriedImage.dataset.token=token ?? '';
  loadView.classList.toggle('football-load-compact',active);
  const left=board.left+1040*scale;
  const rightButtons=[...loadView.ownerDocument.querySelectorAll('[data-mira-student-activity-rails] button')]
    .map(node=>node.getBoundingClientRect()).filter(rect=>rect.width>0 && rect.left>=board.right);
  const right=Math.min(innerWidth-2,...rightButtons.map(rect=>rect.left))-2;
  return compact ? {x:left,y:board.top+155*scale,w:Math.max(0,Math.min(54,right-left)),h:50}
    : {x:board.left+1082*scale,y:board.top+219*scale,w:116*scale,h:116*scale};
});
loadView.ownerDocument.body.append(loadView);
