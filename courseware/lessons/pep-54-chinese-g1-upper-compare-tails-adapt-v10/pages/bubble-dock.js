const speech = (steps) => ({
  goal: steps[0], steps, hint: "word-hint", hint2: "word-help", praise: "word-praise"
});

K.ready({title: "听准了再吹泡泡", sub: "听词找字，移到下面，再吹泡泡。"});

const firstDrift = 9;
const firstPace = 0.53;
const boatData = {
  voiceLead: true,
  stepVoiceLead: true,
  cues: [
    speech(["hear-bi", "hear-ba"]),
    speech(["hear-chang", "hear-duan", "hear-wei"]),
    speech(["hear-san", "hear-tu", "hear-ba-hold", "hear-gong"])
  ],
  art: {
    backdrop: "__IMG:river__", sticker: "__IMG:photo-badge__",
    frames: ["__IMG:boat__", "__IMG:boat-bubble__"],
    icons: {
      bi: "__IMG:char-bi__", ba: "__IMG:char-ba__",
      chang: "__IMG:char-chang__", duan: "__IMG:char-duan__", wei: "__IMG:char-wei__",
      san: "__IMG:char-san__", tu: "__IMG:char-tu__",
      "ba-hold": "__IMG:char-ba-hold__", gong: "__IMG:char-gong__"
    }
  },
  doneText: "每张听清的字卡都接住啦！",
  levels: [
    {
      rounds: [
        {target: "bi", cards: ["bi", "ba"]},
        {target: "ba", cards: ["bi", "ba"]}
      ],
      drift: firstDrift, pace: firstPace, tolerance: 62,
      hints: ["重听刚才的词，想想找哪一个字。", "看亮起来的字卡，移到它的下面。"]
    },
    {
      rounds: [
        {target: "chang", cards: ["wei", "chang", "duan"]},
        {target: "duan", cards: ["duan", "chang", "wei"]},
        {target: "wei", cards: ["duan", "chang", "wei"]}
      ],
      drift: 20, pace: 0.77, tolerance: 57,
      hints: ["重听刚才的词，想想找哪一个字。", "看亮起来的字卡，移到它的下面。"]
    },
    {
      rounds: [
        {target: "san", cards: ["gong", "tu", "san"]},
        {target: "tu", cards: ["tu", "ba-hold", "wei"]},
        {target: "ba-hold", cards: ["ba", "ba-hold", "duan"]},
        {target: "gong", cards: ["gong", "bi", "san"]}
      ],
      drift: 31, pace: 1.04, tolerance: 52,
      hints: ["重听刚才的词，想想找哪一个字。", "看亮起来的字卡，移到它的下面。"]
    }
  ]
};
const boatConfig = K.gameTemplates.wordBubbles(boatData);

// Display only the result the approved game actually painted, on the
// retained teacher demo frame. Leave the template and player controls alone.
{
  const originalDraw = boatConfig.draw;
  let image, leader;

  boatConfig.draw = function drawWithTeacherResult(game, context) {
    if (image) image.hidden = true;
    if (leader) leader.hidden = true;
    const result = game.auto && game.autoLoop && game.state === 'between' && game.level === 0
      ? game.data.w?.caught?.token : null;
    const source = result && Object.hasOwn(boatData.art.icons, result) ? boatData.art.icons[result] : null;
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
            if (Math.max(w, h) < 60) origin = {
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
      image.alt = '刚接到的字卡';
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

boatConfig.onState = (_game, state) => {
  if (state.demo === false) {
    K.$$('.teach-hl').forEach(element => element.classList.remove('teach-hl'));
  }
};
const boat = K.game(boatConfig);

// Keep the teaching outline on 比 when the next target switches to 巴.
boat.follow("#bubble-first-word", (game) => {
  const time = game.data.w?.t ?? 0;
  const x = 485 + Math.sin(time * firstPace) * firstDrift;
  return {x: x - 56, y: 191, w: 112, h: 118};
});
