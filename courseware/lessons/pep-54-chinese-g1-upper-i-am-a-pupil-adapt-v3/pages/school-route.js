const config = {
  title: '开泡泡车接上学照片',
  sub: '听清先后，把照片一路接起来。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    backdrop: '__IMG:school-route-backdrop__',
    sticker: '__IMG:school-sticker__',
    frames: ['__IMG:school-rover__', '__IMG:school-rover-move__'],
    icons: {
      A: '__IMG:route-home-pack__', B: '__IMG:route-leave-home__',
      C: '__IMG:route-at-school__'
    }
  },
  levels: [
    {map: ['#########', '#S.A.B.E#', '#......##', '#.....C.#', '#########'], step: .34},
    {map: ['#########', '#S...C.E#', '#....#..#', '#A...B..#', '#.......#', '#########'],
      step: .29, patrols: [{y: 4, from: 2, to: 6, speed: .85}]},
    {map: ['###########', '#S..A.+..E#', '#.##.####.#', '#C.......B#', '#.........#', '###########'],
      step: .25, patrols: [{y: 4, from: 2, to: 7, speed: 1.1}]}
  ].map(level => ({...level, route: ['A', 'B', 'C'], listenOnly: true})),
  cues: Array.from({length: 3}, () => ({
    steps: ['route-pack', 'route-door', 'route-school', 'route-flag'],
    goal: 'route-pack', hint: 'route-hint', hint2: 'route-help', praise: 'route-praise'
  }))
};
K.ready({title: config.title, sub: config.sub});
const activity = K.gameTemplates.bubbleMaze(config);
const originalSetup = activity.setup;
activity.setup = game => {
  originalSetup(game);
  game.follow('#pupil-route-listen', () => ({x: 605, y: 18, w: 70, h: 58}));
};
const originalDraw = activity.draw;
const earnedPhotos = K.$('#pupil-route-photos');
let shownProgress = '';
activity.draw = (game, canvas) => {
  originalDraw(game, canvas);
  const {w, level} = game.data;
  if (!w || !level) return;
  const progress = level.route.slice(0, w.i).join('');
  if (progress === shownProgress) return;
  shownProgress = progress;
  earnedPhotos.replaceChildren(...[...progress].map(key => {
    const photo = document.createElement('img');
    photo.src = config.art.icons[key];
    photo.alt = '';
    return photo;
  }));
};
K.game(activity);
