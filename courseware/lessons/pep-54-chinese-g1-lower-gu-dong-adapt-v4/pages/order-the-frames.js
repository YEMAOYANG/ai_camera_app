const config = {
  title: '开泡泡车，按先后接画',
  sub: '听一句，接一张。接齐再去小旗。',
  doneText: '从听见咕咚到看清原因，故事接好了。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:film-backdrop__',
    sticker: '__IMG:gudong-sticker__',
    frames: ['__IMG:film-rover__','__IMG:film-rover-pop__'],
    icons: {
      A:'__IMG:film-splash-icon__', B:'__IMG:film-rabbit-icon__', C:'__IMG:film-monkey-icon__',
      D:'__IMG:film-group-icon__', F:'__IMG:film-buffalo-icon__', G:'__IMG:film-return-icon__',
      H:'__IMG:film-view-icon__', I:'__IMG:film-laugh-icon__'
    }
  },
  levels: [
    {
      map: ['#########','#S+A...E#','#..#.#..#','#B...C..#','#########'],
      route: ['A','B','C'], step:.34
    },
    {
      map: ['#########','#S...F.E#','#.###...#','#C...D..#','#.......#','#########'],
      route: ['C','D','F'], step:.29, patrols:[{y:4,from:2,to:6,speed:.96}]
    },
    {
      map: ['###########','#S.F..+..E#','#.#.###.#.#','#G.......I#','#...H.....#','###########'],
      route: ['F','G','H','I'], step:.25, patrols:[{y:3,from:2,to:7,speed:1.21}]
    }
  ].map(level=>({...level,listenOnly:true,hints:['先停一下，想想发生了什么。','重听，然后看发亮的画。']})),
  cues: [
    ['film-splash','film-rabbit','film-monkey','film-flag'],
    ['film-monkey','film-group','film-buffalo','film-flag'],
    ['film-buffalo','film-return','film-view','film-laugh','film-flag']
  ].map(steps=>({steps,goal:steps[0],hint:'film-hint',hint2:'film-help',praise:'film-praise'}))
};

K.ready({title:config.title,sub:config.sub});
const filmstrip=K.$('#gudong-filmstrip');
K.stage().append(K.$('#gudong-film-listen'),K.$('#gudong-film-first'),filmstrip);
const activity=K.gameTemplates.bubbleMaze(config);
const draw=activity.draw;
let shownRoute,shownCount;
activity.draw=(game,canvas)=>{
  draw(game,canvas);
  const {level,w}=game.data;
  if(!w) return;
  const count=Math.min(w.i,level.route.length);
  if(level.route===shownRoute&&count===shownCount) return;
  shownRoute=level.route;
  shownCount=count;
  filmstrip.replaceChildren(...level.route.slice(0,count).map(key=>{
    const frame=document.createElement('img');
    frame.src=config.art.icons[key];
    frame.alt='';
    return frame;
  }));
};
activity.onState=(_,state)=>{
  if(state.demo===false) {
    K.$$('.teach-hl',K.stage()).forEach(anchor=>anchor.classList.remove('teach-hl'));
    ["#gudong-film-first", "#gudong-film-listen", "#game-player"].forEach(selector=>K.$(selector)?.classList.remove('teach-hl'));
  }
};
const gudongGame = K.game(activity);
if (gudongGame?.canvas) mountGuDongFigures(gudongGame, config, 'maze', {first:'#gudong-film-first',token:'A',listen:'#gudong-film-listen'});

// Read-only picture views at physical pixels; the approved template alone moves and scores.
function gudongFigureState(game, kind) {
  const data = game.data, world = data?.w, level = data?.level;
  if (!world || !level || !['play', 'between'].includes(game.state)) return null;
  const finite = (...values) => values.every(Number.isFinite);
  let choices = [], earned = null, actor;
  const help = world.help === true && data.failures >= 2;
  if (kind === 'maze') {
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
  } else if (kind === 'depot') {
    const cols = level.map?.[0]?.length;
    if (!Number.isInteger(cols) || !Array.isArray(world.state?.items) ||
        world.state.items.length !== level.items.length || !Number.isInteger(world.state.p) ||
        !finite(world.ox, world.oy, world.s)) return null;
    const point = cell => ({x: world.ox + (cell % cols + .5) * world.s,
      y: world.oy + (Math.floor(cell / cols) + .5) * world.s});
    const available = world.state.items.flatMap((cell, index) => cell >= 0 ? [{cell, index}] : []);
    const px = world.state.p % cols, py = Math.floor(world.state.p / cols);
    available.sort((a,b) =>
      (Math.abs(a.cell % cols - px) + Math.abs(Math.floor(a.cell / cols) - py)) -
      (Math.abs(b.cell % cols - px) + Math.abs(Math.floor(b.cell / cols) - py)) || a.index - b.index);
    // This is the closest still-public piece, never the piece's correct answer.
    if (available.length) {
      const nearest = available[0];
      choices.push({token: level.items[nearest.index].token, ...point(nearest.cell),
        width: 53 * world.s / 68, height: 53 * world.s / 68});
    }
    const dockGroups = new Map();
    level.docks.forEach(dock => {
      const cell = dock.y * cols + dock.x;
      if (world.state.items.includes(-1 - cell)) return;
      const key = dock.sample;
      if (!dockGroups.has(key)) dockGroups.set(key, []);
      dockGroups.get(key).push({...point(cell), group: dock.group});
    });
    for (const [token, points] of dockGroups) choices.push({token, ...points[0], points,
      width: 46 * world.s / 68, height: 46 * world.s / 68,
      hint: help && points.some(p => p.group === world.wrongGroup)});
    const parked = world.state.items.findIndex(cell => cell < 0);
    if (data.progress > 0 && parked >= 0) {
      const dockCell = -1 - world.state.items[parked];
      const dock = level.docks.find(d => d.y * cols + d.x === dockCell);
      if (!dock || dock.group !== level.items[parked].group) return null;
      earned = level.items[parked].token;
      actor = { ...point(world.state.p), angle: 0, frame: world.pulse > 0 ? 1 : 0 };
      return {choices, earned, earnedDock: dock.sample, actor,
        teacherResult: Boolean(game.auto && game.autoLoop && game.state === 'between')};
    }
    actor = {...point(world.state.p), angle: 0, frame: world.pulse > 0 ? 1 : 0};
  } else return null;
  // Spatial order only: the gallery must not disclose the story's required order.
  choices.sort((a, b) => a.x - b.x || a.y - b.y);
  return {choices, earned, actor,
    teacherResult: Boolean(earned && game.auto && game.autoLoop && game.state === 'between')};
}

function gudongFigureLayout(board, viewport, buttons, model) {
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

function mountGuDongFigures(game, config, kind, anchors) {
  const doc = game.canvas.ownerDocument;
  const gallery = doc.createElement('div'); gallery.id = 'gudong-current-pictures';
  const result = doc.createElement('figure'); result.id = 'gudong-earned-picture';
  // Preload every registered result image before the first action, rather than
  // assigning a new URL at the result-to-narration boundary. All alternatives
  // are preloaded equally; only the actually earned token becomes visible.
  const resultImages = new Map(Object.entries(config.art.icons).map(([token, url]) => {
    const picture = doc.createElement('img'); picture.alt = '刚才实际接到的图';
    picture.src = url; picture.dataset.token = token; picture.hidden = true; result.append(picture);
    return [token, picture];
  }));
  const side = doc.createElement('figure'); side.id = 'gudong-actor-or-earned';
  const sideImage = doc.createElement('img'); side.append(sideImage);
  for (const node of [gallery, result, side]) {node.className = 'gudong-figure'; node.hidden = true;}
  const links = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  links.id = 'gudong-picture-links'; links.setAttribute('aria-hidden', 'true');
  const actorLink = doc.createElementNS('http://www.w3.org/2000/svg', 'line');
  actorLink.classList.add('gudong-actor-link');
  const hud = doc.createElement('div'); hud.id = 'gudong-live-hud'; hud.hidden = true;
  const badges = ['.arc-route', '.arc-score'].map(selector => selector ? doc.querySelector(selector) : null).filter(Boolean)
    .map(node => ({node, parent: node.parentNode, next: node.nextSibling}));
  const markers = [anchors.first, anchors.listen, anchors.dock, '#game-player'].map(selector => selector ? doc.querySelector(selector) : null)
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
      if (node.classList.contains('gudong-physical-anchor')) {
        node.classList.remove('gudong-physical-anchor');
        if (style === null) node.removeAttribute('style'); else node.setAttribute('style', style);
      }
      if (node.parentNode !== parent) parent.insertBefore(node, next?.parentNode === parent ? next : null);
    });
    hud.hidden = true;
  }
  function marker(selector, rect) {
    if (!selector) return; const node = doc.querySelector(selector); if (!node) return;
    node.classList.add('gudong-physical-anchor'); if (node.parentNode !== doc.body) doc.body.append(node);
    node.style.visibility = rect ? 'visible' : 'hidden';
    if (rect) place(node, rect);
  }
  game.follow(gallery, frame => {
    const board = frame.canvas.getBoundingClientRect();
    const compact = board.width < 600 && doc.defaultView.innerWidth < 900;
    const model = gudongFigureState(frame, kind);
    const cardOpen = Boolean(doc.querySelector('#gcard:not(.gone), #ready:not(.gone), #finish:not(.gone)'));
    const buttons = [...doc.querySelectorAll('[data-mira-student-activity-rails] button')]
      .map(node => node.getBoundingClientRect());
    const layout = compact && model ? gudongFigureLayout(board,
      {width: doc.defaultView.innerWidth, height: doc.defaultView.innerHeight}, buttons, model) : null;
    gallery.hidden = result.hidden = side.hidden = true;
    links.style.display = 'none';
    if (!compact) {restore(); return null;}
    if (!layout || cardOpen) {
      hud.hidden = true;
      markers.forEach(({node}) => {node.classList.add('gudong-physical-anchor'); node.style.visibility = 'hidden';});
      return null;
    }
    for (const {node} of markers) {node.classList.add('gudong-physical-anchor'); if (node.parentNode !== doc.body) doc.body.append(node);}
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
        const item = model.choices[index]; node.classList.toggle('gudong-two-miss-hint', item.hint);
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
      const showDock = model.teacherResult && Boolean(model.earnedDock);
      const showEarned = !model.teacherResult && Boolean(model.earned);
      const token = showDock ? model.earnedDock : showEarned ? model.earned : 'actor';
      side.dataset.role = showDock ? 'earned-dock' : showEarned ? 'earned' : 'actor';
      sideImage.alt = showDock ? '实际送到的托盘' : showEarned ? '已经取得的图' : '当前操控的小车';
      image(sideImage, token === 'actor' ? config.art.frames[model.actor.frame] : config.art.icons[token], token);
      sideImage.style.transform = token === 'actor' ? 'rotate(' + model.actor.angle + 'rad)' : 'none';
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
    if (anchors.dock) marker(anchors.dock, model.teacherResult && model.earnedDock ? layout.side : boxes.get(anchors.dockToken));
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
