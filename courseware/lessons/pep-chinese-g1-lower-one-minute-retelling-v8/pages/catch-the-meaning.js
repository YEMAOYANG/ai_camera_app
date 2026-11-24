const config = {
  title: '泡泡艇听词找画',
  sub: '听老师说，开到相应图的下方吹泡泡。',
  doneText: '听到的词和动作配上图了。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:word-backdrop__',
    sticker: '__IMG:minute-sticker__',
    frames: ['__IMG:word-boat__', '__IMG:word-boat-pop__'],
    icons: {
      alarm: '__IMG:alarm-word__', watch: '__IMG:watch-word__', sit: '__IMG:sit-word__', wait: '__IMG:wait-word__',
      carry: '__IMG:back-carry__', back: '__IMG:back-point__', front: '__IMG:front-carry__'
    }
  },
  levels: [
    {
      rounds: [{target: 'alarm', cards: ['alarm', 'watch']}, {target: 'watch', cards: ['alarm', 'watch']}],
      drift: 11, pace: .63, tolerance: 62,
      hints: ['听是用铃叫醒，还是戴在手腕。', '移到亮起来的图下面。']
    },
    {
      rounds: [
        {target: 'wait', cards: ['sit', 'wait', 'alarm']},
        {target: 'sit', cards: ['sit', 'watch', 'wait']},
        {target: 'watch', cards: ['wait', 'alarm', 'watch']}
      ],
      drift: 28, pace: .97, tolerance: 55,
      hints: ['看清谁坐下、谁在站台等。', '看亮图，等小艇移到下面。']
    },
    {
      rounds: [
        {target: 'carry', cards: ['back', 'front', 'carry']},
        {target: 'back', cards: ['back', 'carry', 'front']},
        {target: 'front', cards: ['carry', 'front', 'back']},
        {target: 'carry', cards: ['front', 'carry', 'back']}
      ],
      drift: 44, pace: 1.18, tolerance: 51,
      hints: ['仔细听，是背篮子还是用手指背。', '对准发亮的图，再吹泡泡。']
    }
  ],
  cues: [
    ['word-alarm', 'word-watch'],
    ['word-wait', 'word-sit', 'word-watch'],
    ['word-carry-back', 'word-point-back', 'word-carry-front', 'word-carry-back']
  ].map(steps => ({steps, goal: steps[0], hint: 'word-hint', hint2: 'word-help', praise: 'word-praise'}))
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#minute-word-listen'), K.$('#minute-first-clock'));
const activity = K.gameTemplates.wordBubbles(config);
function minuteWordPictureTokens(g) {
  const world = g.data?.w;
  return world ? [...(g.data.level.rounds[world.round]?.cards || [])] : [];
}
function mountWordPictures() {
  if (typeof document === 'undefined') return;
  const labels = {alarm: '闹钟', watch: '手表', wait: '站在车站等车', sit: '坐在长凳上',
    carry: '把篮筐背在身后', back: '用手指着自己的后背', front: '两手把篮筐抱在身前'};
  const colors = ['#b24e32', '#276b84', '#70509b'];
  const panel = document.createElement('div');
  panel.id = 'minute-word-pictures';
  panel.setAttribute('aria-label', '艇前图卡的大图');
  panel.hidden = true;
  document.body.append(panel);
  const draw = activity.draw;
  let signature = '';
  activity.draw = function (g, c) {
    // Every current choice is shown; target and correctness are not used here.
    const tokens = minuteWordPictureTokens(g);
    const colorsByUrl = new Map(tokens.map((token, index) =>
      [new URL(config.art.icons[token], document.baseURI).href, colors[index]]));
    const drawImage = c.drawImage;
    c.drawImage = function (image, ...args) {
      drawImage.call(this, image, ...args);
      const color = colorsByUrl.get(image?.src);
      const box = args.length === 4 ? args : args.length === 8 ? args.slice(4) : null;
      if (!color || !box) return;
      const [x, y, width, height] = box;
      this.save(); this.strokeStyle = color; this.lineWidth = 5;
      this.strokeRect(x - 2.5, y - 2.5, width + 5, height + 5); this.restore();
    };
    try { draw.call(this, g, c); } finally { c.drawImage = drawImage; }
    const next = tokens.join('|');
    if (next !== signature) {
      signature = next;
      panel.replaceChildren(...tokens.map((token, index) => {
        const image = document.createElement('img');
        image.src = config.art.icons[token]; image.alt = labels[token];
        image.style.borderColor = colors[index];
        return image;
      }));
    }
    panel.hidden = !tokens.length || ['#ready', '#finish'].some(selector => {
      const card = document.querySelector(selector);
      return card && !card.classList.contains('gone');
    });
  };
}
mountWordPictures();
activity.onState = (_, state) => {
  if (state.demo === false) K.$$('.teach-hl', K.stage()).forEach(anchor => anchor.classList.remove('teach-hl'));
};
K.game(activity);
