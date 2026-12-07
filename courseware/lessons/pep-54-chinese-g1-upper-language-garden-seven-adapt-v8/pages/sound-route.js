const labels = {A:'★', B:'★', C:'★', D:'★'};
const config = {
  title: '听方位找录音点',
  sub: '看纸偶的朝向，听老师说要去纸偶哪一边。',
  doneText: '小电台的录音点都找齐啦。',
  voiceLead: true,
  stepVoiceLead: true,
  art: {
    sticker: '__IMG:star-pin__',
    frames: ['__IMG:rover__', '__IMG:rover-boost__'],
    icons: {A:'__IMG:star-pin__', B:'__IMG:star-pin__', C:'__IMG:star-pin__', D:'__IMG:star-pin__'}
  },
  levels: [
    {
      labels,
      facing: 'east', listenOnly:true, step:0.34, route:['C','A'],
      map:['#########','#...A...#','#.......#','#...#..C#','#.......#','#S....#E#','#########'],
      hints:['先看纸偶朝向哪儿，再重听。','看亮起来的那颗星，开过去试试。']
    },
    {
      labels,
      facing: 'east', listenOnly:true, step:0.27, route:['C','B','D'],
      map:['#########','#.......#','#..##...#','#B..#..C#','#...+...#','#S..D..E#','#########'],
      hints:['停一下，想想纸偶的前后左右。','试着绕过墙，去发亮的地方。']
    },
    {
      labels,
      facing: 'north', listenOnly:true, step:0.22, route:['D','C','A','B'],
      map:['#########','#...A...#','#....+..#','#B..#..C#','#....+..#','#S..D.#E#','#########'],
      patrols:[{y:4,from:1,to:3,speed:1.0}],
      hints:['纸偶转身了，先找它现在面对哪里。','再看亮星和巡游路线，慢慢开。']
    }
  ],
  cues: [
    {goal:'go-front', hint:'route-hint', hint2:'route-hint', praise:'route-praise',
      steps:['go-front','go-left','go-exit']},
    {goal:'go-front', hint:'route-hint', hint2:'route-hint', praise:'route-praise',
      steps:['go-front','go-back','go-right','go-exit']},
    {goal:'go-back', hint:'route-hint', hint2:'route-hint', praise:'route-praise',
      steps:['go-back','go-right','go-front','go-left','go-exit']}
  ]
};

K.ready({title:config.title, sub:config.sub});
const facing = K.$('#garden-facing');
K.stage().append(facing, K.$('#garden-compass'));
const routeDetail = typeof document === 'undefined' ? null : K.$('#garden-route-detail');
if (routeDetail) document.body.append(routeDetail);
const activity = K.gameTemplates.bubbleMaze(config);
if (typeof document !== 'undefined') {
  const exit = K.$('#garden-route-exit');
  document.body.append(exit);
  const leader = exit.querySelector('canvas');
  const marker = exit.querySelector('span');
  const drawBoard = activity.draw;

  activity.draw = (game, context) => {
    exit.hidden = true;
    const viewportWidth = window.innerWidth;
    const viewportHeight = window.innerHeight;
    const active = game.state === 'play' || game.state === 'between';
    const exitCount = game.data?.w?.map?.reduce(
      (count, row) => count + row.filter(cell => cell === 'E').length, 0);
    if (viewportWidth > 450 || viewportHeight > 215 || !active || exitCount !== 1) {
      return drawBoard(game, context);
    }

    // Project the actual stock renderer's flag anchor. Never infer its cell
    // position from this lesson's first map or from the requested route.
    const flagAnchors = [];
    const observer = new Proxy(context, {
      get(target, key) {
        if (key === 'fillText') return (label, x, y, ...args) => {
          // The stock HUD also draws this glyph when the stars are complete,
          // but only the map's exit uses this fill color.
          if (label === '⚑' && target.fillStyle === '#ffda82') {
            flagAnchors.push(target.getTransform().transformPoint({x, y}));
          }
          return target.fillText(label, x, y, ...args);
        };
        const value = Reflect.get(target, key, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
      set(target, key, value) { return Reflect.set(target, key, value, target); }
    });
    const result = drawBoard(game, observer);
    if (flagAnchors.length !== 1) return result;
    const board = game.canvas.getBoundingClientRect();
    const size = 44;
    const separation = 13;
    if (board.width < size || board.height < size) return result;
    const anchor = flagAnchors[0];
    const x = board.left + anchor.x * board.width / game.canvas.width;
    const y = board.top + anchor.y * board.height / game.canvas.height;
    if (x <= board.left || x >= board.right || y <= board.top || y >= board.bottom) return result;
    const onRight = x + separation + size <= board.right;
    const left = onRight ? x + separation : x - separation - size;
    if (left < board.left) return result;
    const top = Math.max(board.top, Math.min(y - size / 2, board.bottom - size));
    marker.style.left = left + 'px';
    marker.style.top = top + 'px';
    if (leader.width !== viewportWidth || leader.height !== viewportHeight) {
      leader.width = viewportWidth;
      leader.height = viewportHeight;
    }
    const wire = leader.getContext('2d');
    wire.clearRect(0, 0, viewportWidth, viewportHeight);
    wire.beginPath();
    wire.setLineDash([3, 2]);
    wire.strokeStyle = '#274a40';
    wire.lineWidth = 1;
    wire.moveTo(onRight ? left : left + size, top + size / 2);
    wire.lineTo(x, y);
    wire.stroke();
    exit.hidden = false;
    return result;
  };
}
const reset = activity.reset;
activity.reset = (game, level) => {
  reset(game, level);
  const angle = config.levels[level].facing === 'east' ? 'rotate(90deg)' : '';
  facing.querySelector('img').style.transform = angle;
  if (routeDetail) routeDetail.querySelector('img').style.transform = angle;
};
K.game(activity);
