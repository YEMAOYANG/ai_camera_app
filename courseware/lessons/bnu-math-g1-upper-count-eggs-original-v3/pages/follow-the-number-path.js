K.ready({"title": "走数路，顺数再倒数", "sub": "听清顺数或倒数，按顺序开车接图卡。"});
const config = {
  "voiceLead": true,
  "stepVoiceLead": true,
  "art": {
    "backdrop": "__IMG:egg-path-backdrop__",
    "sticker": "__IMG:egg-game-star__",
    "frames": [
        "__IMG:egg-path-car__",
        "__IMG:egg-path-car-flare__"
    ],
    "icons": {
      "A": "__IMG:digit-8__",
      "B": "__IMG:digit-9__",
      "C": "__IMG:digit-10__",
      "D": "__IMG:digit-7__"
    }
  },
  "levels": [
    {
      "map": [
        "#########",
        "#SAB.C.E#",
        "#.......#",
        "#.......#",
        "#########"
      ],
      "route": [
        "A",
        "B",
        "C"
      ],
      "step": 0.34,
      "listenOnly": true
    },
    {
      "map": [
        "#########",
        "#S.C...E#",
        "#...#...#",
        "#A....B.#",
        "#.......#",
        "#########"
      ],
      "route": [
        "C",
        "B",
        "A"
      ],
      "step": 0.3,
      "listenOnly": true
    },
    {
      "map": [
        "###########",
        "#S.B...+.E#",
        "#.........#",
        "#.C....D..#",
        "#.....A...#",
        "###########"
      ],
      "route": [
        "C",
        "B",
        "A",
        "D"
      ],
      "step": 0.26,
      "listenOnly": true
    }
  ],
  "cues": [
    {
      "goal": "up8",
      "steps": [
        "up8",
        "up9",
        "up10",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "down10",
      "steps": [
        "down10",
        "down9",
        "down8",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    },
    {
      "goal": "down10",
      "steps": [
        "down10",
        "down9",
        "down8",
        "down7",
        "go-exit"
      ],
      "hint": "hint",
      "hint2": "help",
      "praise": "praise"
    }
  ],
  "doneText": "数字路线接好了。"
};

let numberRail;
const pathActivity = K.gameTemplates.bubbleMaze(config);
const drawPath = pathActivity.draw;
pathActivity.draw = (game, context) => {
  drawPath(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const world = game.data.w;
  if (!world || window.innerWidth > 640 || window.innerHeight > 360 ||
      frame.width < 208 || !['play','between'].includes(game.state)) {
    if (numberRail) numberRail.hidden = true;
    return;
  }
  if (!numberRail) {
    numberRail = document.createElement('div');
    numberRail.id = 'egg-visible-number-cards';
    numberRail.className = 'egg-detail-rail egg-number-rail';
    numberRail.setAttribute('aria-hidden','true');
    document.body.append(numberRail);
  }
  const occupied = world.map.flat().filter(key => Object.hasOwn(config.art.icons, key));
  numberRail.hidden = !occupied.length;
  numberRail.style.left = frame.left + 'px';
  numberRail.style.top = (window.innerHeight - 46) + 'px';
  numberRail.style.width = frame.width + 'px';
  numberRail.style.height = '44px';
  const value = occupied.join('');
  if (numberRail.dataset.state === value) return;
  numberRail.dataset.state = value;
  numberRail.replaceChildren(...occupied.map(key => {
    const image = document.createElement('img');
    image.src = config.art.icons[key];
    image.alt = '';
    return image;
  }));
};
K.game(pathActivity);
