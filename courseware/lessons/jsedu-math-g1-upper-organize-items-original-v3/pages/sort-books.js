const books = [
  {id:'book-a', use:'read', subject:'math', size:'big'},
  {id:'book-b', use:'read', subject:'nature', size:'small'},
  {id:'book-c', use:'write', subject:'math', size:'small'},
  {id:'book-d', use:'write', subject:'nature', size:'big'},
];
const layouts = ['use','subject','size'].map(standard => ({
  tokens: books.map(book => book.id), groups: books.map(book => book[standard]),
  order: standard === 'size' ? [0,1,3,2] : [0,2,1,3], standard: standard + '-icon',
}));
const samples = {read:'read-icon',write:'write-icon',math:'math-icon',
  nature:'nature-icon',big:'big-icon',small:'small-icon'};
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
    "big-icon": "__IMG:big-icon__",
    "book-a": "__IMG:book-a__",
    "book-b": "__IMG:book-b__",
    "book-c": "__IMG:book-c__",
    "book-d": "__IMG:book-d__",
    "math-icon": "__IMG:math-icon__",
    "nature-icon": "__IMG:nature-icon__",
    "read-icon": "__IMG:read-icon__",
    "size-icon": "__IMG:size-icon__",
    "small-icon": "__IMG:small-icon__",
    "subject-icon": "__IMG:subject-icon__",
    "use-icon": "__IMG:use-icon__",
    "write-icon": "__IMG:write-icon__"
},
  },
};
K.ready({title:'按新标准送书'});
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
    currentRule.append(...[standard].map(imageFor));
  }
  rail.replaceChildren(reference, currentRule);
};
K.game(game);
