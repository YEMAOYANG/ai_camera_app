const config = {
  title: '泡泡车排故事图',
  sub: '听下一幕的线索，按先后接图，再去小旗。',
  doneText: '元元的故事排好了。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:route-backdrop__',
    sticker: '__IMG:minute-sticker__',
    frames: ['__IMG:route-rover__', '__IMG:route-rover-pop__'],
    icons: {
      A: '__IMG:route-alarm-icon__', B: '__IMG:route-rise-icon__', C: '__IMG:route-bag-icon__',
      D: '__IMG:route-curb-icon__', G: '__IMG:route-cross-icon__', F: '__IMG:route-bus-icon__',
      H: '__IMG:route-wait-icon__', I: '__IMG:route-walk-icon__', J: '__IMG:route-class-icon__'
    }
  },
  levels: [
    {
      map: ['#########', '#S..A..E#', '#..#.#..#', '#B..C...#', '#########'],
      route: ['A', 'B', 'C'], step: .32,
      hints: ['先想故事是从哪儿开始的。', '去亮起来的那一幕。']
    },
    {
      map: ['##########', '#S..F...E#', '#..##+...#', '#G.....D.#', '#........#', '##########'],
      route: ['D', 'G', 'F'], step: .28, patrols: [{y: 4, from: 2, to: 6, speed: 1.06}],
      hints: ['先想等灯和到车站哪个早。', '接亮起来的画，再听下一幕。']
    },
    {
      map: ['###########', '#S..H+...E#', '#.#.###.#.#', '#F.......J#', '#...I.....#', '###########'],
      route: ['F', 'H', 'I', 'J'], step: .25, patrols: [{y: 3, from: 2, to: 7, speed: 1.3}],
      hints: ['想想错过公交以后元元做了什么。', '看亮图。碰到软挡板可以吹泡泡。']
    }
  ].map(level => ({...level, listenOnly: true})),
  cues: [
    ['route-alarm', 'route-rise', 'route-bag', 'route-exit'],
    ['route-curb', 'route-cross', 'route-miss-bus', 'route-exit'],
    ['route-miss-bus', 'route-wait-bus', 'route-walk', 'route-class', 'route-exit']
  ].map(steps => ({steps, goal: steps[0], hint: 'route-hint', hint2: 'route-help', praise: 'route-praise'}))
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#minute-route-listen'), K.$('#minute-first-alarm'));
const activity = K.gameTemplates.bubbleMaze(config);
function minuteRoutePictureTokens(g) {
  const map = g.data?.w?.map;
  return map ? map.flat().filter(token => Object.hasOwn(config.art.icons, token)) : [];
}
function mountRoutePictures() {
  if (typeof document === 'undefined') return;
  const labels = {A: '闹钟', B: '从床上坐起来', C: '背书包出门', D: '路边等红灯',
    G: '绿灯后过街', F: '没有赶上公交', H: '在车站等车', I: '走路去学校', J: '来到已开课的教室'};
  const colors = ['#b24e32', '#276b84', '#70509b', '#936516'];
  const panel = document.createElement('div');
  panel.id = 'minute-route-pictures';
  panel.setAttribute('aria-label', '棋盘图卡的大图');
  panel.hidden = true;
  document.body.append(panel);
  const draw = activity.draw;
  let signature = '';
  activity.draw = function (g, c) {
    // Read the remaining real map cells in spatial order, without exposing route order.
    const tokens = minuteRoutePictureTokens(g);
    const colorsByUrl = new Map(tokens.map((token, index) =>
      [new URL(config.art.icons[token], document.baseURI).href, colors[index % colors.length]]));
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
        image.style.borderColor = colors[index % colors.length];
        return image;
      }));
    }
    panel.hidden = !tokens.length || ['#ready', '#finish'].some(selector => {
      const card = document.querySelector(selector);
      return card && !card.classList.contains('gone');
    });
  };
}
mountRoutePictures();
activity.onState = (_, state) => {
  if (state.demo === false) K.$$('.teach-hl', K.stage()).forEach(anchor => anchor.classList.remove('teach-hl'));
};
K.game(activity);
