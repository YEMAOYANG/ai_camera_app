K.ready({title:'把立体物推到同类样品旁', sub:'先看外形是哪一类，再把物品推给同类样品。'});
const item = (x,y,token,group) => ({x,y,token,group});
const dock = (x,y,sample,group) => ({x,y,sample,group});
const cue = {goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
const levels = [
  {map:['########','#......#','#....S.#','#......#','#......#','########'],
   items:[item(5,3,'cylinder-side','cylinder'),item(2,3,'sphere-jade','sphere')],
   docks:[dock(5,4,'cylinder-up','cylinder'),dock(2,4,'sphere-peach','sphere')],step:.28},
  {map:['########','#..S...#','#......#','#...#..#','#......#','########'],
   items:[item(2,2,'long-box','cuboid'),item(5,3,'cube-red','cube')],
   docks:[dock(2,4,'flat-box','cuboid'),dock(5,4,'cube-olive','cube')],step:.25},
  {map:['#########','#..S....#','#.....#.#','#.......#','#.......#','#########'],
   items:[item(2,2,'cube-olive','cube'),item(4,2,'cylinder-up','cylinder'),item(6,3,'sphere-peach','sphere')],
   docks:[dock(2,4,'cube-red','cube'),dock(4,4,'cylinder-side','cylinder'),dock(7,3,'sphere-jade','sphere')],step:.22},
];
const icons = {'long-box':'__IMG:long-box__','flat-box':'__IMG:flat-box__',
  'cube-olive':'__IMG:cube-olive__','cube-red':'__IMG:cube-red__',
  'cylinder-up':'__IMG:cylinder-up__','cylinder-side':'__IMG:cylinder-side__',
  'sphere-peach':'__IMG:sphere-peach__','sphere-jade':'__IMG:sphere-jade__'};
K.game(K.gameTemplates.sortingDepot({levels,art:{icons},voiceLead:true,cues:levels.map(() => cue)}));
