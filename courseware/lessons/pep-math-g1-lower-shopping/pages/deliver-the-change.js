const money={0:'__IMG:change-0__',3:'__IMG:change-3__',4:'__IMG:change-4__',5:'__IMG:change-5__',6:'__IMG:change-6__',7:'__IMG:change-7__',9:'__IMG:change-9__',13:'__IMG:change-13__',17:'__IMG:change-17__'};
const buyers={orange:'__IMG:buyer-orange__',green:'__IMG:buyer-green__'};
const hints=['先用实付减去价格。','停稳，看亮起的钱袋，再拿取。'];
const cues=steps=>({goal:steps[0],steps,hint:'delivery-hint',hint2:'delivery-help',praise:'delivery-praise'});
K.ready({title:'挑出找零，再送给买家',sub:'先算实付减价格。取零钱袋，避开过道，送对买家。'});
const options=K.gameTemplates.listenDelivery({
 voiceLead:true,stepVoiceLead:true,
 art:{backdrop:'__IMG:market-game-yard__',frames:['__IMG:market-cart__','__IMG:market-cart__','__IMG:market-bag__'],sticker:'__IMG:market-sticker__',icons:{...money,...buyers}},
 cues:[cues(['change-6','buyer-orange']),cues(['change-11','buyer-green','change-5','buyer-orange']),cues(['change-13','buyer-orange','change-17','buyer-green'])],
 levels:[
  {pickup:[[4,4],[6,6]],drop:[['orange',4],['green',2]],orders:[[4,'orange']],lanes:[{row:2,speed:.7,spacing:6,phase:1.3}],step:.36,hints},
  {pickup:[[9,4],[0,6],[5,2]],drop:[['orange',2],['green',4]],orders:[[9,'green'],[0,'orange']],lanes:[{row:1,speed:.85,spacing:5.2,phase:1.6},{row:3,speed:-1.1,spacing:5,phase:2.2}],step:.31,hints},
  {pickup:[[7,2],[3,4],[13,6],[17,8]],drop:[['orange',2],['green',6]],orders:[[7,'orange'],[3,'green']],lanes:[{row:1,speed:1.1,spacing:5,phase:2.2},{row:2,speed:-1.3,spacing:4.8,phase:.4},{row:3,speed:1.4,spacing:5,phase:1.5}],step:.28,hints}
 ],doneText:'找零送对了！'
});
const amounts={4:[6,10],9:[11,20],0:[5,5],7:[13,20],3:[17,20]};
const draw=options.draw;
options.draw=(frame,c)=>{
 draw(frame,c);
 const {w,level}=frame.data;
 if(!w)return;
 const order=level.orders[w.order];
 if(!order)return;
 const [price,paid]=amounts[order[0]];
 c.fillStyle='#fff2d6';K.draw.rr(c,1035,103,224,140,16);c.fill();
 K.draw.text(c,'价 '+price+'元',1147,143,38,'#284e43');
 K.draw.text(c,'付 '+paid+'元',1147,211,38,'#284e43');
};
const game=K.game(options);
game.follow('#market-order',()=>({x:1035,y:103,w:224,h:140}));
game.follow('#market-bag',()=>({x:580,y:480,w:90,h:90}));
