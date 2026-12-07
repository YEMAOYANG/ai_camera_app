K.ready({title: '四季画片回到展台', sub: '看画片，带小车从后面推到同一季节。'});
K.$('#ready .pic').addEventListener('error', () => {
  K.$('#ready .pic').src = '__IMG:spring__';
}, {once: true});

const narration = {
  goal: 'docks-goal', hint: 'docks-hint', hint2: 'docks-help', praise: 'docks-praise'
};
const hints = ['先停一下，比一比展台和画片的线索。', '试着从画片背后推，也可以按撤回键。'];
const item = (x, y, token, group) => ({x, y, token, group});
const dock = (x, y, sample, group) => ({x, y, sample, group});

K.game(K.gameTemplates.sortingDepot({
  voiceLead: true,
  cues: [narration, narration, narration],
  doneText: '四季画片都送到了展台！',
  art: {
    sticker: '__IMG:cart__',
    frames: ['__IMG:cart__'],
    icons: {
      shoot: '__IMG:shoot__', lotus: '__IMG:lotus__', grain: '__IMG:grain__', snowman: '__IMG:snowman__',
      spring: '__IMG:spring__', summer: '__IMG:summer__', autumn: '__IMG:autumn__', winter: '__IMG:winter__'
    }
  },
  levels: [
    {
      map: ['########', '#......#', '#.S....#', '#......#', '#......#', '########'],
      step: .34, hints,
      items: [item(3, 2, 'shoot', 'spring'), item(5, 3, 'lotus', 'summer')],
      docks: [dock(5, 2, 'spring', 'spring'), dock(6, 3, 'summer', 'summer')]
    },
    {
      map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'],
      step: .29, hints,
      items: [item(4, 2, 'grain', 'autumn'), item(4, 4, 'lotus', 'summer'), item(3, 3, 'snowman', 'winter')],
      docks: [dock(6, 2, 'autumn', 'autumn'), dock(7, 4, 'summer', 'summer'), dock(6, 3, 'winter', 'winter')]
    },
    {
      map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'],
      step: .24, hints,
      items: [item(4, 3, 'shoot', 'spring'), item(7, 4, 'lotus', 'summer'),
        item(4, 2, 'grain', 'autumn'), item(4, 5, 'snowman', 'winter')],
      docks: [dock(7, 3, 'spring', 'spring'), dock(8, 4, 'summer', 'summer'),
        dock(8, 2, 'autumn', 'autumn'), dock(7, 5, 'winter', 'winter')]
    }
  ]
}));
