const config = {
  "voiceLead": true,
  "levels": [
    {
      "map": [
        "########",
        "#......#",
        "#.S....#",
        "#......#",
        "########"
      ],
      "step": 0.3,
      "items": [
        {
          "x": 3,
          "y": 2,
          "token": "spring-seeds",
          "group": "spring"
        },
        {
          "x": 3,
          "y": 3,
          "token": "winter-mittens",
          "group": "winter"
        }
      ],
      "docks": [
        {
          "x": 5,
          "y": 2,
          "sample": "spring-plot",
          "group": "spring"
        },
        {
          "x": 5,
          "y": 3,
          "sample": "winter-snow",
          "group": "winter"
        }
      ]
    },
    {
      "map": [
        "#########",
        "#.......#",
        "#..#....#",
        "#.S.....#",
        "#.......#",
        "#########"
      ],
      "step": 0.23,
      "items": [
        {
          "x": 4,
          "y": 2,
          "token": "lotus",
          "group": "summer"
        },
        {
          "x": 4,
          "y": 4,
          "token": "autumn-leaf",
          "group": "autumn"
        },
        {
          "x": 3,
          "y": 3,
          "token": "orange-leaves",
          "group": "autumn"
        }
      ],
      "docks": [
        {
          "x": 6,
          "y": 2,
          "sample": "summer-pond",
          "group": "summer"
        },
        {
          "x": 7,
          "y": 4,
          "sample": "autumn-path",
          "group": "autumn"
        },
        {
          "x": 6,
          "y": 3,
          "sample": "autumn-tree",
          "group": "autumn"
        }
      ]
    },
    {
      "map": [
        "##########",
        "#........#",
        "#..#.....#",
        "#.S......#",
        "#....#...#",
        "#........#",
        "##########"
      ],
      "step": 0.19,
      "items": [
        {
          "x": 4,
          "y": 3,
          "token": "spring-seeds",
          "group": "spring"
        },
        {
          "x": 7,
          "y": 4,
          "token": "lotus",
          "group": "summer"
        },
        {
          "x": 4,
          "y": 2,
          "token": "autumn-leaf",
          "group": "autumn"
        },
        {
          "x": 4,
          "y": 5,
          "token": "winter-mittens",
          "group": "winter"
        }
      ],
      "docks": [
        {
          "x": 7,
          "y": 3,
          "sample": "spring-plot",
          "group": "spring"
        },
        {
          "x": 8,
          "y": 4,
          "sample": "summer-pond",
          "group": "summer"
        },
        {
          "x": 8,
          "y": 2,
          "sample": "autumn-path",
          "group": "autumn"
        },
        {
          "x": 7,
          "y": 5,
          "sample": "winter-snow",
          "group": "winter"
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "sort-first",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-second",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    },
    {
      "goal": "sort-third",
      "hint": "sort-hint",
      "hint2": "sort-help",
      "praise": "sort-win"
    }
  ],
  "art": {
    "frames": [
      "__IMG:sort-cart__"
    ],
    "icons": {
      "spring-seeds": "__IMG:spring-seeds__",
      "spring-plot": "__IMG:spring-plot__",
      "winter-mittens": "__IMG:winter-mittens__",
      "winter-snow": "__IMG:winter-snow__",
      "lotus": "__IMG:lotus__",
      "summer-pond": "__IMG:summer-pond__",
      "autumn-leaf": "__IMG:autumn-leaf__",
      "autumn-path": "__IMG:autumn-path__",
      "orange-leaves": "__IMG:orange-leaves__",
      "autumn-tree": "__IMG:autumn-tree__"
    },
    "backdrop": "__IMG:garden-five-depot-background__",
    "sticker": "__IMG:reward-blossom__"
  }
};

K.ready({title: "给四季图整理小物件", img: config.art.backdrop});
const depotActivity = K.gameTemplates.sortingDepot(config);
if (typeof document !== 'undefined') {
  const detail = K.$('#garden-five-depot-rail');
  document.body.append(detail);
  const wire = detail.querySelector('canvas');
  const tiles = Array.from(detail.querySelectorAll('img'));
  const drawBoard = depotActivity.draw;
  depotActivity.draw = (game, context) => {
    drawBoard(game, context);
    const {w, level} = game.data;
    const width = window.innerWidth, height = window.innerHeight;
    detail.hidden = !(width <= 450 && height <= 215 && w && level
      && (game.state === 'play' || game.state === 'between'));
    if (detail.hidden) return;
    if (wire.width !== width || wire.height !== height) {
      wire.width = width;
      wire.height = height;
    }
    const board = game.canvas.getBoundingClientRect();
    const brush = wire.getContext('2d');
    brush.clearRect(0, 0, width, height);
    brush.strokeStyle = '#486455';
    brush.lineWidth = 1;
    const columns = level.map[0].length;
    const items = level.items.map(({token}, index) => {
      const position = w.state.items[index];
      return [token, position < 0 ? -1 - position : position];
    });
    const docks = level.docks.map(({x, y, sample}) => [sample, y * columns + x]);
    const tileWidth = 42, tileHeight = 38, gap = 7;
    if (game.auto && game.autoLoop && game.level === 0 && game.state === 'between') {
      const parked = w.state.items.findIndex(position => position < 0);
      const cell = parked < 0 ? null : -1 - w.state.items[parked];
      const dock = docks.findIndex(([, destination]) => destination === cell);
      if (dock >= 0 && level.items[parked].group === level.docks[dock].group) {
        const pictures = [items[parked][0], docks[dock][0]];
        const center = board.left + board.width / 2;
        const destinationX = board.left + (w.ox + (cell % columns + .5) * w.s) * board.width / 1280;
        const destinationY = board.top + (w.oy + (Math.floor(cell / columns) + .5) * w.s) * board.height / 720;
        for (const [index, tile] of tiles.entries()) {
          const picture = pictures[index];
          tile.hidden = !picture;
          if (!picture) continue;
          if (tile.getAttribute('src') !== config.art.icons[picture]) tile.src = config.art.icons[picture];
          const x = center + (index - .5) * (tileWidth + gap);
          tile.style.left = x - tileWidth / 2 + 'px';
          tile.style.top = '3px';
          brush.beginPath();
          brush.moveTo(x, 3 + tileHeight);
          brush.lineTo(destinationX, destinationY);
          brush.stroke();
        }
        return;
      }
    }
    for (const [row, cards] of [items, docks].entries()) {
      const top = row === 0 ? 3 : height - tileHeight - 3;
      for (let i = 0; i < 4; i++) {
        const tile = tiles[row * 4 + i];
        tile.hidden = !cards[i];
        if (tile.hidden) continue;
        const [key, cell] = cards[i];
        if (tile.getAttribute('src') !== config.art.icons[key]) tile.src = config.art.icons[key];
        const x = board.left + board.width / 2 + (i - (cards.length - 1) / 2) * (tileWidth + gap);
        tile.style.left = x - tileWidth / 2 + 'px';
        tile.style.top = top + 'px';
        const cardX = w.ox + (cell % columns + .5) * w.s;
        const cardY = w.oy + (Math.floor(cell / columns) + .5) * w.s;
        brush.beginPath();
        brush.moveTo(x, row === 0 ? top + tileHeight : top);
        brush.lineTo(board.left + cardX * board.width / 1280,
          board.top + cardY * board.height / 720);
        brush.stroke();
      }
    }
  };
}
K.game(depotActivity);
