K.ready({title: '图画信送给听众', sub: '先听取哪封信，再听送给谁。'});
K.$('#ready .pic').addEventListener('error', () => {
  K.$('#ready .pic').src = '__IMG:summer__';
}, {once: true});

const springOrder = ['mail-pick-spring', 'mail-send-bird'];
const summerOrder = ['mail-pick-summer', 'mail-send-frog'];
const hints = ['先停在岸边，再听一次。', '先听正在取还是送，再比对画片。'];
function cues(steps) {
  return {goal: steps[0], steps, hint:'mail-hint', hint2:'mail-help', praise:'mail-praise'};
}

K.game(K.gameTemplates.listenDelivery({
  title: '图画信送给听众',
  voiceLead: true,
  stepVoiceLead: true,
  doneText: '小鸟和青蛙收到画片啦！',
  art: {
    sticker: '__IMG:cart__',
    frames: ['__IMG:cart__'],
    icons: {shoot:'__IMG:shoot__', lotus:'__IMG:lotus__', bird:'__IMG:bird__', frog:'__IMG:frog__'}
  },
  levels: [
    {
      pickup:[['shoot',4],['lotus',7]], drop:[['bird',5],['frog',2]], orders:[['shoot','bird']],
      lanes:[{row:2,speed:.9,spacing:5.7,phase:0}], step:.34, hints
    },
    {
      pickup:[['shoot',2],['lotus',6]], drop:[['bird',7],['frog',2]], orders:[['lotus','frog'],['shoot','bird']],
      lanes:[{row:1,speed:-1.15,spacing:5,phase:2},{row:3,speed:1.25,spacing:5,phase:1}], step:.28, hints
    },
    {
      pickup:[['shoot',1],['lotus',7]], drop:[['bird',7],['frog',1]], orders:[['shoot','bird'],['lotus','frog']],
      lanes:[{row:1,speed:-1.6,spacing:4.7,phase:.7},{row:2,speed:1.5,spacing:4.5,phase:2.2},
        {row:3,speed:-1.5,spacing:4.6,phase:1.4}], step:.23, hints
    }
  ],
  cues:[cues(springOrder), cues([...summerOrder,...springOrder]), cues([...springOrder,...summerOrder])]
}));
