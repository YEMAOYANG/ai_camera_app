// Independent Leaf V5 presentation. Approved sortingDepot/v1 alone parks pieces.
const leafSortingConfig = {"levels":[{"map":["########","#......#","#.S....#","#......#","########"],"step":0.3,"items":[{"x":3,"y":2,"token":"ginkgo-new-top","group":"fan"},{"x":3,"y":3,"token":"maize-top","group":"long"}],"docks":[{"x":5,"y":2,"sample":"gold-ginkgo","group":"fan"},{"x":5,"y":3,"sample":"straw-maize","group":"long"}]},{"map":["#########","#.......#","#..#....#","#.S.....#","#.......#","#########"],"step":0.23,"items":[{"x":4,"y":2,"token":"lotus-blade","group":"round"},{"x":4,"y":4,"token":"ginkgo-new-top","group":"fan"},{"x":3,"y":3,"token":"straw-maize","group":"long"}],"docks":[{"x":6,"y":2,"sample":"lotus-blade","group":"round"},{"x":7,"y":4,"sample":"gold-ginkgo","group":"fan"},{"x":6,"y":3,"sample":"maize-top","group":"long"}]},{"map":["##########","#........#","#..#.....#","#.S......#","#....#...#","#........#","##########"],"step":0.19,"items":[{"x":4,"y":3,"token":"gold-ginkgo","group":"fan"},{"x":7,"y":4,"token":"ginkgo-new-top","group":"fan"},{"x":4,"y":2,"token":"maize-top","group":"long"},{"x":4,"y":5,"token":"lotus-blade","group":"round"}],"docks":[{"x":7,"y":3,"sample":"ginkgo-new-top","group":"fan"},{"x":8,"y":4,"sample":"gold-ginkgo","group":"fan"},{"x":8,"y":2,"sample":"straw-maize","group":"long"},{"x":7,"y":5,"sample":"lotus-blade","group":"round"}]}],"voiceLead":true,"doneText":"外轮廓能帮助比较；认植物还要看更多证据。","art":{"sticker":"__IMG:gold-ginkgo__","frames":["__IMG:caddy-still__","__IMG:caddy-moving__"],"icons":{"ginkgo-new-top":"__IMG:ginkgo-view-top__","gold-ginkgo":"__IMG:gold-ginkgo__","maize-top":"__IMG:maize-top__","straw-maize":"__IMG:straw-maize__","lotus-blade":"__IMG:lotus-blade__"}},"cues":[{"goal":"sort-1-goal","hint":"sort-1-hint","hint2":"sort-1-hint2","praise":"sort-1-praise"},{"goal":"sort-2-goal","hint":"sort-2-hint","hint2":"sort-2-hint2","praise":"sort-2-praise"},{"goal":"sort-3-goal","hint":"sort-3-hint","hint2":"sort-3-hint2","praise":"sort-3-praise"}]};

function leafSortingDisplay(world, level, failures) {
  if (!world?.state || world.state.items.length !== level.items.length) throw new Error('Leaf depot world differs from authored level');
  const parked = world.state.items.flatMap((position, index) => position < 0 ? [index] : []);
  const current = world.state.items.findIndex(position => position >= 0);
  return { parked, current, items: level.items.map(item => item.token), samples: level.docks.map(dock => dock.sample),
    hintGroups: failures >= 2 && world.help ? level.docks.flatMap((dock, index) =>
      dock.group === (world.wrongGroup ?? level.items[current]?.group) ? [index] : []) : [] };
}

function leafInstallSortingPictures(spec, config) {
  const root = document.querySelector('#leaf-sort-pictures'); document.body.appendChild(root);
  const items = document.querySelector('#leaf-all-items'), samples = document.querySelector('#sample-dock');
  const current = document.querySelector('#current-leaf'), earned = document.querySelector('#earned-leaf');
  const banks = [];
  function bank(parent) {
    const frame = document.createElement('div'); frame.className = 'leaf-sort-picture'; parent.appendChild(frame);
    const images = Object.entries(config.art.icons).map(([key, src]) => {
      const image = document.createElement('img'); image.src = src; image.alt = ''; image.dataset.leafToken = key;
      image.hidden = true; frame.appendChild(image); return image;
    });
    const value = { frame, images }; banks.push(value); return value;
  }
  const itemBanks = Array.from({ length: 4 }, () => bank(items));
  const sampleBanks = Array.from({ length: 4 }, () => bank(samples));
  const currentBank = bank(current), earnedBank = bank(earned);
  let ready = false, failed;
  Promise.all(banks.flatMap(value => value.images).map(image => image.decode())).then(() => { ready = true; }, error => { failed = error; });
  const show = (value, key) => {
    value.frame.hidden = !key;
    value.images.forEach(image => { image.hidden = image.dataset.leafToken !== key; });
  };
  const update = spec.update, drawTop = spec.drawTop;
  spec.update = (game, dt) => {
    if (failed) throw new Error('Leaf depot picture failed: ' + failed.message);
    if (ready) update(game, dt);
  };
  spec.drawTop = (game, context) => {
    drawTop?.(game, context);
    const world = game.data.w; root.hidden = !world || ['ready', 'done'].includes(game.state);
    if (!world) return;
    const display = leafSortingDisplay(world, game.data.level, game.data.failures);
    itemBanks.forEach((value, index) => { show(value, display.items[index]); value.frame.classList.toggle('leaf-parked', display.parked.includes(index)); });
    sampleBanks.forEach((value, index) => { show(value, display.samples[index]); value.frame.classList.toggle('leaf-help', display.hintGroups.includes(index)); });
    show(currentBank, display.items[display.current]);
    show(earnedBank, display.items[display.parked[0]]); earned.hidden = !display.parked.length;
    root.dataset.actualParked = String(display.parked.length);
    root.dataset.actor = game.auto ? 'teacher-or-autopilot' : 'player';
    const box = K.stage().getBoundingClientRect(), compact = box.width < innerWidth * .85;
    const set = (node, x, y, width, height) => Object.assign(node.style,
      { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
    if (compact) {
      set(items, box.left, Math.max(0, box.top - 34), box.width, 32);
      set(samples, box.left, box.bottom + 1, box.width, Math.max(0, Math.min(34, innerHeight - box.bottom - 2)));
      set(current, box.left - 54, box.top + 4, 50, 49); set(earned, box.left - 54, box.bottom - 51, 50, 48);
    } else {
      set(items, 270, 76, 740, 92); set(samples, 270, 610, 740, 92);
      set(current, 24, 180, 174, 144); set(earned, 1060, 180, 180, 144);
    }
    if (display.parked.length && (!ready || !earnedBank.images.find(image => !image.hidden)?.naturalWidth)) {
      throw new Error('Actually parked leaf has no visible decoded result picture');
    }
  };
  return spec;
}

window.LeafSortingV5 = Object.freeze({ display: leafSortingDisplay });
K.hud({ title: '按外轮廓整理', icon: '', levels: 3 }); K.owl();
K.ready({ title: '把叶送到同类样例旁', sub: '先比轮廓，再站到叶后面，沿通道推过去。' });
K.game(leafInstallSortingPictures(K.gameTemplates.sortingDepot(leafSortingConfig), leafSortingConfig));
document.querySelector('.arc-controls [data-arc-input="action"]').id = 'leaf-undo-control';
