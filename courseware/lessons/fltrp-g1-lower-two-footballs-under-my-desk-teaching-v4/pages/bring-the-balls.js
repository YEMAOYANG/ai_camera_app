const signs = {
  "foot-1": "__IMG:load-football-1__",
  "foot-2": "__IMG:load-football-2__",
  "foot-3": "__IMG:load-football-3__",
  "basket-1": "__IMG:load-basketball-1__",
  "basket-2": "__IMG:load-basketball-2__",
  "basket-3": "__IMG:load-basketball-3__",
  "ping-2": "__IMG:load-ping-pong-2__",
  "ping-3": "__IMG:load-ping-pong-3__",
  "ping-4": "__IMG:load-ping-pong-4__",
  "desk-top": "__IMG:at-top__",
  "under-desk": "__IMG:at-bottom__",
  "box-in": "__IMG:inside-box__",
  "under-chair": "__IMG:below-chair__",
};
const help = ["先停在原地，再听这一步。", "找发亮的图标，然后按包裹键。"];
const levels = [
  {
    pickup: [["basket-1", 2], ["foot-2", 4], ["basket-2", 6]],
    drop: [["under-desk", 4], ["desk-top", 7]],
    orders: [["basket-2", "under-desk"]],
    lanes: [{row: 2, speed: 0.72, spacing: 5.7, phase: 1.3}],
    step: 0.35, hints: help,
  },
  {
    pickup: [["ping-3", 1], ["foot-2", 3], ["foot-3", 5], ["ping-2", 7]],
    drop: [["under-chair", 2], ["desk-top", 4], ["box-in", 6]],
    orders: [["ping-3", "box-in"], ["foot-3", "under-chair"]],
    lanes: [{row: 1, speed: 0.88, spacing: 5.1, phase: 1.6}, {row: 3, speed: -1.14, spacing: 4.9, phase: 2.2}],
    step: 0.3, hints: help,
  },
  {
    pickup: [["basket-3", 2], ["foot-1", 4], ["ping-4", 6], ["foot-2", 8]],
    drop: [["desk-top", 0], ["under-desk", 4], ["under-chair", 6], ["box-in", 8]],
    orders: [["basket-3", "desk-top"], ["foot-1", "under-desk"], ["ping-4", "box-in"]],
    lanes: [{row: 1, speed: 1.2, spacing: 4.9, phase: 2.2}, {row: 2, speed: -1.35, spacing: 4.6, phase: 0.4}, {row: 3, speed: 1.47, spacing: 4.9, phase: 1.5}],
    step: 0.26, hints: help,
  },
];
const orderCues = [
  {goal: "take-two-baskets", steps: ["take-two-baskets", "place-desk-under"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
  {goal: "take-three-pings", steps: ["take-three-pings", "place-box-in", "take-three-foots", "place-chair-under"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
  {goal: "take-three-baskets", steps: ["take-three-baskets", "place-desk-top", "take-a-foot", "place-one-desk-under", "take-four-pings", "place-box-in"], hint: "drive-again", hint2: "drive-find", praise: "drive-win"},
];

K.ready({title: "听口令，开车送球", sub: "开到取球或放球的图标上，再按包裹键。"});
const deliveryOptions = K.gameTemplates.listenDelivery({
  voiceLead: true,
  stepVoiceLead: true,
  levels,
  cues: orderCues,
  art: {
    backdrop: "__IMG:equipment-corner__",
    frames: ["__IMG:cart__", "__IMG:cart__", "__IMG:boat__"],
    sticker: "__IMG:star__",
    icons: signs,
  },
  doneText: "每一单都送到了口令指定的位置。",
});

const pictures = {};
for (const [key, url] of Object.entries(signs)) {
  const image = new Image();
  image.src = url;
  pictures[key] = image;
}

function drawSign(context, key, x, y, width, height) {
  context.fillStyle = "#fff1d0";
  K.draw.rr(context, x, y, width, height, 13);
  context.fill();
  const picture = pictures[key];
  if (!picture.naturalWidth) return;
  const scale = Math.min((width - 10) / picture.naturalWidth, (height - 10) / picture.naturalHeight);
  const w = picture.naturalWidth * scale;
  const h = picture.naturalHeight * scale;
  context.drawImage(picture, x + (width - w) / 2, y + (height - h) / 2, w, h);
}

// The side panels let a child inspect the same pickup and destination pictures at small sizes.
const drawBoard = deliveryOptions.draw;
deliveryOptions.draw = (game, context) => {
  drawBoard(game, context);
  const level = game.data.level;
  if (!level) return;
  level.pickup.forEach(([key], i) => drawSign(context, key, 34, 99 + i * 112, 183, 97));
  level.drop.forEach(([key], i) => drawSign(context, key, 1058 + (i % 2) * 101, 356 + Math.floor(i / 2) * 99, 92, 92));
};
deliveryOptions.onState = (_game, state) => {
  if (state.pause === false) {
    for (const anchor of K.$$(".teach-hl")) anchor.classList.remove("teach-hl");
  }
};
const delivery = K.game(deliveryOptions);
delivery.follow("#ball-load-view", () => ({x: 1082, y: 219, w: 116, h: 116}));
