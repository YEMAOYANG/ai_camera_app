K.ready({title:'把同样多的卡配起来',sub:'数上面的点卡，移到一样多数卡的旁边。'});
const pairs = [6,7,8,9].map(n => ['dots-'+n, String(n)]);
const hints = ['数上方点卡的点。','数完再看下面的数字。'];
const cue = {goal:'match-goal',hint:'match-hint',hint2:'match-help',praise:'match-praise'};
const activity = K.gameTemplates.fallingTiles({
  art:{backdrop:'__IMG:classroom-backdrop__',sticker:'__IMG:supply-sticker__',icons:{
    'dots-6':'__IMG:token-dots-6__','dots-7':'__IMG:token-dots-7__',
    'dots-8':'__IMG:token-dots-8__','dots-9':'__IMG:token-dots-9__'
  }},
  voiceLead:true,cues:[cue,cue,cue],
  levels:[
    {bottom:[null,'6',null,null,'7',null],pieces:['dots-6','dots-7'],pairs,interval:2.4,hints},
    {bottom:[null,'8',null,null,'9',null],pieces:['dots-9','dots-8'],pairs,interval:2.1,hints},
    {bottom:['9',null,'7',null,'8','6'],pieces:['dots-8','dots-7','dots-9','dots-6'],pairs,interval:1.9,hints},
  ],
  doneText:'点卡和对应的数卡配好了。'
});
const stockDraw = activity.draw;
const panel = document.querySelector('#supply-rail');
document.body.append(panel);
activity.draw = (game, context) => {
  stockDraw(game, context);
  const {w,level} = game.data;
  panel.hidden = !(w && innerWidth <= 640 && innerHeight <= 360 && ['play','between'].includes(game.state));
  if (panel.hidden) return;
  const c = panel.getContext('2d');
  c.clearRect(0,0,220,48);
  c.fillStyle='#fff0d1';
  c.fillRect(0,0,220,46);
  const token = level.pieces[w.i];
  if (token) {
    const n = Number(token.slice(5));
    c.fillStyle='#994622';
    for (let j=0;j<n;j++) {
      c.beginPath();
      c.arc(69+j%5*20,8+Math.floor(j/5)*11,4,0,Math.PI*2);
      c.fill();
    }
  }
  c.font='bold 18px sans-serif'; c.textAlign='center'; c.textBaseline='middle';
  for (let j=0;j<6;j++) {
    c.strokeStyle='#92734e';c.strokeRect(j*36+4,24,32,21);
    const value=w.board[6][j];
    if (value && !value.startsWith('dots-')) {
      c.fillStyle='#2d4a3e';c.fillText(value,j*36+20,35);
    }
  }
};
K.game(activity);
