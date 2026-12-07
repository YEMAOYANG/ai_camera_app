K.ready({
  title: '果子数量弹珠',
  sub: '数清果子，再向相应的字牌发射。',
  img: '__IMG:game-garden__'
});

const fruitPictures = {
  'count-one': '__IMG:count-one__',
  'count-two': '__IMG:count-two__',
  'count-three': '__IMG:count-three__',
  'count-four': '__IMG:count-four__',
  'count-five': '__IMG:count-five__'
};
const numberPictures = {
  'number-one': '__IMG:number-one__',
  'number-two': '__IMG:number-two__',
  'number-three': '__IMG:number-three__',
  'number-four': '__IMG:number-four__',
  'number-five': '__IMG:number-five__'
};
const countToNumber = [
  ['count-one', 'number-one'],
  ['count-two', 'number-two'],
  ['count-three', 'number-three'],
  ['count-four', 'number-four'],
  ['count-five', 'number-five']
];

const activity = K.gameTemplates.magnetMarbles({
  art: {
    backdrop: '__IMG:game-garden__',
    sticker: '__IMG:sticker__',
    frames: ['__IMG:fruit__'],
    icons: {...fruitPictures, ...numberPictures}
  },
  levels: [
    {queue: ['count-two', 'count-one'], pairs: countToNumber, speed: 356, drift: 0, targetWidth: 190, targetHeight: 126,
      targets: [{x: 480, value: 'number-one'}, {x: 800, value: 'number-two'}]},
    {queue: ['count-three', 'count-four'], pairs: countToNumber, speed: 438, drift: 8, targetWidth: 180, targetHeight: 120,
      targets: [{x: 393, value: 'number-three'}, {x: 640, value: 'number-two'}, {x: 871, value: 'number-four'}]},
    {queue: ['count-five', 'count-four', 'count-one'], pairs: countToNumber, speed: 532, drift: 16, targetWidth: 170, targetHeight: 116,
      targets: [{x: 370, value: 'number-one'}, {x: 550, value: 'number-four'},
        {x: 730, value: 'number-two'}, {x: 910, value: 'number-five'}]}
  ],
  cues: [
    {steps: ['m-two', 'm-one'], goal: 'm-two', hint: 'm-hint', hint2: 'm-help', praise: 'm-win'},
    {steps: ['m-three', 'm-four'], goal: 'm-three', hint: 'm-hint', hint2: 'm-help', praise: 'm-win'},
    {steps: ['m-five', 'm-four', 'm-one'], goal: 'm-five', hint: 'm-hint', hint2: 'm-help', praise: 'm-win'}
  ],
  voiceLead: true,
  stepVoiceLead: true
});

async function registerNumberPictures() {
  const images = {};
  await Promise.all(Object.entries({...fruitPictures, ...numberPictures}).map(async ([key, url]) => {
    const image = new Image();
    image.src = url;
    await image.decode();
    images[key] = image;
  }));

  const setup = activity.setup;
  activity.setup = function (game) {
    setup(game);
    game.follow('#lesson-task', () => ({x: 530, y: 68, w: 220, h: 116}));
  };

  const draw = activity.draw;
  activity.draw = function (game, context) {
    draw(game, context);
    const world = game.data?.w;
    const level = game.data?.level;
    if (!world || !level || !['play', 'between'].includes(game.state)) return;

    const held = game.autoLoop && game.state === 'between' && world.i > 0;
    const key = level.queue[held ? world.i - 1 : world.i];
    const picture = images[key];
    if (!picture) return;

    Classic.box(context, 518, 68, 244, 117, 18, '#fff4d9');
    context.drawImage(picture, 530, 74, 220, 102);
    if (held && world.locked) {
      const written = images[world.locked.value];
      if (!written) return;
      Classic.box(context, 370, 377, 540, 160, 20, '#d4e8d1');
      context.drawImage(picture, 392, 394, 258, 126);
      context.drawImage(written, 687, 394, 180, 126);
    }
  };
  K.game(activity);
}

registerNumberPictures().catch(error => {
  K.errs.push('number picture readiness: ' + String(error?.message || error));
});
