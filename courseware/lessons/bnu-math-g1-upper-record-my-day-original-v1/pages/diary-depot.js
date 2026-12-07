const item = (x,y,token,group) => ({x,y,token,group});
const dock = (x,y,sample,group) => ({x,y,sample,group});
const levels = [
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[item(3,3,'event-breakfast','seven'),item(5,3,'event-reading','nine')],
   docks:[dock(3,4,'seven','seven'),dock(5,4,'nine','nine')],step:.30},
  {map:['########','#......#','#..S...#','#......#','#......#','########'],
   items:[item(2,3,'event-watering','four-half'),item(5,3,'event-music','eight-half')],
   docks:[dock(5,4,'four-half','four-half'),dock(2,4,'eight-half','eight-half')],step:.26},
  {map:['#########','#.......#','#...S...#','#.......#','#.......#','#########'],
   items:[item(2,2,'event-snack','five'),item(4,3,'event-phone','five-half'),item(6,2,'event-reading','nine')],
   docks:[dock(2,4,'five','five'),dock(4,4,'five-half','five-half'),dock(6,4,'nine','nine')],step:.24}
];
const icons = {
  'event-breakfast':'__IMG:event-breakfast__','event-reading':'__IMG:event-reading__',
  'event-watering':'__IMG:event-watering__','event-music':'__IMG:event-music__',
  'event-snack':'__IMG:event-snack__','event-phone':'__IMG:event-phone__',
  seven:'__IMG:seven__',nine:'__IMG:nine__',five:'__IMG:five__',
  'four-half':'__IMG:four-half__','eight-half':'__IMG:eight-half__','five-half':'__IMG:five-half__'
};
const cues = levels.map(() => ({goal:'goal',hint:'hint',hint2:'retry',praise:'praise'}));
K.ready({title:'把活动送到对应时刻',sub:'读活动卡，再推给表示同一时刻的钟面。'});
K.game(K.gameTemplates.sortingDepot({levels,art:{icons,backdrop:'__IMG:workroom__'},cues,voiceLead:true}));
