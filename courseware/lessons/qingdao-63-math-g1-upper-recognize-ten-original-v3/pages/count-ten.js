K.ready({title:"数清再配卡"});
const config={
  "title":"数清再配卡","sub":"先数点，再发射弹珠。","doneText":"配对完成",
  "voiceLead":true,"stepVoiceLead":true,
  "levels":[
    {"queue":[10,9],"targets":[{"x":413,"value":8},{"x":640,"value":10},{"x":873,"value":9}],"pairs":[[10,10],[9,9]],"targetWidth":186,"targetHeight":128,"speed":422,"drift":0},
    {"queue":[9,10],"targets":[{"x":413,"value":10},{"x":640,"value":9},{"x":873,"value":7}],"pairs":[[9,9],[10,10]],"targetWidth":186,"targetHeight":128,"speed":440,"drift":0},
    {"queue":[8,10],"targets":[{"x":413,"value":9},{"x":640,"value":8},{"x":873,"value":10}],"pairs":[[8,8],[10,10]],"targetWidth":186,"targetHeight":128,"speed":460,"drift":0}
  ],
  "cues":[
    {"goal":"goal0","steps":["goal0","step0"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"goal1","steps":["goal1","step1"],"hint":"hint","hint2":"help","praise":"praise"},
    {"goal":"goal2","steps":["goal2","step2"],"hint":"hint","hint2":"help","praise":"praise"}
  ],
  "art":{"backdrop":"__IMG:game-background__","sticker":"__IMG:orchard-fruit__"}
};
const game=K.gameTemplates.magnetMarbles(config);
const baseSetup=game.setup,baseDraw=game.draw;
game.setup=context=>{
  baseSetup(context);
  context.follow("#game-goal",()=>({x:240,y:18,w:320,h:144}));
};
game.draw=(context,canvas)=>{
  baseDraw(context,canvas);
  const data=context.data;
  if(!data?.w)return;
  const hit=data.w.locked;
  const displayed=context.auto&&context.autoLoop&&hit?hit.value:data.level.queue[data.w.i];
  const panel=(x,y,w,h)=>{
    K.draw.rr(canvas,x,y,w,h,21);
    canvas.fillStyle="#fff7e4";canvas.fill();
    canvas.strokeStyle="#173c37";canvas.lineWidth=8;canvas.stroke();
  };
  if(displayed!==undefined){
    panel(240,18,320,144);
    for(let p=0;p<displayed;p++){
      canvas.fillStyle="#267967";
      K.draw.circle(canvas,283+(p%5)*58,58+Math.floor(p/5)*61,19);
    }
    if(!data.w.air&&data.w.delay<=0){
      panel(608,512,64,50);
    }
  }
  for(const target of data.w.targets){
    if(target.used)continue;
    // This lesson has zero drift at every level, so the public target x is its displayed x.
    K.draw.rr(canvas,target.x-72,180,144,98,15);
    canvas.fillStyle="#fff7e4";canvas.fill();
    K.draw.text(canvas,String(target.value),target.x,229,87,"#173c37");
  }
  if(hit){
    panel(812,337,170,108);
    K.draw.text(canvas,String(hit.value),897,391,84,"#173c37");
  }
};
K.game(game);
