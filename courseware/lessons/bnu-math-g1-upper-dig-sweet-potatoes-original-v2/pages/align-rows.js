K.ready({title: '找能配对的数量圆片', sub: '听方向要求，数参照点阵，再转向符合要求的食物。'});
const cue = {goal:'goal', hint:'hint', hint2:'retry', praise:'praise'};
const hints = ['从左往右数参照点阵。', '回到安全起点，再数一遍食物点阵。'];
const levels = [
  {start:3, relation:'eq', foods:[[5,3,3],[2,2,2],[7,2,5]], seconds:.88},
  {start:4, relation:'gt', foods:[[5,3,6],[3,2,3],[7,1,4]], seconds:.83},
  {start:6, relation:'lt', foods:[[5,3,5],[2,2,6],[7,1,7]], seconds:.78}
].map(({start, relation, foods, seconds}) => ({
  start, display:'dots', seconds, hints, rounds:[{relation,foods}]
}));
K.game(K.gameTemplates.compareSnake({
  voiceLead:true,  art:{backdrop:'__IMG:compare-background__'},
  cues:levels.map(() => cue),
  levels,
  doneText:'先听清关系，再拿数出来的数量跟参照比。'
}));
