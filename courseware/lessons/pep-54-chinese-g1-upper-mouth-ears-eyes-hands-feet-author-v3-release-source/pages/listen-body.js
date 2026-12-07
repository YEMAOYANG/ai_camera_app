const art = {
  backdrop: '__IMG:cover__',
  sticker: '__IMG:fold-bookmark__',
  frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
  icons: {
    mouth: '__IMG:say-hello__',
    ear: '__IMG:hear-desk-bell__',
    eye: '__IMG:look-at-bird__',
    hand: '__IMG:fold-bookmark__',
    foot: '__IMG:walk-steps__'
  }
};

const levels = [
  {
    rounds: [{target: 'mouth', cards: ['mouth', 'ear']}, {target: 'ear', cards: ['mouth', 'ear']}],
    drift: 16, pace: .64, tolerance: 62
  },
  {
    rounds: [{target: 'eye', cards: ['ear', 'eye', 'mouth']}, {target: 'hand', cards: ['hand', 'eye', 'foot']}],
    drift: 32, pace: 1.04, tolerance: 54
  },
  {
    rounds: [{target: 'foot', cards: ['hand', 'eye', 'foot']}, {target: 'hand', cards: ['foot', 'hand', 'mouth']},
      {target: 'ear', cards: ['ear', 'eye', 'foot']}],
    drift: 49, pace: 1.45, tolerance: 48
  }
];
const cues = levels.map(level => {
  const steps = level.rounds.map(round => 'body-' + round.target);
  return {goal: steps[0], steps, hint: 'body-help', hint2: 'body-help-again', praise: 'body-yes'};
});

K.ready({title: '听声对准身体动作', sub: '先听，再挪动小艇。对准会用到这个部位的动作图，吹泡泡。'});
const activity = K.gameTemplates.wordBubbles({levels, art, cues, voiceLead: true, stepVoiceLead: true, doneText: '校园动作图配好了。'});

// Physical-size copies of the live game pictures, without input or scoring.
function compactPictureRail(game, rows) {
  let view = document.querySelector('#body-compact-pictures');
  if (!view) {
    view = document.createElement('div');
    view.id = 'body-compact-pictures';
    view.setAttribute('aria-hidden', 'true');
    view.innerHTML = '<canvas></canvas>';
    document.body.append(view);
  }
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  const show = width <= 640 && height <= 360 && frame.width > 160 &&
    (game.state === 'play' || game.state === 'between');
  view.hidden = !show;
  if (!show) return;
  const size = 48, gap = 7;
  const wire = view.firstElementChild;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width;
    wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const active = new Set();
  rows.forEach((cards, row) => {
    const left = Math.round(frame.left + (frame.width - cards.length * size - (cards.length - 1) * gap) / 2);
    const top = row === 0 ? 2 : height - size - 2;
    cards.forEach((card, index) => {
      const id = 'body-rail-' + card.id;
      active.add(id);
      let node = document.getElementById(id);
      if (!node) {
        node = document.createElement('img');
        node.id = id;
        node.alt = '';
        view.append(node);
      }
      if (node.getAttribute('src') !== card.src) node.src = card.src;
      node.classList.toggle('earned', !!card.earned);
      const x = left + index * (size + gap);
      Object.assign(node.style, {left: x + 'px', top: top + 'px'});
      const boardX = frame.left + card.x * frame.width / 1280;
      const boardY = frame.top + card.y * frame.height / 720;
      brush.strokeStyle = card.earned ? '#115746' : '#586d5a';
      brush.lineWidth = 1;
      brush.beginPath();
      brush.moveTo(x + size / 2, row === 0 ? top + size : top);
      brush.lineTo(boardX, boardY);
      brush.stroke();
    });
  });
  for (const node of view.querySelectorAll('img')) if (!active.has(node.id)) node.remove();
}


const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  if (!w || !level) return;
  const round = level.rounds[w.round];
  const cards = (round?.cards ?? []).map((key, i) => {
    const count = round.cards.length;
    const gap = count === 2 ? 310 : 238;
    const position = 640 + (i - (count - 1) / 2) * gap + Math.sin(w.t * level.pace + i * 1.48 + w.round * .9) * level.drift;
    return {id: key, src: art.icons[key], x: position, y: 250};
  });
  const result = w.caught ? [{id: 'earned', src: art.icons[w.caught.token], x: w.caught.x, y: round ? 357 : 250, earned: true}] : [];
  compactPictureRail(game, [cards, result]);
};
K.game(activity);
