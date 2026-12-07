const config = {
  title: '泡泡艇听词找图',
  sub: '按箭头开到图下，点圆泡泡键。听词，挑相配的图。',
  doneText: '听到的词找到画面了。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:weather-backdrop__',
    sticker: '__IMG:game-sticker__',
    frames: ['__IMG:weather-boat__', '__IMG:weather-boat-pop__'],
    icons: {
      dark: '__IMG:overcast__', bright: '__IMG:bright__',
      wet: '__IMG:wet-leaf__', dry: '__IMG:dry-leaf__',
      surface: '__IMG:water-surface__', stuffy: '__IMG:stuffy__', rush: '__IMG:rush__',
      bend: '__IMG:bend__', stand: '__IMG:stand__',
      news: '__IMG:news__', free: '__IMG:free-time__', busy: '__IMG:busy__'
    }
  },
  levels: [
    {
      rounds: [{target: 'dark', cards: ['dark', 'bright']}, {target: 'wet', cards: ['dry', 'wet']}],
      drift: 10, pace: .62, tolerance: 62,
      hints: ['先重听一句，再比两张图。', '卡片慢了，找亮起来的图。']
    },
    {
      rounds: [
        {target: 'surface', cards: ['rush', 'surface', 'stuffy']},
        {target: 'stuffy', cards: ['stuffy', 'rush', 'surface']},
        {target: 'rush', cards: ['surface', 'stuffy', 'rush']}
      ],
      drift: 29, pace: .95, tolerance: 56,
      hints: ['听完再看，人或小船在做什么？', '找发亮的画面，开到下面再吹。']
    },
    {
      rounds: [
        {target: 'bend', cards: ['stand', 'news', 'bend']},
        {target: 'news', cards: ['news', 'free', 'stand']},
        {target: 'free', cards: ['busy', 'free', 'news']},
        {target: 'wet', cards: ['dry', 'dark', 'wet']}
      ],
      drift: 44, pace: 1.18, tolerance: 51,
      hints: ['听清动作或样子，再想一想。', '这次看亮起来的图，慢一点吹。']
    }
  ],
  cues: [
    {goal: 'word-dark', steps: ['word-dark', 'word-wet']},
    {goal: 'word-surface', steps: ['word-surface', 'word-stuffy', 'word-rush']},
    {goal: 'word-bend', steps: ['word-bend', 'word-news', 'word-free', 'word-wet']}
  ].map(cue => ({...cue, hint: 'word-hint', hint2: 'word-hint-again', praise: 'word-praise'}))
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#weather-listen-mark'), K.$('#weather-first-cloud'));
const activity = K.gameTemplates.wordBubbles(config);
activity.onState = (_, state) => {
  if (state.demo === false) {
    K.$$('.teach-hl', K.stage()).forEach(anchor => anchor.classList.remove('teach-hl'));
    for (const selector of ['#weather-first-cloud', '#weather-listen-mark', '#game-player']) K.$(selector)?.classList.remove('teach-hl');
  }
};
const rainGame = K.game(activity);
if (rainGame?.canvas) mountRainFigures(rainGame, config, 'words',
  {first: '#weather-first-cloud', token: 'dark', listen: '#weather-listen-mark'});

// Read-only picture views at physical pixels; the approved template alone moves and scores.
function rainFigureState(game, kind) {
  const data = game.data, world = data?.w, level = data?.level;
  if (!world || !level || !['play', 'between'].includes(game.state)) return null;
  const finite = (...values) => values.every(Number.isFinite);
  let choices = [], earned = null, actor;
  const help = world.help === true && data.failures >= 2;
  if (kind === 'words') {
    if (!Number.isInteger(world.round) || world.round < 0 || world.round > level.rounds.length ||
        !finite(world.t, world.x, level.pace, level.drift)) return null;
    const round = level.rounds[world.round];
    choices = (round?.cards ?? []).map((token, index, cards) => ({token,
      x: 640 + (index - (cards.length - 1) / 2) * (cards.length === 2 ? 310 : 238) +
        Math.sin(world.t * level.pace + index * 1.48 + world.round * .9) * level.drift,
      y: 250, width: 112, height: 118, hint: help && token === round.target}));
    if (data.progress > 0 && world.round > 0 && world.caught &&
        world.caught.token === level.rounds[world.round - 1].target) earned = world.caught.token;
    actor = {x: world.x, y: 515, angle: -Math.PI / 2, frame: world.pulse > 0 ? 1 : 0};
  } else if (kind === 'maze') {
    if (!Number.isInteger(world.i) || world.i < 0 || world.i > level.route.length + 1 ||
        !finite(world.ox, world.oy, world.vx, world.vy) || !Array.isArray(world.map)) return null;
    world.map.forEach((row, y) => row.forEach((token, x) => {
      if (level.route.includes(token)) choices.push({token,
        x: world.ox + (x + .5) * 67, y: world.oy + (y + .5) * 67,
        width: 52, height: 53, hint: help && token === level.route[world.i]});
    }));
    if (data.progress > 0 && world.i > 0) earned = level.route[Math.min(world.i, level.route.length) - 1];
    actor = {x: world.ox + (world.vx + .5) * 67, y: world.oy + (world.vy + .5) * 67,
      angle: {right: 0, down: Math.PI / 2, left: Math.PI, up: -Math.PI / 2}[world.dir] ?? 0,
      frame: world.pew > .15 ? 1 : 0};
  } else return null;
  // Spatial order only: the gallery must not disclose the story's required order.
  choices.sort((a, b) => a.x - b.x || a.y - b.y);
  return {choices, earned, actor,
    teacherResult: Boolean(earned && game.auto && game.autoLoop && game.state === 'between')};
}

function rainFigureLayout(board, viewport, buttons, model) {
  const left = Math.max(2, ...buttons.filter(r => r.width > 0 && r.right <= board.left).map(r => r.right)) + 4;
  const right = Math.min(viewport.width - 2,
    ...buttons.filter(r => r.width > 0 && r.left >= board.right).map(r => r.left)) - 4;
  const width = right - left, scale = board.width / 1280;
  if (!(width >= 40 && scale > 0 && viewport.height >= 80)) return null;
  const firstPictureTop = Math.min(viewport.height, ...model.choices.map(item =>
    board.top + (item.y - item.height / 2) * scale));
  const top = 2, height = Math.min(64, firstPictureTop - top - 4);
  const count = model.choices.length;
  const cardWidth = count ? Math.min(96, (width - (count - 1) * 6) / count) : 0;
  const galleryWidth = count ? count * cardWidth + (count - 1) * 6 : 0;
  const gallery = height >= 36 && cardWidth >= 36 ?
    {x: left + (width - galleryWidth) / 2, y: top, w: galleryWidth, h: height, cardWidth} : null;
  const size = Math.min(144, width, viewport.height - 42);
  const hero = {x: left + (width - size) / 2, y: 4, w: size, h: size};
  const sideWidth = Math.min(54, board.left - left - 6);
  const side = sideWidth >= 42 ? {x: left, y: Math.min(viewport.height - 60,
    Math.max(78, board.top + board.height * .4)), w: sideWidth, h: 54} : null;
  const hud = {x: board.left, y: Math.min(viewport.height - 25, board.bottom + 5), w: board.width, h: 21};
  return {gallery, hero, side, hud, scale};
}

function mountRainFigures(game, config, kind, anchors) {
  const doc = game.canvas.ownerDocument;
  const gallery = doc.createElement('div'); gallery.id = 'rain-current-pictures';
  const result = doc.createElement('figure'); result.id = 'rain-earned-picture';
  // Preload every registered result image before the first action, rather than
  // assigning a new URL at the result-to-narration boundary. All alternatives
  // are preloaded equally; only the actually earned token becomes visible.
  const resultImages = new Map(Object.entries(config.art.icons).map(([token, url]) => {
    const picture = doc.createElement('img'); picture.alt = '刚才实际接到的图';
    picture.src = url; picture.dataset.token = token; picture.hidden = true; result.append(picture);
    return [token, picture];
  }));
  const side = doc.createElement('figure'); side.id = 'rain-actor-or-earned';
  const sideImage = doc.createElement('img'); side.append(sideImage);
  for (const node of [gallery, result, side]) {node.className = 'rain-figure'; node.hidden = true;}
  const links = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  links.id = 'rain-picture-links'; links.setAttribute('aria-hidden', 'true');
  const actorLink = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
  actorLink.classList.add('rain-actor-link');
  const hud = doc.createElement('div'); hud.id = 'rain-live-hud'; hud.hidden = true;
  const badges = ['.arc-route', '.arc-score'].map(selector => doc.querySelector(selector)).filter(Boolean)
    .map(node => ({node, parent: node.parentNode, next: node.nextSibling}));
  const markers = [anchors.first, anchors.listen, '#game-player'].map(selector => doc.querySelector(selector))
    .filter(Boolean).map(node => ({node, parent: node.parentNode, next: node.nextSibling, style: node.getAttribute('style')}));
  let signature = '';
  const place = (node, rect) => Object.assign(node.style,
    {left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px'});
  const image = (node, url, token) => {
    node.hidden = !url;
    if (url && node.getAttribute('src') !== url) node.src = url;
    node.dataset.token = token ?? '';
  };
  function restore() {
    badges.forEach(({node, parent, next}) => {
      if (node.parentNode !== parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
    });
    markers.forEach(({node, parent, next, style}) => {
      if (node.classList.contains('rain-physical-anchor')) {
        node.classList.remove('rain-physical-anchor');
        if (style === null) node.removeAttribute('style'); else node.setAttribute('style', style);
      }
      if (node.parentNode !== parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
    });
    hud.hidden = true;
  }
  function marker(selector, rect) {
    const node = doc.querySelector(selector); if (!node) return;
    node.classList.add('rain-physical-anchor'); if (node.parentNode !== doc.body) doc.body.append(node);
    node.style.visibility = rect ? 'visible' : 'hidden';
    if (rect) place(node, rect);
  }
  game.follow(gallery, frame => {
    const board = frame.canvas.getBoundingClientRect();
    const compact = board.width < 600 && doc.defaultView.innerWidth < 900;
    const model = rainFigureState(frame, kind);
    const cardOpen = Boolean(doc.querySelector('#gcard:not(.gone), #ready:not(.gone), #finish:not(.gone)'));
    const buttons = [...doc.querySelectorAll('[data-mira-student-activity-rails] button')]
      .map(node => node.getBoundingClientRect());
    const layout = compact && model ? rainFigureLayout(board,
      {width: doc.defaultView.innerWidth, height: doc.defaultView.innerHeight}, buttons, model) : null;
    gallery.hidden = result.hidden = side.hidden = true;
    links.style.display = 'none';
    if (!compact) {restore(); return null;}
    if (!layout || cardOpen) {
      hud.hidden = true;
      markers.forEach(({node}) => {node.classList.add('rain-physical-anchor'); node.style.visibility = 'hidden';});
      return null;
    }
    for (const {node} of markers) {node.classList.add('rain-physical-anchor'); if (node.parentNode !== doc.body) doc.body.append(node);}
    const boxes = new Map();
    if (model.teacherResult) {
      result.hidden = false; result.dataset.phase = 'teacher-first-result';
      resultImages.forEach((picture, token) => {picture.hidden = token !== model.earned;});
      place(result, layout.hero);
      boxes.set(model.earned, layout.hero);
    } else if (layout.gallery && model.choices.length) {
      gallery.hidden = false; gallery.dataset.phase = 'current-choices';
      const nextSignature = model.choices.map(item => item.token).join('|');
      if (nextSignature !== signature) {
        gallery.replaceChildren(); links.replaceChildren(); signature = nextSignature;
        model.choices.forEach((item, index) => {
          const figure = doc.createElement('figure'); figure.dataset.token = item.token;
          const picture = doc.createElement('img'); picture.alt = '当前可选图 ' + (index + 1);
          image(picture, config.art.icons[item.token], item.token); figure.append(picture); gallery.append(figure);
          links.append(doc.createElementNS('http://www.w3.org/2000/svg', 'line'));
        });
      }
      gallery.style.gridTemplateColumns = 'repeat(' + model.choices.length + ',minmax(0,1fr))';
      place(gallery, layout.gallery);
      links.style.display = 'block';
      links.setAttribute('viewBox', '0 0 ' + doc.defaultView.innerWidth + ' ' + doc.defaultView.innerHeight);
      [...gallery.children].forEach((node, index) => {
        const item = model.choices[index]; node.classList.toggle('rain-two-miss-hint', item.hint);
        const rect = {x: layout.gallery.x + index * (layout.gallery.cardWidth + 6), y: layout.gallery.y,
          w: layout.gallery.cardWidth, h: layout.gallery.h};
        boxes.set(item.token, rect);
        const line = links.children[index];
        const points = {x1: rect.x + rect.w / 2, y1: rect.y + rect.h,
          x2: board.left + item.x * layout.scale, y2: board.top + item.y * layout.scale};
        for (const [key, value] of Object.entries(points)) line.setAttribute(key, String(value));
      });
    }
    if (layout.side) {
      side.hidden = false; place(side, layout.side);
      const showEarned = !model.teacherResult && Boolean(model.earned);
      side.dataset.role = showEarned ? 'earned' : 'actor';
      sideImage.alt = showEarned ? '实际接到后留下的图' : kind === 'words' ? '当前操控的小艇' : '当前操控的小车';
      image(sideImage, showEarned ? config.art.icons[model.earned] : config.art.frames[model.actor.frame],
        showEarned ? model.earned : 'actor');
      sideImage.style.transform = showEarned ? 'none' : 'rotate(' + model.actor.angle + 'rad)';
    }
    actorLink.style.display = !side.hidden && side.dataset.role === 'actor' && !gallery.hidden ? 'block' : 'none';
    if (actorLink.style.display === 'block') {
      if (actorLink.parentNode !== links) links.append(actorLink);
      const points = {x1: layout.side.x + layout.side.w, y1: layout.side.y + layout.side.h / 2,
        x2: board.left + model.actor.x * layout.scale, y2: board.top + model.actor.y * layout.scale};
      for (const [key, value] of Object.entries(points)) actorLink.setAttribute(key, String(value));
    }
    badges.forEach(({node}) => {if (node.parentNode !== hud) hud.append(node);});
    hud.hidden = false; place(hud, layout.hud);
    marker(anchors.first, boxes.get(anchors.token));
    const replay = doc.querySelector('.arc-voice')?.getBoundingClientRect();
    marker(anchors.listen, replay?.width > 0 ? {x: replay.left, y: replay.top, w: replay.width, h: replay.height} : null);
    marker('#game-player', side.dataset.role === 'actor' && !side.hidden ? layout.side :
      {x: board.left + (model.actor.x - 40) * layout.scale,
        y: board.top + (model.actor.y - 40) * layout.scale, w: 80 * layout.scale, h: 80 * layout.scale});
    return layout.gallery;
  });
  // K.game.follow mounts inside the scaled stage. Only these views use viewport pixels.
  doc.body.append(gallery, links, result, side, hud);
}
