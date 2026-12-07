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

K.game(K.gameTemplates.listenDelivery({
  title:'听指令，按顺序送工具',
  voiceLead:true, stepVoiceLead:true,
  doneText:'一步一步听，桌上的东西都送回去啦！',
  art:{
    backdrop:'__IMG:command-two-steps__', frames:['__IMG:post-van__'], sticker:'__IMG:post-van__',
    icons:{pencil:'__IMG:pencil__',book:'__IMG:book__',ruler:'__IMG:ruler__',
      pencilcase:'__IMG:pencilcase__',shelf:'__IMG:shelf__',tray:'__IMG:tray__'}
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
}));
