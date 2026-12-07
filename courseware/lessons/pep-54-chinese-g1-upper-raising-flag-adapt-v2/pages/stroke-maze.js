const route = ['A', 'B', 'C'];
const steps = ['maze-across', 'maze-down', 'maze-hook', 'maze-exit'];
const config = {
  title: '开小车接笔画',
  sub: '按箭头开车。先横，再斜，最后接小钩。',
  doneText: '横、斜、钩接成连续的一笔。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:schoolyard-base__',
    frames: ['__IMG:play-rover__', '__IMG:play-rover-active__'],
    sticker: '__IMG:wind-grid__',
    icons: {A: '__IMG:maze-across__', B: '__IMG:maze-down__', C: '__IMG:maze-hook__'}
  },
  levels: [
    {map: ['#########', '#SA....E#', '#..#.#..#', '#..B.C..#', '#########'], route, step: .34},
    {map: ['#########', '#S.C...E#', '#...#+..#', '#B....A.#', '#.......#', '#########'], route, step: .29,
      patrols: [{y: 4, from: 2, to: 6, speed: 1}]},
    {map: ['###########', '#S.C..+..E#', '#.#.###.#.#', '#A........#', '#...B.....#', '###########'], route, step: .25,
      patrols: [{y: 3, from: 2, to: 7, speed: 1.3}]}
  ].map(level => ({...level, listenOnly: true})),
  cues: Array.from({length: 3}, () => ({
    steps, goal: steps[0], hint: 'maze-hint', hint2: 'maze-more', praise: 'maze-praise'
  }))
};

K.ready({title: config.title, sub: config.sub, img: '__IMG:ceremony-school__'});
K.game(K.gameTemplates.bubbleMaze(config));
