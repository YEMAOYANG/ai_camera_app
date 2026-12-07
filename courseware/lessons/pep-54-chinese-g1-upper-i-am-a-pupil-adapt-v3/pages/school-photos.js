const learn = (x, y, token) => ({x, y, token, group: 'learn'});
const work = (x, y, token) => ({x, y, token, group: 'work'});
const dock = (x, y, group) => ({x, y, group, sample: group === 'learn' ? 'study' : 'work'});
const config = {
  title: '把校园画牌推到合适的托盘',
  sub: '从画牌背后推，看看孩子是在学本领还是为大家做事。',
  art: {
    backdrop: '__IMG:school-sort-backdrop__',
    sticker: '__IMG:school-sticker__',
    frames: ['__IMG:school-rover__', '__IMG:school-rover-move__'],
    icons: {
      model: '__IMG:learn-making-model__', leaf: '__IMG:learn-leaf-prints__',
      read: '__IMG:school-garden-read__', wipe: '__IMG:wipe-desk__',
      water: '__IMG:water-class-plant__', sweep: '__IMG:school-sweep__',
      wash: '__IMG:water-class-plant__', study: '__IMG:school-lesson-dock__',
      work: '__IMG:school-work-dock__'
    }
  },
  levels: [
    {map: ['########', '#......#', '#.S....#', '#......#', '########'], step: .33,
      items: [learn(3, 2, 'model'), work(3, 3, 'wipe')],
      docks: [dock(5, 2, 'learn'), dock(5, 3, 'work')]},
    {map: ['#########', '#.......#', '#..#....#', '#.S.....#', '#.......#', '#########'], step: .27,
      items: [learn(4, 2, 'leaf'), work(4, 4, 'water'), learn(3, 3, 'read')],
      docks: [dock(6, 2, 'learn'), dock(7, 4, 'work'), dock(6, 3, 'learn')]},
    {map: ['##########', '#........#', '#..#.....#', '#.S......#', '#....#...#', '#........#', '##########'], step: .23,
      items: [learn(4, 3, 'leaf'), learn(7, 4, 'read'), work(4, 2, 'sweep'), work(4, 5, 'wash')],
      docks: [dock(7, 3, 'learn'), dock(8, 4, 'learn'), dock(8, 2, 'work'), dock(7, 5, 'work')]}
  ],
  cues: Array.from({length: 3}, () => ({
    goal: 'sort-goal', hint: 'sort-hint', hint2: 'sort-help', praise: 'sort-praise'
  }))
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.sortingDepot(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#pupil-learning-dock', () => {
    const {w, level} = game.data;
    const firstLearningDock = level?.docks.find(item => item.group === 'learn');
    if (!w || !firstLearningDock) return null;
    return {x: w.ox + firstLearningDock.x * w.s, y: w.oy + firstLearningDock.y * w.s, w: w.s, h: w.s};
  });
};
K.game(activity);
