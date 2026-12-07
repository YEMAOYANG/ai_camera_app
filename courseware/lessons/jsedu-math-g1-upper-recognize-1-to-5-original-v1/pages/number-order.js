const levels=[
 {route:[1,2,3],speed:278,prompt:null,platforms:[[70,479,135,'start'],[175,365,78,5],[258,479,112,1],[440,468,114,2],[620,480,110,3],[814,461,110,4]]},
 {route:[2,3,4,5],speed:292,prompt:null,startLabel:'start-one',platforms:[[70,479,135,'start'],[175,365,78,1],[258,479,112,2],[440,468,114,3],[620,480,110,4],[810,458,112,5]]},
 {route:[1,2,3,4,5],speed:308,prompt:null,platforms:[[70,484,135,'start'],[258,479,112,1],[440,468,114,2],[620,480,110,3],[810,458,112,4],[994,480,107,5]]}
];
const icons={1:'__IMG:digit-1__',2:'__IMG:digit-2__',3:'__IMG:digit-3__',4:'__IMG:digit-4__',5:'__IMG:digit-5__','start-one':'__IMG:digit-1__'};
const art={icons,backdrop:'__IMG:hop-background__',frames:['__IMG:hop-idle__','__IMG:hop-run__','__IMG:hop-jump__'],sticker:'__IMG:number-sticker__'};
const cues=[
 {goal:'order-first',hint:'order-hint',hint2:'order-retry',praise:'order-done'},
 {goal:'order-after-one',hint:'order-hint',hint2:'order-retry',praise:'order-done'},
 {goal:'order-first',hint:'order-hint',hint2:'order-retry',praise:'order-done'}
];
K.ready({title:'数字跳台',sub:'看现在站在几，想想下一块。移过去，再跳上去。'});
K.game(K.gameTemplates.platformHop({levels,art,cues,voiceLead:true}));
