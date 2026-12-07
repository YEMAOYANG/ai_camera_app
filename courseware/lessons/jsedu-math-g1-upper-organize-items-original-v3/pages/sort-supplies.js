const supplies = ['paint-brush', 'thread-roll', 'paint-sponge', 'needle-case'];
const layouts = [
  {tokens: supplies.slice(0, 2), groups: ['paint','sew'], order:[1,0], standard:'use-icon'},
  {tokens: supplies.slice(0, 3), groups: ['paint','sew','paint'], order:[1,0,2], standard:'use-icon'},
  {tokens: supplies, groups: ['paint','sew','paint','sew'], order:[0,2,1,3], standard:'use-icon'},
];
const samples = { paint:'paint-tray', sew:'sew-tray' };
const levels = layouts.map((layout, index) => {
  const rows = layout.tokens.length === 4 ? [1, 2, 3, 4] : [2, 3, 4];
  const map = ['########', '#......#', '#S.....#', '#......#', '#......#', '#......#', '########'];
  return {
    map, step: 0.36 - index * 0.025,
    items: layout.tokens.map((token, i) => ({x: 2, y: rows[i], token, group: layout.groups[i]})),
    docks: layout.order.map((i, row) => ({x: 5, y: rows[row], group: layout.groups[i], sample: samples[layout.groups[i]]})),
  };
});
const config = {
  levels, voiceLead: true,
  controls: {actionLabel:'撤回'},
  cues: layouts.map((_, i) => ({goal:'goal-' + (i + 1), hint:'hint', hint2:'help', praise:'praise'})),
  art: {
    backdrop:'__IMG:game-backdrop__', frames:['__IMG:game-cart__'],
    icons: {
    "needle-case": "__IMG:needle-case__",
    "paint-brush": "__IMG:paint-brush__",
    "paint-sponge": "__IMG:paint-sponge__",
    "paint-tray": "__IMG:paint-tray__",
    "sew-tray": "__IMG:sew-tray__",
    "thread-roll": "__IMG:thread-roll__",
    "use-icon": "__IMG:use-icon__"
},
  },
};
K.ready({title:'把用品送回抽屉'});
const game = K.gameTemplates.sortingDepot(config);
const rail = document.querySelector('#sorting-context');
const draw = game.draw;
let lastLevel, lastParked;
game.draw = (runtime, context) => {
  draw(runtime, context);
  rail.hidden = runtime.state !== 'play' && runtime.state !== 'between';
  const current = runtime.data.level;
  if (rail.hidden || !current) return;
  const world = runtime.data.w?.state;
  const itemIndex = runtime.auto && runtime.state === 'between' && runtime.data.progress === 1
    ? world?.items.findIndex(cell => cell < 0) ?? -1 : -1;
  const dockCell = itemIndex >= 0 ? -1 - world.items[itemIndex] : -1;
  const width = current.map[0].length;
  const dock = current.docks.find(({x, y}) => y * width + x === dockCell);
  if (current === lastLevel && itemIndex === lastParked) return;
  lastLevel = current;
  lastParked = itemIndex;
  const { tokens, standard } = layouts[levels.indexOf(current)];
  const reference = document.createElement('div');
  reference.className = 'sorting-reference';
  const currentRule = document.createElement('div');
  currentRule.className = 'sorting-rule';
  const imageFor = key => {
    const image = new Image();
    image.src = config.art.icons[key];
    image.alt = '';
    return image;
  };
  if (dock) {
    reference.classList.add('sorting-result');
    reference.append(imageFor(current.items[itemIndex].token));
    currentRule.append(imageFor(dock.sample));
  } else {
    reference.append(...tokens.map(imageFor));
    currentRule.append(...['paint-tray', 'sew-tray'].map(imageFor));
  }
  rail.replaceChildren(reference, currentRule);
};
K.game(game);
