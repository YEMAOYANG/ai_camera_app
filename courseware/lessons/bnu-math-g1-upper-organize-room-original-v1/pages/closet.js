const title = '把物品推回同类柜';
const sub = '先看柜上样品的用途，再绕到物品后面推。';
const item = (x,y,token,group)=>({x,y,token,group});
const dock = (x,y,sample,group)=>({x,y,sample,group});
const levels = [
  {map:['########','#......#','#....S.#','#......#','#......#','########'],
   items:[item(5,3,'book','school'),item(2,3,'hat','wear')],
   docks:[dock(5,4,'pencil','school'),dock(2,4,'shirt','wear')],step:.28},
  {map:['########','#..S...#','#......#','#...#..#','#......#','########'],
   items:[item(2,2,'car','play'),item(5,3,'shirt','wear')],
   docks:[dock(2,4,'ball','play'),dock(5,4,'hat','wear')],step:.24},
  {map:['#########','#..S....#','#.....#.#','#.......#','#.......#','#########'],
   items:[item(2,2,'hat','wear'),item(4,2,'pencil','school'),item(6,3,'ball','play')],
   docks:[dock(2,4,'shirt','wear'),dock(4,4,'book','school'),dock(7,3,'car','play')],step:.20},
];
const icons={'book':'__IMG:book__','pencil':'__IMG:pencil__','shirt':'__IMG:shirt__','hat':'__IMG:hat__','ball':'__IMG:ball__','car':'__IMG:car__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
K.ready({title,sub});
K.game(K.gameTemplates.sortingDepot({levels,cues:levels.map(()=>cue),voiceLead:true,art:{icons}}));
