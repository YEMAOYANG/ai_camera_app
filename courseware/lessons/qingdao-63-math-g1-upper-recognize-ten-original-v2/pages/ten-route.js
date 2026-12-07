K.ready({title:"按数的顺序跳"});
const config={
  "title":"按数的顺序跳","sub":"先看脚下的数，再选下一个数。","doneText":"按顺序跳完了",
  "voiceLead":true,"stepVoiceLead":true,
  "levels":[
    {"platforms":[[75,479,136,"start"],[178,335,96,6],[268,477,129,8],[470,468,129,9],[672,480,130,10]],"route":[8,9,10],"speed":284,"startLabel":7,"prompt":null},
    {"platforms":[[75,490,133,"start"],[177,342,96,3],[263,479,127,7],[451,490,130,8],[648,467,132,9],[850,476,129,10]],"route":[7,8,9,10],"speed":290,"startLabel":6,"prompt":null},
    {"platforms":[[75,489,138,"start"],[195,342,97,4],[260,470,131,6],[459,494,130,7],[658,464,133,8],[854,486,133,9],[1055,470,130,10]],"route":[6,7,8,9,10],"speed":309,"startLabel":5,"prompt":null}
  ],
  "cues":[
    {"goal":"goal0","steps":["goal0","step","step"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"goal1","steps":["goal1","step","step","step"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"goal2","steps":["goal2","step","step","step","step"],"hint":"hint","hint2":"help","praise":"praise"}
  ],
  "art":{"backdrop":"__IMG:game-background__","sticker":"__IMG:orchard-fruit__"}
};
const game=K.gameTemplates.platformHop(config);
const baseSetup=game.setup,baseDraw=game.draw;
game.setup=context=>{
  baseSetup(context);
  context.follow("#game-goal",()=>({x:300,y:24,w:700,h:143}));
};
game.draw=(context,canvas)=>{
  baseDraw(context,canvas);
  const data=context.data;
  if(!data?.w)return;
  for (const p of data.level.platforms){
    const [x,y,width,id]=p;
    const num=id==="start"?data.level.startLabel:id;
    K.draw.rr(canvas,x+8,y+6,width-16,91,12);
    const isCheckpoint=data.w.checkpoint===p;
    const isHighlighted=data.w.help&&id===data.level.route[data.w.i];
    canvas.fillStyle=isCheckpoint?"#f8be80":isHighlighted?"#daec9d":"#e9f4ce";
    canvas.fill();
    K.draw.text(canvas,String(num),x+width/2,y+51,92,"#173c37");
  }
  const platform=data.w.checkpoint;
  if(platform){
    const num=platform[3]==="start"?data.level.startLabel:platform[3];
    K.draw.rr(canvas,440,21,190,118,20);
    canvas.fillStyle="#fff7e4";canvas.fill();
    canvas.strokeStyle="#173c37";canvas.lineWidth=8;canvas.stroke();
    K.draw.text(canvas,String(num),535,79,88,"#173c37");
  }
};
K.game(game);
