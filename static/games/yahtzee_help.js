(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "yahtzee",
    "title": {
      "zh": "快艇骰子",
      "en": "Yahtzee"
    },
    "basic": {
      "win": {
        "zh": "十三个计分项填完后，总分最高者获胜。",
        "en": "Finish with the highest total after filling all thirteen categories."
      },
      "turn": {
        "zh": "最多投骰(🎲)三次，保留想要的骰子，再选择一个未用项目记录分数。",
        "en": "Roll dice(🎲) up to three times, keep selected dice, and record one unused category."
      },
      "key": {
        "zh": "平衡上半区奖励、难完成牌型和不得不记零分的风险。",
        "en": "Balance the upper bonus, difficult combinations and the risk of taking a zero."
      }
    },
    "rules": {
      "zh": "<h3>投骰与记分</h3><p>共五枚骰子，一次回合先全投，再可重投未锁定骰子最多两次。点骰子切换 LOCKED，任何一次投后都可结束。点自己计分板绿色空格立即记录所示分数并结束，可能必须记 0。每项只能使用一次，不能修改。</p><h3>十三项目</h3><p>上半区 Ones 到 Sixes 只加总相应点数。三同和四同满足数量后记五骰总和。葫芦为三加二得 25，本实现五同也可记 25。小顺为四连续得 30，大顺为五连续得 40。Yahtzee 五同得 50，Chance 无限制记总和。不满足条件为 0。</p><h3>奖励与 Joker</h3><p>上半区 U 至少 63 加奖励 B=35。Yahtzee 栏先记 50 后，之后每次五同额外加 Y=100 并适用 Joker。若对应上半区空着必须填它，否则可填下半区，葫芦、小顺、大顺分别固定 25、30、40。下半区全满才可在其他空上半区记 0。Yahtzee 栏为 0 则不再有奖励和 Joker。</p><h3>读分与结束</h3><p>Total=U+B+L+Y，只计已记录分，不含绿色预览。灰格已填，横杠为当前无预览。十三项完成后保留最终计分，按最高总分判胜。Help 与 Explain 不会锁骰或记分。</p>"
    }
  });
})();
