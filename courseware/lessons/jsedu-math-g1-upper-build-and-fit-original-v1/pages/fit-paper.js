const config = {
  "art": {"backdrop": "__IMG:fit-backdrop__"},
  "levels": [
    {
      "seconds": 8.5,
      "slots": [
        {
          "col": 3,
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ]
          ],
          "turns": 1
        },
        {
          "col": 6,
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ],
          "turns": 0
        }
      ]
    },
    {
      "seconds": 7.9,
      "slots": [
        {
          "col": 2,
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ]
          ],
          "turns": 1
        },
        {
          "col": 4,
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ]
          ],
          "turns": 1
        },
        {
          "col": 8,
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              2
            ]
          ],
          "turns": 0
        }
      ]
    },
    {
      "seconds": 7.1,
      "slots": [
        {
          "col": 1,
          "cells": [
            [
              0,
              0
            ],
            [
              0,
              1
            ],
            [
              0,
              2
            ]
          ],
          "turns": 1
        },
        {
          "col": 3,
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              0,
              1
            ],
            [
              1,
              1
            ]
          ],
          "turns": 0
        },
        {
          "col": 6,
          "cells": [
            [
              0,
              0
            ],
            [
              1,
              0
            ],
            [
              2,
              0
            ]
          ],
          "turns": 1
        }
      ]
    }
  ],
  "cues": [
    {
      "goal": "fit-goal",
      "hint": "fit-hint",
      "hint2": "fit-help",
      "praise": "fit-praise"
    },
    {
      "goal": "fit-goal",
      "hint": "fit-hint",
      "hint2": "fit-help",
      "praise": "fit-praise"
    },
    {
      "goal": "fit-goal",
      "hint": "fit-hint",
      "hint2": "fit-help",
      "praise": "fit-praise"
    }
  ],
  "voiceLead": true
};
K.ready({title:'转纸片来对边'});
const game = K.gameTemplates.shapeBridge(config);
const draw = game.draw;
const rail = document.querySelector('#fit-view');
document.body.append(rail);
const diagram = rail.getContext('2d');
game.draw = (runtime, context) => {
  draw(runtime, context);
  const {level, w} = runtime.data;
  rail.hidden = !w || !['play', 'between'].includes(runtime.state);
  if (rail.hidden) return;
  diagram.fillStyle = '#fff1d5';
  diagram.fillRect(0, 0, rail.width, rail.height);
  diagram.strokeStyle = '#67766a';
  diagram.beginPath();
  diagram.moveTo(55, 8);
  diagram.lineTo(55, 44);
  diagram.stroke();

  const mask = (cells, left, fill) => {
    diagram.fillStyle = fill;
    diagram.strokeStyle = '#32483e';
    for (const [x, y] of cells) {
      diagram.fillRect(left + x * 13, 6 + y * 13, 13, 13);
      diagram.strokeRect(left + x * 13, 6 + y * 13, 13, 13);
    }
  };
  mask(w.cells, 10, '#dd9a56');
  level.slots.forEach((slot, i) => mask(slot.cells, 66 + i * 47, w.filled.has(i) ? '#8cad89' : '#e6e3cc'));
};
K.game(game);
