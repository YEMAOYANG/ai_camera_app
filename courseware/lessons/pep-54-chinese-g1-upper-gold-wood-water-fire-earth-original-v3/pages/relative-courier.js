K.ready({
  title: '纸雀送信看上下',
  sub: '先找红旗，再看要送它上面还是下面。',
  img: '__IMG:game-stations__'
});

const activity = K.gameTemplates.windCourier({
  art: {
    backdrop: '__IMG:game-stations__',
    sticker: '__IMG:sticker__',
    frames: ['__IMG:paper-bird__']
  },
  levels: [
    {speed: 143, tolerance: 60, legs: [{ref: 1, shift: -1}, {ref: 1, shift: 1}]},
    {speed: 174, tolerance: 55, legs: [{ref: 0, shift: 1}, {ref: 2, shift: -1}, {ref: 1, shift: 1}]},
    {speed: 215, tolerance: 48, legs: [{ref: 1, shift: -1}, {ref: 2, shift: -1}, {ref: 0, shift: 1}]}
  ],
  cues: [
    {steps: ['w-up', 'w-down'], goal: 'w-up', hint: 'w-hint', hint2: 'w-help', praise: 'w-win'},
    {steps: ['w-down', 'w-up', 'w-down'], goal: 'w-down', hint: 'w-hint', hint2: 'w-help', praise: 'w-win'},
    {steps: ['w-up', 'w-up', 'w-down'], goal: 'w-up', hint: 'w-hint', hint2: 'w-help', praise: 'w-win'}
  ],
  voiceLead: true,
  stepVoiceLead: true
});

const stationCenters = [213, 350, 487];

function courierLeg(game) {
  const world = game.data?.w;
  const level = game.data?.level;
  if (!world || !level) return null;
  const held = game.autoLoop && game.state === 'between' && world.i > 0;
  const index = held ? world.i - 1 : world.i;
  return {world, level, index, held, task: level.legs[index] || level.legs.at(-1)};
}

async function registerReferencePicture() {
  const flag = new Image();
  flag.src = '__IMG:reference-flag__';
  await flag.decode();

  const setup = activity.setup;
  activity.setup = function (game) {
    setup(game);
    game.follow('#lesson-reference', () => {
      const current = courierLeg(game);
      return current ? {x: 896, y: stationCenters[current.task.ref] - 52, w: 188, h: 102} : null;
    });
  };

  const draw = activity.draw;
  activity.draw = function (game, context) {
    const current = courierLeg(game);
    let view = game;
    if (current?.held) {
      view = {...game};
      view.data = {...game.data, w: {...current.world, i: current.index}};
    }
    draw(view, context);
    if (!current || !['play', 'between'].includes(game.state)) return;

    const {task, held} = current;
    const mark = stationCenters[task.ref];
    Classic.box(context, 931, mark - 35, 117, 70, 16, '#f4d8b0');
    context.drawImage(flag, 956, mark - 32, 70, 64);
    if (held) {
      const found = stationCenters[task.ref + task.shift];
      context.save();
      context.strokeStyle = '#e7aa4d';
      context.lineWidth = 12;
      context.beginPath();
      context.roundRect(888, found - 46, 200, 92, 22);
      context.stroke();
      context.restore();
    }
  };
  K.game(activity);
}

registerReferencePicture().catch(error => {
  K.errs.push('reference picture readiness: ' + String(error?.message || error));
});
