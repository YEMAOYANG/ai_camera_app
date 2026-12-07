const pictures = {
  sun: '__IMG:sun__',
  moon: '__IMG:moon__',
  mountain: '__IMG:mountain__',
  river: '__IMG:river__',
  'char-sun': '__IMG:glyph-sun__',
  'char-moon': '__IMG:glyph-moon__',
  'char-mountain': '__IMG:glyph-mountain__',
  'char-river': '__IMG:glyph-river__',
};
const pairs = [
  ['sun', 'char-sun'],
  ['moon', 'char-moon'],
  ['mountain', 'char-mountain'],
  ['river', 'char-river'],
];
const cues = {
  goal: 'marble-goal',
  hint: 'marble-hint',
  hint2: 'marble-help',
  praise: 'marble-praise',
};
const hints = [
  '先看弹珠里的轮廓，再认上方的字牌。',
  '认出字，再把发射器慢慢转向亮起来的那张。',
];

K.ready({ title: '弹珠给图找字', sub: '左右对准字牌，再按发射按钮。' });
const gallery = K.gameTemplates.magnetMarbles({
  art: { icons: pictures, sticker: '__IMG:sun__' },
  voiceLead: true,
  cues: [cues, cues, cues],
  doneText: '自然展台的图和字都配好了。',
  levels: [
    {
      targets: [
        { x: 390, value: 'char-moon' },
        { x: 640, value: 'char-sun' },
        { x: 890, value: 'char-mountain' },
      ],
      queue: ['sun'], pairs, hints,
      speed: 420, drift: 0, targetWidth: 160, targetHeight: 118,
    },
    {
      targets: [
        { x: 380, value: 'char-mountain' },
        { x: 640, value: 'char-sun' },
        { x: 900, value: 'char-moon' },
      ],
      queue: ['moon', 'mountain'], pairs, hints,
      speed: 460, drift: 10, targetWidth: 150, targetHeight: 114,
    },
    {
      targets: [
        { x: 350, value: 'char-sun' },
        { x: 540, value: 'char-river' },
        { x: 730, value: 'char-moon' },
        { x: 920, value: 'char-mountain' },
      ],
      queue: ['river', 'moon', 'mountain'], pairs, hints,
      speed: 500, drift: 14, targetWidth: 142, targetHeight: 110,
    },
  ],
});
gallery.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$('.teach-hl', K.stage())) anchor.classList.remove('teach-hl');
  }
};
K.game(gallery);
