const instruction = (steps) => ({
  goal: steps[0], steps, hint: "photo-hint", hint2: "photo-help", praise: "photo-praise"
});

K.ready({title: "尾巴照片邮车", sub: "听清尾巴的样子，取全身照，送到合适的局部窗。"});

const vanData = {
  voiceLead: true,
  stepVoiceLead: true,
  cues: [
    instruction(["get-rabbit", "send-rabbit"]),
    instruction(["get-monkey", "send-monkey", "get-squirrel", "send-squirrel"]),
    instruction(["get-rooster", "send-rooster", "get-duck", "send-duck", "get-peacock", "send-peacock"])
  ],
  art: {
    backdrop: "__IMG:courtyard__", sticker: "__IMG:photo-badge__",
    frames: ["__IMG:van__", "__IMG:van__", "__IMG:van__"],
    icons: {
      monkey: "__IMG:monkey__", rabbit: "__IMG:rabbit__", squirrel: "__IMG:squirrel__",
      rooster: "__IMG:rooster__", duck: "__IMG:duck__", peacock: "__IMG:peacock__",
      "tail-monkey": "__IMG:tail-monkey__", "tail-rabbit": "__IMG:tail-rabbit__",
      "tail-squirrel": "__IMG:tail-squirrel__", "tail-rooster": "__IMG:tail-rooster__",
      "tail-duck": "__IMG:tail-duck__", "tail-peacock": "__IMG:tail-peacock__"
    }
  },
  doneText: "每张全身照都送到了相配的尾巴窗！",
  levels: [
    {
      pickup: [["rabbit", 4], ["monkey", 6]],
      drop: [["tail-monkey", 4], ["tail-rabbit", 6]],
      orders: [["rabbit", "tail-rabbit"]],
      lanes: [{row: 2, speed: 0.82, spacing: 5.8, phase: 1.4}],
      step: 0.34,
      hints: ["重听这一步，注意说的是尾巴哪一点。", "看看发亮的地方，等车过去再走。"]
    },
    {
      pickup: [["squirrel", 2], ["monkey", 5], ["rabbit", 8]],
      drop: [["tail-monkey", 1], ["tail-rabbit", 4], ["tail-squirrel", 7]],
      orders: [["monkey", "tail-monkey"], ["squirrel", "tail-squirrel"]],
      lanes: [{row: 1, speed: -1.13, spacing: 4.8, phase: 2.1},
              {row: 3, speed: 1.25, spacing: 5.0, phase: 1.1}],
      step: 0.27,
      hints: ["重听这一步，注意说的是尾巴哪一点。", "看看发亮的地方，等车过去再走。"]
    },
    {
      pickup: [["rooster", 1], ["peacock", 4], ["duck", 7]],
      drop: [["tail-duck", 2], ["tail-rooster", 5], ["tail-peacock", 8]],
      orders: [["rooster", "tail-rooster"], ["duck", "tail-duck"], ["peacock", "tail-peacock"]],
      lanes: [{row: 1, speed: -1.7, spacing: 4.3, phase: 0.9},
              {row: 2, speed: 1.54, spacing: 4.5, phase: 2.2},
              {row: 3, speed: -1.54, spacing: 4.3, phase: 1.5}],
      step: 0.23,
      hints: ["重听这一步，注意说的是尾巴哪一点。", "看看发亮的地方，等车过去再走。"]
    }
  ]
};
const vanConfig = K.gameTemplates.listenDelivery(vanData);

// Display only the result the approved game actually painted, on the
// retained teacher demo frame. Leave the template and player controls alone.
{
  const originalDraw = vanConfig.draw;
  let image, leader;

  vanConfig.draw = function drawWithTeacherResult(game, context) {
    if (image) image.hidden = true;
    if (leader) leader.hidden = true;
    const result = game.auto && game.autoLoop && game.state === 'between' && game.level === 0
      ? game.data.w?.carried : null;
    const source = result && Object.hasOwn(vanData.art.icons, result) ? vanData.art.icons[result] : null;
    const board = game.canvas.getBoundingClientRect();
    const width = 49, height = 32, left = board.right + 6;
    if (!source || board.width <= 0 || left + width > innerWidth - 1) {
      return originalDraw.call(this, game, context);
    }

    const resultUrl = new URL(source, document.baseURI).href;
    let origin;
    const observedContext = new Proxy(context, {
      get(target, key) {
        if (key === 'drawImage') return (painted, ...args) => {
          if (painted.src === resultUrl && args.length === 4) {
            const [x, y, w, h] = args;
            const center = target.getTransform().transformPoint(new DOMPoint(x + w / 2, y + h / 2));
            if (center.x > game.canvas.width * .84) origin = {
              x: board.left + center.x * board.width / game.canvas.width,
              y: board.top + center.y * board.height / game.canvas.height,
            };
          }
          return target.drawImage(painted, ...args);
        };
        const value = target[key];
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set(target, key, value) { target[key] = value; return true; },
    });
    originalDraw.call(this, game, observedContext);
    if (!origin || origin.x < board.left || origin.x > board.right
        || origin.y < board.top || origin.y > board.bottom) return;

    if (!image) {
      image = document.createElement('img');
      image.id = 'tails-teacher-result';
      image.dataset.authoredVisual = 'tails-teacher-demo-picture';
      image.alt = '刚装进车里的照片';
      image.style.cssText = 'position:fixed;z-index:6;pointer-events:none;object-fit:contain;background:#fff8ea;border:2px solid #476553;border-radius:4px;box-sizing:border-box';
      leader = document.createElement('span');
      leader.setAttribute('aria-hidden', 'true');
      leader.style.cssText = 'position:fixed;height:1px;z-index:5;pointer-events:none;transform-origin:left center;background:#284e42';
      document.body.append(image, leader);
    }
    if (image.src !== resultUrl) image.src = source;
    const top = Math.max(board.top, Math.min(origin.y - height / 2, board.bottom - height));
    Object.assign(image.style, {left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px'});
    const y = top + height / 2;
    Object.assign(leader.style, {
      left: left + 'px', top: y + 'px', width: Math.hypot(origin.x - left, origin.y - y) + 'px',
      transform: 'rotate(' + Math.atan2(origin.y - y, origin.x - left) + 'rad)',
    });
    image.hidden = false;
    leader.hidden = false;
  };
}

vanConfig.onState = (_game, state) => {
  if (state.demo === false) {
    K.$$('.teach-hl').forEach(element => element.classList.remove('teach-hl'));
  }
};
const van = K.game(vanConfig);

van.follow("#tail-first-photo", () => ({x: 602, y: 497, w: 76, h: 78}));
van.follow("#tail-photo-windows", () => ({x: 590, y: 151, w: 276, h: 78}));
