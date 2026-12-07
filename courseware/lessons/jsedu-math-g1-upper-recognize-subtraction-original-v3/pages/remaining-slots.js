const level = (capacity, batches, seconds) => ({capacity,batches,seconds,catchRadius:140,wind:0});
const levels = [
  level([4,1], [[3,1],[1,2],[1,0]], 3.8),
  level([2,4], [[2,2],[3,0],[1,1]], 3.55),
  level([4,3], [[2,0],[3,1],[2,2]], 3.4)
];
const teacherLevel = level([5,1], [[3,1],[2,2],[1,0]], 3.8);
const playerLevel = levels[0];
const config = {
  levels,
  art:{backdrop:'__IMG:game-maze-background__', icons:{fruit:'__IMG:catch-fruit__'}},
  cues: levels.map(() => ({hint:'hint',hint2:'help',praise:'praise'}))
};
K.ready({title:'接完一串，还空几格？', img:config.art.backdrop});
K.game(K.gameTemplates.orchardCatch(config));
const prepare = K.onState;
K.onState = state => {
  if (state.demo === true) levels[0] = teacherLevel;
  if (state.demo === false) levels[0] = playerLevel;
  prepare(state);
};
