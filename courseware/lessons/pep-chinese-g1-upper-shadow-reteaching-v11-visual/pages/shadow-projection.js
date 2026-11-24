const config = {
  title: '把影子照进框',
  sub: '按左右箭头挪灯，影子进框后按圆钮。',
  doneText: '把不同位置的影子都留在幕上啦。',
  voiceLead: true,
  art: {sticker: '__IMG:lamp__', frames: ['__IMG:lamp__']},
  levels: [
    {
      tolerance: 32,
      shots: [{x: 766, d: 228, shape: 'circle'}],
      hints: ['先猜灯往哪边移，再看影子。', '对着亮框挪小灯，等轮廓重合。']
    },
    {
      tolerance: 24,
      shots: [{x: 484, d: 228, shape: 'triangle'}, {x: 796, d: 228, shape: 'triangle'}],
      hints: ['这次目标换边了，看看虚线。', '慢慢挪小灯，让影子轮廓和亮框对齐。']
    },
    {
      tolerance: 16,
      shots: [{x: 844, d: 228, shape: 'square'}, {x: 431, d: 228, shape: 'square'},
        {x: 736, d: 228, shape: 'square'}],
      hints: ['一点点移动，把两个轮廓对齐。', '慢慢挪小灯，让影子轮廓和亮框对齐。']
    }
  ],
  cues: Array.from({length: 3}, () => ({
    goal: 'shadow-goal', hint: 'shadow-hint', hint2: 'shadow-hint-again', praise: 'shadow-praise'
  }))
};

K.ready({title: config.title, sub: config.sub});
K.stage().append(K.$('#shadow-paper'));

function shadowLampDetailCrop(g) {
  const world = g.data?.w;
  if (!world || g.state === 'ready' || g.state === 'done') return null;
  const left = Math.min(600, world.x - 46);
  const right = Math.max(680, world.x + 46);
  return {x: left, y: 418, width: right - left, height: 210};
}

const shadowGame = K.gameTemplates.shadowStage(config);
const setupShadow = shadowGame.setup;
const drawShadow = shadowGame.draw;
let lampDetail;
shadowGame.setup = function (g) {
  setupShadow?.call(this, g);
  lampDetail = document.createElement('canvas');
  lampDetail.id = 'shadow-lamp-detail';
  lampDetail.width = 416;
  lampDetail.height = 300;
  lampDetail.setAttribute('role', 'img');
  lampDetail.setAttribute('aria-label', '当前灯、纸片和光路的实时放大图');
  lampDetail.hidden = true;
  document.body.append(lampDetail);
};
shadowGame.draw = function (g, context) {
  drawShadow.call(this, g, context);
  const crop = shadowLampDetailCrop(g);
  lampDetail.hidden = !crop;
  if (!crop) return;
  const stage = K.stage().getBoundingClientRect();
  const width = Math.min(208, Math.max(72, stage.left + stage.width * 343 / 1280 - 14));
  lampDetail.style.width = width + 'px';
  lampDetail.style.height = Math.min(innerHeight - 40, width * 150 / 208) + 'px';
  const detail = lampDetail.getContext('2d');
  detail.clearRect(0, 0, lampDetail.width, lampDetail.height);
  detail.fillStyle = '#304a3e';
  detail.fillRect(0, 0, lampDetail.width, lampDetail.height);
  const scale = Math.min(lampDetail.width / crop.width, lampDetail.height / crop.height);
  const w = crop.width * scale, h = crop.height * scale;
  // Copy this frame after the real game draw, including the lamp's real move.
  detail.drawImage(context.canvas, crop.x, crop.y, crop.width, crop.height,
    (lampDetail.width - w) / 2, (lampDetail.height - h) / 2, w, h);
};
K.game(shadowGame);
