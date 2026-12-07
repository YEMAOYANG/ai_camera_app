K.ready({title:'听数词，追雪花图卡',sub:'听清要几片，数完再瞄准。'});
K.$('#ready .pic').addEventListener('error',()=>{ K.$('#ready .pic').src = '__IMG:snow-number-strip__'; },{once:true});

const cues = counts => ({
  goal: 'count-' + counts[0], steps: counts.map((key) => 'count-' + key),
  hint: 'count-hint', hint2: 'count-help', praise: 'count-praise'
});
const period1 = [
  {target:'six',cards:['six','seven']}, {target:'seven',cards:['seven','six']}
];
const period2 = [
  {target:'eight',cards:['nine','eight','seven']},
  {target:'nine',cards:['eight','ten','nine']},
  {target:'ten',cards:['ten','eight','nine']}
];
const period3 = [
  {target:'seven',cards:['six','eight','seven']},
  {target:'nine',cards:['nine','ten','eight']},
  {target:'six',cards:['eight','six','seven']},
  {target:'ten',cards:['nine','ten','eight']}
];
const level = (rounds, drift, pace, tolerance) => ({
  rounds, drift, pace, tolerance,
  hints:['按小喇叭听一遍。','从一边开始，一个一个数。']
});

K.game(K.gameTemplates.wordBubbles({
  title:'听数词，追雪花图卡',
  voiceLead:true, stepVoiceLead:true, doneText:'雪花片数和听到的词都配上了！',
  art:{
    backdrop:'__IMG:snow-reeds__', frames:['__IMG:bubbles-boat__'], sticker:'__IMG:bubbles-boat__',
    icons:{six:'__IMG:snow-6__',seven:'__IMG:snow-7__',eight:'__IMG:snow-8__',nine:'__IMG:snow-9__',ten:'__IMG:snow-10__'}
  },
  levels:[level(period1,18,.7,61),level(period2,34,1,54),level(period3,51,1.43,47)],
  cues:[period1,period2,period3].map((rounds) => cues(rounds.map((r) => r.target)))
}));
