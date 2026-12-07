const art = {
  backdrop: '__IMG:schoolyard-base__',
    frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
  sticker: '__IMG:ceremony-school__',
  icons: {
    country: '__IMG:glyph-country__',
    return: '__IMG:glyph-return__',
    center: '__IMG:glyph-center__',
    day: '__IMG:glyph-day__',
    leaf: '__IMG:leaf-card__',
    mouth: '__IMG:glyph-mouth__'
  }
};

const item = (x, y, token, group) => ({x, y, token, group});
const dock = (x, y, sample, group) => ({x, y, sample, group});
const levels = [
  {
    map: ['########', '#......#', '#S.....#', '#......#', '########'],
    step: .34,
    items: [item(2, 2, 'return', 'frame'), item(5, 3, 'leaf', 'other')],
    docks: [dock(3, 2, 'country', 'frame'), dock(2, 3, 'center', 'other')]
  },
  {
    map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
    step: .28,
    items: [item(4, 2, 'country', 'frame'), item(4, 4, 'center', 'other'), item(3, 3, 'return', 'frame')],
    docks: [dock(6, 2, 'return', 'frame'), dock(7, 4, 'leaf', 'other'), dock(6, 3, 'country', 'frame')]
  },
  {
    map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
    step: .23,
    items: [item(4, 3, 'center', 'other'), item(7, 4, 'country', 'frame'), item(4, 2, 'return', 'frame'), item(4, 5, 'mouth', 'other')],
    docks: [dock(7, 3, 'leaf', 'other'), dock(8, 4, 'return', 'frame'), dock(8, 2, 'country', 'frame'), dock(7, 5, 'center', 'other')]
  }
];
const cues = levels.map(() => ({
  goal: 'frame-goal', hint: 'frame-hint', hint2: 'frame-more', praise: 'frame-praise'
}));
K.ready({title: '推车送字卡', sub: '完整围住里面的是一组。按箭头，从卡片背后推。', img: '__IMG:ceremony-school__'});
K.game(K.gameTemplates.sortingDepot({voiceLead: true, cues, art, levels, doneText: '字卡送到各自的托盘。'}));
