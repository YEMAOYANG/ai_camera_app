const round = (target, ...cards) => ({target,cards});
const rounds = [
  [round('search','search','drink'),round('stone','search','stone')],
  [round('drop','take','drop','stone'),round('take','drop','stone','take'),round('stone','stone','search','drop')],
  [round('high','low','high','stone'),round('low','high','search','low'),round('drop','drop','take','drink')],
];
const speeds = [[0,.6,62],[21,.95,57],[36,1.23,52]];
const hints = ['再听一遍，想想是东西、动作，还是样子。','对准亮起来的图，再按泡泡键。'];
const feedback = {hint:'crow-words-hint',hint2:'crow-words-help',praise:'crow-words-praise'};
const levels = rounds.map((items,index) => {
  const [drift,pace,tolerance] = speeds[index];
  return {rounds:items,drift,pace,tolerance,hints};
});
const cues = rounds.map(items => ({
  ...feedback,goal:'crow-word-'+items[0].target,steps:items.map(({target})=>'crow-word-'+target),
}));

const title = '词语泡泡船';
K.ready({title,sub:'听词看图，开船对准图卡，再吹泡泡。'});
const art = {
    backdrop:'__IMG:channel-backdrop__',sticker:'__IMG:film-sticker__',
    frames:['__IMG:boat-right-idle__','__IMG:boat-right-blow__'],
    icons:{
      search:'__IMG:crow-search-two-directions-five-four__',drink:'__IMG:story-drink__',stone:'__IMG:stone-one__',
      drop:'__IMG:story-drop__',take:'__IMG:story-take__',high:'__IMG:vessel-high__',low:'__IMG:vessel-low__',
    },
};
const activity = K.gameTemplates.wordBubbles({
  art,title,levels,cues,voiceLead:true,stepVoiceLead:true,doneText:'词语和画面配上啦！',
});

const rail = document.querySelector('#crow-word-card-rail');
document.body.append(rail);
const railLines = rail.querySelector('canvas');
const railCards = [...rail.querySelectorAll('img')];
const pictureSize = 48;
const pictureGap = 7;
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const {w, level} = game.data;
  const cards = level?.rounds[w?.round]?.cards ?? [];
  const frame = game.canvas.getBoundingClientRect();
  const width = window.innerWidth;
  const height = window.innerHeight;
  rail.hidden = width > 640 || height > 360 || frame.width <= 160 ||
    !['play', 'between'].includes(game.state) || !cards.length;
  if (rail.hidden) return;

  if (railLines.width !== width || railLines.height !== height) {
    railLines.width = width;
    railLines.height = height;
  }
  const brush = railLines.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const rowWidth = cards.length * pictureSize + (cards.length - 1) * pictureGap;
  const left = Math.round(frame.left + (frame.width - rowWidth) / 2);
  const top = 2;
  const spacing = cards.length === 2 ? 310 : 238;
  railCards.forEach((image, index) => {
    image.hidden = index >= cards.length;
    if (image.hidden) return;
    const src = art.icons[cards[index]];
    if (image.getAttribute('src') !== src) image.src = src;
    const x = left + index * (pictureSize + pictureGap);
    Object.assign(image.style, {left: x + 'px', top: top + 'px'});
    // Match the stock drifting card using the visible round and clock, never its answer.
    const logicalX = 640 + (index - (cards.length - 1) / 2) * spacing +
      Math.sin(w.t * level.pace + index * 1.48 + w.round * .9) * level.drift;
    brush.beginPath();
    brush.moveTo(x + pictureSize / 2, top + pictureSize);
    brush.lineTo(frame.left + logicalX * frame.width / 1280, frame.top + 250 * frame.height / 720);
    brush.strokeStyle = '#586d5a';
    brush.lineWidth = 1;
    brush.stroke();
  });
};
K.game(activity);
