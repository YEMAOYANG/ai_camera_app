const rounds = [
  { queue: ['orange-pencil'], candidates: ['blue-pencil', 'orange-case'], pairs: [['orange-pencil', 'blue-pencil']] },
  { queue: ['green-case'], candidates: ['blue-case', 'green-pencil', 'orange-pencil'], pairs: [['green-case', 'blue-case']] },
  { queue: ['orange-pencil', 'blue-case'], candidates: ['green-pencil', 'green-case', 'blue-pencil'], pairs: [['orange-pencil', 'green-pencil'], ['blue-case', 'green-case']] },
];
const levels = rounds.map(({ queue, candidates, pairs }, i) => ({
  queue, pairs, speed: 360 + 14 * i, drift: 5 + 4 * i, targetWidth: 200, targetHeight: 128,
  targets: candidates.map((value, j) => ({ value, x: [405, 640, 875][j] })),
}));
K.ready({ title: '给样品找同类' });
const config = {
  levels, voiceLead: true,
  cues: levels.map((_, i) => ({ goal: 'goal-' + (i + 1), hint: 'hint', hint2: 'help', praise: 'praise' })),
  art: {
    icons: {
      'blue-pencil': '__IMG:blue-pencil__',
      'orange-pencil': '__IMG:orange-pencil__',
      'green-pencil': '__IMG:green-pencil__',
      'blue-case': '__IMG:blue-case__',
      'orange-case': '__IMG:orange-case__',
      'green-case': '__IMG:green-case__',
    },
  },
};
const widget = K.gameTemplates.magnetMarbles(config);
const evidence = document.getElementById('activity-evidence');
document.body.append(evidence);
const linked = new Map();

function pairPositions(runtime) {
  const { level, w } = runtime.data;
  if (!level || !w) return [];
  const targets = w.targets.map((target, index) => ({
    id: 'target-' + index, token: target.value, used: target.used, kind: 'target',
    x: target.x + Math.sin(w.time * 2.4 + target.x * .019) * level.drift, y: 229,
  }));
  const settled = runtime.state === 'between' && w.i > 0 && w.locked;
  const current = level.queue[settled ? w.i - 1 : w.i];
  const reference = current ? [{ id: 'reference', token: current, kind: 'reference',
    x: settled ? 550 : w.x, y: settled ? 534 : w.y, movedToResult: Boolean(settled) }] : [];
  const result = settled ? [{ id: 'matched-result', token: w.locked.value, kind: 'reference',
    x: 730, y: 534, movedToResult: true }] : [];
  return [...targets, ...reference, ...result];
}

function createTile(position) {
  const tile = document.createElement('span');
  tile.dataset.entity = position.id;
  tile.className = 'paired-tile';
  const image = new Image();
  image.alt = '';
  tile.append(image);
  const link = document.createElement('span');
  link.className = 'paired-link';
  evidence.append(tile, link);
  return { tile, image, link };
}

let activeLevel;
const draw = widget.draw;
widget.draw = (runtime, context) => {
  draw(runtime, context);
  const bounds = runtime.canvas.getBoundingClientRect();
  const positions = pairPositions(runtime);
  evidence.hidden = !['play', 'between'].includes(runtime.state) || !positions.length ||
    bounds.top < 29 || bounds.bottom + 29 > innerHeight;
  if (evidence.hidden) return;
  Object.assign(evidence.style, { left: bounds.left + 'px', top: (bounds.top - 29) + 'px',
    width: bounds.width + 'px', height: (bounds.height + 58) + 'px' });
  if (activeLevel !== runtime.data.level) {
    activeLevel = runtime.data.level;
    evidence.replaceChildren();
    linked.clear();
  }
  for (const point of positions) {
    if (!linked.has(point.id)) linked.set(point.id, createTile(point));
    const { tile, image, link } = linked.get(point.id);
    const sx = bounds.width / runtime.W;
    const sy = bounds.height / runtime.H;
    const x = bounds.left + point.x * sx;
    const y = bounds.top + point.y * sy;
    const reference = point.kind === 'reference';
    const tileY = reference ? bounds.bottom + 14 : bounds.top - 14;
    tile.hidden = false;
    link.hidden = Boolean(point.used || point.movedToResult);
    tile.dataset.used = String(Boolean(point.used));
    if (image.dataset.token !== point.token) {
      image.dataset.token = point.token;
      image.src = config.art.icons[point.token];
    }
    tile.style.left = x + 'px';
    tile.style.top = tileY + 'px';
    // Point to the edge of the rendered target, stopping short of its picture.
    const linkStart = reference ? y + 8 : tileY + 13;
    const linkEnd = reference ? tileY - 13 : y - runtime.data.level.targetHeight * sy / 2;
    link.style.left = x + 'px';
    link.style.top = linkStart + 'px';
    link.style.height = Math.max(0, linkEnd - linkStart) + 'px';
  }
  const active = new Set(positions.map(point => point.id));
  for (const [id, { tile, link }] of linked) {
    if (!active.has(id)) tile.hidden = link.hidden = true;
  }
};
K.game(widget);
