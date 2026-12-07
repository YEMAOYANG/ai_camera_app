const title='把空鱼盒分出来';
const sub='绕到鱼盒后面，按有没有鱼送到对应的托盘。';
const group = n => n === 0 ? 'empty' : 'fish';
const box = (x,y,n)=>({x,y,token:'bowl-'+n,group:group(n)});
const tray = (x,y,n)=>({x,y,sample:'tray-'+n,group:group(n)});
const levels=[
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[box(3,3,1),box(5,3,0)],docks:[tray(3,4,2),tray(5,4,0)],step:.28},
  {map:['########','#....S.#','#......#','#..#...#','#......#','########'],
   items:[box(2,2,0),box(5,4,3)],docks:[tray(2,4,0),tray(6,4,1)],step:.23},
  {map:['#########','#...S...#','#....#..#','#.......#','#.......#','#########'],
   items:[box(2,2,2),box(4,2,1),box(6,3,0)],docks:[tray(2,4,1),tray(4,4,3),tray(7,3,0)],step:.19},
];
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
K.game(K.gameTemplates.sortingDepot({levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons:{
  'bowl-0':'__IMG:bowl-0__','bowl-1':'__IMG:bowl-1__','bowl-2':'__IMG:bowl-2__','bowl-3':'__IMG:bowl-3__',
  'tray-0':'__IMG:tray-0__','tray-1':'__IMG:tray-1__','tray-2':'__IMG:tray-2__','tray-3':'__IMG:tray-3__',
}}}));
