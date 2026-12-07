const title = '给雨点儿送角色卡';
const scenePictures = {
  big: '__IMG:drop-big__',
  small: '__IMG:drop-small__',
  empty: '__IMG:empty-station__',
  plants: '__IMG:green-station__',
};
const hints = ['先停回草地上，想想这一步要接人还是送人。', '看亮起的图，再等前面有空路。'];
const routes = [
  {
    pickup: [['big', 3], ['small', 6]],
    drop: [['empty', 5], ['plants', 2]],
    orders: [['big', 'empty']],
    lanes: [{row: 2, speed: 0.82, spacing: 5.8, phase: 0}],
    step: 0.34, hints,
  },
  {
    pickup: [['small', 2], ['big', 6]],
    drop: [['plants', 6], ['empty', 1]],
    orders: [['small', 'plants'], ['big', 'empty']],
    lanes: [{row: 1, speed: -1.16, spacing: 4.7, phase: 1.5}, {row: 3, speed: 1.31, spacing: 4.8, phase: 0.8}],
    step: 0.27, hints,
  },
  {
    pickup: [['big', 1], ['small', 7]],
    drop: [['empty', 6], ['plants', 2]],
    orders: [['big', 'empty'], ['small', 'plants'], ['big', 'empty']],
    lanes: [
      {row: 1, speed: -1.55, spacing: 4.1, phase: 0.7},
      {row: 2, speed: 1.49, spacing: 4.15, phase: 1.4},
      {row: 3, speed: -1.67, spacing: 4.15, phase: 2.1},
    ],
    step: 0.22, hints,
  },
];
const recordings = [
  {goal: 'pick-big', steps: ['pick-big', 'send-empty'], hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise'},
  {goal: 'pick-small', steps: ['pick-small', 'send-plants', 'pick-big', 'send-empty'], hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise'},
  {goal: 'pick-big', steps: ['pick-big', 'send-empty', 'pick-small', 'send-plants', 'pick-big', 'send-empty'], hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise'},
];

K.ready({title, sub: '听要接谁，开到角色卡，再按方形按钮。'});
K.stage().append(K.$('#rain-first-pickup'), K.$('#rain-two-sites'));
const scene = K.gameTemplates.listenDelivery({
  levels: routes,
  cues: recordings,
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    sticker: '__IMG:rain-mic__',
    frames: ['__IMG:rain-truck__', '__IMG:rain-truck-glow__', '__IMG:patrol-truck__'],
    icons: scenePictures,
  },
  doneText: '角色卡都送到了各自要去的地方。',
});
scene.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$('.teach-hl', K.stage())) anchor.classList.remove('teach-hl');
  }
};
K.game(scene);
