const levels=[
  {capacity:[2,3],batches:[[2,1],[3,0]],seconds:3.8,catchRadius:144,wind:0},
  {capacity:[1,3],batches:[[1,1],[2,2],[1,0]],seconds:3.5,catchRadius:137,wind:0},
  {capacity:[3,2],batches:[[2,1],[2,0],[1,2]],seconds:3.3,catchRadius:125,wind:0},
].map(level=>({...level,hints:['车要到整串的落点下面。','先看哪边有足够的空位，再接整串。']}));
const config={
  title:'把点心分别装好',
  sub:'整串接住，放进装得下的那只篮。',
  voiceLead:true,
  levels,
  cues:levels.map(()=>({goal:'goal',hint:'hint',hint2:'help',praise:'praise'})),
  art:{
    backdrop:'__IMG:pack-wood-stage__',
    frames:['__IMG:pack-cart__'],
    icons:{fruit:'__IMG:prop-bun__'},
  },
};
function reading(data){
  const {w,level}=data;
  if(!w?.fill || !level) return null;
  return {counts:w.fill,capacity:level.capacity,pending:level.batches[w.index]?.[0]??null};
}
if(typeof module!=='undefined') module.exports={reading};
if(typeof K!=='undefined'){
  K.ready({title:'把点心分别装好',sub:'整串接住，放进装得下的那只篮。'});
  const activity=K.gameTemplates.orchardCatch(config);
  K.game(activity);
  activity.drawTop=(state,canvas)=>{
    const value=reading(state.data??{});
    if(!value||!['play','between'].includes(state.state))return;
    canvas.save();
    for(const [index,x] of [199,1081].entries()){
      canvas.fillStyle='#fff1d3';
      K.draw.rr(canvas,x-104,282,208,142,24);
      canvas.fill();
      const slots=value.capacity[index];
      for(let i=0;i<slots;i++){
        const cx=x+(i-(slots-1)/2)*59;
        canvas.fillStyle=i<value.counts[index]?'#326b50':'#cabca1';
        K.draw.circle(canvas,cx,353,25);
      }
    }
    canvas.restore();
  };
}
