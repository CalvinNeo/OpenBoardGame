(function () {
  "use strict";

  window.obgRegisterGameHelp({
    "gameId": "wavelength",
    "title": {
      "zh": "电波同步",
      "en": "Wavelength"
    },
    "basic": {
      "win": {
        "zh": "团队把指针放得越接近隐藏目标(🎯)，获得的分数越高。",
        "en": "Score by placing the dial near the hidden target(🎯)."
      },
      "turn": {
        "zh": "灵媒给出一个线索，本队确定指针位置，对手判断目标在左边还是右边。",
        "en": "The psychic gives a clue, their team locks the dial, and opponents predict a side."
      },
      "key": {
        "zh": "把线索映射到两个概念之间的相对位置。",
        "en": "Interpret how the clue sits between the two ends of the spectrum."
      }
    },
    "rules": {
      "zh": "<h3>一轮流程</h3><p>灵媒(🔮)看见隐藏目标并给出一个线索。队友拖动红色团队指针(🧭)后锁定。对方选择目标位于左侧(⬅️)还是右侧(➡️)，最后揭晓并结算。</p><h3>计分</h3><p>按距离目标的彩色区域得 2、3 或 4 分。对手猜对方向得 1 分，但本队获得 4 分时，对手不再得方向分。</p><h3>标记与操作</h3><p>灵媒(🔮)负责线索，团队指针(🧭)是红针，隐藏目标(🎯)是要靠近的位置。选择和锁定都由当前阶段的合法玩家完成。每轮回顾后再继续，Help 与 Explain 不改变指针或提交答案。</p>"
    }
  });
})();
