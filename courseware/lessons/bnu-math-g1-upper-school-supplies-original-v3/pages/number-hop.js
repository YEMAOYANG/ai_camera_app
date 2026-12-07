K.ready({title:'沿数字路按顺序跳',sub:'从小到大找下一站。'});
const hints = ['先想刚才落在哪个数。','接着找下一个数。'];
const cue = {goal:'hop-goal',hint:'hop-hint',hint2:'hop-help',praise:'hop-praise'};
const activity = K.gameTemplates.platformHop({
  art:{backdrop:'__IMG:activity-room__',frames:['__IMG:hopper__'],sticker:'__IMG:supply-sticker__'},
  voiceLead:true,cues:[cue,cue,cue],
  levels:[
    {platforms:[[64,475,106,'start'],[257,447,120,6],[436,461,120,7],[622,426,120,8],[814,447,120,9]],route:[6,7,8,9],prompt:null,speed:320,hints},
    {platforms:[[65,484,122,'start'],[270,453,126,7],[463,467,121,8],[667,435,138,9],[601,325,75,6]],startLabel:6,route:[7,8,9],prompt:null,speed:320,hints},
    {platforms:[[69,485,116,'start'],[249,440,116,6],[444,462,116,7],[640,419,112,8],[841,439,122,9],[75,353,96,5]],route:[6,7,8,9],prompt:null,speed:330,hints},
  ],
  doneText:'沿着数字的顺序跳到了九。'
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
  c.fillStyle='#fff0d1';c.fillRect(0,0,220,46);
  c.font='bold 23px sans-serif';c.textAlign='center';c.textBaseline='middle';
  const platforms=level.platforms.filter(p=>p[3]!=='start'||level.startLabel!=null);
  for (const [x,y,width,token] of platforms) {
    const center=25+(x+width/2)/1280*184;
    const top=y<350?12:34;
    c.fillStyle='#2d4a3e';c.fillText(token==='start'?level.startLabel:token,center,top);
  }
};
K.game(activity);
