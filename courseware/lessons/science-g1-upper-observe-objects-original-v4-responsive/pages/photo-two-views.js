const rounds = [
  {sample: 'eraser', rate: .55, range: 89, aperture: 153, shots: [1, 0]},
  {sample: 'box', rate: .7, range: 115, aperture: 148, shots: [0, 1]},
  {sample: 'case', rate: .8, range: 145, aperture: 139, shots: [1, 0]},
];
const view = (sample, direction) => sample + '-' + direction;
const icons = {
  'eraser-top': '__IMG:eraser-top__',
  'eraser-side': '__IMG:eraser-side__',
  'box-top': '__IMG:box-top__',
  'box-side': '__IMG:box-side__',
  'case-top': '__IMG:case-top__',
  'case-side': '__IMG:case-side__',
};

const title = '给同一件文具拍两面';
K.ready({title, sub: '先看小图方向，再移动取景框框住文具。等方向一样，按快门。'});
const camera = K.gameTemplates.shutterScout({
  title,
  voiceLead: true,
  stepVoiceLead: true,
  art: {icons},
  levels: rounds.map(({sample, ...motion}) => ({
    ...motion,
    photoViews: {top: view(sample, 'top'), side: view(sample, 'side')},
    hints: ['用箭头移动虚线框。', '等小图和大图方向一样再拍。'],
  })),
  cues: rounds.map(({shots}) => ({
    goal: 'photo-goal',
    steps: shots.map(shot => shot === 1 ? 'photo-top' : 'photo-side'),
    hint: 'photo-hint',
    hint2: 'photo-help',
    praise: 'photo-pass',
  })),
  observation: {
    sceneId: 'scene-photo-two-views',
    trials: {
      'same-object-two-views': {
        top: rounds.map(({sample}) => view(sample, 'top')),
        side: rounds.map(({sample}) => view(sample, 'side')),
      },
    },
  },
});

// Mirror the current request and only the images that the learner actually captured.
const rail = document.getElementById('photo-observation-rail');
// Viewport coordinates belong outside the transformed 1280 × 720 stage.
document.body.append(rail);
let visibleImages = '';
const drawCamera = camera.draw;
camera.draw = (game, context) => {
  drawCamera(game, context);
  const level = game.data.level;
  const photos = game.data.w?.photos ?? [];
  rail.hidden = !level || !['play', 'between'].includes(game.state);
  if (rail.hidden) return;

  const board = game.canvas.getBoundingClientRect();
  const compact = innerWidth <= 640;
  rail.dataset.layout = compact ? 'compact' : 'wide';
  if (compact) {
    rail.style.left = board.left + 'px';
    rail.style.top = Math.max(0, board.top - 34) + 'px';
    rail.style.width = board.width + 'px';
  } else {
    // Wide boards have a clear strip below the level dots and left of the stock preview.
    // The moving subject cannot enter this vertical band under shutterScout's ranges.
    rail.style.left = board.left + board.width * 0.05 + 'px';
    rail.style.top = board.top + board.height * (56 / 720) + 'px';
    rail.style.width = board.width * 0.4 + 'px';
  }

  const currentDirection = level.shots[photos.length];
  const requested = currentDirection === undefined ? [] : [
    {view: level.photoViews[currentDirection === 1 ? 'top' : 'side'], phase: 'target'},
  ];
  const images = requested.concat(photos.map(photo => ({view: photo.view, phase: 'captured'})));
  const signature = JSON.stringify(images);
  if (signature === visibleImages) return;
  visibleImages = signature;
  rail.replaceChildren(...images.map(({view: assetKey, phase}) => {
    const image = document.createElement('img');
    image.src = icons[assetKey];
    image.dataset.phase = phase;
    image.alt = (phase === 'target' ? '待拍：' : '已拍：') +
      (assetKey.endsWith('-top') ? '从上面看' : '从侧面看');
    return image;
  }));
};
K.game(camera);
