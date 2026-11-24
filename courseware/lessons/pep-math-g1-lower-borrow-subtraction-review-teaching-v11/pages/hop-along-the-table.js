K.ready({title:'按减法表的规律跳',sub:'看方向和起点，只踩下一张符合规律的算式。'});
const opening=K.$('#ready .pic');
opening.style.objectFit='contain';
opening.addEventListener('error',()=>{opening.src='__IMG:table-all-45__';},{once:true});

const icons={
  '12-8':'__IMG:hop-12-8__','13-8':'__IMG:hop-13-8__','14-8':'__IMG:hop-14-8__','15-8':'__IMG:hop-15-8__',
  '13-7':'__IMG:hop-13-7__','14-9':'__IMG:hop-14-9__','15-9':'__IMG:hop-15-9__','15-7':'__IMG:hop-15-7__',
  '15-6':'__IMG:hop-15-6__','16-7':'__IMG:hop-16-7__','11-2':'__IMG:hop-11-2__','12-3':'__IMG:hop-12-3__',
  '13-4':'__IMG:hop-13-4__','14-5':'__IMG:hop-14-5__','12-4':'__IMG:hop-12-4__','14-7':'__IMG:hop-14-7__',
};
const symbols={column:'__IMG:rule-column__',row:'__IMG:rule-row__','same-difference':'__IMG:rule-same-difference__'};
const outcomes={
  '13-8':'__IMG:hop-proof-13-8__','14-8':'__IMG:hop-proof-14-8__','15-8':'__IMG:hop-proof-15-8__',
  '15-7':'__IMG:hop-proof-15-7__','15-6':'__IMG:hop-proof-15-6__','12-3':'__IMG:hop-proof-12-3__',
  '13-4':'__IMG:hop-proof-13-4__','14-5':'__IMG:hop-proof-14-5__',
};
function pictures(sources){
  return Object.fromEntries(Object.entries(sources).map(([key,src])=>{
    const image=new Image();image.src=src;return [key,image];
  }));
}
const directions=pictures(symbols),done=pictures(outcomes);
const hints=['先看箭头。想想两个数里，哪些会变，怎么变？','跟着箭头走一格，再把前一个数和后一个数分别对一对。'];
const cue={hint:'hop-hint',hint2:'hop-help',praise:'hop-praise'};
function level(mode,startLabel,route,decoys,speed){
  return {mode,startLabel,route,speed,prompt:null,hints,
    platforms:[[71,490,129,'start'],[185,370,85,decoys[0]],[257,474,111,route[0]],
      [448,462,111,route[1]],[544,358,86,decoys[1]],[643,485,111,route[2]]],
  };
}
const options=K.gameTemplates.platformHop({
  art:{backdrop:'__IMG:garden-hops__',frames:['__IMG:explorer-stand__','__IMG:explorer-walk__','__IMG:explorer-jump__'],
    sticker:'__IMG:exhibit-rosette__',icons},voiceLead:true,
  cues:[{...cue,goal:'hop-column'},{...cue,goal:'hop-row'},{...cue,goal:'hop-diagonal'}],
  levels:[
    level('column','12-8',['13-8','14-8','15-8'],['13-7','14-9'],280),
    level('row','15-9',['15-8','15-7','15-6'],['14-8','16-7'],288),
    level('same-difference','11-2',['12-3','13-4','14-5'],['12-4','14-7'],296),
  ],doneText:'横、纵、斜三条算式路都走通了！',
});
function panel(context,image,x,y,width,height){
  if(!image?.complete||!image.naturalWidth)return;
  context.fillStyle='#2c5140';
  K.draw.rr(context,x,y,width,height,14);context.fill();
  const scale=Math.min((width-12)/image.naturalWidth,(height-12)/image.naturalHeight);
  const w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}

function compactAnchor(id) {
  const marker = document.getElementById(id);
  const parent = marker.parentElement;
  const style = marker.getAttribute('style');
  return card => {
    if (card && !card.hidden) {
      const box = card.getBoundingClientRect();
      if (marker.parentElement !== document.body) document.body.append(marker);
      marker.classList.add('borrow-math-anchor');
      Object.assign(marker.style, {left: box.left + 'px', top: box.top + 'px',
        width: box.width + 'px', height: box.height + 'px'});
    } else if (marker.parentElement !== parent) {
      parent.append(marker);
      marker.classList.remove('borrow-math-anchor');
      marker.setAttribute('style', style);
    }
  };
}
function compactProofImage() {
  const image = document.createElement('img');
  image.className = 'borrow-math-card';
  image.setAttribute('data-semantic-diagram', 'bookmark-count');
  image.hidden = true;
  document.body.append(image);
  return image;
}
function compactUtilityEdge(board) {
  const buttons = [...document.querySelectorAll('.arc-music, .arc-voice')];
  const visible = buttons.map(button => button.getBoundingClientRect())
    .filter(box => box.width > 0 && box.height > 0 && box.right < board.left);
  return visible.length ? Math.max(...visible.map(box => box.right)) + 4 : 62;
}
function showingGame() {
  return ['#ready', '#finish', '#gcard'].every(id => {
    const card = document.querySelector(id);
    return !card || card.classList.contains('gone');
  });
}

// Label every available platform in the same place as its world token.
const platformLabels = Array.from({length: 6}, (_, index) => {
  const tag = document.createElement('span');
  tag.id = 'borrow-math-platform-' + index;
  tag.className = 'borrow-math-label';
  tag.hidden = true;
  document.body.append(tag);
  return tag;
});
const directionCard = compactProofImage();
directionCard.id = 'borrow-math-direction';
directionCard.style.width = '38px';
const hopProof = compactProofImage();
hopProof.id = 'borrow-math-hop-proof';
const moveDirectionAnchor = compactAnchor('route-direction');
const moveLandedAnchor = compactAnchor('landed-quantity');
let hopLayoutKey = '';
let hopContentKey = '';
let hopLeft = 62;

options.drawTop = (game, context) => {
  const {level, progress, w} = game.data;
  if (!level) return;
  const board = K.stage().getBoundingClientRect();
  const scale = board.width / 1280;
  const compact = innerWidth >= 420 && innerHeight >= 182 && scale < 0.36;
  const visible = compact && showingGame();
  if (!compact) {
    panel(context, directions[level.mode], 54, 145, 160, 150);
    if (progress) panel(context, done[level.route[progress - 1]], 1047, 355, 180, 154);
  }
  const active = level.route[progress - 1];
  const proofVisible = visible && Boolean(active)
    && (game.auto || (w?.platform === w?.checkpoint && !w?.moving));
  const key = String(game.level) + ':' + String(progress) + ':' + visible + ':' + game.auto + ':' + proofVisible;
  if (key !== hopContentKey) {
    hopContentKey = key;
    directionCard.hidden = !visible;
    if (visible) {
      directionCard.src = symbols[level.mode];
      directionCard.alt = {column:'向下',row:'向右','same-difference':'向左下'}[level.mode];
    }
    hopProof.hidden = !proofVisible;
    if (proofVisible) {
      hopProof.src = outcomes[active];
      const [whole, taken] = active.split('-').map(Number);
      hopProof.alt = whole + '减' + taken + '，剩' + (whole - taken) + '张书签';
    }
    platformLabels.forEach((tag, i) => {
      const p = level.platforms[i];
      tag.hidden = !visible || !p;
      if (p) tag.textContent = (p[3] === 'start' ? level.startLabel : p[3]).replace('-', '−');
    });
  }
  const layout = [key,board.left,board.top,board.width,innerHeight,innerWidth].join(':');
  if (visible && layout !== hopLayoutKey) {
    hopLayoutKey = layout;
    hopLeft = compactUtilityEdge(board);
    directionCard.style.left = hopLeft + 'px';
    directionCard.style.top = '4px';
    directionCard.style.right = 'auto';
    hopProof.style.top = '4px';
    if (game.auto && game.state === 'between') {
      hopProof.style.right = '8px';
      hopProof.style.left = 'auto';
    } else {
      hopProof.style.right = 'auto';
      hopProof.style.left = (hopLeft + 44) + 'px';
      hopProof.style.top = '0px';
    }
    platformLabels.forEach((tag, i) => {
      const [x,y,width] = level.platforms[i];
      const lower = i === 2 || i === 5;
      tag.classList.toggle('borrow-math-label-lower', lower);
      tag.style.left = (board.left + (x + width / 2) * scale) + 'px';
      tag.style.top = (board.top + (y + 13) * scale + (lower ? 22 : 0)) + 'px';
    });
  }
  moveDirectionAnchor(visible ? directionCard : null);
  moveLandedAnchor(visible ? hopProof : null);
};
K.game(options);
K.$('[data-arc-input=action]').id='jump-to-card';
const setState=K.onState;
K.onState=(state,content)=>{
  setState(state,content);
  if(state.pause===false||state.demo===false)for(const el of K.$$('.teach-hl'))el.classList.remove('teach-hl');
};
