K.ready({title:'听指令，按顺序送工具',sub:'先听第一步，到站后按方框按钮。'});
K.$('#ready .pic').addEventListener('error',()=>{ K.$('#ready .pic').src = '__IMG:post-van__'; },{once:true});

const order1 = 'pencil';
const order2 = 'book';
const order3 = 'ruler';
const cues = (...keys) => ({
  goal:'post-pick-' + keys[0], steps:keys.flatMap(key=>['post-pick-' + key,'post-drop-' + key]),
  hint:'post-hint', hint2:'post-help', praise:'post-praise',
});
const hints = ['先停在边上，再听一遍。','看清这一步要取东西还是送东西。'];

const stationIcons = {pencil:'__IMG:pencil__',book:'__IMG:book__',ruler:'__IMG:ruler__',
  pencilcase:'__IMG:pencilcase__',shelf:'__IMG:shelf__',tray:'__IMG:tray__'};
const postActivity = K.gameTemplates.listenDelivery({
  title:'听指令，按顺序送工具',
  voiceLead:true, stepVoiceLead:true,
  doneText:'一步一步听，桌上的东西都送回去啦！',
  art:{
    backdrop:'__IMG:command-two-steps__', frames:['__IMG:post-van__'], sticker:'__IMG:post-van__',
    icons:stationIcons
  },
  levels:[
    {
      pickup:[['pencil',3],['book',7]], drop:[['pencilcase',5],['shelf',2]], orders:[['pencil','pencilcase']],
      lanes:[{row:2,speed:.85,spacing:5.7,phase:0}], step:.34, hints
    },
    {
      pickup:[['pencil',2],['book',6],['ruler',8]], drop:[['pencilcase',7],['shelf',2],['tray',5]],
      orders:[['book','shelf'],['pencil','pencilcase']],
      lanes:[{row:1,speed:-1.15,spacing:4.9,phase:2},{row:3,speed:1.19,spacing:4.9,phase:1}], step:.28, hints
    },
    {
      pickup:[['pencil',1],['book',4],['ruler',7]], drop:[['pencilcase',5],['shelf',7],['tray',1]],
      orders:[['ruler','tray'],['book','shelf'],['pencil','pencilcase']],
      lanes:[{row:1,speed:-1.4,spacing:4.8,phase:.7},{row:2,speed:1.5,spacing:4.5,phase:2.2},
        {row:3,speed:-1.45,spacing:4.6,phase:1.4}], step:.24, hints
    }
  ],
  cues:[cues(order1),cues(order2,order1),cues(order3,order2,order1)]
});

// Keep the original stations in view at a readable size without marking an answer.
if (typeof document !== 'undefined') {
  const detail = K.$('#post-station-detail');
  document.body.append(detail);
  const canvas = detail.querySelector('canvas');
  const cards = Array.from(detail.querySelectorAll('img'));
  const drawBoard = postActivity.draw;
  postActivity.draw = (game, context) => {
    drawBoard(game, context);
    const level = game.data.level;
    const width = window.innerWidth;
    const height = window.innerHeight;
    detail.hidden = !(width <= 450 && height <= 215 && level
      && (game.state === 'play' || game.state === 'between'));
    if (detail.hidden) return;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const board = game.canvas.getBoundingClientRect();
    const wire = canvas.getContext('2d');
    wire.clearRect(0, 0, width, height);
    wire.strokeStyle = '#476657';
    wire.lineWidth = 1;
    for (const [row, stations] of [level.drop, level.pickup].entries()) {
      const ordered = [...stations].sort((a, b) => a[1] - b[1]);
      const top = row === 0 ? 3 : height - 42;
      for (let i = 0; i < 3; i++) {
        const card = cards[row * 3 + i];
        const station = ordered[i];
        card.hidden = !station;
        if (!station) continue;
        const [key, column] = station;
        if (card.getAttribute('src') !== stationIcons[key]) card.src = stationIcons[key];
        const x = board.left + board.width / 2 + (i - (ordered.length - 1) / 2) * 53;
        card.style.left = x - 22 + 'px';
        card.style.top = top + 'px';
        // listenDelivery@1 places stations in the first and last rows of its 86px grid.
        const boardX = board.left + (253 + (column + .5) * 86) * board.width / 1280;
        const boardY = board.top + (row === 0 ? 188 : 532) * board.height / 720;
        wire.beginPath();
        wire.moveTo(x, row === 0 ? top + 38 : top);
        wire.lineTo(boardX, boardY);
        wire.stroke();
      }
    }
  };
}
K.game(postActivity);
