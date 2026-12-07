const config = {
  "art": {
    "backdrop": "__IMG:pinyin-backdrop__",
    "sticker": "__IMG:garden-sticker__",
    "frames": [
      "__IMG:pinyin-rabbit-ready__",
      "__IMG:pinyin-rabbit-hop__"
    ]
  },
  "levels": [
    {
      "board": [
        [
          null,
          null,
          null,
          null
        ],
        [
          "b",
          null,
          "ǐ",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "b",
          "ǐ",
          "bǐ"
        ]
      ],
      "targets": [
        "bǐ"
      ],
      "seconds": 0.36,
      "walls": [],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    },
    {
      "board": [
        [
          "d",
          null,
          "à",
          null
        ],
        [
          null,
          null,
          null,
          null
        ],
        [
          "f",
          null,
          null,
          "ú"
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "d",
          "à",
          "dà"
        ],
        [
          "f",
          "ú",
          "fú"
        ]
      ],
      "targets": [
        "dà",
        "fú"
      ],
      "seconds": 0.28,
      "walls": [
        5
      ],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    },
    {
      "board": [
        [
          "t",
          null,
          "ī",
          null
        ],
        [
          null,
          null,
          null,
          "d"
        ],
        [
          "ú",
          null,
          "t",
          "ì"
        ],
        [
          null,
          null,
          null,
          null
        ]
      ],
      "pairs": [
        [
          "t",
          "ī",
          "tī"
        ],
        [
          "t",
          "ú",
          "tú"
        ],
        [
          "d",
          "ì",
          "dì"
        ]
      ],
      "targets": [
        "tī",
        "tú",
        "dì"
      ],
      "seconds": 0.21,
      "walls": [
        5,
        9
      ],
      "labels": {
        "à": "ɑ̀",
        "dà": "dɑ̀"
      }
    }
  ],
  "voiceLead": true,
  "stepVoiceLead": false,
  "cues": [
    {
      "goal": "first",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    },
    {
      "goal": "second",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    },
    {
      "goal": "third",
      "hint": "hint",
      "hint2": "help",
      "praise": "win"
    }
  ]
};

K.ready({title: "字片滑到一起", img: config.art.backdrop});

const activity = K.gameTemplates.slideMerge(config);
const rail = document.querySelector('#garden-merge-rail');
document.body.append(rail);
const wire = rail.querySelector('canvas');
const drawBoard = activity.draw;
activity.draw = (game, context) => {
  drawBoard(game, context);
  const frame = game.canvas.getBoundingClientRect();
  const {w, level} = game.data;
  const {innerWidth: width, innerHeight: height} = window;
  rail.hidden = width > 640 || height > 360 || frame.width <= 160 || !w ||
    !['play','between'].includes(game.state);
  if (rail.hidden) return;
  if (wire.width !== width || wire.height !== height) {
    wire.width = width; wire.height = height;
  }
  const brush = wire.getContext('2d');
  brush.clearRect(0, 0, width, height);
  const at = index => [362 + index % 4 * 104, 172 + Math.floor(index / 4) * 104];
  const fraction = w.animation ? Math.min(1, (game.t - w.startedAt) / (level.seconds * .8)) : 1;
  const distance = 1 - (1 - fraction) ** 3;
  const live = fraction < 1 ? w.animation.motions.map(({from, to, value}) => {
    const point = at(from), tail = at(to);
    return {value, point: point.map((part, index) => part + (tail[index] - part) * distance)};
  }) : w.board.flatMap((value, index) => value === null ? [] : [{value, point: at(index)}]);
  const shelf = level.targets.map((value, index) => ({
    value, point: [872 + index % 2 * 120, 230 + Math.floor(index / 2) * 94],
    earned: w.remaining[index] === null && (fraction === 1 || !w.animation.results.includes(index)),
  }));
  const active = new Set();
  [live, shelf].forEach((row, which) => {
    const top = which === 0 ? 2 : height - 38;
    const left = Math.round(frame.left + (frame.width - (row.length * 42 + (row.length - 1) * 4)) / 2);
    row.forEach(({value, point, earned}, index) => {
      const id = `garden-merge-${which === 0 ? 'piece' : 'shelf'}-${index}`;
      active.add(id);
      let image = document.getElementById(id);
      if (!image) {
        image = document.createElement('span');
        image.id = id;
        rail.append(image);
      }
      image.textContent = level.labels?.[value] ?? value;
      image.classList.toggle('earned', !!earned);
      const x = left + index * 46;
      Object.assign(image.style, {left: x + 'px', top: top + 'px'});
      brush.beginPath();
      brush.moveTo(x + 21, which === 0 ? top + 36 : top);
      brush.lineTo(frame.left + point[0] * frame.width / 1280, frame.top + point[1] * frame.height / 720);
      brush.strokeStyle = '#546d60';
      brush.stroke();
    });
  });
  for (const node of rail.querySelectorAll('span')) if (!active.has(node.id)) node.remove();
};
K.game(activity);
