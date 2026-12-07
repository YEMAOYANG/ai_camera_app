const makeLevel = (values, gaps, queue, speed, drift) => ({
  queue, speed, drift, listenOnly:true, targetWidth:108, targetHeight:116,
  matches:(heard,drawn)=>heard===drawn,
  targets:values.map((value,index)=>({value,x:gaps[index]}))
});
const levels=[
  makeLevel([1,2,3],[500,640,780],[2,1],356,2),
  makeLevel([3,5,4],[480,640,800],[4,5],380,9),
  makeLevel([5,1,3,2],[420,565,715,860],[3,5,2],410,12)
];
const art={backdrop:'__IMG:marble-background__',frames:['__IMG:marble-sprite__'],sticker:'__IMG:number-sticker__',
  icons:{1:'__IMG:dots-1__',2:'__IMG:dots-2__',3:'__IMG:dots-3__',4:'__IMG:dots-4__',5:'__IMG:dots-5__'}};
const cues=levels.map(({queue})=>({
  goal:'heard-'+queue[0],steps:queue.map(n=>'heard-'+n),hint:'match-hint',hint2:'match-retry',praise:'match-done'
}));
K.ready({title:'听数打点格',sub:'先听目标，从一边逐点数。瞄准对应的格，再发射。'});
K.game(K.gameTemplates.magnetMarbles({levels,art,cues,voiceLead:true,stepVoiceLead:true}));
