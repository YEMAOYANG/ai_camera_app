const icons={4:'__IMG:price-4__',5:'__IMG:price-5__',6:'__IMG:price-6__',7:'__IMG:price-7__',8:'__IMG:price-8__',9:'__IMG:price-9__',10:'__IMG:price-10__',11:'__IMG:price-11__',12:'__IMG:price-12__',13:'__IMG:price-13__',15:'__IMG:price-15__'};
const hints=['先看预算，再算两件价格之和。','看相邻的两件。合起来正好才收成一组。'];
const cue=goal=>({goal,hint:'tiles-hint',hint2:'tiles-help',praise:'tiles-praise'});
K.ready({title:'让两件手作凑够预算',sub:'看预算和价格。左右选落点，两件相邻才会合计。'});
const options=K.gameTemplates.fallingTiles({
 voiceLead:true,art:{backdrop:'__IMG:market-game-yard__',icons,sticker:'__IMG:market-sticker__'},
 cues:[cue('budget-12'),cue('budget-18'),cue('budget-21')],
 levels:[
  {total:12,bottom:[4,null,5,null,null,null],pieces:[8,7],interval:.95,hints},
  {total:18,bottom:[7,null,8,null,6,null],pieces:[11,10,12],interval:.73,hints},
  {total:21,bottom:[9,null,6,null,8,null],pieces:[12,15,13],interval:.6,hints}
 ],doneText:'两件一组，合计对上预算了！'
});
const game=K.game(options);
game.follow('#market-budget',()=>({x:1010,y:122,w:205,h:140}));
game.follow('#market-tile',()=>({x:570,y:102,w:70,h:70}));
