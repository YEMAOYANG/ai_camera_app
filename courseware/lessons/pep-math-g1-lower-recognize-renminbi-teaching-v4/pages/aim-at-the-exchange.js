const orders = {
  'order-six-yuan': {fen:600, to:'yuan', image:'__IMG:order-six-yuan__'},
  'order-twelve-yuan': {fen:1200, to:'yuan', image:'__IMG:order-twelve-yuan__'},
  'order-yuan-to-jiao': {fen:100, to:'jiao', image:'__IMG:order-yuan-to-jiao__'},
  'order-jiao-to-fen': {fen:10, to:'fen', image:'__IMG:order-jiao-to-fen__'},
  'order-jiao-back': {fen:200, to:'yuan', image:'__IMG:order-jiao-back__'},
  'order-fen-back': {fen:30, to:'jiao', image:'__IMG:order-fen-back__'},
};

const groups = {
  'bundle-six-yuan': {fen:600, unit:'yuan', image:'__IMG:bundle-six-yuan__'},
  'bundle-twelve-yuan': {fen:1200, unit:'yuan', image:'__IMG:bundle-twelve-yuan__'},
  'bundle-fifteen-yuan': {fen:1500, unit:'yuan', image:'__IMG:bundle-fifteen-yuan__'},
  'bundle-ten-jiao': {fen:100, unit:'jiao', image:'__IMG:bundle-ten-jiao__'},
  'bundle-ten-fen': {fen:10, unit:'fen', image:'__IMG:bundle-ten-fen__'},
  'bundle-six-jiao': {fen:60, unit:'jiao', image:'__IMG:bundle-six-jiao__'},
  'bundle-two-yuan': {fen:200, unit:'yuan', image:'__IMG:bundle-two-yuan__'},
  'bundle-three-jiao': {fen:30, unit:'jiao', image:'__IMG:bundle-three-jiao__'},
  'bundle-two-jiao': {fen:20, unit:'jiao', image:'__IMG:bundle-two-jiao__'},
  'bundle-three-yuan': {fen:300, unit:'yuan', image:'__IMG:bundle-three-yuan__'},
};

const levels = [
  {queue:['order-six-yuan', 'order-twelve-yuan'],
    groups:['bundle-twelve-yuan', 'bundle-six-yuan', 'bundle-fifteen-yuan'], speed:448, drift:3},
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
const paintExchange = exchange.draw;
exchange.draw = (frame, canvas) => {
  paintExchange(frame, canvas);
  const order = frame.data.level?.queue[frame.data.w?.i];
  orderCard.hidden = frame.state !== 'play' || !order;
  if (order && orderMoney.dataset.orderKey !== order) {
    orderMoney.src = orders[order].image;
    orderMoney.dataset.orderKey = order;
  }
};
exchange.onState = (_game, next) => {
  if (next.demo === false) K.$$('.teach-hl', K.stage()).forEach(node => node.classList.remove('teach-hl'));
};
K.game(exchange);
