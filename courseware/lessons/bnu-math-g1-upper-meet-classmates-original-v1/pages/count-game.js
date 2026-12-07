K.ready({title:'帮值日生取刚好的文具',sub:'数一整串，再看篮里剩几个空位。'});
const hints = ['先数这一串有几个。','看篮里还有几个空位。'];
const cues = {goal:'count-goal',hint:'count-hint',hint2:'count-help',praise:'count-praise'};
K.game(K.gameTemplates.orchardCatch({
  voiceLead:true, cues:[cues,cues,cues],
  art:{backdrop:'__IMG:game-classroom__',frames:['__IMG:school-cart__'],sticker:'__IMG:class-sticker__',
    icons:{fruit:'__IMG:pencil-token__'}},
  levels:[
    {capacity:[3,2],batches:[[2,1],[2,0],[1,2]],seconds:5.8,catchRadius:140,hints},
    {capacity:[4,3],batches:[[3,1],[2,2],[2,0]],seconds:5.2,catchRadius:134,hints},
    {capacity:[5,4],batches:[[2,1],[4,0],[3,2]],seconds:4.9,catchRadius:128,hints}
  ],
  doneText:'两个篮子都刚好装满。'
}));
