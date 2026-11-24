const orders = {
  'order-six-yuan': {fen:600, to:'yuan', amounts:['6y'], image:'__IMG:order-six-yuan__'},
  'order-twelve-yuan': {fen:1200, to:'yuan', amounts:['12y'], image:'__IMG:order-twelve-yuan__'},
  'order-yuan-to-jiao': {fen:100, to:'jiao', tokens:['c1y'], image:'__IMG:order-yuan-to-jiao__'},
  'order-jiao-to-fen': {fen:10, to:'fen', tokens:['c1j'], image:'__IMG:order-jiao-to-fen__'},
  'order-jiao-back': {fen:200, to:'yuan', tokens:['c5j','c5j','c5j','c5j'], image:'__IMG:order-jiao-back__'},
  'order-fen-back': {fen:30, to:'jiao', tokens:['c5f','c5f','c5f','c5f','c5f','c5f'], image:'__IMG:order-fen-back__'},
};

const groups = {
  'bundle-six-yuan': {fen:600, unit:'yuan', tokens:['n5y','c1y'], image:'__IMG:bundle-six-yuan__'},
  'bundle-twelve-yuan': {fen:1200, unit:'yuan', tokens:['n10y','c1y','c1y'], image:'__IMG:bundle-twelve-yuan__'},
  'bundle-fifteen': {fen:1500, unit:'yuan', tokens:['n10y','n5y'], image:'__IMG:bundle-fifteen-yuan__'},
  'bundle-ten-jiao': {fen:100, unit:'jiao', tokens:['c5j','c5j'], image:'__IMG:bundle-ten-jiao__'},
  'bundle-ten-fen': {fen:10, unit:'fen', tokens:['c5f','c5f'], image:'__IMG:bundle-ten-fen__'},
  'bundle-six-jiao': {fen:60, unit:'jiao', tokens:['c5j','c1j'], image:'__IMG:bundle-six-jiao__'},
  'bundle-two-yuan': {fen:200, unit:'yuan', tokens:['c1y','c1y'], image:'__IMG:bundle-two-yuan__'},
  'bundle-three-jiao': {fen:30, unit:'jiao', tokens:['c1j','c1j','c1j'], image:'__IMG:bundle-three-jiao__'},
  'bundle-two-jiao': {fen:20, unit:'jiao', tokens:['c1j','n1j'], image:'__IMG:bundle-two-jiao__'},
  'bundle-three-yuan': {fen:300, unit:'yuan', tokens:['c1y','c1y','c1y'], image:'__IMG:bundle-three-yuan__'},
};

const levels = [
  {queue:['order-six-yuan', 'order-twelve-yuan'],
    groups:['bundle-twelve-yuan', 'bundle-fifteen', 'bundle-six-yuan'], speed:448, drift:3},
  {queue:['order-yuan-to-jiao', 'order-jiao-to-fen'],
    groups:['bundle-six-jiao', 'bundle-ten-fen', 'bundle-ten-jiao'], speed:501, drift:10},
  {queue:['order-jiao-back', 'order-fen-back'],
    groups:['bundle-two-yuan', 'bundle-two-jiao', 'bundle-three-yuan', 'bundle-three-jiao'], speed:549, drift:17},
].map(({groups:entries, ...level}) => {
  const positions = entries.length === 3 ? [392, 640, 888] : [326, 535, 745, 954];
  return {...level, targets:entries.map((value, index) => ({value, x:positions[index]})),
    targetWidth:182, targetHeight:125, listenOnly:true,
    matches(orderKey, targetKey) {
      const order = orders[orderKey];
      const group = groups[targetKey];
      return Boolean(order && group && order.fen === group.fen && order.to === group.unit);
    },
    hints:['重听要换成哪个单位。', '把一组里的面额合起来，再选靶子。'],
  };
});

const title = '给等额的零钱击个掌';
K.ready({title, sub:'听要换成哪种钱，瞄准总金额相同的靶子。'});
const orderCard = K.$('#exchange-request-card');
const orderMoney = K.$('#exchange-request-money');
const orderUnit = K.$('#exchange-request-unit');
const targetCopy = K.$('#exchange-target-copy');
K.stage().append(orderCard);

const exchange = K.gameTemplates.magnetMarbles({
  title, levels, voiceLead:true, stepVoiceLead:true,
  doneText:'每组零钱都和原来的钱一样多。',
  art:{backdrop:'__IMG:reading-fair-booth__', sticker:'__IMG:book-badge__',
    frames:['__IMG:glass-marble__'], icons:Object.fromEntries(
      Object.entries(groups).map(([key, bundle]) => [key, bundle.image]))},
  cues:levels.map(({queue}) => ({goal:queue[0], steps:queue,
    hint:'exchange-hear-the-unit', hint2:'exchange-add-the-values', praise:'exchange-finished',
  })),
});
exchange.onState = (_game, next) => {
  if (next.demo === false) K.$$('.teach-hl', K.stage()).forEach(node => node.classList.remove('teach-hl'));
};
const game = K.game(exchange);
const unitLabel = {y:'元', j:'角', f:'分', yuan:'元', jiao:'角', fen:'分'};
const labelOfMoney = token => {
  const value = token.replace(/^[nc]/, '');
  const match = /^(\d+)([yjf])$/.exec(value);
  if (!match) throw new Error('unknown lesson money token');
  return match[1] + unitLabel[match[2]];
};
const xOfTarget = (target, world, level) => target.x + Math.sin(world.time * 2.4 + target.x * .019) * level.drift;
let observedWorld = null, inputSerial = 0, resultSerial = -1, lastResult = null;
const body = orderCard.ownerDocument?.body;
if (body) {
  body.append(orderCard, targetCopy);
  body.addEventListener('pointerdown', event => {
    if (event.target.closest('[data-arc-input]')) inputSerial++;
  });
  body.ownerDocument.defaultView.addEventListener('keydown', event => {
    if (['ArrowLeft','ArrowRight',' '].includes(event.key)) inputSerial++;
  });
}

game.follow('#exchange-focus-target', frame => {
  const world = frame.data.w, level = frame.data.level;
  const visible = world && ['play', 'between'].includes(frame.state);
  orderCard.hidden = targetCopy.hidden = !visible;
  if (!visible) return null;
  if (world !== observedWorld) {
    observedWorld = world;
    lastResult = null;
    resultSerial = -1;
  }
  if (world.locked && world.locked !== lastResult) {
    lastResult = world.locked;
    resultSerial = inputSerial;
  }
  const demoResult = frame.auto && world.locked;
  const orderKey = level.queue[Math.min(Math.max(0, world.i - (demoResult ? 1 : 0)), level.queue.length - 1)];
  const order = orders[orderKey];
  if (orderMoney.dataset.orderKey !== orderKey) {
    orderMoney.dataset.orderKey = orderKey;
    orderCard.dataset.count = String((order.tokens || order.amounts).length);
    orderMoney.innerHTML = (order.tokens || order.amounts).map(token =>
      '<span class="exchange-order-value">' + labelOfMoney(token) + '</span>').join('');
    orderUnit.textContent = unitLabel[order.to];
    orderCard.setAttribute('aria-label', '要换的钱：' + (order.tokens || order.amounts).map(labelOfMoney).join('、')
      + '；换成' + unitLabel[order.to]);
  }
  const heldResult = Boolean(world.locked && (frame.auto || resultSerial === inputSerial));
  const candidates = world.targets.filter(target => !target.used);
  // Children inspect the group their launcher currently points at, without an answer lookup.
  const landingX = world.air ? world.x + world.vx * Math.max(0, (229 - world.y) / world.vy)
    : 640 + Math.tan(world.angle) * (534 - 229);
  const focus = heldResult ? world.locked : frame.auto
    ? candidates.find(target => level.matches(orderKey, target.value))
    : candidates.reduce((best, target) => !best || Math.abs(xOfTarget(target, world, level) - landingX)
      < Math.abs(xOfTarget(best, world, level) - landingX) ? target : best, null);
  if (!focus) return null;
  const selected = groups[focus.value];
  const key = focus.value + ':' + heldResult;
  if (targetCopy.dataset.key !== key) {
    targetCopy.dataset.key = key;
    targetCopy.dataset.group = focus.value;
    targetCopy.dataset.result = String(heldResult);
    targetCopy.innerHTML = selected.tokens.map((token, index) => '<span class="exchange-money-value">'
      + (heldResult && index === 0 ? '<img class="exchange-result-icon" src="__IMG:book-badge__" alt="">'
        : '<i class="exchange-money-shape" data-kind="' + token[0] + '" aria-hidden="true"></i>')
      + '<span>' + labelOfMoney(token) + '</span></span>').join('');
    targetCopy.setAttribute('aria-label', (heldResult ? '已命中的一组：' : '当前所瞄的一组：')
      + selected.tokens.map(labelOfMoney).join('、'));
  }
  const bounds = frame.canvas.getBoundingClientRect();
  const narrow = bounds.left >= 110 && bounds.width <= 240;
  targetCopy.dataset.compact = String(narrow);
  const requestLeft = narrow ? bounds.left - 60 : Math.max(138, bounds.left + 4);
  const requestWidth = narrow ? bounds.width + 58 : Math.min(330, bounds.width - 8);
  Object.assign(orderCard.style, {left:Math.round(requestLeft) + 'px',
    top:Math.round(bounds.top + (bounds.top >= 34 ? -32 : 3)) + 'px',
    width:Math.round(requestWidth) + 'px', height:'29px'});
  Object.assign(targetCopy.style, {left:Math.round(narrow ? bounds.left - 62 : Math.max(6, bounds.left - 124)) + 'px',
    top:Math.round(narrow ? bounds.top + 14 : bounds.left >= 120 ? 4 : 42) + 'px',
    width:(narrow ? 56 : 112) + 'px'});
  return {x:xOfTarget(focus, world, level) - level.targetWidth / 2,
    y:229 - level.targetHeight / 2, w:level.targetWidth, h:level.targetHeight};
});
