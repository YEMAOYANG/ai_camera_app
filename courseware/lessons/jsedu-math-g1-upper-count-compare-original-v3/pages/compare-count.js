const levels = [
  {start:3,seconds:.78,display:'dots',walls:[],rounds:[
    {relation:'gt',foods:[[5,3,5],[7,4,2]]},{relation:'gt',foods:[[7,2,7],[3,3,4]]}
  ]},
  {start:7,seconds:.69,display:'dots',walls:[[3,2],[3,3]],rounds:[
    {relation:'lt',foods:[[5,3,6],[7,2,8],[2,3,9]]},{relation:'lt',foods:[[4,2,4],[7,3,6],[8,1,10]]}
  ]},
  {start:4,seconds:.59,display:'dots',walls:[[1,2],[2,2]],rounds:[
    {relation:'eq',foods:[[5,3,4],[7,2,6],[3,4,2]]},{relation:'gt',foods:[[5,3,8],[7,2,4],[3,4,3]]}
  ]}
];
const art = {backdrop:'__IMG:snake-background__',frames:['__IMG:snake-sprite__'],sticker:'__IMG:count-sticker__'};
const calls = ['more','less','same'];
const cues = levels.map(({rounds}, index) => ({
  goal:calls[index], steps:rounds.map(({relation})=>({gt:'more',lt:'less',eq:'same'})[relation]),
  hint:'compare-pairs',hint2:'compare-recheck',praise:'compare-done'
}));
K.ready({title:'给小蛇找合适的数量',sub:'先听多、少或一样多，再看当前参照。'});
K.game(K.gameTemplates.compareSnake({levels,art,cues,voiceLead:true,stepVoiceLead:true}));
