function marble(world, level) {
    const used = world.targets.filter(target => target.used);
    if (!world.i || !world.locked?.used || used.length !== world.i) return null;
    const left = level.queue[world.i - 1];
    const right = world.locked.value;
    const result = level.forms[left]?.[right];
    return result ? {left, right, result} : null;
  }


function drawResultCard(ctx, {x, y, width}, text) {
    ctx.fillStyle = '#fff6e4';
    ctx.fillRect(x, y, width, 120);
    ctx.strokeStyle = '#456951';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, width, 120);
    ctx.fillStyle = '#203f2c';
    ctx.font = 'bold 64px PingFang SC, Microsoft YaHei, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y + 62);
  }


function renderMarble(game, ctx) {
    const world = game.data?.w;
    const level = game.data?.level;
    if (!world || !level) return;
    const recent = marble(world, level);
    if (!recent) return;
    drawResultCard(ctx, {x: 438, y: 300, width: 404}, recent.left + '＋' + recent.right.replace(/-.*/, '') + '→' + recent.result);
  }


const marbleLevels = [
  {speed: 422, drift: 0, queue:['讠','忄'],
    forms:{'讠':{'青-request':'请'},'忄':{'青-feeling':'情'}},
    values:['可','青-request','青-feeling','月'], xs:[320,640,815,960]},
  {speed: 460, drift: 7, queue:['日','氵'],
    forms:{'日':{'青-sun':'晴'},'氵':{'青-water':'清'}},
    values:['青-water','月','青-sun','可'], xs:[315,490,665,930]},
  {speed: 498, drift: 14, queue:['亻','氵','日'],
    forms:{'亻':{'木':'休'},'氵':{'可':'河'},'日':{'月':'明'}},
    values:['青','木','可','月'], xs:[315,500,700,945]},
].map(({speed,drift,queue,forms,values,xs}) => ({
  speed,drift,queue,forms,targetWidth:148,targetHeight:126,
  targets:values.map((value,i)=>({value,x:xs[i]})),
  // Shared matching rule receives actual moving target value and launch part.
  // Distinct context clues can carry the same right-hand character.
  matches:(left,right)=>Boolean(forms[left]?.[right]),
  hints:['听清这一次是什么事。','先看弹珠口，再调整瞄准方向。'],
}));
const marbleConfig = {
  title:'让偏旁碰到正确的部件', sub:'听具体情形，找到有对应图线索的右半。',
  art:{backdrop:'__IMG:marbles-backdrop__',sticker:'__IMG:stage-sticker__',icons:{
    '青-request':'__IMG:marble-request__','青-feeling':'__IMG:marble-feeling__',
    '青-sun':'__IMG:marble-sun__','青-water':'__IMG:marble-water__',
    '青':'__IMG:qing-diagram__','木':'__IMG:wood-diagram__',
    '可':'__IMG:ke-diagram__','月':'__IMG:moon-diagram__',
  }},
  levels:marbleLevels, voiceLead:true, stepVoiceLead:true,
  cues:marbleLevels.map((_,i)=>({goal:'goal-'+(i+1),hint:'hint',hint2:'help',praise:'praise',
    steps:[['request','feeling'],['sun','water'],['rest','river','bright']][i]})),
};
if (typeof module !== 'undefined') module.exports = {marbleLevels, marbleConfig, marble};
if (typeof K !== 'undefined') {
  K.ready({title:marbleConfig.title,sub:marbleConfig.sub});
  const marbleActivity=K.gameTemplates.magnetMarbles(marbleConfig);
  marbleActivity.drawTop = renderMarble;
  K.game(marbleActivity);
}
