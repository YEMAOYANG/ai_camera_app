import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { chromium, type Browser, type Frame, type Page } from 'playwright-core';
import { ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME } from '@/lib/mira/activity-checkpoint-archive';
import { CHECKPOINT_VALUE_CODEC } from '@/lib/mira/activity-checkpoint-common-adapters';
import { patchPinyinActivityCheckpointAdapters } from '@/lib/mira/activity-checkpoint-pinyin-adapters';
type Json = Record<string, unknown>;
type TestWindow = Window & { miraActivityCheckpoint: { capture(): Json; restore(value: unknown): boolean; begin(): boolean }; checkpointNarrations: string[] };
type BusinessCase = { profile:number;program:string;title:string;selectors:string;kind:string;document?:string;branch?:boolean;mode?:string;dense?:boolean };
/** One immutable real document for every independently reviewed lexical profile.
 * Each case makes real pointer/keyboard input; snapshots are never hand-edited. */
const decodeDomainForTest=new Function('value',CHECKPOINT_VALUE_CODEC+ACTIVITY_CHECKPOINT_ARCHIVE_RUNTIME+`;const domain=checkpointDecode(value);return Object.hasOwn(domain,'checkpointArchive')?checkpointArchiveDecode(domain.checkpointArchive):domain;`) as (value:unknown)=>Json;
const domainOf=(snapshot:Json)=>decodeDomainForTest(snapshot.domain);
const BUSINESS_PROFILES: BusinessCase[] = [
  {
    "profile": 0,
    "program": "10138:2afd94d0:f12368ba",
    "title": "封面上的八个字",
    "selectors": "#choices button",
    "kind": "click"
  },
  {
    "profile": 1,
    "program": "16480:598cfdab:13116bb5",
    "title": "给两兄弟找字卡",
    "selectors": "#targets button",
    "kind": "click"
  },
  {
    "profile": 2,
    "program": "18138:e06b367f:2d8aca35",
    "title": "i的四声",
    "selectors": "#activity-svg path",
    "kind": "trace"
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "给三个音节找位置",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 4,
    "program": "16223:5fe03c31:d724cfcf",
    "title": "画里的山和水",
    "selectors": "#primary",
    "kind": "click"
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "听词语找活动",
    "selectors": "#targets button",
    "kind": "click"
  },
  {
    "profile": 6,
    "program": "13327:82c35ff7:e6adb1ad",
    "title": "把两个声音连起来",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 7,
    "program": "11713:7356fe5d:10620177",
    "title": "看看字词和一句话",
    "selectors": "#cards button,#choices button,#say",
    "kind": "click"
  },
  {
    "profile": 8,
    "program": "6513:ff0458d2:ac60e078",
    "title": "听声音找g",
    "selectors": "#choices button",
    "kind": "click"
  },
  {
    "profile": 9,
    "program": "14187:c6762ec8:1bb714a6",
    "title": "换换声调，再来拼一拼",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 10,
    "program": "8027:3c0600e5:80048a03",
    "title": "听一听，找出d的图卡",
    "selectors": "#choice-0,#choice-1",
    "kind": "click"
  },
  {
    "profile": 11,
    "program": "18489:46786766:80bf672c",
    "title": "把d这一组音节接起来",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 12,
    "program": "8632:9251d163:8693e185",
    "title": "认识单韵母i",
    "selectors": ".glyph-card",
    "kind": "click"
  },
  {
    "profile": 13,
    "program": "10416:32ce60c6:77e9e82e",
    "title": "给i标声调",
    "selectors": ".tone-card,#tone-slot",
    "kind": "click"
  },
  {
    "profile": 14,
    "program": "8724:511bf040:8494594c",
    "title": "听清再配对",
    "selectors": ".letter-card,#letterCardsContainer button,#letterCardsContainer [role=button]",
    "kind": "click"
  },
  {
    "profile": 15,
    "program": "22547:1ca775c3:ffba2ebf",
    "title": "试着写一写九",
    "selectors": "#writingSvg path",
    "kind": "trace"
  },
  {
    "profile": 16,
    "program": "14513:d3b2dadb:daec7289",
    "title": "听清四组声调",
    "selectors": "#cards button",
    "kind": "click"
  },
  {
    "profile": 17,
    "program": "9973:336c2819:93678edf",
    "title": "菜长大前做了什么",
    "selectors": "[data-source],[data-item],.picture-card,.slot,.node",
    "kind": "click"
  },
  {
    "profile": 18,
    "program": "6128:a63dcb30:d65952ac",
    "title": "听声音找字母",
    "selectors": "[data-key],.choice,.option,.letter-card",
    "kind": "click"
  },
  {
    "profile": 19,
    "program": "23653:21ff52db:8947bfa1",
    "title": "沿两笔写一写",
    "selectors": "#writingSvg path",
    "kind": "trace"
  },
  {
    "profile": 20,
    "program": "18452:dda287ee:9b89ab3a",
    "title": "前后连起来读",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 21,
    "program": "22336:bf4c8512:608df5b4",
    "title": "看示范，沿线试写d",
    "selectors": "#accepted-0,#accepted-1",
    "kind": "trace"
  },
  {
    "profile": 22,
    "program": "24078:d779b578:a3bcdf14",
    "title": "看看爸爸的图，听听称呼",
    "selectors": "#singleCard,#target-father,#wordCard",
    "kind": "click"
  },
  {
    "profile": 23,
    "program": "9027:2d52c20e:c77a965c",
    "title": "把两个声音放在一起听",
    "selectors": "#card-ie,#leftWindow,#rightWindow",
    "kind": "click"
  },
  {
    "profile": 24,
    "program": "11116:576952cd:403ad135",
    "title": "ie：做一页可修改的声音书",
    "selectors": "[data-token],[data-id],[data-card],#slot-left,#slot-right",
    "kind": "click"
  },
  {
    "profile": 25,
    "program": "10141:5eba4b7a:46f45be6",
    "title": "给画册排好拼音题签",
    "selectors": "#writingBoard,#leftBtn,#rightBtn,#utterXieBtn",
    "kind": "click"
  },
  {
    "profile": 26,
    "program": "10593:6c425dcb:f06e777f",
    "title": "改一改，窗外发生什么",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 27,
    "program": "21628:5eeabe1e:e78161b8",
    "title": "做一页自己的冬夜图景",
    "selectors": "#add-plum,#move-right",
    "kind": "click"
  },
  {
    "profile": 28,
    "program": "10676:7d98edb0:ea19a0ac",
    "title": "用观察窗看看哪里弯弯",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 29,
    "program": "3305:44317a1c:d62e58da",
    "title": "听听三只声音帆船",
    "selectors": "#boat-ao,#boat-ou",
    "kind": "click"
  },
  {
    "profile": 30,
    "program": "9653:eef3cb29:bcde31d9",
    "title": "换声调，听哪里变了",
    "selectors": "#chooseRight,#finals button,#tones button",
    "kind": "click"
  },
  {
    "profile": 31,
    "program": "12036:bb4575f4:ed24877a",
    "title": "ɑo拼读工坊",
    "selectors": "#pool button,#pool [role=button],#slots [role=button]",
    "kind": "click"
  },
  {
    "profile": 32,
    "program": "12999:92a56ff4:cbf679d2",
    "title": "给小牛做一张名字牌",
    "selectors": "#pick-xiao,#pick-niu,#move-right",
    "kind": "click"
  },
  {
    "profile": 33,
    "program": "9547:c91658a8:62200e98",
    "title": "让字和风景在一起",
    "selectors": "#regions button,#regions [role=button],#frame",
    "kind": "click"
  },
  {
    "profile": 35,
    "program": "10401:17b93f11:8594d471",
    "title": "点亮三个声音小屋",
    "selectors": "[data-sound],[data-house],.sound-card,.house",
    "kind": "click"
  },
  {
    "profile": 36,
    "program": "16994:3d433713:9110c07b",
    "title": "换轨道，听声音怎样变",
    "selectors": ".final-btn,.track-rail",
    "kind": "click"
  },
  {
    "profile": 37,
    "program": "15399:76bb7f22:b65d0fcc",
    "title": "ɑi音节工坊",
    "selectors": "#componentDock button,#componentDock [role=button],#slot1",
    "kind": "click"
  },
  {
    "profile": 38,
    "program": "16246:7d06f558:dbca1648",
    "title": "ei音节工坊",
    "selectors": "#componentTray button,#componentTray [role=button],#slots [role=button]",
    "kind": "click"
  },
  {
    "profile": 39,
    "program": "15860:a50fce54:d2e1aac",
    "title": "ui音节工坊",
    "selectors": "#componentPalette button,#componentPalette [role=button],#slot0",
    "kind": "click"
  },
  {
    "profile": 40,
    "program": "15414:5a657d82:deedd146",
    "title": "把音节列车送回三个家",
    "selectors": "#train-dock [role=button],#train-dock button,#tray-ɑi",
    "kind": "click"
  },
  {
    "profile": 41,
    "program": "24714:f71c5d50:f6b48f4a",
    "title": "沿着轮廓描一描pái duì",
    "selectors": "#guide-pai path,#guide-dui path",
    "kind": "trace"
  },
  {
    "profile": 42,
    "program": "10548:d2ac7ef1:afe47209",
    "title": "把果蔬送进两个篮子",
    "selectors": ".item-card,#zoneVegetable",
    "kind": "click"
  },
  {
    "profile": 43,
    "program": "10350:a250889:75a3de99",
    "title": "让五个字回到图片旁",
    "selectors": "[data-char],[data-slot],.char-card,.drop-zone",
    "kind": "click"
  },
  {
    "profile": 44,
    "program": "11678:957f3d3a:232f69ea",
    "title": "按顺序摆好原创洗手步骤图",
    "selectors": "#cardDock [role=button],#routeBoard [role=button],.step-card",
    "kind": "click"
  },
  {
    "profile": 45,
    "program": "11093:fafda746:547d8a4e",
    "title": "看看示例星期三",
    "selectors": ".period-row",
    "kind": "click"
  },
  {
    "profile": 46,
    "program": "15332:463c300f:4149f43f",
    "title": "课程里的八个字",
    "selectors": "#choice0,#choice1",
    "kind": "click"
  },
  {
    "profile": 47,
    "program": "28743:e990ce8f:f08483f9",
    "title": "按顺序写午",
    "selectors": "#guidedPoint,#continuousModeBtn",
    "kind": "click"
  },
  {
    "profile": 48,
    "program": "19684:ccf982e2:18bcec04",
    "title": "我的字母造型",
    "selectors": "#materialGrid button,#placementTargets button",
    "kind": "click"
  },
  {
    "profile": 49,
    "program": "17730:82447adf:5228726f",
    "title": "词语图画按听到的顺序排",
    "selectors": "#cardPool [role=button],#slot0",
    "kind": "click"
  },
  {
    "profile": 50,
    "program": "11565:33eb6e9f:3f6a535b",
    "title": "图景里找一找",
    "selectors": "#hit-fish,#viewLeftBtn",
    "kind": "click"
  },
  {
    "profile": 51,
    "program": "15465:b31d5622:ff3c6ea2",
    "title": "摆出自己的图景",
    "selectors": "#shelf-items button,#drop-layer",
    "kind": "click"
  },
  {
    "profile": 52,
    "program": "13692:126e113:edf27713",
    "title": "我的颜色图案",
    "selectors": "#colorPalette button,#grid button,#grid [role=button]",
    "kind": "click"
  },
  {
    "profile": 53,
    "program": "9126:d2a67375:1f2144f5",
    "title": "和大人一起读谁会飞",
    "selectors": "#cardBird,#cardHorse,#btnLater,#btnSpeak",
    "kind": "click"
  },
  {
    "profile": 54,
    "program": "11440:8222c5d4:a21614d8",
    "title": "把声音和字形联系起来",
    "selectors": "#choiceY,#centerSlot",
    "kind": "click"
  },
  {
    "profile": 55,
    "program": "28836:b01ae6e9:1119450f",
    "title": "在四线格里写y",
    "selectors": "[id*=guided],[id*=hot],#gridSvg path",
    "kind": "trace"
  },
  {
    "profile": 56,
    "program": "28412:8307f49e:37a0a77c",
    "title": "在四线格里写w",
    "selectors": "[id*=guided],[id*=hot],#guideStroke1",
    "kind": "trace"
  },
  {
    "profile": 57,
    "program": "13752:96b75bfb:4b8949e7",
    "title": "试一试拼写怎样变",
    "selectors": ".prefix-card,#prefixSlot",
    "kind": "click"
  },
  {
    "profile": 58,
    "program": "12543:4ad08b8d:9cd1cf27",
    "title": "摆卡拼出三个音节",
    "selectors": "#cardsPool [role=button],#slot0",
    "kind": "click"
  },
  {
    "profile": 59,
    "program": "14749:b56e8940:c71283e0",
    "title": "把鱼和鸭的字卡送回去",
    "selectors": ".picture-slot",
    "kind": "click"
  },
  {
    "profile": 60,
    "program": "14536:c471b3c7:dad4ff6d",
    "title": "把乌鸦两个字排好",
    "selectors": "#card-乌,#slot0",
    "kind": "click"
  },
  {
    "profile": 61,
    "program": "10702:390f4658:e6544aa0",
    "title": "排一条池塘图画介绍",
    "selectors": "#choicePool [role=button],#slot0",
    "kind": "click"
  },
  {
    "profile": 62,
    "program": "15564:44b416f8:bbc4ae54",
    "title": "把两部分组成一个声母",
    "selectors": "#part-z,#slot-left",
    "kind": "click"
  },
  {
    "profile": 63,
    "program": "15983:fc090b05:7ba777f5",
    "title": "按听到的顺序找到两张卡",
    "selectors": ".pool-card,[data-slot-index]",
    "kind": "click"
  },
  {
    "profile": 64,
    "program": "42475:2c69c671:7421e165",
    "title": "连着看，分笔写三个声母",
    "selectors": "#traceSvg path",
    "kind": "trace"
  },
  {
    "profile": 65,
    "program": "24631:b430dcb1:a6a8c409",
    "title": "把小弯和竖写完整",
    "selectors": "#stroke1Path,#stroke2Path",
    "kind": "trace"
  },
  {
    "profile": 66,
    "program": "30730:e107bba0:18baa0e0",
    "title": "把这一组音节拼起来",
    "selectors": "#componentTray [role=button],#slotsArea [role=button]",
    "kind": "click"
  },
  {
    "profile": 67,
    "program": "25009:5c43f408:f0e07d68",
    "title": "把这一组音节拼起来",
    "selectors": "#cardsRow [role=button],#slotsRow [role=button]",
    "kind": "click"
  },
  {
    "profile": 68,
    "program": "25293:a0196126:455b5c2a",
    "title": "把这一组音节拼起来",
    "selectors": "#componentTray [role=button],#slotsArea [role=button]",
    "kind": "click"
  },
  {
    "profile": 69,
    "program": "33910:5d159346:a1da2dcc",
    "title": "把这一组音节拼起来",
    "selectors": "#trayRow [role=button],#slotsRow [role=button]",
    "kind": "click"
  },
  {
    "profile": 70,
    "program": "38243:ce2a7c00:7a271f68",
    "title": "留下中间一张，试着换两边",
    "selectors": ".source-card,[data-slot]",
    "kind": "click"
  },
  {
    "profile": 71,
    "program": "22587:4033addd:78719d53",
    "title": "带上声调再听整卡",
    "selectors": "[data-token],[data-round-token],.token-card,.whole-card",
    "kind": "click"
  },
  {
    "profile": 72,
    "program": "20185:452a1c2e:7f0a2030",
    "title": "给桌面和纸找字卡",
    "selectors": "#wordCardSlot,#dropTable",
    "kind": "click"
  },
  {
    "profile": 73,
    "program": "14630:acb36c9d:76f9cc51",
    "title": "一个字说动作，一个字说物品",
    "selectors": "#cardRead,#btnCheck",
    "kind": "click"
  },
  {
    "profile": 74,
    "program": "16412:75fae1b3:e5632db3",
    "title": "安排自己想说的两件事",
    "selectors": "#source-wipe,#slot-0",
    "kind": "click"
  },
  {
    "profile": 75,
    "program": "13029:a760da15:a0edbcdb",
    "title": "给同伴一个活动提示",
    "selectors": "#choice-wipe,#choice-fold",
    "kind": "click"
  },
  {
    "profile": 76,
    "program": "6878:72dee557:36f6fee1",
    "title": "听声音找折线字形",
    "selectors": "[data-key],.choice,.option,.letter-card",
    "kind": "click"
  },
  {
    "profile": 77,
    "program": "18961:f87893e0:b3b69b62",
    "title": "轮到谁来一起玩",
    "selectors": "#targets button",
    "kind": "click"
  },
  {
    "profile": 78,
    "program": "17201:3e9dc93:745914df",
    "title": "让三个声音滑到一起",
    "selectors": "#source-0,#slot-0",
    "kind": "click"
  },
  {
    "profile": 79,
    "program": "33895:5da8cdd0:1010605e",
    "title": "看大地的图，认认大字",
    "selectors": "[data-answer],[data-observe],#next",
    "kind": "click"
  },
  {
    "profile": 80,
    "program": "4273:464db719:3843f3ef",
    "title": "张口认识ɑ",
    "selectors": ".mouth-card,#try-btn",
    "kind": "click"
  },
  {
    "profile": 81,
    "program": "3946:6940e5b8:a08e322a",
    "title": "圆口认识o",
    "selectors": "#try-btn,#demo-img",
    "kind": "click"
  },
  {
    "profile": 82,
    "program": "6168:1a0c5f3d:e0d85a99",
    "title": "听一听，配口型",
    "selectors": ".mouth-card,#slot",
    "kind": "drag"
  },
  {
    "profile": 83,
    "program": "19904:31c96544:3710acda",
    "title": "声音的四种走向",
    "selectors": ".trace path",
    "kind": "trace"
  },
  {
    "profile": 84,
    "program": "4124:3b7c45ca:714ab61e",
    "title": "ɑ的四声",
    "selectors": ".thumb",
    "kind": "observe"
  },
  {
    "profile": 85,
    "program": "4282:ca6e08a4:cdb19276",
    "title": "四条线，三个格",
    "selectors": "#band-upper,#band-middle",
    "kind": "click"
  },
  {
    "profile": 86,
    "program": "6181:995fb13:b23e913b",
    "title": "把字母送到中格",
    "selectors": ".card,.mid-band",
    "kind": "drag"
  },
  {
    "profile": 87,
    "program": "17711:f82c5690:7ad64934",
    "title": "两笔写ɑ",
    "selectors": "#demo1,#demo2",
    "kind": "trace"
  },
  {
    "profile": 88,
    "program": "15436:b33ffe8a:f2037124",
    "title": "一笔写o",
    "selectors": "#demo1",
    "kind": "trace"
  },
  {
    "profile": 0,
    "program": "10138:2afd94d0:f12368ba",
    "title": "让字卡回到封面",
    "selectors": "#choices button",
    "kind": "click",
    "document": "e6e8250bff74bd7f87f3e8fd48a8d1cd466a39289111c7742f83311d62f4af57",
    "branch": true
  },
  {
    "profile": 0,
    "program": "10138:2afd94d0:f12368ba",
    "title": "看图读蜡笔",
    "selectors": "#choices button",
    "kind": "click",
    "document": "42aa2f0096f7dd42a58e16a4fb7a66871d6f95833c7c1d6b0f28e4bfffe934c1",
    "branch": true
  },
  {
    "profile": 0,
    "program": "10138:2afd94d0:f12368ba",
    "title": "把相同的韵母放一起",
    "selectors": "#choices button",
    "kind": "click",
    "document": "08760be4937d410acf76e8ce64a86b26cc8ad809eddc8ce3ddb3b482b3b49386",
    "branch": true
  },
  {
    "profile": 1,
    "program": "16480:598cfdab:13116bb5",
    "title": "和大人打开自己的书",
    "selectors": "#targets button",
    "kind": "click",
    "document": "b8681b7817d00b364c0d0647a81c0aa6dc08f7debf42b0328d7b6e70cb1dff73",
    "branch": true
  },
  {
    "profile": 1,
    "program": "16480:598cfdab:13116bb5",
    "title": "找一找水和雨的声音",
    "selectors": "#targets button",
    "kind": "click",
    "document": "ec1c422f6800a33b1c129d2ead7972b9e70815e7d25a577ba11adf65fb9bf67a",
    "branch": true
  },
  {
    "profile": 1,
    "program": "16480:598cfdab:13116bb5",
    "title": "看图说自己的发现",
    "selectors": "#targets button",
    "kind": "click",
    "document": "e280627230e86f71a94ccd28dcd010b07d4149859a23b30333d508be95a0b4b2",
    "branch": true
  },
  {
    "profile": 2,
    "program": "18138:e06b367f:2d8aca35",
    "title": "i先写竖，再写点",
    "selectors": "#activity-svg path",
    "kind": "trace",
    "document": "14c71e29edea8bbfe554f990769867dad6e4456e58e1935cc6bfec12383129ea",
    "branch": true
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "两点藏在哪里",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "547a218fc6b79e06d99f07c0543542b0971b4110324dea31124cfcc661cefa18",
    "branch": true
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "拼好再听一听",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "b04e5ab7d01f44d8f61113a6bfd8138d8f840550e981a84f409d9251ffc82d24",
    "branch": true
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "把韵母还原出来",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "298a5a73e6b8a3ccc89c92e325dcba9652e0dd33da8421d45fc43eeefdfd8a69",
    "branch": true
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "前后连起来读",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "bdd017261ed23440397334b73130cc381ba1e4d568b3f6a6a26d5de245d0c806",
    "branch": true
  },
  {
    "profile": 3,
    "program": "14570:926a504d:702f2549",
    "title": "三块滑成一个音节",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "dff97a4b3d4c31d0cb5ea87d3b74236795248623e8f8d5c8c04cc06e0c5c4448",
    "branch": true
  },
  {
    "profile": 3,
    "program": "13559:723878fb:8479158d",
    "title": "整张音节一口气读",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "8ec353bce802e64096d8fdb30e3d93a4274777e61983405527bd49f57ef395e4",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16223:5fe03c31:d724cfcf",
    "title": "和大人打开故事",
    "selectors": "#primary",
    "kind": "click",
    "document": "7b6183ea7f7f5e195f12ef4a0f3b26ac4c037271c2a8864aa3e4a026d18181aa",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16223:5fe03c31:d724cfcf",
    "title": "两只兔子要了什么",
    "selectors": "#primary",
    "kind": "click",
    "document": "500a1ddfcd3365e14a311de7490bd87fca25abad90880920705d077c1bcc3f42",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16223:5fe03c31:d724cfcf",
    "title": "后来发生了什么",
    "selectors": "#primary",
    "kind": "click",
    "document": "d69d2b2b881a963d440543dca254d2f054206e6fdb4b7194fe56cd8175c56f42",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16223:5fe03c31:d724cfcf",
    "title": "菜长大前做了什么",
    "selectors": "#primary",
    "kind": "click",
    "document": "0b771c0a94779213e7ac755f238ca5f5236c605e4cdfa428213a51882b58ff65",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16395:bec055bb:9be4cf0b",
    "title": "跟着画面读一读",
    "selectors": "#primary",
    "kind": "click",
    "document": "a827bc6c2b147920ef642d2c641459b38350b3f9b08dd3b82f6e53468682e6e8",
    "branch": true
  },
  {
    "profile": 4,
    "program": "16208:c9389d4f:d75525cd",
    "title": "把原因和结果连起来",
    "selectors": "#primary",
    "kind": "click",
    "document": "b80cddbdb48d30c40b579a43b461d1b33cc5fbc3ffbf1f2c74b461d6ebec73b9",
    "branch": true
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "在词语里找四个字",
    "selectors": "#targets button",
    "kind": "click",
    "document": "796c2625a8d7d1444c3722c592ba21e30e301004348cbe9d5332f8d9b8439447",
    "branch": true
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "把字卡送到图片旁",
    "selectors": "#targets button",
    "kind": "click",
    "document": "fc0ce1c07a50dfb9580ffe511744395d6b3259dc30d1dcd55fcea1a90ba00521",
    "branch": true
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "打开自己的书一起读",
    "selectors": "#targets button",
    "kind": "click",
    "document": "e710ce337d35d89cfdcc6f2a31b1e6526e754b586bfc37de2169a21d71324929",
    "branch": true
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "把邀请说给同伴听",
    "selectors": "#targets button",
    "kind": "click",
    "document": "6fe64355321aa64abad0c069de5aeedfc1ce558aed544188c3e199808eddb491",
    "branch": true
  },
  {
    "profile": 5,
    "program": "15869:ac95fda6:71b32c30",
    "title": "轮到谁来一起玩",
    "selectors": "#targets button",
    "kind": "click",
    "document": "6da9fb4fb88834be38b6581e75da3abce74c20ca45c6a36d1c679d15f68ece6c",
    "branch": true
  },
  {
    "profile": 7,
    "program": "11713:7356fe5d:10620177",
    "title": "听一听它说了什么",
    "selectors": "#cards button,#choices button,#say",
    "kind": "click",
    "document": "6d73bbbae5a54f8bebe792670b77e49467171a2d37f06c8f773ac12007521682",
    "branch": true
  },
  {
    "profile": 7,
    "program": "11713:7356fe5d:10620177",
    "title": "把桥边的事情说成一句话",
    "selectors": "#cards button,#choices button,#say",
    "kind": "click",
    "document": "0b706bc64f02f10578201c7bb6bd7e1492996095e6140546048d58b4cfb1a0ff",
    "branch": true
  },
  {
    "profile": 7,
    "program": "11713:7356fe5d:10620177",
    "title": "翻开自己的书读一读",
    "selectors": "#cards button,#choices button,#say",
    "kind": "click",
    "document": "20f676cd5234c0d0a74d6a48faa0d6eac90f6a4e5a91cb8a101c1d6525782d66",
    "branch": true
  },
  {
    "profile": 7,
    "program": "11713:7356fe5d:10620177",
    "title": "把发现告诉一个人",
    "selectors": "#cards button,#choices button,#say",
    "kind": "click",
    "document": "f7adfe90be5692f400b92a95b2df1cbadc811ca2febd81617c07b75594ae1bb1",
    "branch": true
  },
  {
    "profile": 9,
    "program": "14187:c6762ec8:1bb714a6",
    "title": "把b这一组音节接起来",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "5033ae4482695ae455f25e96aeebb2d8d9aeda2d17ce9d4b71971c5d366b3ff6",
    "branch": true
  },
  {
    "profile": 9,
    "program": "14469:94e15b78:a7a8121a",
    "title": "把前后两个声音连起来",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "6f72720f724966bd2a2eb38d6d158cf0b9321bc20cd6c352ac1f3866341ed846",
    "branch": true
  },
  {
    "profile": 11,
    "program": "18509:c3b0636d:3f70c481",
    "title": "把前后两个声音连起来",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "a8a03749f08a4ae90ac4f74b4e425b4bae013313c073a2d05fff13dca301704d",
    "branch": true
  },
  {
    "profile": 17,
    "program": "9973:336c2819:93678edf",
    "title": "把原因和结果连起来",
    "selectors": "[data-source],[data-item],.picture-card,.slot,.node",
    "kind": "click",
    "document": "17576f9280bf230943595fee3b9581aa9bfe3dfca39de6ab5d2cb56bc3e5cf6b",
    "branch": true
  },
  {
    "profile": 20,
    "program": "18452:dda287ee:9b89ab3a",
    "title": "三块滑成一个音节",
    "selectors": "#source-0,#slot-0",
    "kind": "click",
    "document": "825dc2898ce97260ecb1d8f5e1de5d0d2ce9fdc58361baed69552ba42c454697",
    "branch": true
  },
  {
    "profile": 34,
    "program": "12188:a4264698:e159f936",
    "title": "做自己的河边导览图",
    "selectors": "#palette button,#board",
    "kind": "click"
  },
  {
    "profile": 55,
    "program": "28836:b01ae6e9:1119450f",
    "title": "在四线格里写y（连续描线模式）",
    "selectors": "[id*=guided],[id*=hot],#gridSvg path",
    "kind": "trace",
    "branch": true,
    "mode": "freehand"
  },
  {
    "profile": 56,
    "program": "28412:8307f49e:37a0a77c",
    "title": "在四线格里写w（连续描线模式）",
    "selectors": "[id*=guided],[id*=hot],#guideStroke1",
    "kind": "trace",
    "branch": true,
    "mode": "freehand"
  },
  {
    "profile": 41,
    "program": "24714:f71c5d50:f6b48f4a",
    "title": "沿着轮廓描一描pái duì（长笔迹）",
    "selectors": "#guide-pai path,#guide-dui path",
    "kind": "trace",
    "branch": true,
    "dense": true
  },
  {
    "profile": 51,
    "program": "15465:b31d5622:ff3c6ea2",
    "title": "摆出自己的图景（拖拽后立即恢复）",
    "selectors": "#shelf-items button,#drop-layer",
    "kind": "click",
    "branch": true,
    "mode": "gesture-clock"
  }
];

describe.skipIf(process.env.FORMAL_INSPECTION_BROWSER!=='1'||!process.env.MIRA_ACTIVE_GAME_INVENTORY_PATH)('phonics real business recovery',()=>{
 let browser:Browser, originals:Map<string,string>;
 beforeAll(async()=>{
  const inventory=JSON.parse(readFileSync(process.env.MIRA_ACTIVE_GAME_INVENTORY_PATH!,'utf8'));
  originals=new Map();
  for(const course of inventory.courses)for(const activity of course.activities){
   const html=readFileSync(activity.htmlPath,'utf8'),patched=patchPinyinActivityCheckpointAdapters(html);
   const program=patched.match(/mira\.activity-checkpoint\.pinyin\.([^"']+)\.v1/)?.[1];
   if(program&&!originals.has(program))originals.set(program,html);
   if(program)originals.set(program+':'+createHash('sha256').update(html).digest('hex'),html);
  }
  for(const item of BUSINESS_PROFILES)expect(originals.has(item.program+(item.document?':'+item.document:'')),item.title).toBe(true);
  browser=await chromium.launch({executablePath:process.env.MIRA_FORMAL_QA_BROWSER_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,args:['--disk-cache-size=1048576','--media-cache-size=1048576']});
 },45000);
 afterAll(async()=>{await browser?.close();},30000);
 async function documentFrame(page:Page,html:string){
  const scaffold=`<script>window.checkpointNarrations=[];Math.random=()=>0.05;window.miraCancelNarration=()=>{};window.miraNarrate=cueId=>{checkpointNarrations.push(cueId);setTimeout(()=>{dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'playing'}}));setTimeout(()=>dispatchEvent(new CustomEvent('mira-narration-state',{detail:{cueId,status:'ready'}})),2);},0);return true;};</script>`;
  const patched=patchPinyinActivityCheckpointAdapters(html).replace(/<script\b[^>]*\bid=["']mira-pre-recorded-audio["'][^>]*>[\s\S]*?<\/script\s*>/i,scaffold);
  await page.setContent('<style>body{margin:0}iframe{width:1100px;height:820px;border:0}</style>');
  await page.evaluate(content=>{const f=document.createElement('iframe');f.sandbox.add('allow-scripts');f.srcdoc=content;document.body.append(f);},patched);
  const frame=(await(await page.locator('iframe').elementHandle())!.contentFrame())!;
  await frame.waitForFunction(()=>!!(window as unknown as TestWindow).miraActivityCheckpoint);
  await page.evaluate(()=>document.querySelector('iframe')!.contentWindow!.postMessage({type:'MIRA_NARRATION_VISIBILITY',visible:true},'*'));
  return frame;
 }
 const capture=(frame:Frame)=>frame.evaluate(()=>(window as unknown as TestWindow).miraActivityCheckpoint.capture());
 async function clickVisible(frame:Frame,selector:string){
  const targets=frame.locator(selector);for(let i=0;i<Math.min(16,await targets.count());i++){
   const target=targets.nth(i);if(!await target.isVisible()||!await target.isEnabled())continue;
   if(await target.getAttribute('aria-disabled')==='true')continue;
   try{await target.click({timeout:600});await frame.waitForTimeout(45);return true;}catch{}
  }return false;
 }
 async function start(frame:Frame){
  await frame.evaluate(()=>(window as unknown as TestWindow).miraActivityCheckpoint.begin());
  await frame.waitForTimeout(120);
  for(const selector of ['#startBtn,#start,#start-btn,#btn-start,#btnStart,#beginBtn,#begin,#startButton', 'button[onclick*=start],#play,#btnGuide,#replay-btn,#replayButton,#relistenBtn,#listenBtn,#replay,#btnReplay,#nextBtn,#primary']){
   if(await clickVisible(frame,selector)){await frame.waitForTimeout(160);break;}
  }
 }
 function meaning(value:unknown):unknown{
  if(value instanceof Set)return{$set:Array.from(value).map(meaning)};
  if(value instanceof Map)return{$map:Array.from(value).map(meaning)};
  if(Array.isArray(value))return value.map(meaning);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).filter(([key,v])=>!(key==='active'&&typeof v==='boolean')&&!['admitted','started','canAnswer','canPlace','canChoose','traceEnabled','canTrace','canDraw','guideReady','initialGuidanceRequested','startReady','parentKnown','parentAllowed','token','blockedUntil','blockedUntilPlayback','startTimer','currentRoundToken'].includes(key)).map(([key,v])=>[key,meaning(v)]));
  return value;
 }
 async function changed(frame:Frame,before:Json,observation=false){const next=await capture(frame);return JSON.stringify(observation?next.view:meaning(domainOf(next)))!==JSON.stringify(observation?before.view:meaning(domainOf(before)));}
 async function draw(frame:Frame,page:Page,selector:string,before:Json,dense=false){
  const paths=await frame.locator(selector).evaluateAll(nodes=>nodes.filter(n=>n instanceof SVGPathElement&&n.getAttribute('d')&&n.getTotalLength()>10).slice(0,20).map(node=>{
   const path=node as SVGPathElement,matrix=path.getScreenCTM(),length=path.getTotalLength();if(!matrix)return[];
   return Array.from({length:36},(_,i)=>{const p=path.getPointAtLength(length*i/35),q=new DOMPoint(p.x,p.y).matrixTransform(matrix);return{x:q.x,y:q.y};});
  }));
   for(const sampled of paths){const points=dense?Array.from({length:40},()=>sampled).flat():sampled;if(!points.length)continue;const box=(await page.locator('iframe').boundingBox())!;await page.mouse.move(box.x+points[0].x,box.y+points[0].y);await page.mouse.down();for(const p of points.slice(1))await page.mouse.move(box.x+p.x,box.y+p.y);await page.mouse.up();await frame.waitForTimeout(60);if(await changed(frame,before))return true;}
  return paths.length>0;
 }
 async function action(frame:Frame,page:Page,item:BusinessCase,before:Json,continuing=false){
  const observation=item.kind==='observe';
  if(item.profile===41&&continuing){const paths=domainOf(before).pathHistory as unknown[];await clickVisible(frame,'#undoBtn');expect(domainOf(await capture(frame)).pathHistory).toHaveLength(paths.length-1);return await changed(frame,before);}
  if(item.profile===24){
   const saved=domainOf(before),state=saved.state as Json,word=String(state.word);
   if(continuing){await clickVisible(frame,'#undo-btn');await frame.waitForTimeout(50);expect(((domainOf(await capture(frame)).drafts as Record<string,Json>)[word].slots as unknown[]).filter(Boolean)).toHaveLength(0);return await changed(frame,before);}
   if(!await clickVisible(frame,'[data-piece]')){await clickVisible(frame,'#relisten-btn');await frame.waitForTimeout(80);await clickVisible(frame,'[data-piece]');}
   await clickVisible(frame,'#slot-left');expect(((domainOf(await capture(frame)).drafts as Record<string,Json>)[word].slots as unknown[]).filter(Boolean)).toHaveLength(1);return await changed(frame,before);
  }
  if(item.profile===51){
   if(continuing&&item.mode==='gesture-clock'){await clickVisible(frame,'.source-card[data-key="tree"]');await frame.waitForTimeout(80);const world=frame.locator('#scene-world'),size=(await world.boundingBox())!;await world.click({position:{x:size.width*.15,y:size.height*.55}});await frame.waitForTimeout(40);expect((domainOf(await capture(frame)).state as Json).objects).toHaveLength(2);return await changed(frame,before);}
   if(continuing){const old=(domainOf(before).state as Json).objects as Json[];await clickVisible(frame,'[data-nudge="4,0"],[data-nudge="-4,0"],[data-nudge]');expect((domainOf(await capture(frame)).state as Json).objects).not.toEqual(old);return await changed(frame,before);}
   await clickVisible(frame,'.source-card[data-key="mountain"]');await frame.waitForTimeout(100);
   const world=frame.locator('#scene-world'),size=await world.boundingBox();expect(size).not.toBeNull();await world.click({position:{x:size!.width*.55,y:size!.height*.45}});await frame.waitForTimeout(50);
   const state=domainOf(await capture(frame)).state as Json;expect(state.objects).toHaveLength(1);expect(state.active).toBe('mountain');
   if(item.mode==='gesture-clock'){const piece=frame.locator('[data-object="mountain"]'),box=(await piece.boundingBox())!;await page.mouse.move(box.x+box.width/2,box.y+box.height/2);await page.mouse.down();await page.mouse.move(box.x+box.width/2+30,box.y+box.height/2,{steps:8});await page.mouse.up();await frame.waitForTimeout(40);const moved=domainOf(await capture(frame)).state as Json;expect(moved.objects).not.toEqual(state.objects);expect(moved).not.toHaveProperty('suppressUntil');}
   return await changed(frame,before);
  }
  if(item.profile===48){
   if(continuing){await clickVisible(frame,'#undoBtn');expect((domainOf(await capture(frame)).state as Json).pieces).toHaveLength(0);return await changed(frame,before);}
   await clickVisible(frame,'.target-btn');await frame.waitForTimeout(100);
   await clickVisible(frame,'.material-btn[data-material="rope"]');await clickVisible(frame,'#placementTargets button');expect((domainOf(await capture(frame)).state as Json).pieces).toHaveLength(1);return await changed(frame,before);
  }
  if(item.profile===52){
   if(continuing){await clickVisible(frame,'#clearCellBtn');expect(((domainOf(await capture(frame)).state as Json).boards as unknown[][]).flat().filter(Boolean)).toHaveLength(0);return await changed(frame,before);}
   await clickVisible(frame,'[data-color="red"]');await clickVisible(frame,'[data-shape="circle"]');await clickVisible(frame,'#grid [data-index="0"]');expect(((domainOf(await capture(frame)).state as Json).boards as unknown[][]).flat().filter(Boolean)).toHaveLength(1);return await changed(frame,before);
  }
  if(item.profile===27){
   if(continuing){await clickVisible(frame,'#btn-undo');expect((domainOf(await capture(frame)).state as Json).objects).toHaveLength(0);return await changed(frame,before);}
   await clickVisible(frame,'#add-plum');expect((domainOf(await capture(frame)).state as Json).objects).toHaveLength(1);return await changed(frame,before);
  }
  if(item.profile===34){
   if(continuing){await clickVisible(frame,'#undo');expect((domainOf(await capture(frame)).state as Json).objects).toHaveLength(0);return await changed(frame,before);}
   await clickVisible(frame,'#palette button');await frame.waitForTimeout(80);const board=frame.locator('#board'),size=await board.boundingBox();expect(size).not.toBeNull();await board.click({position:{x:size!.width*.5,y:size!.height*.5}});await frame.waitForTimeout(60);expect((domainOf(await capture(frame)).state as Json).objects).toHaveLength(1);return await changed(frame,before);
  }

  if(item.profile===59){for(const card of await frame.locator('.picture-slot').all()){await card.press('Enter');await frame.waitForTimeout(50);if(await changed(frame,before))return true;}}
  if(continuing&&item.profile===81&&await clickVisible(frame,'#demo-img')&&await changed(frame,before))return true;
  if(continuing&&item.profile===12)await clickVisible(frame,'#complete-overlay button');
  if(continuing&&item.kind==='trace'&&await clickVisible(frame,'#modelBtn'))await frame.waitForTimeout(1800);
  if(continuing){for(const selector of ['#undoBtn,#btnUndo,#btn-undo,#undo,#clearCellBtn,#removePrefixBtn,#backBtn','#nextBtn,#btnNext,#next,#primary']){
   if(await clickVisible(frame,selector)&&await changed(frame,before,observation))return true;
  }}
  for(let pass=0;pass<3;pass++){
   if(item.kind==='trace'){
    if([55,56].includes(item.profile)&&!item.mode){if(await clickVisible(frame,'#guidedPoint')){expect((domainOf(await capture(frame)).pointInput as Json).step).toBeGreaterThan(0);if(await changed(frame,before))return true;}}
    if([55,56].includes(item.profile)&&item.mode==='freehand'){
     const html=originals.get(item.program)!,bank=[...html.matchAll(/["']?orderedSamples["']?\s*:\s*(\[\[[^\n]+?\]\])/g)].map(match=>JSON.parse(match[1]));
     const index=Number(domainOf(await capture(frame)).current),sample=bank[index];
     const points=await frame.evaluate(samples=>{const matrix=(document.querySelector('#glyphGroup') as SVGGElement).getScreenCTM();return matrix?samples.filter((_:unknown,index:number)=>index%4===0||index===samples.length-1).map((p:number[])=>{const q=new DOMPoint(p[0],p[1]).matrixTransform(matrix);return{x:q.x,y:q.y};}):[];},sample);
     if(points.length){const box=(await page.locator('iframe').boundingBox())!;await page.mouse.move(box.x+points[0].x,box.y+points[0].y);await page.mouse.down();for(const p of points.slice(1))await page.mouse.move(box.x+p.x,box.y+p.y);await page.mouse.up();await frame.waitForTimeout(100);if(await changed(frame,before))return true;}
    }
    if(item.profile===64){
     const html=originals.get(item.program)!,bank=[...html.matchAll(/orderedSamples:\s*(\[\[[^\n]+?\]\])/g)].map(match=>JSON.parse(match[1]));
     const current=domainOf(await capture(frame)),index=Number(current.currentStrokeIndex),target=current.currentTarget;
     const sample=bank[(target==='ch'&&index===0)?3:(target==='sh'&&index===0)?4:index];
     const points=await frame.evaluate(samples=>{const matrix=(document.querySelector('#traceSvg') as SVGSVGElement).getScreenCTM();return matrix?samples.filter((_:unknown,index:number)=>index%2===0||index===samples.length-1).map((p:number[])=>{const q=new DOMPoint(p[0],p[1]).matrixTransform(matrix);return{x:q.x,y:q.y};}):[];},sample);
     if(points.length){const box=(await page.locator('iframe').boundingBox())!;await page.mouse.move(box.x+points[0].x,box.y+points[0].y);await page.mouse.down();for(const p of points.slice(1))await page.mouse.move(box.x+p.x,box.y+p.y);await page.mouse.up();await frame.waitForTimeout(80);if(await changed(frame,before))return true;}
    }
    if(item.title==='声音的四种走向'){
     const html=originals.get(item.program)!,routes=JSON.parse(html.match(/var ROUTES=(\[[^\n]+?\]);/)![1]);
     const current=domainOf(await capture(frame)),index=Number(current.step);
     const points=await frame.evaluate(({samples,index})=>{const matrix=(document.querySelectorAll('.trace')[index] as SVGSVGElement)?.getScreenCTM();return matrix?samples.map((p:number[])=>{const q=new DOMPoint(p[0],p[1]).matrixTransform(matrix);return{x:q.x,y:q.y};}):[];},{samples:routes[index],index});
     if(points.length){const box=(await page.locator('iframe').boundingBox())!;await page.mouse.move(box.x+points[0].x,box.y+points[0].y);await page.mouse.down();for(const p of points.slice(1))await page.mouse.move(box.x+p.x,box.y+p.y);await page.mouse.up();await frame.waitForTimeout(60);if(await changed(frame,before))return true;}
    }
    if(await clickVisible(frame,'#guidedPoint,[id*=guided-hot],[id*=guidedHot],[id*=guided-point]')&&await changed(frame,before))return true;
    await draw(frame,page,item.selectors+',#demo path,#demoInk,#demo-path,#demo1,#demoStroke1,#guideStroke1,#stroke1Path',before,item.dense);
    if(await changed(frame,before))return true;
   }
   if(item.kind==='drag'){
    const cards=frame.locator(item.selectors.split(',')[0]),target=frame.locator('#slot,.mid-band').first();
    for(let index=0;index<await cards.count();index++){
     const card=cards.nth(index);if(/\b(done|locked)\b/.test(await card.getAttribute('class')||''))continue;
     if(await card.isVisible()&&await target.isVisible())try{await card.dragTo(target,{timeout:1500});await frame.waitForTimeout(60);if(await changed(frame,before))return true;}catch{}
    }
   }
   const selectors=item.selectors+',button,[role=button],.target,.choice,.option,.picture-card,.glyph-card,.card,.slot,[data-answer],[data-observe],[data-period],[data-tone],[data-component],[data-token],[data-key]';
   const targets=frame.locator(selectors);
   for(let i=0;i<Math.min(50,await targets.count());i++){
    const target=targets.nth(i);if(!await target.isVisible()||!await target.isEnabled())continue;
    const id=await target.getAttribute('id')||'',label=await target.getAttribute('aria-label')||'';
    if(/start|begin|replay|retry|reset|help|hint|listen|rehear|demo|model/i.test(id)||/帮助|重听|重播|示范|开始|重新|重来/.test(label))continue;
    if(await target.getAttribute('aria-disabled')==='true')continue;
    try{await target.click({timeout:500});await frame.waitForTimeout(45);}catch{continue;}
    if(await changed(frame,before,observation))return true;
   }
   await frame.waitForTimeout(450);
  }
  if(continuing&&[18,76].includes(item.profile)){const count=await frame.evaluate(()=>(window as unknown as TestWindow).checkpointNarrations.length);await clickVisible(frame,'#startBtn,#demoBtn');await frame.waitForTimeout(80);if(await changed(frame,before))return true;if(await frame.evaluate(()=>(window as unknown as TestWindow).checkpointNarrations.length)>count){expect((await capture(frame)).domain).toEqual(before.domain);return true;}}
  if(continuing&&await clickVisible(frame,'#reset,#resetBtn,#btnReset,#reset-btn,#resetButton,#rewrite-btn')&&await changed(frame,before,observation))return true;
  return false;
 }
 for(const item of BUSINESS_PROFILES){
  if(process.env.MIRA_CHECKPOINT_BRANCH_ONLY==='1'&&!item.branch)continue;
  if(process.env.MIRA_CHECKPOINT_PROFILE_PATTERN&&!new RegExp(process.env.MIRA_CHECKPOINT_PROFILE_PATTERN).test(String(item.profile)))continue;
  it(`profile ${item.profile}${item.branch?' branch':''}: ${item.title} real edit → refresh → edit → reentry`,async()=>{
   const page=await browser.newPage({viewport:{width:1200,height:900}});page.setDefaultTimeout(4000);await page.route('**/*',r=>r.abort());
   try{
    const html=originals.get(item.program+(item.document?':'+item.document:''))!;let frame=await documentFrame(page,html);await start(frame);
    if(item.mode==='freehand'){expect(await clickVisible(frame,'#modeFreehand')).toBe(true);await frame.waitForTimeout(1800);}
    if(item.kind==='trace'){await clickVisible(frame,'#modelBtn,#demoBtn');await frame.waitForTimeout(1800);}
    const before=await capture(frame);
    const edited=await action(frame,page,item,before);
    if(!edited)console.error('NO_DOMAIN_ACTION',item.profile,item.title,JSON.stringify(before.domain),await frame.locator('button,[role=button]').evaluateAll(nodes=>nodes.map(n=>({id:n.id,c:n.className,text:n.textContent?.slice(0,30),disabled:n.getAttribute('disabled'),aria:n.getAttribute('aria-disabled')}))));
    expect(edited,'real non-start input must change authored domain or declared observation view').toBe(true);
    const saved=await capture(frame);
    if(item.profile===41){expect((domainOf(saved).pathHistory as unknown[]).length).toBeGreaterThan(0);if(item.dense)expect(JSON.stringify(domainOf(saved)).length).toBeGreaterThan(50000);}
    if([55,56].includes(item.profile))expect((domainOf(saved).pointInput as Json).kind).toBe(item.mode||'guided');
    for(let round=0;round<2;round++){
     frame=await documentFrame(page,html);
     expect(await frame.evaluate(value=>(window as unknown as TestWindow).miraActivityCheckpoint.restore(value),saved)).toBe(true);
     await page.evaluate(()=>document.querySelector('iframe')!.contentWindow!.postMessage({type:'MIRA_NARRATION_VISIBILITY',visible:true},'*'));
     await frame.waitForTimeout(50);
     expect((await capture(frame)).domain).toEqual(saved.domain);
     if(item.kind==='observe')expect((await capture(frame)).view).toEqual(saved.view);
     expect(await action(frame,page,item,saved,true),'restored real controls must still change domain').toBe(true);
    }
   }finally{await page.close();}
  },item.dense?120000:45000);
 }
});
