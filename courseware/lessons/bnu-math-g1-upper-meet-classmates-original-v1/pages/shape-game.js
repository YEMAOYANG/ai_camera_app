K.ready({title:'跟着同类外形走',sub:'看参照图的边和角，再去找同一类外形。'});
const hints = ['先看右边的参照图。','注意边是直的还是弯的，有没有角。'];
const cues = {goal:'shape-goal',hint:'shape-hint',hint2:'shape-help',praise:'shape-praise'};
const groups = {round:'round','round-small':'round',long:'long','long-upright':'long',tri:'tri'};
const diagrams = {
  round:{kind:'circle',color:'#c14c3c'},'round-small':{kind:'circle',color:'#33705f'},
  long:{kind:'rectangle',color:'#33705f'},'long-upright':{kind:'rectangle',degrees:90,color:'#c14c3c'},
  tri:{kind:'triangle',color:'#d4904a'}
};
const match = foods => ({relation:'match',foods});
K.game(K.gameTemplates.compareSnake({
  voiceLead:true, cues:[cues,cues,cues],
  art:{backdrop:'__IMG:game-board__',frames:['__IMG:paper-train__'],sticker:'__IMG:class-sticker__'},
  levels:[
    {start:'round',seconds:.88,groups,diagrams,hints,rounds:[match([[5,3,'round-small'],[8,3,'long']]),match([[2,2,'tri'],[4,2,'round']])]},
    {start:'long',seconds:.83,groups,diagrams,hints,rounds:[match([[6,3,'long-upright'],[3,3,'round']]),match([[4,3,'long'],[8,3,'tri']])]},
    {start:'long-upright',seconds:.81,groups,diagrams,hints,rounds:[match([[6,3,'long'],[3,3,'round-small']]),match([[6,2,'round'],[4,2,'long-upright']])]}
  ],
  doneText:'参照和选到的图属于同类外形。'
}));
