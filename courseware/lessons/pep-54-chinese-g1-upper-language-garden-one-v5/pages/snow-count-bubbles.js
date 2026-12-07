K.ready({title:'听数词，追雪花图卡',sub:'听清要几片，数完再瞄准。'});
K.$('#ready .pic').addEventListener('error',()=>{ K.$('#ready .pic').src = '__IMG:snow-number-strip__'; },{once:true});

const cues = counts => ({
  goal: 'count-' + counts[0], steps: counts.map((key) => 'count-' + key),
  hint: 'count-hint', hint2: 'count-help', praise: 'count-praise'
});
const period1 = [
  {target:'six',cards:['six','seven']}, {target:'seven',cards:['seven','six']}
];
const period2 = [
  {target:'eight',cards:['nine','eight','seven']},
  {target:'nine',cards:['eight','ten','nine']},
  {target:'ten',cards:['ten','eight','nine']}
];
const period3 = [
  {target:'seven',cards:['six','eight','seven']},
  {target:'nine',cards:['nine','ten','eight']},
  {target:'six',cards:['eight','six','seven']},
  {target:'ten',cards:['nine','ten','eight']}
];
const level = (rounds, drift, pace, tolerance) => ({
  rounds, drift, pace, tolerance,
  hints:['按小喇叭听一遍。','从一边开始，一个一个数。']
});

const countIcons = {six:'__IMG:snow-6__',seven:'__IMG:snow-7__',eight:'__IMG:snow-8__',nine:'__IMG:snow-9__',ten:'__IMG:snow-10__'};
const countActivity = K.gameTemplates.wordBubbles({
  title:'听数词，追雪花图卡',
  voiceLead:true, stepVoiceLead:true, doneText:'雪花片数和听到的词都配上了！',
  art:{
    backdrop:'__IMG:snow-reeds__', frames:['__IMG:bubbles-boat__'], sticker:'__IMG:bubbles-boat__',
    icons:countIcons
  },
  levels:[level(period1,18,.7,61),level(period2,34,1,54),level(period3,51,1.43,47)],
  cues:[period1,period2,period3].map((rounds) => cues(rounds.map((r) => r.target)))
});

// Mirror the live board's cards at readable size without taking over any input.
if (typeof document !== 'undefined') {
  const detail = K.$('#snow-count-detail');
  document.body.append(detail);
  const canvas = detail.querySelector('canvas');
  const cards = Array.from(detail.querySelectorAll('img'));
  const drawBoard = countActivity.draw;
  countActivity.draw = (game, context) => {
    drawBoard(game, context);
    const {w, level: currentLevel} = game.data;
    const active = currentLevel?.rounds[w?.round]?.cards;
    const width = window.innerWidth;
    const height = window.innerHeight;
    detail.hidden = !(width <= 450 && height <= 215 && active
      && (game.state === 'play' || game.state === 'between'));
    if (detail.hidden) return;
    const board = game.canvas.getBoundingClientRect();
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const wire = canvas.getContext('2d');
    wire.clearRect(0, 0, width, height);
    wire.strokeStyle = '#4b7373';
    wire.lineWidth = 1;
    const size = 48;
    const gap = 12;
    const top = Math.max(2, board.top - size + 9);
    for (const [index, card] of cards.entries()) {
      const value = active[index];
      card.hidden = !value;
      if (!value) continue;
      if (card.getAttribute('src') !== countIcons[value]) card.src = countIcons[value];
      const offset = index - (active.length - 1) / 2;
      const x = board.left + board.width / 2 + offset * (size + gap);
      card.style.left = x - size / 2 + 'px';
      card.style.top = top + 'px';
      // wordBubbles@1 draws active cards at y=250 with this horizontal drift.
      const spread = active.length === 2 ? 310 : 238;
      const movement = Math.sin(w.t * currentLevel.pace + index * 1.48 + w.round * .9) * currentLevel.drift;
      const boardX = board.left + (640 + offset * spread + movement) * board.width / 1280;
      const boardY = board.top + 192 * board.height / 720;
      wire.beginPath();
      wire.moveTo(x, top + size);
      wire.lineTo(boardX, boardY);
      wire.stroke();
    }
  };
}
K.game(countActivity);
