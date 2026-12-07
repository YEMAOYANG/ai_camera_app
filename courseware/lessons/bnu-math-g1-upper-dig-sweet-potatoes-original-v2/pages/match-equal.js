K.ready({title: '瞄准一样多的点阵', sub: '把弹珠的两组点合起来数，瞄准总数一样多的靶。'});
const cue = {goal:'goal', hint:'hint', hint2:'retry', praise:'praise'};
const sets = [
  {chip:'split-2-2', match:'dots-4', samples:['dots-3','dots-4','dots-5'], speed:392, drift:0},
  {chip:'split-3-3', match:'dots-6', samples:['dots-6','dots-7','dots-5'], speed:424, drift:8},
  {chip:'split-4-3', match:'dots-7', samples:['dots-8','dots-6','dots-7'], speed:450, drift:14}
];
const art = {backdrop:'__IMG:marble-background__', icons:{
  'split-2-2':'__IMG:split-2-2__', 'split-3-3':'__IMG:split-3-3__', 'split-4-3':'__IMG:split-4-3__',
  'dots-3':'__IMG:dots-3__','dots-4':'__IMG:dots-4__','dots-5':'__IMG:dots-5__',
  'dots-6':'__IMG:dots-6__','dots-7':'__IMG:dots-7__','dots-8':'__IMG:dots-8__'
}};
const levels = sets.map(({chip, match, samples, speed, drift}) => ({
  queue:[chip],
  targets:samples.map((value, index) => ({x:350+280*index, value})),
  pairs:[[chip, match]],
  speed, drift, targetWidth:164, targetHeight:112
}));
K.game(K.gameTemplates.magnetMarbles({levels, art, voiceLead:true, cues:levels.map(() => cue)}));
