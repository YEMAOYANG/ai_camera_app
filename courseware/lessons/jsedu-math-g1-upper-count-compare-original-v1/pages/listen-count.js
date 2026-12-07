const targets = (values, spots) => values.map((value, index) => ({x: spots[index], value}));
const common = {
  listenOnly: true, targetWidth: 104, targetHeight: 120,
  matches: (token, count) => token === count,
  targetFallbackCounts: Object.fromEntries(Array.from({length: 10}, (_, i) => [i+1,i+1]))
};
const levels = [
  {...common, queue: [4,2], targets: targets([4,3,2], [501,640,779]), speed: 348, drift: 3},
  {...common, queue: [6,7], targets: targets([5,7,6], [495,640,785]), speed: 386, drift: 10},
  {...common, queue: [9,10,8], targets: targets([8,10,9,7], [425,565,715,855]), speed: 416, drift: 16},
];
const icons = {
  2:'__IMG:dots-2__',3:'__IMG:dots-3__',4:'__IMG:dots-4__',5:'__IMG:dots-5__',
  6:'__IMG:dots-6__',7:'__IMG:dots-7__',8:'__IMG:dots-8__',9:'__IMG:dots-9__',
  10:'__IMG:dots-10__'
};
const art = {icons,backdrop:'__IMG:marble-background__',frames:['__IMG:marble-sprite__'],sticker:'__IMG:count-sticker__'};
const cues = levels.map(({queue}) => ({
  goal:'count-'+queue[0],steps:queue.map(value=>'count-'+value),
  hint:'count-replay',hint2:'count-check-again',praise:'count-done'
}));
K.ready({title:'听数打中展台',sub:'听清目标数。数清每块图，再发射。'});
K.game(K.gameTemplates.magnetMarbles({levels,art,cues,voiceLead:true,stepVoiceLead:true}));
