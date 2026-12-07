const title = '把物品送到同类样品旁';
const sub = '看当前物品是做什么的，瞄准用途相近的一类。';
const levels = [
  {samples:['car','shirt','pencil'],queue:['hat','book'],pairs:[['hat','shirt'],['book','pencil']],speed:392,drift:0},
  {samples:['ball','book','hat'],queue:['car','pencil'],pairs:[['car','ball'],['pencil','book']],speed:421,drift:8},
  {samples:['shirt','car','pencil'],queue:['book','hat','ball'],pairs:[['book','pencil'],['hat','shirt'],['ball','car']],speed:454,drift:14},
].map(({samples,queue,pairs,speed,drift})=>({targets:samples.map((value,i)=>({x:350+i*280,value})),queue,pairs,speed,drift,targetWidth:156,targetHeight:108}));
const icons={'book':'__IMG:book__','pencil':'__IMG:pencil__','shirt':'__IMG:shirt__','hat':'__IMG:hat__','ball':'__IMG:ball__','car':'__IMG:car__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
K.game(K.gameTemplates.magnetMarbles({levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons}}));
