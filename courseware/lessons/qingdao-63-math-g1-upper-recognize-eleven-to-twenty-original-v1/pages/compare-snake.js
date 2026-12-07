K.ready({title: "比大小小蛇"});
const config = {
  title: "比大小小蛇",
  sub: "看上面的基准数和符号，转弯去吃合适的数卡。",
  doneText: "11到20的大小比较全过关了",
  voiceLead: true,
  stepVoiceLead: true,
  levels: [
    {
      start: 12,
      seconds: 0.72,
      walls: [],
      rounds: [
        {relation: "gt", foods: [[5, 3, 15], [7, 4, 11]]},
        {relation: "gt", foods: [[7, 2, 18], [3, 3, 13]]}
      ],
      hints: [
        "先看十位，十位相同就比个位，找出更大的数。",
        "放慢速度，亮起来的那张数卡符合要求。"
      ]
    },
    {
      start: 19,
      seconds: 0.62,
      walls: [[4, 2], [6, 3]],
      rounds: [
        {relation: "lt", foods: [[5, 3, 16], [7, 4, 20]]},
        {relation: "lt", foods: [[3, 2, 14], [7, 2, 17]]}
      ],
      hints: [
        "这一关找比基准数更小的数，注意绕开石头。",
        "放慢速度，亮起来的那张数卡比基准数小。"
      ]
    },
    {
      start: 16,
      seconds: 0.54,
      walls: [[4, 2], [6, 3], [6, 1]],
      rounds: [
        {relation: "eq", foods: [[5, 3, 16], [7, 4, 18]]},
        {relation: "gt", foods: [[3, 2, 20], [7, 2, 15]]},
        {relation: "lt", foods: [[7, 1, 19], [2, 4, 20]]}
      ],
      hints: [
        "看清符号是大于、小于还是等于，20的两个十比十几大。",
        "放慢速度，亮起来的那张数卡符合这一回合的符号。"
      ]
    }
  ],
  cues: [
    {goal: "goal0", steps: ["goal0", "step0"], hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal1", steps: ["goal1", "step1"], hint: "hint", hint2: "help", praise: "praise"},
    {goal: "goal2", steps: ["goal2", "step2a", "step2b"], hint: "hint", hint2: "help", praise: "praise"}
  ],
  art: {
    backdrop: "__IMG:game-bg-meadow__",
    sticker: "__IMG:sticker-star__"
  }
};

K.game(K.gameTemplates.compareSnake(config));
