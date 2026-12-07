const map = ['########', '#......#', '#S.....#', '#......#', '#......#', '#......#', '########'];
const samples = {
  pencil: 'orange-pencil', case: 'orange-case', blue: 'blue-pencil',
  green: 'green-case', orange: 'orange-case',
};
const rounds = [
  [['blue-pencil', 'pencil'], ['blue-case', 'case']],
  [['orange-pencil', 'orange'], ['green-pencil', 'green'], ['orange-case', 'orange']],
  [['blue-case', 'blue'], ['green-pencil', 'green'], ['blue-pencil', 'blue'], ['green-case', 'green']],
];
const dockOrder = [[1, 0], [0, 2, 1], [0, 2, 1, 3]];
const levels = rounds.map((rows, index) => ({
  map,
  step: [0.37, 0.34, 0.31][index],
  items: rows.map(([token, group], i) => ({ x: 2, y: 2 + i, token, group })),
  docks: dockOrder[index].map((itemIndex, i) => {
    const group = rows[itemIndex][1];
    return { x: 5, y: 2 + i, sample: samples[group], group };
  }),
}));
K.ready({ title: '把文具送到同类处' });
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
const widget = K.gameTemplates.sortingDepot(config);
const evidence = document.getElementById('activity-evidence');
document.body.append(evidence);
const palette = ['#812b61', '#17568b', '#80530b', '#287149', '#743021'];
const outlines = ['solid', 'dashed', 'dotted', 'double', 'groove'];

function linkedPositions(runtime) {
  const { level, w } = runtime.data;
  if (!level || !w?.state) return [];
  const columns = level.map[0].length;
  const cell = encoded => {
    const position = encoded < 0 ? -1 - encoded : encoded;
    return [w.ox + (position % columns + .5) * w.s,
      w.oy + (Math.floor(position / columns) + .5) * w.s];
  };
  const slide = 1 - Math.max(0, 1 - (runtime.t - w.slideStart) / .15) ** 3;
  const items = level.items.map(({ token }, index) => {
    const initial = cell(w.old.items[index]);
    const current = cell(w.state.items[index]);
    return { id: 'item-' + index, kind: 'item', index, token,
      point: initial.map((value, axis) => value + (current[axis] - value) * slide) };
  });
  const docks = level.docks.map(({ x, y, sample }, index) => {
    const position = y * columns + x;
    const used = w.state.items.includes(-1 - position);
    return { id: 'dock-' + position, kind: 'dock', index, token: sample,
      point: cell(position), used };
  });
  return [...items, ...docks];
}

const nodes = new Map();
function buildLink(row) {
  const tile = document.createElement('span');
  tile.className = 'linked-picture';
  tile.dataset.entity = row.id;
  const img = new Image();
  img.alt = '';
  img.src = config.art.icons[row.token];
  tile.append(img);
  const anchor = document.createElement('span');
  anchor.className = 'linked-anchor';
  anchor.dataset.entity = row.id;
  // Item and dock bands use independently identifiable outline shapes.
  const outline = outlines[row.index];
  for (const el of [tile, anchor]) {
    el.style.borderColor = palette[row.index];
    el.style.borderStyle = outline;
    el.style.borderRadius = row.kind === 'item' ? '50%' : '2px';
  }
  const guide = document.createElement('span');
  guide.className = 'linked-guide';
  guide.style.background = palette[row.index];
  evidence.append(tile, anchor, guide);
  return { tile, anchor, guide };
}

let activeLevel;
const draw = widget.draw;
widget.draw = (runtime, context) => {
  draw(runtime, context);
  const bounds = runtime.canvas.getBoundingClientRect();
  const rows = linkedPositions(runtime);
  evidence.hidden = !['play', 'between'].includes(runtime.state) || !rows.length ||
    bounds.top < 29 || bounds.bottom + 29 > innerHeight;
  if (evidence.hidden) return;
  Object.assign(evidence.style, { left: bounds.left + 'px', top: (bounds.top - 29) + 'px',
    width: bounds.width + 'px', height: (bounds.height + 58) + 'px' });
  if (runtime.data.level !== activeLevel) {
    activeLevel = runtime.data.level;
    evidence.replaceChildren();
    nodes.clear();
  }
  const scaleX = bounds.width / runtime.W;
  const scaleY = bounds.height / runtime.H;
  for (const row of rows) {
    if (!nodes.has(row.id)) nodes.set(row.id, buildLink(row));
    const { tile, anchor, guide } = nodes.get(row.id);
    // Every dock gets its own tile at the same index, including duplicate samples and used slots.
    tile.dataset.used = String(Boolean(row.used));
    const x = bounds.left + row.point[0] * scaleX;
    const y = bounds.top + row.point[1] * scaleY;
    const tileX = bounds.left + bounds.width * (.125 + row.index * .15);
    const tileY = row.kind === 'item' ? bounds.top - 14 : bounds.bottom + 14;
    tile.style.left = tileX + 'px';
    tile.style.top = tileY + 'px';
    anchor.style.left = x + 'px';
    anchor.style.top = y + 'px';
    anchor.style.width = runtime.data.w.s * scaleX * .88 + 'px';
    anchor.style.height = runtime.data.w.s * scaleY * .88 + 'px';
    const startY = row.kind === 'item' ? tileY + 13 : tileY - 13;
    const dx = x - tileX;
    const dy = y - startY;
    // End outside the occupied cell so the guide never paints over its image.
    const length = Math.hypot(dx, dy);
    guide.style.left = tileX + 'px';
    guide.style.top = startY + 'px';
    const cellRadius = runtime.data.w.s * Math.max(scaleX, scaleY) * .65;
    const visibleLength = Math.max(0, length - cellRadius);
    guide.style.width = visibleLength + 'px';
    // The line may pass near a different moving object or tray. Leave the whole
    // cell clear and let the corresponding corner outlines carry the link there.
    const clearCells = rows.filter(other => other.id !== row.id).map(other => [
      bounds.left + other.point[0] * scaleX, bounds.top + other.point[1] * scaleY,
    ]);
    const player = runtime.data.w.state.p;
    const columns = runtime.data.level.map[0].length;
    clearCells.push([
      bounds.left + (runtime.data.w.ox + (player % columns + .5) * runtime.data.w.s) * scaleX,
      bounds.top + (runtime.data.w.oy + (Math.floor(player / columns) + .5) * runtime.data.w.s) * scaleY,
    ]);
    const blocked = clearCells.map(([cx, cy]) => {
      const along = ((cx - tileX) * dx + (cy - startY) * dy) / length;
      const across = Math.abs((cx - tileX) * dy - (cy - startY) * dx) / length;
      return { along, across };
    }).filter(({ along, across }) => along > -cellRadius && along < visibleLength + cellRadius && across < cellRadius)
      .map(({ along }) => [Math.max(0, along - cellRadius), Math.min(visibleLength, along + cellRadius)])
      .sort((a, b) => a[0] - b[0]);
    let cursor = 0;
    const gaps = [];
    for (const [left, right] of blocked) {
      if (left > cursor) gaps.push([cursor, left]);
      cursor = Math.max(cursor, right);
    }
    if (cursor < visibleLength) gaps.push([cursor, visibleLength]);
    const slices = gaps.map(([left, right]) => `transparent ${left}px, #000 ${left}px ${right}px, transparent ${right}px`);
    guide.style.maskImage = slices.length ? 'linear-gradient(to right, ' + slices.join(', ') + ')' : 'none';
    guide.style.visibility = slices.length ? 'visible' : 'hidden';
    guide.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)';
  }
};
K.game(widget);
