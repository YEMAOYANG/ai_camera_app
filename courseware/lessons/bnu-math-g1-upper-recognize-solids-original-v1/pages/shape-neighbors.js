K.ready({title:'找整体外形相同的一类',sub:'看参照物的整个立体形状，再转向同类物。'});
const groups = {'long-box':'cuboid','flat-box':'cuboid','cube-olive':'cube','cube-red':'cube',
  'cylinder-up':'cylinder','cylinder-side':'cylinder','sphere-peach':'sphere','sphere-jade':'sphere'};
const icons = {'long-box':'__IMG:long-box__','flat-box':'__IMG:flat-box__',
  'cube-olive':'__IMG:cube-olive__','cube-red':'__IMG:cube-red__',
  'cylinder-up':'__IMG:cylinder-up__','cylinder-side':'__IMG:cylinder-side__',
  'sphere-peach':'__IMG:sphere-peach__','sphere-jade':'__IMG:sphere-jade__'};
const cue={goal:'goal',hint:'hint',hint2:'retry',praise:'praise'};
const hints=['看整个立体的形状。','先回安全起点，再比一比平面和曲面。'];
const match = foods => ({relation:'match',foods});
const levels = [
  {start:'cylinder-up',seconds:.88,rounds:[match([[5,3,'cylinder-side'],[2,2,'sphere-jade'],[7,2,'long-box']])]},
  {start:'cube-olive',seconds:.83,rounds:[match([[5,3,'cube-red'],[3,2,'flat-box'],[8,3,'cylinder-side']])]},
  {start:'sphere-jade',seconds:.79,rounds:[match([[5,3,'sphere-peach'],[2,2,'cube-olive']]),match([[5,2,'sphere-jade'],[8,3,'cylinder-up']])]},
].map(level=>({...level,groups,hints}));
K.game(K.gameTemplates.compareSnake({levels,art:{icons},voiceLead:true,cues:levels.map(() => cue),
  doneText:'选到的东西和参照是同一类立体图形。'}));
