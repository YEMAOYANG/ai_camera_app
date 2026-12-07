const pairs = [
  ['p13','lt'], ['p31','gt'], ['p22','eq'], ['p25','lt'],
  ['p53','gt'], ['p44','eq'], ['p21','gt'],
];
const target = (x, value) => ({x, value});
const levels = [
  {queue: ['p13','p31'], targets: [target(405,'eq'),target(640,'lt'),target(875,'gt')], speed: 398, drift: 0},
  {queue: ['p22','p25'], targets: [target(405,'gt'),target(640,'eq'),target(875,'lt')], speed: 455, drift: 0},
  {queue: ['p53','p44','p21'], targets: [
    target(353,'gt'),target(542,'eq'),target(738,'lt'),target(927,'gt')
  ], speed: 515, drift: 8},
].map(level => ({...level,pairs,targetWidth:168,targetHeight:116,symbol:'?'}));
const art = {
  backdrop: '__IMG:marble-background__', frames: ['__IMG:marble-sprite__'],
  icons: {p13:'__IMG:shot-13__', p31:'__IMG:shot-31__', p22:'__IMG:shot-22__',
    p25:'__IMG:shot-25__', p53:'__IMG:shot-53__', p44:'__IMG:shot-44__', p21:'__IMG:shot-21__',
    lt:'__IMG:sign-less__', gt:'__IMG:sign-greater__', eq:'__IMG:sign-equal__'},
};
const cues = levels.map(() => ({goal:'shot-goal',hint:'shot-hint',hint2:'shot-retry',praise:'shot-praise'}));

K.ready({title:'给两组点配上符号',img:'__IMG:marble-cover__'});
const activity = K.gameTemplates.magnetMarbles({levels, art, cues, voiceLead: true});

function card(context, x, y, width, height, color) {
  context.beginPath();
  context.roundRect(x-width/2,y-height/2,width,height,12);
  context.fillStyle = '#fff6db';
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 6;
  context.stroke();
}

function sign(context, kind, x, y) {
  const direction = kind === 'gt' ? 1 : -1;
  context.strokeStyle = '#21494f';
  context.lineWidth = 16;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.beginPath();
  if (kind === 'eq') {
    context.moveTo(x-26,y-12); context.lineTo(x+26,y-12);
    context.moveTo(x-26,y+12); context.lineTo(x+26,y+12);
  } else {
    context.moveTo(x-direction*26,y-26);
    context.lineTo(x+direction*26,y);
    context.lineTo(x-direction*26,y+26);
  }
  context.stroke();
}

function points(context, key, x, y) {
  card(context, x, y, 222, 110, '#765f47');
  [[Number(key[1]),-49,'#277c8a'],[Number(key[2]),49,'#bd492c']].forEach(([count, offset, color]) => {
    context.fillStyle = color;
    for (let i = 0; i < count; i++) {
      K.draw.circle(context,x+offset+(i%3-1)*28,y-15+Math.floor(i/3)*31,12);
    }
  });
}

activity.drawTop = (game, context) => {
  const {w, level} = game.data;
  if (!w || !level || !['play','between'].includes(game.state)) return;
  context.save();
  for (const item of w.targets) {
    if (item.used && item !== w.locked) continue;
    const x = item.x + Math.sin(w.time*2.4 + item.x*.019)*level.drift;
    card(context,x,229,133,96,item.used?'#a45b2b':'#386659');
    sign(context,item.value,x,229);
    if (item === w.locked) {
      context.beginPath();
      context.moveTo(x,279);
      context.lineTo(x,300);
      context.strokeStyle = '#a45b2b';
      context.lineWidth = 6;
      context.stroke();
      points(context,level.queue[w.i-1],x,355);
    }
  }
  if (!w.air && w.delay <= 0 && w.i < level.queue.length) {
    points(context,level.queue[w.i],w.x,w.y);
  }
  context.restore();
};
K.game(activity);
