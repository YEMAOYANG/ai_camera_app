const title = '同样多的放一起';
const sub = '每个托盘只收同样多的一箱，绕到箱子后面推。';
const group = (count) => 'quantity-' + count;
const item = (x, y, count) => ({x, y, group: group(count), token: 'count-' + count});
const dock = (x, y, count) => ({x, y, group: group(count), sample: 'round-' + count});
const levels = [
  {
    map: ['########', '#.S....#', '#......#', '#......#', '#......#', '########'],
    items: [item(2, 2, 2), item(5, 2, 4)],
    docks: [dock(2, 3, 2), dock(5, 3, 4)],
    step: .28,
  },
  {
    map: ['########', '#...S..#', '#......#', '#.#....#', '#......#', '########'],
    items: [item(3, 2, 6), item(5, 3, 8)],
    docks: [dock(3, 4, 6), dock(6, 3, 8)],
    step: .23,
  },
  {
    map: ['#########', '#..S....#', '#...#...#', '#.......#', '#.......#', '#########'],
    items: [item(2, 2, 5), item(5, 2, 7), item(6, 3, 10)],
    docks: [dock(2, 4, 5), dock(5, 4, 7), dock(7, 3, 10)],
    step: .19,
  },
];
const icons = {
  'count-2': '__IMG:count-2__', 'count-4': '__IMG:count-4__', 'count-5': '__IMG:count-5__',
  'count-6': '__IMG:count-6__', 'count-7': '__IMG:count-7__', 'count-8': '__IMG:count-8__',
  'count-10': '__IMG:count-10__', 'round-2': '__IMG:round-2__', 'round-4': '__IMG:round-4__',
  'round-5': '__IMG:round-5__', 'round-6': '__IMG:round-6__', 'round-7': '__IMG:round-7__',
  'round-8': '__IMG:round-8__', 'round-10': '__IMG:round-10__',
};
const cue = {goal: 'goal', hint: 'hint', hint2: 'retry', praise: 'praise'};
K.ready({title, sub});
K.game(K.gameTemplates.sortingDepot({
  levels, cues: levels.map(() => cue), voiceLead: true, art: {icons, backdrop: '__IMG:depot-backdrop__', frames: ['__IMG:depot-walk__', '__IMG:depot-push__'], sticker: '__IMG:village-pair-sticker__'},
}));
