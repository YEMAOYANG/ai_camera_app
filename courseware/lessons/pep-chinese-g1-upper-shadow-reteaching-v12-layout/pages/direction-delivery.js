const config = {
  title: '听方位送道具',
  sub: '先听要拿什么，再送给纸偶指定方位的小伙伴。',
  doneText: '道具都送到影子剧场啦。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    sticker: '__IMG:rover__',
    frames: ['__IMG:rover__', '__IMG:rover-carry__', '__IMG:patrol__'],
    icons: {
      leaf: '__IMG:leaf__',
      bell: '__IMG:bell__',
      bookmark: '__IMG:bookmark__',
      front: '__IMG:station-front__',
      back: '__IMG:station-back__',
      left: '__IMG:station-left__',
      right: '__IMG:station-right__'
    }
  },
  levels: [
    {
      pickup: [['leaf', 3], ['bell', 6]],
      drop: [['front', 5], ['back', 2]],
      orders: [['leaf', 'front']],
      lanes: [{row: 2, speed: 0.9, spacing: 5.7, phase: 0}],
      step: 0.32,
      hints: ['重听一下，老师说了什么？', '看亮起来的位置，再过去试试。']
    },
    {
      pickup: [['leaf', 2], ['bell', 6], ['bookmark', 8]],
      drop: [['left', 5], ['right', 7], ['front', 1]],
      orders: [['bell', 'left'], ['bookmark', 'right']],
      lanes: [{row: 1, speed: -1.25, spacing: 4.6, phase: 2}, {row: 3, speed: 1.36, spacing: 4.6, phase: 1}],
      step: 0.26,
      hints: ['停在草地上，听清要送到哪边。', '看亮起来的位置，等巡车过去。']
    },
    {
      pickup: [['leaf', 1], ['bell', 4], ['bookmark', 7]],
      drop: [['front', 4], ['back', 6], ['left', 2], ['right', 8]],
      orders: [['bookmark', 'back'], ['leaf', 'right'], ['bell', 'left']],
      lanes: [
        {row: 1, speed: -1.8, spacing: 3.9, phase: 0.7},
        {row: 2, speed: 1.65, spacing: 4, phase: 2.2},
        {row: 3, speed: -1.6, spacing: 3.9, phase: 1.4}
      ],
      step: 0.21,
      hints: ['再听一遍，先确定自己正在取还是送。', '找亮起来的地方，再看看巡车。']
    }
  ],
  cues: [
    {goal: 'pick-leaf', hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise',
      steps: ['pick-leaf', 'send-front']},
    {goal: 'pick-bell', hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise',
      steps: ['pick-bell', 'send-left', 'pick-bookmark', 'send-right']},
    {goal: 'pick-bookmark', hint: 'delivery-hint', hint2: 'delivery-hint-again', praise: 'delivery-praise',
      steps: ['pick-bookmark', 'send-back', 'pick-leaf', 'send-right', 'pick-bell', 'send-left']}
  ]
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#shadow-delivery-demo-drop'));

// These are the current stations and the item actually held or delivered.
// No order target is copied into the result; a teacher handoff resets both.
function shadowDeliveryDetailState(g) {
  const world = g.data?.w;
  if (!world || g.state === 'ready' || g.state === 'done') return {visible: false};
  const delivered = [...world.delivered.entries()].at(-1);
  return {
    visible: true,
    recipients: [...world.recipients.entries()].sort((a, b) => a[1] - b[1]).map(([id]) => id),
    item: world.carried ?? delivered?.[1] ?? null,
    phase: world.carried !== null ? 'carried' : delivered ? 'delivered' : 'empty'
  };
}

const deliveryGame = K.gameTemplates.listenDelivery(config);
const deliveryCardColors = {front: '#3b817e', back: '#b66d36', left: '#94556d', right: '#626eac'};
const setupDelivery = deliveryGame.setup;
const drawDelivery = deliveryGame.draw;
let deliveryDetail;
let deliveryDetailKey = '';
deliveryGame.setup = function (g) {
  setupDelivery?.call(this, g);
  deliveryDetail = document.createElement('div');
  deliveryDetail.id = 'shadow-delivery-detail';
  deliveryDetail.setAttribute('aria-label', '本关方位卡与实际取送结果');
  deliveryDetail.hidden = true;
  document.body.append(deliveryDetail);
};
deliveryGame.draw = function (g, context) {
  drawDelivery.call(this, g, context);
  const detail = shadowDeliveryDetailState(g);
  deliveryDetail.hidden = !detail.visible;
  if (!detail.visible) return;
  // The same border links the readable card to its actual grid station.
  context.save();
  context.lineWidth = 9;
  for (const [id, col] of g.data.w.recipients) {
    context.strokeStyle = deliveryCardColors[id];
    context.strokeRect(253 + col * 86 + 3, 153, 80, 78);
  }
  context.restore();
  const stage = K.stage().getBoundingClientRect();
  const width = Math.min(208, Math.max(72, stage.left + stage.width * 239 / 1280 - 14));
  const height = Math.max(84, innerHeight - 30);
  const receiptHeight = detail.recipients.length > 2 ? 28 : 52;
  const side = Math.min((width - 6) / 2, (height - receiptHeight - 6) / Math.ceil(detail.recipients.length / 2));
  deliveryDetail.style.width = width + 'px';
  deliveryDetail.style.setProperty('--shadow-card-size', side + 'px');
  deliveryDetail.style.setProperty('--shadow-receipt-size', receiptHeight + 'px');
  const key = JSON.stringify(detail);
  if (key === deliveryDetailKey) return;
  deliveryDetailKey = key;
  deliveryDetail.replaceChildren();
  const cards = document.createElement('div');
  cards.className = 'shadow-direction-cards';
  for (const id of detail.recipients) {
    const image = document.createElement('img');
    image.src = config.art.icons[id];
    image.alt = {front: '纸偶前面的小伙伴', back: '纸偶后面的小伙伴', left: '纸偶左边的小伙伴', right: '纸偶右边的小伙伴'}[id];
    image.dataset.shadowRecipient = id;
    image.style.borderColor = deliveryCardColors[id];
    cards.append(image);
  }
  deliveryDetail.append(cards);
  const receipt = document.createElement('div');
  receipt.id = 'shadow-delivery-receipt';
  receipt.dataset.phase = detail.phase;
  if (detail.item) {
    const image = document.createElement('img');
    image.src = config.art.icons[detail.item];
    image.alt = (detail.phase === 'carried' ? '已取到：' : '已送到：') + {leaf: '叶子', bell: '铃铛', bookmark: '书签'}[detail.item];
    receipt.append(image);
  }
  deliveryDetail.append(receipt);
};
K.game(deliveryGame);
