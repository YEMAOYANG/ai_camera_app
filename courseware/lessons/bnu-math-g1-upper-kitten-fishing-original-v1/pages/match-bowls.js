const title = '把鱼盒送到数字牌';
const sub = '数清盒里的鱼，再把弹珠送到对应数字。';
const levels = [
  { order:[0, 1, 2], queue:[1, 0], speed:410, drift:0 },
  { order:[2, 0, 3], queue:[0, 3], speed:435, drift:8 },
  { order:[1, 3, 0, 2], queue:[3, 0, 2], speed:454, drift:14 },
].map(({order, queue, speed, drift}) => ({
  targets:order.map((n,i)=>({x:order.length===4?350+190*i:380+260*i,value:'digit-'+n})),
  queue:queue.map(n=>'bowl-'+n), pairs:order.map(n=>['bowl-'+n,'digit-'+n]),
  targetWidth:154, targetHeight:112, speed, drift,
}));
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
K.game(K.gameTemplates.magnetMarbles({levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons:{
  'bowl-0':'__IMG:bowl-0__','bowl-1':'__IMG:bowl-1__','bowl-2':'__IMG:bowl-2__','bowl-3':'__IMG:bowl-3__',
  'digit-0':'__IMG:digit-0__','digit-1':'__IMG:digit-1__','digit-2':'__IMG:digit-2__','digit-3':'__IMG:digit-3__',
}}}));
