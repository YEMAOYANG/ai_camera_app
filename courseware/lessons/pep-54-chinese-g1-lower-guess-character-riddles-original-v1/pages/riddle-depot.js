function depot(world, level) {
    const width = level.map[0].length;
    return level.items.map((item, index) => {
      const position = world.state.items[index];
      const dock = position < 0 && level.docks.find(cell =>
        width * cell.y + cell.x === -position - 1);
      return {part: item.token, placed: dock?.group === item.group};
    });
  }


function drawResultCard(ctx, {x, y, width}, text) {
    ctx.fillStyle = '#fff6e4';
    ctx.fillRect(x, y, width, 120);
    ctx.strokeStyle = '#456951';
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, width, 120);
    ctx.fillStyle = '#203f2c';
    ctx.font = 'bold 76px PingFang SC, Microsoft YaHei, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x + width / 2, y + 62);
  }


function renderDepot(game, ctx) {
    const world = game.data?.w;
    const level = game.data?.level;
    if (!world || !level) return;
    const placed = depot(world, level);
    for (const [i, item] of placed.entries()) {
      drawResultCard(ctx, {x: 495 + i * 124, y: 73, width: 118}, item.placed ? item.part : (i === 0 ? '左' : '右'));
    }
    if (placed.every(item => item.placed)) drawResultCard(ctx, {x: 743, y: 73, width: 118}, level.result);
  }


const depotMaps = [
  ['########', '#......#', '#.S....#', '#......#', '#......#', '########'],
  ['########', '#......#', '#.S....#', '#...#..#', '#......#', '########'],
  ['#########', '#.......#', '#.S.....#', '#.......#', '#...#...#', '#.......#', '#########'],
];
const depotLevels = [
  {parts: ['禾', '火'], clues: ['rain-seedling', 'quenched-fire'], result: '秋',
    cards: [[3, 2], [3, 3]], slots: [[4, 2], [6, 3]]},
  {parts: ['亻', '木'], clues: ['rest-person', 'rest-tree'], result: '休',
    cards: [[3, 2], [3, 4]], slots: [[5, 2], [6, 4]]},
  {parts: ['日', '月'], clues: ['sun-diagram', 'moon-diagram'], result: '明',
    cards: [[3, 2], [3, 5]], slots: [[6, 2], [7, 5]]},
].map(({parts, clues, result, cards, slots}, index) => {
  const side = ['left', 'right'];
  return {map: depotMaps[index], result, step: 0.24 + 0.025 * index,
    items: cards.map(([x,y], i) => ({x,y,token:parts[i],group:side[i]})),
    docks: slots.map(([x,y], i) => ({x,y,sample:clues[i],group:side[i]})),
    hints: ['先看看这张卡和空格旁的图。', '从卡另一边推向合适的图。']};
});
const depotConfig = {
  title:'按线索送部件', sub:'看图找左右位置，从卡片另一侧推。',
  art: {backdrop:'__IMG:depot-backdrop__', sticker:'__IMG:stage-sticker__',
    frames:['__IMG:riddle-cart__'], icons:{
      'rain-seedling':'__IMG:rain-seedling__', 'quenched-fire':'__IMG:quenched-fire__',
      'rest-person':'__IMG:rest-person__', 'rest-tree':'__IMG:rest-tree__',
      'sun-diagram':'__IMG:sun-diagram__', 'moon-diagram':'__IMG:moon-diagram__',
    }},
  levels:depotLevels, voiceLead:true,
  cues:depotLevels.map((_, i) => ({goal:'goal-'+(i+1),hint:'hint',hint2:'help',praise:'praise'})),
};
if (typeof module !== 'undefined') module.exports = {depotLevels, depotConfig, depot};
if (typeof K !== 'undefined') {
  K.ready({title:depotConfig.title,sub:depotConfig.sub});
  const depotActivity=K.gameTemplates.sortingDepot(depotConfig);
  depotActivity.drawTop = renderDepot;
  const game = K.game(depotActivity);
  game.follow('#depot-left-slot', current => {
    const world = current.data?.w;
    const dock = current.data?.level?.docks[0];
    if (!world || !dock) return null;
    return {x: world.ox + dock.x * world.s, y: world.oy + dock.y * world.s, w: world.s, h: world.s};
  });
}
